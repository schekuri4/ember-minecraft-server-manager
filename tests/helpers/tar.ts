import { gzipSync } from 'node:zlib';

export interface TarEntry {
  name: string;
  /** '0' file, '5' directory, '2' symlink, '1' hard link, or any raw typeflag. */
  type?: string;
  data?: string | Buffer;
  link?: string;
  mode?: number;
  /** Emit this as a POSIX pax 'x' record that overrides the header name. */
  paxPath?: string;
  /** Emit this as a GNU 'L' long-name record that overrides the header name. */
  gnuLongName?: string;
  /** Put this in the ustar prefix field instead of the name. */
  prefix?: string;
  /** Corrupt the header checksum. */
  badChecksum?: boolean;
}

function field(block: Buffer, value: string, start: number, length: number) {
  block.write(value, start, Math.min(length, Buffer.byteLength(value)), 'utf8');
}
function header(name: string, type: string, size: number, mode: number, link = '', prefix = '', ustar = true): Buffer {
  const block = Buffer.alloc(512);
  field(block, name, 0, 100);
  field(block, mode.toString(8).padStart(7, '0'), 100, 7);
  field(block, '0000000', 108, 7);
  field(block, '0000000', 116, 7);
  field(block, size.toString(8).padStart(11, '0'), 124, 11);
  field(block, '00000000000', 136, 11);
  block.fill(0x20, 148, 156);
  block.write(type, 156, 1, 'latin1');
  field(block, link, 157, 100);
  if (ustar) { field(block, 'ustar', 257, 5); field(block, '00', 263, 2); field(block, prefix, 345, 155); }
  let sum = 0;
  for (const byte of block) sum += byte;
  field(block, `${sum.toString(8).padStart(6, '0')}\0 `, 148, 8);
  return block;
}
function body(data: Buffer): Buffer[] {
  if (!data.length) return [];
  return [data, Buffer.alloc((512 - data.length % 512) % 512)];
}
function paxRecord(key: string, value: string): Buffer {
  const rest = Buffer.from(` ${key}=${value}\n`);
  let length = rest.length + 1;
  while (String(length).length + rest.length !== length) length = String(length).length + rest.length;
  return Buffer.concat([Buffer.from(String(length)), rest]);
}

/** Uncompressed tar bytes, ending with the standard two zero blocks. */
export function tar(entries: TarEntry[], options: { endMarker?: boolean } = {}): Buffer {
  const parts: Buffer[] = [];
  for (const entry of entries) {
    const data = Buffer.from(entry.data ?? '');
    const type = entry.type ?? '0';
    if (entry.paxPath !== undefined) {
      const pax = paxRecord('path', entry.paxPath);
      parts.push(header('PaxHeader', 'x', pax.length, 0o644), ...body(pax));
    }
    if (entry.gnuLongName !== undefined) {
      const name = Buffer.from(`${entry.gnuLongName}\0`);
      parts.push(header('././@LongLink', 'L', name.length, 0o644, '', '', false), ...body(name));
    }
    const block = header(entry.name, type, type === '0' ? data.length : 0, entry.mode ?? (type === '5' ? 0o755 : 0o644), entry.link, entry.prefix);
    if (entry.badChecksum) block.write('7777777', 148, 7, 'latin1');
    parts.push(block, ...(type === '0' ? body(data) : []));
  }
  if (options.endMarker !== false) parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}

export function tarGz(entries: TarEntry[], options: { endMarker?: boolean } = {}): Buffer {
  return gzipSync(tar(entries, options));
}
