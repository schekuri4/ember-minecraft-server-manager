import { createHash } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import type { Catalog } from '../catalog';
import type { ModRecord, ServerRecord } from '../../shared/types';
import { safePath } from '../files/safety';
import { parseCurseForgeManifest, parseMrpack } from '../install/manifests';
import { verifyFile } from '../runtime/downloads';
import { checkCompatibility, satisfiesDependency, satisfiesVersion } from './check';
import { scanMods } from './metadata';
import { knownClientBuilds } from './client-builds';
import { checkInstalledCompatibility } from './loader-libraries';

interface Decision { keep: ModRecord; disable: ModRecord; reason: string; }
type FileCatalog = Pick<Catalog, 'curseForgeFiles'>;

function eligible(server: ServerRecord) {
  return (['forge', 'neoforge'].includes(server.kind) || (server.kind === 'fabric' && server.provider === 'modrinth')) && !!server.provider && !!server.projectId && !!server.versionId &&
    ['awaiting-eula', 'failed', 'installing'].includes(server.status) && !server.runtimeVerified && !server.lastPlayed && !server.eulaAccepted;
}

/** Server requirements take priority. A verified release hash can break a remaining tie. */
export function planPackRepairs(server: ServerRecord, mods: ModRecord[], pinned: ReadonlySet<string> = new Set()): Decision[] {
  if (!eligible(server) || server.kind === 'fabric') return [];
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
        m.metadata.legacyForge || m.metadata.provides.length || m.metadata.connectorLoader ||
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
    if (group.some(mod => mod.metadata?.nested?.length)) {
      // A pinned pack JAR can carry an updated copy of each bundled library.
      // Do not discard a library, accept a downgrade or flatten a new loader.
      if (!pinned.has(keep.file) || group.some(m => m !== keep && pinned.has(m.file))) return [];
      const expected = new Map(keep.metadata!.nested?.map(child => [child.id,child]));
      if (!expected.size) return [];
      for (const mod of group) {
        const children = mod.metadata!.nested ?? [];
        if (children.length !== expected.size || new Set(children.map(c => c.id)).size !== children.length) return [];
        for (const child of children) {
          const replacement = expected.get(child.id);
          if (!replacement || child.loader !== server.kind || child.legacyForge || child.connectorLoader ||
              child.environment !== replacement.environment || child.nested?.length || child.provides.length ||
              !child.version || child.version === 'unknown' || !/^[a-zA-Z0-9._+-]+$/.test(child.version) ||
              satisfiesDependency(child,replacement.version,'['+child.version+',)') !== true) return [];
        }
      }
    }
    const reason = survivors.length > 1 ? 'to match the pack manifest and verified file checksum' : 'to satisfy required dependencies';
    for (const disable of group) if (disable !== keep) decisions.push({ keep, disable, reason });
  }
  if (!decisions.length) return [];
  const rejected = new Set(decisions.map(d => d.disable));
  const issues = checkCompatibility(mods.filter(m => !rejected.has(m)), server);
  if (issues.some(i => i.severity === 'error' || (i.code === 'unknown-constraint' && decisions.some(d => d.keep.id === i.dependencyId)))) return [];
  return decisions;
}

/** A matching name in the overrides directory is insufficient evidence of a pin. */
async function verifiedMrpackFiles(server: ServerRecord, candidates: ModRecord[]) {
  const matches = new Set<string>();
  const index = await safePath(server.directory, '.ember-client-index.json');
  const info = await fs.lstat(index);
  if (!info.isFile() || info.size > 8 * 1024 * 1024) return matches;
  const manifest = parseMrpack(JSON.parse(await fs.readFile(index, 'utf8')));
  if (manifest.dependencies.minecraft !== server.minecraftVersion) return matches;
  const expected = new Map(manifest.files.map(file => [file.path, file]));
  for (const mod of candidates) {
    const file = expected.get('mods/' + mod.file);
    if (!file || file.env?.server !== 'required' || mod.provider !== 'modrinth' ||
        !mod.projectId || !mod.versionId || mod.hashes?.sha1 !== file.hashes.sha1 ||
        mod.hashes?.sha512 !== file.hashes.sha512 || file.fileSize <= 0) continue;
    await verifyFile(await safePath(server.directory, file.path), file.hashes, file.fileSize);
    matches.add(mod.file);
  }
  return matches;
}

