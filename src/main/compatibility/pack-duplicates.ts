import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Catalog } from '../catalog';
import type { ModRecord, ServerRecord } from '../../shared/types';
import { safePath } from '../files/safety';
import { parseCurseForgeManifest } from '../install/manifests';
import { verifyFile } from '../runtime/downloads';
import { checkCompatibility, satisfiesDependency } from './check';
import { scanMods } from './metadata';

interface Decision { keep: ModRecord; disable: ModRecord; reason: string; }
type FileCatalog = Pick<Catalog, 'curseForgeFiles'>;

function eligible(server: ServerRecord) {
  return ['forge', 'neoforge'].includes(server.kind) && !!server.provider && !!server.projectId && !!server.versionId &&
    ['awaiting-eula', 'failed', 'installing'].includes(server.status) && !server.runtimeVerified && !server.lastPlayed && !server.eulaAccepted;
}

/** Server requirements take priority. A verified release hash can break a remaining tie. */
export function planPackRepairs(server: ServerRecord, mods: ModRecord[], pinned: ReadonlySet<string> = new Set()): Decision[] {
  if (!eligible(server)) return [];
  const enabled = mods.filter(m => m.enabled);
  const byId = new Map<string, ModRecord[]>();
  const byFile = new Map<string, number>();
  for (const mod of enabled) {
    const group = byId.get(mod.id) ?? [];
    group.push(mod);
    byId.set(mod.id, group);
    byFile.set(mod.file, (byFile.get(mod.file) ?? 0) + 1);
  }
  const decisions: Decision[] = [];
  for (const [id, group] of byId) {
    if (group.length < 2) continue;
    if (group.some(m => !m.metadata || m.metadata.id !== id || m.metadata.loader !== server.kind ||
        m.metadata.legacyForge || m.metadata.nested?.length || m.metadata.provides.length ||
        m.metadata.environment === 'client' || !m.version || m.version === 'unknown' ||
        byFile.get(m.file) !== 1 || !/^[^/\\]+\.jar$/i.test(m.file))) return [];
    const requiredBy = enabled.flatMap(m => {
      const md = m.metadata;
      return md && md.loader === server.kind && !md.legacyForge && md.environment !== 'client' &&
        byId.get(m.id)?.length === 1 && Object.hasOwn(md.depends, id) ? [md] : [];
    });
    const survivors: ModRecord[] = [];
    for (const mod of group) {
      const checks = requiredBy.map(md => satisfiesDependency(md, mod.version, md.depends[id]));
      if (checks.includes(undefined)) return [];
      if (checks.every(Boolean)) survivors.push(mod);
    }
    const matches = survivors.length > 1 ? survivors.filter(m => pinned.has(m.file)) : survivors;
    if (matches.length !== 1) return [];
    const keep = matches[0];
    const reason = survivors.length > 1 ? 'to match the pack manifest and verified file checksum' : 'to satisfy required dependencies';
    for (const disable of group) if (disable !== keep) decisions.push({ keep, disable, reason });
  }
  if (!decisions.length) return [];
  const rejected = new Set(decisions.map(d => d.disable));
  const issues = checkCompatibility(mods.filter(m => !rejected.has(m)), server);
  if (issues.some(i => i.severity === 'error' || (i.code === 'unknown-constraint' && decisions.some(d => d.keep.id === i.dependencyId)))) return [];
  return decisions;
}

