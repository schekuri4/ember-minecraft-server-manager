import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { extractZip, directorySize } from '../files/safety';
import { extractTarGz } from '../files/tar';
import type { DownloadService, JavaService } from '../contracts';
import type { JavaRuntime, ServerKind } from '../../shared/types';
import { USER_AGENT } from '../user-agent';

const javaHelpers = new Set<ChildProcess>();
export function trackJavaHelper(child: ChildProcess): () => void { javaHelpers.add(child); const cleanup = () => { javaHelpers.delete(child); }; child.once('close', cleanup); return cleanup; }
export async function killJavaTree(child: ChildProcess): Promise<void> {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
    await new Promise<void>(resolve => { execFile(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 10000, env: javaEnvironment() }, error => { if (error && child.exitCode === null) child.kill('SIGKILL'); resolve(); }); });
  } else child.kill('SIGKILL');
}
export async function stopJavaHelpers(): Promise<void> { await Promise.all([...javaHelpers].map(async child => { if (child.exitCode !== null) { javaHelpers.delete(child); return; } const closed = new Promise<void>(resolve => { const timer = setTimeout(resolve, 10000); child.once('close', () => { clearTimeout(timer); resolve(); }); }); await killJavaTree(child); await closed; })); }
export function requiredJava(version: string, kind?: ServerKind): number {
  if (kind === 'velocity') { const major=Number.parseInt(version,10);if(!Number.isFinite(major))throw new Error('Java requirements for this Velocity version are unknown.');return major>=4?25:21; }
  if (/^2[6-9]\./.test(version) || /^[3-9]\d\./.test(version)) return 25;
  const parts = version.split('.').map(Number);
  if (parts[0] !== 1 || !Number.isFinite(parts[1])) throw new Error('Java requirements for this Minecraft snapshot are unknown; use official version metadata.');
  const [, minor, patch = 0] = parts;
  if (['paper', 'folia', 'purpur', 'velocity'].includes(kind ?? '')) {
    if (minor >= 20) return 21;
    if (minor >= 17) return 17;
    if (minor === 16 && patch >= 5) return 16;
    if (minor >= 12) return 11;
  }
  if (minor > 20 || (minor === 20 && patch >= 5)) return 21;
  if (minor >= 18) return 17;
  if (minor === 17) return 16;
  return 8;
}

/** Only environment values necessary for Java/Windows are inherited, never API keys. */
export function javaEnvironment(): NodeJS.ProcessEnv {
  const allowed = new Set(['SYSTEMROOT', 'WINDIR', 'PATH', 'TEMP', 'TMP', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'HOME', 'LANG', 'LC_ALL', 'COMSPEC', 'OS', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE']);
  return Object.fromEntries(Object.entries(process.env).filter(([key, value]) => value !== undefined && allowed.has(key.toUpperCase())));
}

export async function inspectJava(binary: string): Promise<{ major: number; version: string }> {
  const { stdout, stderr } = await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => { const child = execFile(binary, ['-version'], { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024, env: javaEnvironment() }, (error, stdout, stderr) => { if (error) reject(error); else resolve({ stdout, stderr }); }); trackJavaHelper(child); });
  const text = `${stdout}\n${stderr}`;
  const match = text.match(/(?:openjdk|java) version "([^"]+)"/i) ?? text.match(/(?:openjdk|java)\s+(\d+(?:\.\d+)*)/i);
  if (!match) throw new Error('Java did not report a recognizable version.');
  const version = match[1]; const components = version.split(/[._+\-]/).map(Number);
  return { major: components[0] === 1 ? components[1] : components[0], version };
}

/** Where Ember is running, injectable so every platform's installer can be tested anywhere. */
export interface JavaTarget { platform: NodeJS.Platform; arch: string; }
export interface JavaPlatform {
  /** Adoptium operating system name. */
  os: 'windows' | 'mac';
  archive: '.zip' | '.tar.gz';
  executable: string;
  /** Adoptium architectures to try, best first. */
  architectures: string[];
}
export function javaPlatform(target: JavaTarget = { platform: process.platform, arch: os.arch() }): JavaPlatform {
  if (target.platform === 'win32') return { os: 'windows', archive: '.zip', executable: 'java.exe', architectures: [target.arch === 'arm64' ? 'aarch64' : target.arch === 'x64' ? 'x64' : 'x86'] };
  if (target.platform === 'darwin') {
    if (target.arch !== 'arm64' && target.arch !== 'x64') throw new Error(`Automatic Java installation does not support macOS on ${target.arch}.`);
    // Eclipse Temurin has no Apple Silicon build of Java 8 or 16. The Intel build runs under Rosetta 2.
    return { os: 'mac', archive: '.tar.gz', executable: 'java', architectures: target.arch === 'arm64' ? ['aarch64', 'x64'] : ['x64'] };
  }
  throw new Error('Automatic Java installation supports Windows and macOS. Install a managed Java runtime manually on this platform.');
}
/** Explain a runtime that cannot start. Intel builds on Apple Silicon fail with "Bad CPU type" (EBADARCH) when Rosetta 2 is missing. */
export function describeJavaStartFailure(error: unknown, architecture: string, target: JavaTarget): Error {
  const detail = error instanceof Error ? error.message : String(error);
  const code = (error as NodeJS.ErrnoException | undefined)?.errno;
  if (target.platform === 'darwin' && target.arch === 'arm64' && architecture === 'x64' && (code === -86 || /-86|bad cpu type/i.test(detail))) {
    return new Error('This Java version has no native Apple Silicon build, so Ember uses the Intel build, which needs Rosetta 2. Install it by running "softwareupdate --install-rosetta" in Terminal, then try again.');
  }
  return error instanceof Error ? error : new Error(detail);
}

