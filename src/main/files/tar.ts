import { createReadStream, promises as fsp } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { safePath, validateRelative } from './safety';

export interface TarExtractOptions {
  maxBytes?: number;
  maxEntries?: number;
}

const BLOCK = 512;
/** GNU long names and pax records are tiny; refuse anything larger. */
const METADATA_LIMIT = 1024 * 1024;
/** Zero padding after the end marker is normal. Cap it so it cannot hide a bomb. */
const TRAILER_LIMIT = 16 * 1024 * 1024;

/** Pulls exact byte counts from a stream of chunks without buffering the archive. */
class Reader {
  private queue: Buffer[] = [];
  private queued = 0;
  private ended = false;
  private iterator: AsyncIterator<Buffer>;
  constructor(source: AsyncIterable<Buffer>) { this.iterator = source[Symbol.asyncIterator](); }
  private async more(): Promise<boolean> {
    if (this.ended) return false;
    const next = await this.iterator.next();
    if (next.done) { this.ended = true; return false; }
    if (next.value.length) { this.queue.push(next.value); this.queued += next.value.length; }
    return true;
  }
  private take(size: number): Buffer {
    const parts: Buffer[] = [];
    let need = size;
    while (need > 0) {
      const head = this.queue[0];
      if (head.length <= need) { parts.push(head); this.queue.shift(); need -= head.length; }
      else { parts.push(head.subarray(0, need)); this.queue[0] = head.subarray(need); need = 0; }
    }
    this.queued -= size;
    return parts.length === 1 ? parts[0] : Buffer.concat(parts);
  }
  /** Exactly `size` bytes. Undefined only when the stream ended before the first byte. */
  async read(size: number): Promise<Buffer | undefined> {
    while (this.queued < size) if (!await this.more()) break;
    if (this.queued === 0) return undefined;
    if (this.queued < size) throw new Error('The archive ended unexpectedly.');
    return this.take(size);
  }
  /** Whatever is buffered, up to `limit` bytes. Undefined at the end of the stream. */
  async some(limit: number): Promise<Buffer | undefined> {
    while (this.queued === 0) if (!await this.more()) return undefined;
    return this.take(Math.min(limit, this.queue[0].length));
  }
}

function text(block: Buffer, start: number, length: number): string {
  const field = block.subarray(start, start + length);
  const end = field.indexOf(0);
  return field.subarray(0, end < 0 ? length : end).toString('utf8');
}
function octal(block: Buffer, start: number, length: number): number {
  if (block[start] & 0x80) throw new Error('Base-256 tar numbers are not supported.');
  const value = text(block, start, length).trim();
  if (!/^[0-7]*$/.test(value)) throw new Error('The archive has an invalid numeric header field.');
  return value ? Number.parseInt(value, 8) : 0;
}

interface Header { name: string; type: string; size: number; mode: number; }
function parseHeader(block: Buffer): Header {
  let sum = 0;
  for (let index = 0; index < BLOCK; index++) sum += index >= 148 && index < 156 ? 0x20 : block[index];
  if (octal(block, 148, 8) !== sum) throw new Error('The archive has a corrupt entry header.');
  let name = text(block, 0, 100);
  // POSIX archives split long names into a prefix. GNU archives reuse those bytes.
  if (text(block, 257, 6) === 'ustar') { const prefix = text(block, 345, 155); if (prefix) name = `${prefix}/${name}`; }
  const type = String.fromCharCode(block[156]);
  return { name, type, size: octal(block, 124, 12), mode: octal(block, 100, 8) };
}

function parsePax(data: Buffer): Record<string, string> {
  const records: Record<string, string> = {};
  let offset = 0;
  while (offset < data.length) {
    const space = data.indexOf(0x20, offset);
    const length = space < 0 ? NaN : Number(data.subarray(offset, space).toString('ascii'));
    if (!Number.isInteger(length) || length < 4 || offset + length > data.length || data[offset + length - 1] !== 0x0a) throw new Error('The archive has an invalid extended header.');
    const record = data.subarray(space + 1, offset + length - 1).toString('utf8');
    const equals = record.indexOf('=');
    if (equals < 1) throw new Error('The archive has an invalid extended header.');
    records[record.slice(0, equals)] = record.slice(equals + 1);
    offset += length;
  }
  return records;
}

/** Normalize an entry path to a portable relative path, or '' for the archive root. */
function entryPath(raw: string): string {
  let name = raw;
  while (name.startsWith('./')) name = name.slice(2);
  name = name.replace(/\/+$/, '');
  if (!name || name === '.') return '';
  return validateRelative(name).join('/');
}

async function readMetadata(reader: Reader, size: number): Promise<Buffer> {
  if (size > METADATA_LIMIT) throw new Error('The archive has an oversized metadata header.');
  const data = size ? await reader.read(size) : Buffer.alloc(0);
  if (!data && size) throw new Error('The archive ended unexpectedly.');
  await skipPadding(reader, size);
  return data ?? Buffer.alloc(0);
}
async function skipPadding(reader: Reader, size: number): Promise<void> {
  const padding = (BLOCK - size % BLOCK) % BLOCK;
  if (padding && !await reader.read(padding)) throw new Error('The archive ended unexpectedly.');
}