/** Only use author-selected, required files whose exact bytes came in the official server ZIP. */
export async function verifiedPackFiles(server: ServerRecord, candidates: ModRecord[], catalog: FileCatalog): Promise<Set<string>> {
  const matches = new Set<string>();
  if (server.provider !== 'curseforge' || !eligible(server) || !candidates.length) return matches;
  const index = await safePath(server.directory, '.ember-curseforge.json');
  const info = await fs.lstat(index);
  if (!info.isFile() || info.size > 1024 * 1024) return matches;
  const data = JSON.parse(await fs.readFile(index,'utf8'));
  if (data.projectId !== server.projectId || data.versionId !== server.versionId) return matches;
  const manifest = parseCurseForgeManifest(data.manifest);
  if (manifest.minecraft.version !== server.minecraftVersion || manifest.files.length > 1000) return matches;
  const expected = new Map(manifest.files.filter(f => f.required).map(f => [String(f.fileID), String(f.projectID)]));
  const ids = [...expected.keys()].map(Number);
  const names = new Set(candidates.map(m => m.file));
  for (let i = 0; i < ids.length; i += 100) {
    const files = await catalog.curseForgeFiles(ids.slice(i, i+100));
    for (const version of files) {
      if (version.provider !== 'curseforge' || expected.get(version.id) !== version.projectId || version.files.length !== 1) continue;
      const file = version.files[0];
      if (file.id !== version.id || !names.has(file.name) || !/^[0-9a-f]{40}$/i.test(file.hashes.sha1 ?? '') ||
          !Number.isSafeInteger(file.size) || file.size <= 0) continue;
      await verifyFile(await safePath(server.directory, 'mods/' + file.name), {sha1: file.hashes.sha1}, file.size);
      matches.add(file.name);
    }
  }
  return matches;
}

async function hasWorld(directory: string) {
  for (const entry of await fs.readdir(directory, {withFileTypes:true})) {
    if (entry.isSymbolicLink() || entry.name.toLowerCase() === 'level.dat') return true;
    if (!entry.isDirectory()) continue;
    try { await fs.lstat(path.join(directory, entry.name, 'level.dat')); return true; }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
  return false;
}

// Hard-link first to reserve the backup name without replacing an existing file.
// An interrupted operation always leaves at least one complete copy.
async function moveExclusive(from: string, to: string) {
  await fs.link(from, to);
  try { await fs.unlink(from); }
  catch (error) { await fs.unlink(to).catch(() => {}); throw error; }
}

export async function reconcilePackMods(server: ServerRecord, mods: ModRecord[], warnings: string[], catalog: FileCatalog): Promise<ModRecord[]> {
  if (!eligible(server)) return mods;
  const counts = new Map<string, number>();
  for (const m of mods) if (m.enabled) counts.set(m.id, (counts.get(m.id) ?? 0) + 1);
  const duplicates = mods.filter(m => m.enabled && (counts.get(m.id) ?? 0) > 1);
  if (!duplicates.length || await hasWorld(server.directory)) return mods;
  let plan = planPackRepairs(server, mods);
  if (!plan.length && server.provider === 'curseforge') {
    try { plan = planPackRepairs(server, mods, await verifiedPackFiles(server, duplicates, catalog)); }
    catch { return mods; } // Missing provenance, connectivity or matching checksums: fail closed.
  }
  if (!plan.length) return mods;
  const moved: { source: string; disabled: string }[] = [];
  try {
    for (const { disable } of plan) {
      const source = await safePath(server.directory, 'mods/' + disable.file);
      const disabled = await safePath(server.directory, 'mods/' + disable.file + '.disabled');
      if (!(await fs.lstat(source)).isFile()) throw new Error('Expected a regular mod file.');
      await moveExclusive(source, disabled);
      moved.push({ source, disabled });
    }
    const checked = await scanMods(server.directory, mods, server.kind, server.minecraftVersion);
    if (checkCompatibility(checked, server).some(issue => issue.severity === 'error')) throw new Error('Installed files changed during compatibility checks.');
    for (const { keep, disable, reason } of plan) warnings.push(`Kept ${keep.file} ${reason}. Preserved the duplicate as ${disable.file}.disabled.`);
    return checked;
  } catch (error) {
    for (const move of moved.reverse()) {
      try { await moveExclusive(move.disabled, move.source); }
      catch { throw new Error('Could not restore all duplicate mods. Check the original and .disabled files in the mods folder before retrying.'); }
    }
    // Let the normal compatibility check explain unresolved duplicates on read-only volumes.
    if (['EEXIST', 'EPERM', 'EACCES', 'ENOTSUP', 'EBUSY', 'ENOSYS'].includes((error as NodeJS.ErrnoException).code ?? '')) return mods;
    throw error;
  }
}
