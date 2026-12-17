import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { extractTarGz } from '../src/main/files/tar';
import { tar, tarGz, type TarEntry } from './helpers/tar';

const posix = process.platform !== 'win32';
let root: string;
beforeEach(async () => { root = path.resolve('.local', `tar-test-${randomUUID()}`); await fs.mkdir(root, { recursive: true }); });
afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });

async function extract(entries: TarEntry[] | Buffer, options: Parameters<typeof extractTarGz>[2] = {}) {
  const archive = path.join(root, 'test.tar.gz');
  await fs.writeFile(archive, Buffer.isBuffer(entries) ? entries : tarGz(entries));
  const destination = path.join(root, 'out');
  await fs.rm(destination, { recursive: true, force: true });
  await extractTarGz(archive, destination, options);
  return destination;
}
async function names(directory: string, base = ''): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await fs.readdir(path.join(directory, base), { withFileTypes: true })) {
    const relative = base ? `${base}/${entry.name}` : entry.name;
    found.push(entry.isDirectory() ? `${relative}/` : relative);
    if (entry.isDirectory()) found.push(...await names(directory, relative));
  }
  return found.sort();
}

describe('tar.gz extraction', () => {
  it('extracts files and directories, ignoring leading ./ and the root entry', async () => {
    const out = await extract([
      { name: './', type: '5' }, { name: './jdk/', type: '5' },
      { name: './jdk/bin/java', data: '#!/bin/sh\n', mode: 0o755 }, { name: 'jdk/release', data: 'JAVA_VERSION="21"\n' },
    ]);
    expect(await names(out)).toEqual(['jdk/', 'jdk/bin/', 'jdk/bin/java', 'jdk/release']);
    expect(await fs.readFile(path.join(out, 'jdk/release'), 'utf8')).toBe('JAVA_VERSION="21"\n');
  });

  it.skipIf(!posix)('keeps only the executable bit and drops setuid, setgid and sticky', async () => {
    const out = await extract([{ name: 'run', data: 'x', mode: 0o4755 }, { name: 'plain', data: 'x', mode: 0o2664 }, { name: 'sticky', data: 'x', mode: 0o1777 }]);
    expect((await fs.stat(path.join(out, 'run'))).mode & 0o7777).toBe(0o755);
    expect((await fs.stat(path.join(out, 'plain'))).mode & 0o7777).toBe(0o644);
    expect((await fs.stat(path.join(out, 'sticky'))).mode & 0o7777).toBe(0o755);
  });

  it('reads files larger than one block and across gzip chunk boundaries', async () => {
    const data = Buffer.alloc(300_000); for (let index = 0; index < data.length; index++) data[index] = (index * 31) & 0xff;
    const out = await extract([{ name: 'big.bin', data }, { name: 'after.txt', data: 'tail' }]);
    expect(Buffer.compare(await fs.readFile(path.join(out, 'big.bin')), data)).toBe(0);
    expect(await fs.readFile(path.join(out, 'after.txt'), 'utf8')).toBe('tail');
  });

  it('honours pax paths, GNU long names and ustar prefixes', async () => {
    const long = `${'deep/'.repeat(30)}file.txt`;
    const out = await extract([
      { name: 'short', paxPath: long, data: 'pax' },
      { name: 'ignored', gnuLongName: 'gnu/long-name.txt', data: 'gnu' },
      { name: 'name.txt', prefix: 'prefix/dir', data: 'ustar' },
    ]);
    expect(await fs.readFile(path.join(out, long), 'utf8')).toBe('pax');
    expect(await fs.readFile(path.join(out, 'gnu/long-name.txt'), 'utf8')).toBe('gnu');
    expect(await fs.readFile(path.join(out, 'prefix/dir/name.txt'), 'utf8')).toBe('ustar');
    await expect(fs.stat(path.join(out, 'short'))).rejects.toThrow();
  });

  it('accepts repeated directory entries', async () => {
    const out = await extract([{ name: 'a/', type: '5' }, { name: 'a/b', data: '1' }, { name: 'a/', type: '5' }]);
    expect(await names(out)).toEqual(['a/', 'a/b']);
  });

  describe('symbolic links', () => {
    // Real Temurin archives contain none, so they are never accepted.
    it.each([
      ['a relative link inside the archive', 'link', 'target'],
      ['an absolute link', 'link', '/etc/passwd'],
      ['an escaping link', 'sub/link', '../../outside'],
      ['a link to the root', 'sub/link', '..'],
    ])('rejects %s', async (_label, name, link) => {
      await expect(extract([{ name: 'sub/', type: '5' }, { name: 'target', data: 'x' }, { name, type: '2', link }])).rejects.toThrow(/symbolic links are not permitted/);
      await expect(fs.stat(path.join(root, 'outside'))).rejects.toThrow();
    });
  });

  describe('hostile paths', () => {
    it.each([
      ['parent traversal', '../outside.txt'], ['nested traversal', 'a/../../outside.txt'], ['absolute path', '/etc/outside.txt'],
      ['backslash traversal', '..\\outside.txt'], ['Windows drive', 'C:/outside.txt'], ['device name', 'CON'], ['alternate data stream', 'file.txt:stream'],
      ['dot segment', 'a/./b.txt'],
    ])('rejects %s', async (_label, name) => {
      await expect(extract([{ name, data: 'x' }])).rejects.toThrow();
      await expect(fs.stat(path.join(root, 'outside.txt'))).rejects.toThrow();
    });

    it('rejects traversal supplied through pax and GNU long-name headers', async () => {
      await expect(extract([{ name: 'ok', paxPath: '../outside.txt', data: 'x' }])).rejects.toThrow(/Unsafe/);
      await expect(extract([{ name: 'ok', gnuLongName: '/abs/outside.txt', data: 'x' }])).rejects.toThrow(/absolute|Unsafe/);
    });

    it.each([
      ['a hard link', '1'], ['a character device', '3'], ['a block device', '4'], ['a FIFO', '6'], ['an unknown type', 'Z'],
    ])('rejects %s', async (_label, type) => {
      await expect(extract([{ name: 'file', type, link: 'target' }])).rejects.toThrow(/unsupported entry type/);
    });

    it('rejects duplicate paths, including case-only variants', async () => {
      await expect(extract([{ name: 'a.txt', data: '1' }, { name: 'a.txt', data: '2' }])).rejects.toThrow(/duplicate/);
      await expect(extract([{ name: 'a.txt', data: '1' }, { name: 'A.TXT', data: '2' }])).rejects.toThrow(/duplicate/);
    });

    it('rejects a path used as both a file and a directory, in either order', async () => {
      await expect(extract([{ name: 'a', data: '1' }, { name: 'a/b', data: '2' }])).rejects.toThrow(/conflicting/);
      await expect(extract([{ name: 'a/b', data: '2' }, { name: 'a', data: '1' }])).rejects.toThrow(/conflicting|duplicate/);
    });

    it('rejects directories that claim data', async () => {
      const bytes = tar([{ name: 'dir', type: '5' }]);
      bytes.write('00000000010', 124, 11, 'latin1');
      let sum = 0; bytes.fill(0x20, 148, 156); for (let index = 0; index < 512; index++) sum += bytes[index];
      bytes.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'latin1');
      await expect(extract(gzipSync(bytes))).rejects.toThrow(/invalid directory entry/);
    });
  });

  describe('integrity and limits', () => {
    it('rejects a corrupt header checksum', async () => {
      await expect(extract([{ name: 'a.txt', data: 'x', badChecksum: true }])).rejects.toThrow(/corrupt entry header/);
    });

    it('rejects an archive with no end marker', async () => {
      await expect(extract(tarGz([{ name: 'a.txt', data: 'x' }], { endMarker: false }))).rejects.toThrow(/end marker/);
    });

    it('rejects an archive truncated inside a file, leaving no temporary files', async () => {
      const data = 'x'.repeat(5000);
      await expect(extract(gzipSync(tar([{ name: 'a.txt', data }]).subarray(0, 512 + 2000)))).rejects.toThrow();
      const out = path.join(root, 'out');
      expect((await names(out)).filter(name => name.endsWith('.tmp') || name === 'a.txt')).toEqual([]);
    });

    it('rejects a truncated gzip stream', async () => {
      const bytes = tarGz([{ name: 'a.txt', data: 'y'.repeat(100_000) }]);
      await expect(extract(bytes.subarray(0, bytes.length - 20))).rejects.toThrow();
    });

    it('rejects a corrupted gzip trailer after every entry has extracted', async () => {
      const bytes = tarGz([{ name: 'a.txt', data: 'checksummed' }]);
      bytes.writeUInt32LE((bytes.readUInt32LE(bytes.length - 8) ^ 0xffffffff) >>> 0, bytes.length - 8);
      await expect(extract(bytes)).rejects.toThrow();
    });

    it('rejects data after the end marker', async () => {
      const bytes = Buffer.concat([tar([{ name: 'a.txt', data: 'x' }]), Buffer.from('smuggled')]);
      await expect(extract(gzipSync(bytes))).rejects.toThrow(/after its end marker/);
    });

    it('enforces size and entry limits before writing', async () => {
      await expect(extract([{ name: 'large.bin', data: 'x'.repeat(200) }], { maxBytes: 100 })).rejects.toThrow(/size limits/);
      await expect(fs.stat(path.join(root, 'out', 'large.bin'))).rejects.toThrow();
      await expect(extract([{ name: 'a', data: '1' }, { name: 'b', data: '2' }, { name: 'c', data: '3' }], { maxEntries: 2 })).rejects.toThrow(/too many/);
    });

    it('rejects a file that is not gzip', async () => {
      await expect(extract(tar([{ name: 'a.txt', data: 'x' }]))).rejects.toThrow();
    });

    it.skipIf(!posix)('refuses an archive path that is a symbolic link', async () => {
      const real = path.join(root, 'real.tar.gz'); await fs.writeFile(real, tarGz([{ name: 'a', data: 'x' }]));
      const link = path.join(root, 'link.tar.gz'); await fs.symlink(real, link);
      await expect(extractTarGz(link, path.join(root, 'out'))).rejects.toThrow(/regular file/);
    });
  });
});