/**
 * Extract a gzip-compressed tar archive into `destination`.
 * Only regular files and directories are accepted: symbolic links, hard links
 * and device nodes are rejected. Integrity relies on the caller verifying the
 * archive's checksum; this function adds header checksums and gzip's own CRC.
 */
export async function extractTarGz(archive: string, destination: string, options: TarExtractOptions = {}): Promise<void> {
  const info = await fsp.lstat(archive);
  if (!info.isFile()) throw new Error('The archive must be a regular file.');
  await fsp.mkdir(destination, { recursive: true });
  await safePath(destination, '');
  await pipeline(createReadStream(archive), createGunzip(), async (source: AsyncIterable<Buffer>) => {
    await extractEntries(new Reader(source), destination, options);
  });
}

async function extractEntries(reader: Reader, destination: string, options: TarExtractOptions): Promise<void> {
  const maxBytes = options.maxBytes ?? 2 * 1024 ** 3;
  const maxEntries = options.maxEntries ?? 100_000;
  const kinds = new Map<string, 'file' | 'dir'>();
  let count = 0, declared = 0;
  let longName: string | undefined, pax: Record<string, string> = {};

  for (;;) {
    const block = await reader.read(BLOCK);
    if (!block) throw new Error('The archive ended without an end marker.');
    if (block.every(byte => byte === 0)) break;
    const header = parseHeader(block);

    if (header.type === 'L') { longName = text(await readMetadata(reader, header.size), 0, header.size); continue; }
    // GNU long link targets only matter for links, which are rejected below.
    if (header.type === 'K') { await readMetadata(reader, header.size); continue; }
    if (header.type === 'x') { pax = parsePax(await readMetadata(reader, header.size)); continue; }
    if (header.type === 'g') { parsePax(await readMetadata(reader, header.size)); continue; }

    const rawName = pax.path ?? longName ?? header.name;
    let size = header.size;
    if (pax.size !== undefined) { size = Number(pax.size); if (!Number.isSafeInteger(size) || size < 0) throw new Error('The archive has an invalid extended size.'); }
    pax = {}; longName = undefined;

    if (++count > maxEntries) throw new Error('Archive contains too many files.');
    let kind: 'file' | 'dir';
    if (header.type === '5' || ((header.type === '0' || header.type === '\0') && rawName.endsWith('/'))) kind = 'dir';
    else if (header.type === '0' || header.type === '\0' || header.type === '7') kind = 'file';
    else throw new Error(header.type === '2' ? 'Archive symbolic links are not permitted.' : 'The archive contains an unsupported entry type.');
    if (kind === 'dir' && size !== 0) throw new Error('The archive has an invalid directory entry.');
    declared += size;
    if (declared > maxBytes) throw new Error('Archive exceeds extraction size limits.');

    const relative = entryPath(rawName);
    if (!relative) { if (kind !== 'dir') throw new Error('The archive has an invalid root entry.'); continue; }

    // Compare case-insensitively: APFS and NTFS fold case by default.
    const key = relative.toLowerCase();
    const existing = kinds.get(key);
    if (existing && !(existing === 'dir' && kind === 'dir')) throw new Error('Archive contains conflicting duplicate paths.');
    for (let end = key.lastIndexOf('/'); end > 0; end = key.lastIndexOf('/', end - 1)) {
      const parent = key.slice(0, end), known = kinds.get(parent);
      if (known && known !== 'dir') throw new Error('Archive contains conflicting file and directory paths.');
      kinds.set(parent, 'dir');
    }
    kinds.set(key, kind);

    if (kind === 'dir') { await fsp.mkdir(await safePath(destination, relative), { recursive: true }); continue; }

    // Keep only the executable bit; setuid, setgid and sticky never survive.
    const mode = header.mode & 0o111 ? 0o755 : 0o644;
    const target = await safePath(destination, relative);
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await safePath(destination, relative);
    const temporary = `${target}.ember-${randomUUID()}.tmp`;
    const handle = await fsp.open(temporary, 'wx', mode);
    try {
      let remaining = size;
      while (remaining > 0) {
        const chunk = await reader.some(remaining);
        if (!chunk) throw new Error('The archive ended unexpectedly.');
        remaining -= chunk.length;
        for (let written = 0; written < chunk.length;) written += (await handle.write(chunk, written, chunk.length - written)).bytesWritten;
      }
      await handle.close();
      await skipPadding(reader, size);
      await fsp.chmod(temporary, mode);
      await fsp.rename(temporary, target);
    } finally {
      await handle.close().catch(() => {});
      await fsp.rm(temporary, { force: true }).catch(() => {});
    }
  }

  // Nothing but zero padding may follow the end marker. Reading to the end also
  // lets gzip verify its own length and CRC trailer.
  let drained = 0;
  for (let chunk = await reader.some(1024 * 1024); chunk; chunk = await reader.some(1024 * 1024)) {
    drained += chunk.length;
    if (drained > TRAILER_LIMIT || chunk.some(byte => byte !== 0)) throw new Error('The archive has data after its end marker.');
  }
}