interface RuntimeMarker { major: number; relativePath: string; version: string; architecture?: string; }
export class JavaManager implements JavaService {
  private root: string;
  private downloads: DownloadService;
  private flights = new Map<number, Promise<JavaRuntime>>();
  private target: JavaTarget;
  constructor(options: { root: string; downloads: DownloadService; target?: JavaTarget }) { this.root = path.join(options.root, 'runtimes'); this.downloads = options.downloads; this.target = options.target ?? { platform: process.platform, arch: os.arch() }; }
  async list(): Promise<JavaRuntime[]> {
    await fs.mkdir(this.root, { recursive: true }); const runtimes: JavaRuntime[] = [];
    for (const entry of await fs.readdir(this.root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !/^java-\d+$/.test(entry.name)) continue;
      const runtime = await this.read(entry.name).catch(() => null); if (runtime) runtimes.push(runtime);
    }
    return runtimes.sort((a, b) => a.major - b.major);
  }
  private async read(folder: string): Promise<JavaRuntime> {
    const directory = path.join(this.root, folder);
    const marker: RuntimeMarker = JSON.parse(await fs.readFile(path.join(directory, 'ember-runtime.json'), 'utf8'));
    const relative = marker.relativePath.replaceAll('\\', '/');
    const { safePath } = await import('../files/safety'); const binary = await safePath(directory, relative);
    const actual = await inspectJava(binary);
    if (actual.major !== marker.major) throw new Error('Managed Java version does not match its manifest.');
    return { ...actual, path: binary, managed: true, size: await directorySize(directory) };
  }
  async ensure(major: number): Promise<JavaRuntime> {
    if (!Number.isInteger(major) || major < 8 || major > 99) throw new Error('Unsupported Java version.');
    const current = this.flights.get(major); if (current) return current;
    const flight = this.install(major); this.flights.set(major, flight);
    try { return await flight; } finally { this.flights.delete(major); }
  }
  private async install(major: number): Promise<JavaRuntime> {
    await fs.mkdir(this.root, { recursive: true });
    try { return await this.read(`java-${major}`); } catch { /* Recover or install this managed runtime. */ }
    const platform = javaPlatform(this.target);
    type JavaPackage = { name: string; checksum: string; size: number; link: string };
    let pkg: JavaPackage | undefined, architecture = '';
    // Prefer the native architecture. Older releases such as Java 16 have JDK archives but no separate JRE archive.
    search: for (const candidate of platform.architectures) {
      for (const image of ['jre', 'jdk']) {
        const endpoint = `https://api.adoptium.net/v3/assets/latest/${major}/hotspot?architecture=${candidate}&image_type=${image}&os=${platform.os}&vendor=eclipse`;
        const response = await fetch(endpoint, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30000) });
        if (!response.ok) throw new Error(`Adoptium runtime metadata request failed (${response.status}).`);
        const assets = await response.json() as { binary?: { package?: JavaPackage } }[];
        if (!Array.isArray(assets)) throw new Error('Adoptium returned invalid runtime metadata.');
        pkg = assets.find(asset => asset.binary?.package?.name.endsWith(platform.archive))?.binary?.package;
        if (pkg) { architecture = candidate; break search; }
      }
    }
    const systemName = platform.os === 'mac' ? 'macOS' : 'Windows';
    if (!pkg || !/^[a-f0-9]{64}$/i.test(pkg.checksum) || !Number.isSafeInteger(pkg.size)) throw new Error(`Adoptium does not offer a verified Java ${major} ${platform.archive.slice(1).toUpperCase()} for this ${systemName} architecture.`);
    const archive = path.join(this.root, `.java-${major}${platform.archive}`);
    await this.downloads.download({ url: pkg.link, destination: archive, hashes: { sha256: pkg.checksum }, size: pkg.size, name: `Java ${major} — Eclipse Temurin` });
    const staging = path.join(this.root, `.install-${major}-${randomUUID()}`);
    try {
      const limits = { maxBytes: 2 * 1024 ** 3, maxEntries: 30000 };
      if (platform.archive === '.zip') await extractZip(archive, staging, limits);
      else await extractTarGz(archive, staging, limits);
      const candidates: string[] = [];
      const walk = async (directory: string, depth: number) => { if (depth > 4) return; for (const entry of await fs.readdir(directory, { withFileTypes: true })) { if (entry.isSymbolicLink()) throw new Error('Java archive contains a symbolic link.'); const child = path.join(directory, entry.name); if (entry.isDirectory()) await walk(child, depth + 1); else if (entry.name === platform.executable && path.basename(directory) === 'bin') candidates.push(child); } };
      await walk(staging, 0); if (candidates.length !== 1) throw new Error('Java archive does not contain exactly one runtime executable.');
      const actual = await inspectJava(candidates[0]).catch(error => { throw describeJavaStartFailure(error, architecture, this.target); });
      if (actual.major !== major) throw new Error(`Expected Java ${major}, received Java ${actual.major}.`);
      const relativePath = path.relative(staging, candidates[0]).split(path.sep).join('/');
      await fs.writeFile(path.join(staging, 'ember-runtime.json'), JSON.stringify({ ...actual, relativePath, architecture }, null, 2), 'utf8');
      const destination = path.join(this.root, `java-${major}`);
      try { await fs.access(destination); await fs.rename(destination, path.join(this.root, `.replaced-${major}-${randomUUID()}`)); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      await fs.rename(staging, destination);
      return await this.read(`java-${major}`);
    } finally { await fs.rm(staging, { recursive: true, force: true }).catch(() => {}); await fs.rm(archive, { force: true }).catch(() => {}); }
  }
}
