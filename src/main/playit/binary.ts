import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import { renameWithRetry } from "../atomic-rename";
import { safePath } from "../files/safety";
import { extractTarGz } from "../files/tar";
import { USER_AGENT } from "../user-agent";
import { playitPlatform, type PlayitPlatform, type PlayitTarget } from "./platform";

interface Pin {
  bytes: number;
  digest: string;
}
export interface PlayitSource {
  /** Name of the installed daemon inside the `playit` folder. */
  fileName: string;
  /** The single official release asset that is downloaded. */
  download: Pin & { url: string };
  /** Set when the download is a tar.gz: the daemon inside it, pinned separately. */
  member?: Pin & { path: string };
}

// Upgrade these pins and the IPC protocol together. Never resolve "latest" at runtime.
const release = "https://github.com/playit-cloud/playit-agent/releases/download/v2.1.0/";
const sources: Record<PlayitPlatform, PlayitSource> = {
  windows: {
    fileName: "playitd-2.1.0.exe",
    download: {
      url: release + "playitd-windows-x86_64-signed.exe",
      bytes: 7_868_512,
      digest: "0d41b44091894fa9f4648264bf6a5dd3e11d17ba2ebcb9ebf7f5f5e0d7613fd6",
    },
  },
  // A universal (Intel and Apple Silicon) binary. It is ad-hoc signed, so its
  // trust comes from these pins, not from an Apple Developer ID.
  macos: {
    fileName: "playitd-2.1.0",
    download: {
      url: release + "playit-macos-universal.tar.gz",
      bytes: 11_298_679,
      digest: "f330bdb615b19b247f6149187eb03b2d4622ce60e6c1b0af6e87feb84366dc56",
    },
    member: {
      path: "playit-macos-universal/playitd",
      bytes: 16_111_408,
      digest: "c1eedc9b22d60f96174b43d7c9bab863473a9a70010ca2e17960f47083498903",
    },
  },
};

export function playitSource(target?: PlayitTarget): PlayitSource {
  const platform = playitPlatform(target);
  if (!platform) throw new Error("The playit.gg integration requires Windows x64 or macOS.");
  return sources[platform];
}

function valid(data: Buffer, pin: Pin) {
  return data.length === pin.bytes && createHash("sha256").update(data).digest("hex") === pin.digest;
}

async function verified(file: string, pin: Pin, signal: AbortSignal) {
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.nlink !== 1)
      throw new Error("The playit.gg agent must be a regular, unlinked file.");
    return stat.size === pin.bytes && valid(await fs.readFile(file, { signal }), pin);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

async function download(source: PlayitSource["download"], signal: AbortSignal) {
  const { bytes } = source;
  let url = new URL(source.url);
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(120_000)]);
  for (let i = 0; i < 3; i++) {
    const response = await fetch(url, {
      redirect: "manual",
      signal: deadline,
      headers: { "User-Agent": USER_AGENT },
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = new URL(location, url);
      if (url.origin !== "https://release-assets.githubusercontent.com" || url.username || url.password)
        throw new Error("The playit.gg download redirected outside GitHub Releases.");
      continue;
    }
    if (response.status !== 200 || !response.body) {
      await response.body?.cancel();
      throw new Error("Could not download the playit.gg agent from GitHub Releases.");
    }
    const data = Buffer.alloc(bytes);
    let offset = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.byteLength > bytes - offset) {
        await reader.cancel();
        throw new Error("The playit.gg agent exceeds the expected size.");
      }
      data.set(value, offset);
      offset += value.byteLength;
    }
    if (offset !== bytes || !valid(data, source)) throw new Error("The playit.gg agent failed verification.");
    return data;
  }
  throw new Error("Too many redirects downloading the playit.gg agent.");
}

/**
 * Pull the pinned daemon out of its verified tar.gz. The archive was already
 * checked against its digest; the extracted bytes are checked again against
 * the daemon's own pin, so neither step trusts the other.
 */
async function extractMember(root: string, archive: Buffer, member: NonNullable<PlayitSource["member"]>) {
  const id = randomUUID();
  const archivePath = await safePath(root, `playit/${id}.tgz`);
  const stage = await safePath(root, `playit/${id}.stage`);
  try {
    await fs.writeFile(archivePath, archive, { flag: "wx" });
    await extractTarGz(archivePath, stage, { maxBytes: 64 * 1024 * 1024, maxEntries: 16 });
    const extracted = await fs.readFile(await safePath(stage, member.path));
    if (!valid(extracted, member)) throw new Error("The playit.gg agent failed verification.");
    return extracted;
  } finally {
    await fs.rm(archivePath, { force: true });
    await fs.rm(stage, { recursive: true, force: true });
  }
}

export async function ensurePlayitBinary(root: string, signal: AbortSignal, source: PlayitSource = playitSource()) {
  signal.throwIfAborted();
  const installed = source.member ?? source.download;
  const dir = await safePath(root, "playit");
  await fs.mkdir(dir, { recursive: true });
  const binary = await safePath(root, "playit/" + source.fileName);
  if (await verified(binary, installed, signal)) return binary;
  const downloaded = await download(source.download, signal);
  signal.throwIfAborted();
  const data = source.member ? await extractMember(root, downloaded, source.member) : downloaded;
  signal.throwIfAborted();
  const temporary = "playit/" + randomUUID() + ".tmp";
  const temp = await safePath(root, temporary);
  // Only the owner may write the executable. Windows ignores the mode bits.
  const handle = await fs.open(temp, "wx", 0o755);
  try {
    try {
      await handle.writeFile(data, { signal });
    } finally {
      await handle.close();
    }
    await safePath(root, temporary);
    await safePath(dir, source.fileName);
    signal.throwIfAborted();
    await renameWithRetry(temp, binary);
  } catch (error) {
    await fs.rm(await safePath(root, temporary), { force: true });
    throw error;
  }
  if (!(await verified(await safePath(root, "playit/" + source.fileName), installed, signal)))
    throw new Error("The saved playit.gg agent failed verification.");
  return binary;
}
