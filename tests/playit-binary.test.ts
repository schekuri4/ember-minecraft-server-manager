import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { ensurePlayitBinary, playitSource, type PlayitSource } from "../src/main/playit/binary";
import { playitPlatform } from "../src/main/playit/platform";
import { tarGz, type TarEntry } from "./helpers/tar";

const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const posix = process.platform !== "win32";
const daemon = Buffer.from("#!/bin/sh\necho playitd\n");
const member = "playit-macos-universal/playitd";
const url = "https://github.com/playit-cloud/playit-agent/releases/download/test/playit.tar.gz";
const goodEntries: TarEntry[] = [{ name: "playit-macos-universal/", type: "5" }, { name: member, data: daemon, mode: 0o755 }];

/** A source whose pins match a locally built archive, so hostile archives can carry valid digests. */
function sourceFor(archive: Buffer, pin: Partial<{ path: string; bytes: number; digest: string }> = {}): PlayitSource {
  return {
    fileName: "playitd-test",
    download: { url, bytes: archive.length, digest: sha(archive) },
    member: { path: member, bytes: daemon.length, digest: sha(daemon), ...pin },
  };
}
let root: string;
const signal = () => new AbortController().signal;
const serve = (body: Buffer | string = Buffer.alloc(0), status = 200) => vi.fn(async () => new Response(typeof body === "string" ? body : new Uint8Array(body), { status }));
beforeEach(async () => { root = path.resolve(".local", `playit-binary-${randomUUID()}`); await fs.mkdir(root, { recursive: true }); });
afterEach(async () => { vi.unstubAllGlobals(); await fs.rm(root, { recursive: true, force: true }); });
const leftovers = async () => (await fs.readdir(path.join(root, "playit"))).filter((name) => name !== "playitd-test");

describe("playit.gg platform support", () => {
  it("maps supported systems to the platform the agent reports", () => {
    expect(playitPlatform({ platform: "win32", arch: "x64" })).toBe("windows");
    expect(playitPlatform({ platform: "darwin", arch: "arm64" })).toBe("macos");
    expect(playitPlatform({ platform: "darwin", arch: "x64" })).toBe("macos");
  });
  it("has no verified agent for other systems", () => {
    for (const target of [{ platform: "win32", arch: "arm64" }, { platform: "win32", arch: "ia32" }, { platform: "linux", arch: "x64" }, { platform: "darwin", arch: "ia32" }] as const) {
      expect(playitPlatform(target)).toBeUndefined();
      expect(() => playitSource(target)).toThrow(/Windows x64 or macOS/);
    }
  });
  it("pins one official GitHub release asset per platform, with the daemon inside the macOS archive pinned too", () => {
    const windows = playitSource({ platform: "win32", arch: "x64" }), mac = playitSource({ platform: "darwin", arch: "arm64" });
    expect(windows.member).toBeUndefined();
    expect(windows.fileName).toMatch(/\.exe$/);
    expect(mac.member?.path).toBe("playit-macos-universal/playitd");
    expect(playitSource({ platform: "darwin", arch: "x64" })).toBe(mac);
    for (const pin of [windows.download, mac.download, mac.member!]) {
      expect(pin.digest).toMatch(/^[a-f0-9]{64}$/);
      expect(pin.bytes).toBeGreaterThan(1_000_000);
    }
    for (const source of [windows, mac]) expect(source.download.url).toMatch(/^https:\/\/github\.com\/playit-cloud\/playit-agent\/releases\/download\/v2\.1\.0\/[\w.-]+$/);
  });
});

