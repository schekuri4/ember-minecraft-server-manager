import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { JavaManager, javaPlatform, describeJavaStartFailure, type JavaTarget } from '../src/main/runtime/java';
import type { DownloadOptions, DownloadService } from '../src/main/contracts';
import { tarGz, type TarEntry } from './helpers/tar';

const posix = process.platform !== 'win32';
const sha256 = 'a'.repeat(64);
let root: string;
beforeEach(async () => { root = path.resolve('.local', `java-test-${randomUUID()}`); await fs.mkdir(root, { recursive: true }); });
afterEach(async () => { vi.unstubAllGlobals(); await fs.rm(root, { recursive: true, force: true }); });

describe('Java platform selection', () => {
  it('keeps the existing Windows ZIP behaviour', () => {
    expect(javaPlatform({ platform: 'win32', arch: 'x64' })).toMatchObject({ os: 'windows', archive: '.zip', executable: 'java.exe', architectures: ['x64'] });
    expect(javaPlatform({ platform: 'win32', arch: 'arm64' }).architectures).toEqual(['aarch64']);
    expect(javaPlatform({ platform: 'win32', arch: 'ia32' }).architectures).toEqual(['x86']);
  });
  it('uses tar.gz on macOS, preferring the native architecture', () => {
    expect(javaPlatform({ platform: 'darwin', arch: 'arm64' })).toMatchObject({ os: 'mac', archive: '.tar.gz', executable: 'java', architectures: ['aarch64', 'x64'] });
    expect(javaPlatform({ platform: 'darwin', arch: 'x64' }).architectures).toEqual(['x64']);
  });
  it('rejects unsupported systems with a clear message', () => {
    expect(() => javaPlatform({ platform: 'darwin', arch: 'ia32' })).toThrow(/macOS on ia32/);
    expect(() => javaPlatform({ platform: 'linux', arch: 'x64' })).toThrow(/Windows and macOS/);
  });
  it('explains a missing Rosetta 2 only for Intel runtimes on Apple Silicon', () => {
    const rosetta = Object.assign(new Error('spawn Unknown system error -86'), { errno: -86 });
    const apple: JavaTarget = { platform: 'darwin', arch: 'arm64' };
    expect(describeJavaStartFailure(rosetta, 'x64', apple).message).toMatch(/softwareupdate --install-rosetta/);
    expect(describeJavaStartFailure(rosetta, 'aarch64', apple).message).not.toMatch(/Rosetta/);
    expect(describeJavaStartFailure(rosetta, 'x64', { platform: 'darwin', arch: 'x64' }).message).not.toMatch(/Rosetta/);
    expect(describeJavaStartFailure(new Error('boom'), 'x64', apple).message).toBe('boom');
  });
});

/** A stand-in runtime: a shell script that reports a Java version, in the layout (without symbolic links) Temurin uses on macOS. */
function jdk(version: string, extra: TarEntry[] = [], top = 'jdk-test-jre'): TarEntry[] {
  return [
    { name: `${top}/`, type: '5' },
    { name: `${top}/Contents/Home/bin/java`, data: `#!/bin/sh\necho 'openjdk version "${version}" 2024-10-15' >&2\n`, mode: 0o755 },
    { name: `${top}/Contents/Home/lib/libjli.dylib`, data: 'library' },
    { name: `${top}/Contents/MacOS/libjli.dylib`, data: 'library' },
    ...extra,
  ];
}