/** Only use author-selected, required files that pass the original integrity checks. */
export async function verifiedPackFiles(server: ServerRecord, candidates: ModRecord[], catalog: FileCatalog): Promise<Set<string>> {
  const matches = new Set<string>();
  if (!eligible(server) || !candidates.length) return matches;
  if (server.provider === 'modrinth') return verifiedMrpackFiles(server, candidates);
  if (server.provider !== 'curseforge') return matches;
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

/** Some server archives distribute the same JAR under two names. This
 * fallback is limited to plain, single-mod duplicates with identical bytes. */
async function identicalPackCopies(server: ServerRecord, duplicates: ModRecord[]) {
  const pinned = new Set<string>();
  const groups = new Map<string, ModRecord[]>();
  for (const mod of duplicates) {
    const group = groups.get(mod.id) ?? [];
    group.push(mod);
    groups.set(mod.id, group);
  }
  for (const group of groups.values()) {
    if (group.some(m => m.version !== group[0].version || m.metadata?.nested?.length ||
        m.metadata?.legacyForge || !/^[^/\\]+\.jar$/i.test(m.file))) return new Set<string>();
    const keep = group.find(m => m.provider === server.provider && m.projectId && m.versionId) ?? group[0];
    const original = await safePath(server.directory, 'mods/' + keep.file);
    const stat = await fs.lstat(original);
    if (!stat.isFile() || !stat.size || stat.size > 512 * 1024 * 1024) return new Set<string>();
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(original)) hash.update(chunk);
    const sha256 = hash.digest('hex');
    for (const other of group) {
      if (other === keep) continue;
      const filename = await safePath(server.directory, 'mods/' + other.file);
      if (!(await fs.lstat(filename)).isFile()) return new Set<string>();
      await verifyFile(filename, {sha256}, stat.size);
    }
    pinned.add(keep.file);
  }
  return pinned;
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

async function safeAfterRepair(mods:ModRecord[],server:ServerRecord) {
  const issues=await checkInstalledCompatibility(mods,server);
  return !issues.some(issue=>issue.severity==='error'||issue.code==='fabric-resolution-unknown');
}

async function clientOnlyCandidates(server:ServerRecord,mods:ModRecord[],catalog:Pick<Catalog,'clientOnlyFiles'>):Promise<ModRecord[]> {
  const byFile=new Map<string,number>();
  for(const m of mods)if(m.enabled)byFile.set(m.file,(byFile.get(m.file)??0)+1);
  const candidates=mods.flatMap(mod=>{
    const {metadata,provider,projectId,versionId,hashes}=mod;
    if(!mod.enabled||byFile.get(mod.file)!==1||provider!=='modrinth'||!projectId||!versionId||!hashes?.sha1||
        metadata?.loader!==server.kind||metadata.legacyForge||metadata.connectorLoader||
        metadata.environment!==(server.kind==='fabric'?'both':'unknown')||
        !/^[^/\\]+\.jar$/i.test(mod.file))return [];
    return [{mod,projectId,versionId,sha1:hashes.sha1.toLowerCase()}];
  });
  if (!candidates.length) return [];
  const confirmed=await catalog.clientOnlyFiles(candidates.map(({projectId,versionId,sha1})=>({projectId,versionId,sha1})));
  const disabled:ModRecord[]=[];
  for(const {mod,sha1} of candidates){
    if(!confirmed.has(sha1))continue;
    // A pack override or subsequent edit can replace a file at the same path.
    await verifyFile(await safePath(server.directory,'mods/'+mod.file),{sha1});
    disabled.push(mod);
  }
  if(!disabled.length||!await safeAfterRepair(mods.filter(m=>!disabled.includes(m)),server))return [];
  return disabled;
}

/** Only a new provider archive can establish that an untracked file is
 * bundled with the pack. Never make this inference about a retry or import.
 * A lone Fabric-only file that explicitly excludes the selected game needs
 * two independent incompatibilities and a valid remaining server graph. */
function incompatibleExtra(server: ServerRecord, mods: ModRecord[]) {
  if (server.kind!=='forge'||!/^1\.(?:18|19|20)(?:\.|$)/.test(server.minecraftVersion)) return;
  const enabled=mods.filter(m=>m.enabled);
  if(enabled.some(m=>m.metadata?.connectorLoader||['connectormod','connector'].includes(m.id)))return;
  const foreign=enabled.filter(m=>m.metadata?.loader==='fabric');
  if(foreign.length!==1||!enabled.some(m=>m.metadata?.loader==='forge'&&!m.metadata.legacyForge))return;
  const [extra]=foreign,md=extra.metadata!;
  if(extra.provider||extra.projectId||extra.versionId||extra.hashes||!/^[^/\\]+\.jar$/i.test(extra.file)||
      md.schemaVersion!==1||md.environment!=='both'||md.nested?.length||md.provides.length||
      !md.depends.fabricloader||!md.depends.minecraft||satisfiesVersion(server.minecraftVersion,md.depends.minecraft)!==false||
      enabled.some(m=>m!==extra&&(m.file===extra.file||m.id===extra.id||m.metadata?.provides.includes(md.id)||
        Object.hasOwn(m.metadata?.depends??{},md.id)||Object.hasOwn(m.metadata?.optionalDependencies??{},md.id))))return;
  return extra;
}

export async function reconcilePackMods(server: ServerRecord, original: ModRecord[], warnings: string[], catalog: FileCatalog & Pick<Catalog,'clientOnlyFiles'>, phase:'new-pack'|'retry'='retry'): Promise<ModRecord[]> {
  if (!eligible(server)) return original;
  const extra=phase==='new-pack'?incompatibleExtra(server,original):undefined;
  const proven=phase==='new-pack'?await knownClientBuilds(server,original):[];
  const excluded=new Set(extra?[extra,...proven]:proven);
  const mods=excluded.size?original.filter(m=>!excluded.has(m)):original;
  const counts = new Map<string, number>();
  for (const m of mods) if (m.enabled) counts.set(m.id, (counts.get(m.id) ?? 0) + 1);
  const duplicates = server.kind === 'fabric' ? [] : mods.filter(m => m.enabled && (counts.get(m.id) ?? 0) > 1);
  const checkClients=server.provider==='modrinth'&&mods.some(m=>m.provider==='modrinth'&&m.enabled&&m.metadata?.loader===server.kind&&!m.metadata.legacyForge);
  if ((!excluded.size&&!duplicates.length&&!checkClients) || await hasWorld(server.directory)) return original;
  let plan = planPackRepairs(server, mods);
  if (duplicates.length && !plan.length) {
    const identical = await identicalPackCopies(server, duplicates).catch(() => undefined);
    if (identical?.size) {
      plan = planPackRepairs(server, mods, identical);
      for (const choice of plan) choice.reason = 'because the two files have identical SHA-256 checksums';
    }
  }
  if (duplicates.length && !plan.length) {
    try { plan = planPackRepairs(server, mods, await verifiedPackFiles(server, duplicates, catalog)); }
    catch { return original; } // Missing provenance, connectivity or matching checksums: fail closed.
  }
  let clients:ModRecord[]=[];
  // Keep Fabric's environment-disabled artifacts present for the loader's
  // own dependency resolution. Only consider universal declarations that
  // the publisher explicitly marks unsupported on a server.
  if (checkClients && (!duplicates.length || plan.length)) {
    const remaining = plan.length ? mods.filter(mod => !plan.some(d => d.disable === mod)) : mods;
    try { clients = await clientOnlyCandidates(server, remaining, catalog); }
    catch { warnings.push('Modrinth client-only checks could not be verified. Original files were kept.'); }
  }
  if (!plan.length&&!clients.length&&!excluded.size) return original;
  const disableList=[...plan.map(p=>p.disable),...clients,...excluded];
  if(excluded.size&&!await safeAfterRepair(original.filter(m=>!disableList.includes(m)),server))return original;
  const moved: { source: string; disabled: string }[] = [];
  try {
    for (const disable of disableList) {
      const source = await safePath(server.directory, 'mods/' + disable.file);
      const disabled = await safePath(server.directory, 'mods/' + disable.file + '.disabled');
      if (!(await fs.lstat(source)).isFile()) throw new Error('Expected a regular mod file.');
      await moveExclusive(source, disabled);
      moved.push({ source, disabled });
    }
    const checked = await scanMods(server.directory, original, server.kind, server.minecraftVersion);
    if (!await safeAfterRepair(checked,server)) throw new Error('Installed files changed during compatibility checks.');
    for (const { keep, disable, reason } of plan) warnings.push(`Kept ${keep.file} ${reason}. Preserved the duplicate as ${disable.file}.disabled.`);
    for(const mod of proven) warnings.push(`Preserved ${mod.file} as ${mod.file}.disabled. This exact build failed during dedicated server startup while loading client code.`);
    if (extra) warnings.push(`Preserved ${extra.file} as ${extra.file}.disabled. This bundled Fabric file excludes Minecraft ${server.minecraftVersion} and the Forge server does not require it.`);
    for (const mod of clients) warnings.push(`Modrinth identifies ${mod.name} as client-only. Preserved the verified file as ${mod.file}.disabled.`);
    return checked;
  } catch (error) {
    for (const move of moved.reverse()) {
      try { await moveExclusive(move.disabled, move.source); }
      catch { throw new Error('Could not restore all mods. Check the original and .disabled files in the mods folder before retrying.'); }
    }
    // Let the normal compatibility check explain unresolved duplicates on read-only volumes.
    if (['EEXIST', 'EPERM', 'EACCES', 'ENOTSUP', 'EBUSY', 'ENOSYS'].includes((error as NodeJS.ErrnoException).code ?? '')) return original;
    throw error;
  }
}