describe("verified playit.gg agent from a tar.gz release", () => {
  it("downloads, verifies, extracts and installs only the pinned daemon", async () => {
    const archive = tarGz(goodEntries), fetch = serve(archive);
    vi.stubGlobal("fetch", fetch);
    const installed = await ensurePlayitBinary(root, signal(), sourceFor(archive));
    expect(installed).toBe(path.join(root, "playit", "playitd-test"));
    expect(await fs.readFile(installed)).toEqual(daemon);
    if (posix) expect((await fs.stat(installed)).mode & 0o777).toBe(0o755);
    expect(fetch).toHaveBeenCalledOnce();
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toBe(url);
    expect(await leftovers()).toEqual([]);
  });

  it("reuses a verified installation without downloading again", async () => {
    const archive = tarGz(goodEntries), fetch = serve(archive);
    vi.stubGlobal("fetch", fetch);
    const source = sourceFor(archive);
    await ensurePlayitBinary(root, signal(), source);
    await ensurePlayitBinary(root, signal(), source);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("replaces a tampered installation of the same size", async () => {
    const archive = tarGz(goodEntries), fetch = serve(archive);
    vi.stubGlobal("fetch", fetch);
    await fs.mkdir(path.join(root, "playit"));
    await fs.writeFile(path.join(root, "playit", "playitd-test"), Buffer.alloc(daemon.length, 0x41));
    const installed = await ensurePlayitBinary(root, signal(), sourceFor(archive));
    expect(await fs.readFile(installed)).toEqual(daemon);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.skipIf(!posix)("refuses a hard-linked executable and never downloads", async () => {
    const archive = tarGz(goodEntries), fetch = serve(archive);
    vi.stubGlobal("fetch", fetch);
    await fs.mkdir(path.join(root, "playit"));
    const outside = path.join(root, "outside");
    await fs.writeFile(outside, "keep");
    await fs.link(outside, path.join(root, "playit", "playitd-test"));
    await expect(ensurePlayitBinary(root, signal(), sourceFor(archive))).rejects.toThrow(/unlinked/);
    expect(await fs.readFile(outside, "utf8")).toBe("keep");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects an archive whose digest differs, even at the same size", async () => {
    const archive = tarGz(goodEntries), source = sourceFor(archive), forged = Buffer.from(archive);
    forged[forged.length - 12] ^= 0xff;
    vi.stubGlobal("fetch", serve(forged));
    await expect(ensurePlayitBinary(root, signal(), source)).rejects.toThrow(/verification/);
    expect(await fs.readdir(path.join(root, "playit"))).toEqual([]);
  });

  it("rejects oversized and truncated downloads", async () => {
    const archive = tarGz(goodEntries), source = sourceFor(archive);
    vi.stubGlobal("fetch", serve(Buffer.concat([archive, Buffer.from("x")])));
    await expect(ensurePlayitBinary(root, signal(), source)).rejects.toThrow(/expected size/);
    vi.stubGlobal("fetch", serve(archive.subarray(0, archive.length - 5)));
    await expect(ensurePlayitBinary(root, signal(), source)).rejects.toThrow(/verification/);
    expect(await fs.readdir(path.join(root, "playit"))).toEqual([]);
  });

  it("rejects an archive whose daemon does not match its own pin", async () => {
    const archive = tarGz(goodEntries);
    vi.stubGlobal("fetch", serve(archive));
    await expect(ensurePlayitBinary(root, signal(), sourceFor(archive, { digest: sha(Buffer.from("something else")) }))).rejects.toThrow(/verification/);
    expect(await fs.readdir(path.join(root, "playit"))).toEqual([]);
  });

  it("rejects an archive that lacks the daemon", async () => {
    const archive = tarGz([{ name: "playit-macos-universal/other", data: "x" }]);
    vi.stubGlobal("fetch", serve(archive));
    await expect(ensurePlayitBinary(root, signal(), sourceFor(archive))).rejects.toThrow();
    expect(await fs.readdir(path.join(root, "playit"))).toEqual([]);
  });

  it.each([
    ["path traversal", [{ name: "../escape", data: "x" }, ...goodEntries], /Unsafe/],
    ["a symbolic link", [...goodEntries, { name: "playit-macos-universal/link", type: "2", link: member }], /symbolic links/],
    ["a hard link", [...goodEntries, { name: "playit-macos-universal/hard", type: "1", link: member }], /unsupported entry type/],
  ] as [string, TarEntry[], RegExp][])("rejects a correctly pinned archive that contains %s", async (_label, entries, message) => {
    const archive = tarGz(entries);
    vi.stubGlobal("fetch", serve(archive));
    await expect(ensurePlayitBinary(root, signal(), sourceFor(archive))).rejects.toThrow(message);
    expect(await fs.readdir(path.join(root, "playit"))).toEqual([]);
    await expect(fs.stat(path.join(root, "escape"))).rejects.toThrow();
  });

  it("refuses redirects away from GitHub release assets", async () => {
    const archive = tarGz(goodEntries), fetch = vi.fn(async () => Response.redirect("https://example.invalid/agent", 302));
    vi.stubGlobal("fetch", fetch);
    await expect(ensurePlayitBinary(root, signal(), sourceFor(archive))).rejects.toThrow(/outside GitHub Releases/);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("reports a failed download", async () => {
    const archive = tarGz(goodEntries);
    vi.stubGlobal("fetch", serve("unavailable", 503));
    await expect(ensurePlayitBinary(root, signal(), sourceFor(archive))).rejects.toThrow(/Could not download/);
  });

  it("stops when aborted before downloading", async () => {
    const archive = tarGz(goodEntries), fetch = serve(archive), abort = new AbortController();
    vi.stubGlobal("fetch", fetch);
    abort.abort();
    await expect(ensurePlayitBinary(root, abort.signal, sourceFor(archive))).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
});