interface Harness { manager: JavaManager; fetched: string[]; downloads: DownloadOptions[]; }
/** `offered` maps "architecture/image" to the package Adoptium would list for it. */
function harness(target: JavaTarget, archive: Buffer, offered: Record<string, Partial<{ name: string; checksum: string; size: number }>>): Harness {
  const fetched: string[] = [], downloads: DownloadOptions[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(url);
    const query = new URL(url).searchParams;
    const found = offered[`${query.get('architecture')}/${query.get('image_type')}`];
    const body = found ? [{ binary: { package: { name: 'OpenJDK-test.tar.gz', checksum: sha256, size: archive.length, link: 'https://github.com/adoptium/test.tar.gz', ...found } } }] : [];
    return new Response(JSON.stringify(body), { status: 200 });
  });
  const service: DownloadService = {
    async download(options) { downloads.push(options); await fs.writeFile(options.destination, archive); return options.destination; },
    list: () => [], action: () => {},
  };
  return { manager: new JavaManager({ root, downloads: service, target }), fetched, downloads };
}
const arm: JavaTarget = { platform: 'darwin', arch: 'arm64' };
const intel: JavaTarget = { platform: 'darwin', arch: 'x64' };
const leftovers = async () => (await fs.readdir(path.join(root, 'runtimes'))).filter(name => name.startsWith('.'));

describe.skipIf(!posix)('managed Java on macOS', () => {
  it('installs the native runtime and passes the published checksum and size to the downloader', async () => {
    const { manager, fetched, downloads } = harness(arm, tarGz(jdk('21.0.5')), { 'aarch64/jre': {} });
    const runtime = await manager.ensure(21);
    expect(runtime).toMatchObject({ major: 21, version: '21.0.5', managed: true });
    expect(runtime.path).toBe(path.join(root, 'runtimes', 'java-21', 'jdk-test-jre/Contents/Home/bin/java'));
    expect(fetched).toHaveLength(1);
    expect(fetched[0]).toContain('/v3/assets/latest/21/hotspot?architecture=aarch64&image_type=jre&os=mac&vendor=eclipse');
    expect(downloads[0]).toMatchObject({ hashes: { sha256 }, size: expect.any(Number), url: 'https://github.com/adoptium/test.tar.gz' });
    expect((await fs.stat(runtime.path)).mode & 0o111).not.toBe(0);
    expect(JSON.parse(await fs.readFile(path.join(root, 'runtimes', 'java-21', 'ember-runtime.json'), 'utf8')).architecture).toBe('aarch64');
    expect(await leftovers()).toEqual([]);
  });

  it('reuses an installed runtime without another request, and lists it', async () => {
    const { manager, fetched } = harness(arm, tarGz(jdk('21.0.5')), { 'aarch64/jre': {} });
    await manager.ensure(21);
    expect((await manager.ensure(21)).major).toBe(21);
    expect(fetched).toHaveLength(1);
    expect((await manager.list()).map(entry => entry.major)).toEqual([21]);
  });

  it('shares one installation between concurrent requests', async () => {
    const { manager, downloads } = harness(arm, tarGz(jdk('21.0.5')), { 'aarch64/jre': {} });
    await Promise.all([manager.ensure(21), manager.ensure(21)]);
    expect(downloads).toHaveLength(1);
  });

  it('falls back to the Intel build on Apple Silicon when no native build exists (Java 8)', async () => {
    const { manager, fetched } = harness(arm, tarGz(jdk('1.8.0_514', [], 'jdk8u514-b01-jre')), { 'x64/jre': {} });
    const runtime = await manager.ensure(8);
    expect(runtime.major).toBe(8);
    expect(fetched.map(url => new URL(url).searchParams.get('architecture') + '/' + new URL(url).searchParams.get('image_type'))).toEqual(['aarch64/jre', 'aarch64/jdk', 'x64/jre']);
    expect(JSON.parse(await fs.readFile(path.join(root, 'runtimes', 'java-8', 'ember-runtime.json'), 'utf8')).architecture).toBe('x64');
  });

  it('uses a JDK when no JRE is published (Java 16 on Intel)', async () => {
    const { manager, fetched } = harness(intel, tarGz(jdk('16.0.2', [], 'jdk-16.0.2+7')), { 'x64/jdk': {} });
    expect((await manager.ensure(16)).major).toBe(16);
    expect(fetched).toHaveLength(2);
  });

  it('never tries an Intel build on an Intel Mac for a missing architecture', async () => {
    const { manager, fetched } = harness(intel, tarGz(jdk('21.0.5')), {});
    await expect(manager.ensure(21)).rejects.toThrow(/does not offer a verified Java 21 TAR\.GZ for this macOS architecture/);
    expect(fetched.every(url => url.includes('architecture=x64'))).toBe(true);
  });

  it.each([
    ['a missing checksum', { checksum: 'not-a-hash' }],
    ['a non-numeric size', { size: Number.NaN }],
  ])('refuses metadata with %s', async (_label, bad) => {
    const { manager, downloads } = harness(arm, tarGz(jdk('21.0.5')), { 'aarch64/jre': bad, 'aarch64/jdk': bad, 'x64/jre': bad, 'x64/jdk': bad });
    await expect(manager.ensure(21)).rejects.toThrow(/verified Java 21/);
    expect(downloads).toHaveLength(0);
  });

  it('ignores listings that are not tar.gz archives', async () => {
    const { manager } = harness(arm, tarGz(jdk('21.0.5')), { 'aarch64/jre': { name: 'OpenJDK-test.pkg' }, 'aarch64/jdk': { name: 'OpenJDK-test.zip' }, 'x64/jre': { name: 'x.pkg' }, 'x64/jdk': { name: 'x.msi' } });
    await expect(manager.ensure(21)).rejects.toThrow(/does not offer/);
  });

  it('rejects a runtime of the wrong major version and cleans up', async () => {
    const { manager } = harness(arm, tarGz(jdk('17.0.9')), { 'aarch64/jre': {} });
    await expect(manager.ensure(21)).rejects.toThrow(/Expected Java 21, received Java 17/);
    expect(await leftovers()).toEqual([]);
    await expect(fs.stat(path.join(root, 'runtimes', 'java-21'))).rejects.toThrow();
  });

  it('rejects an archive with two runtime executables', async () => {
    const { manager } = harness(arm, tarGz(jdk('21.0.5', [{ name: 'jdk-test-jre/Contents/Other/bin/java', data: '#!/bin/sh\n', mode: 0o755 }])), { 'aarch64/jre': {} });
    await expect(manager.ensure(21)).rejects.toThrow(/exactly one runtime executable/);
    expect(await leftovers()).toEqual([]);
  });

  it('does not count the nested JRE inside a Java 8 JDK as a second runtime', async () => {
    const nested: TarEntry = { name: 'jdk8/Contents/Home/jre/bin/java', data: '#!/bin/sh\necho \'java version "1.8.0_1"\' >&2\n', mode: 0o755 };
    const { manager } = harness(intel, tarGz([...jdk('1.8.0_514', [nested], 'jdk8')]), { 'x64/jre': {} });
    expect((await manager.ensure(8)).major).toBe(8);
  });

  it.each([
    ['path traversal', [{ name: '../escape', data: 'x' }]],
    ['an escaping symbolic link', [{ name: 'jdk-test-jre/evil', type: '2', link: '../../../etc' }]],
    ['a harmless symbolic link', [{ name: 'jdk-test-jre/current', type: '2', link: 'Contents/Home' }]],
    ['a hard link', [{ name: 'jdk-test-jre/hard', type: '1', link: 'jdk-test-jre/Contents/Home/bin/java' }]],
  ] as [string, TarEntry[]][])('rejects an archive containing %s and cleans up', async (_label, extra) => {
    const { manager } = harness(arm, tarGz(jdk('21.0.5', extra)), { 'aarch64/jre': {} });
    await expect(manager.ensure(21)).rejects.toThrow();
    expect(await leftovers()).toEqual([]);
    await expect(fs.stat(path.join(root, 'runtimes', 'java-21'))).rejects.toThrow();
    await expect(fs.stat(path.join(root, 'runtimes', 'escape'))).rejects.toThrow();
  });
});
