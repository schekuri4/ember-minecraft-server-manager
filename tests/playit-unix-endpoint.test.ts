import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { SOCKET_PATH_LIMIT, createUnixEndpoint } from "../src/main/playit/unix-endpoint";

const token = () => randomBytes(32).toString("hex");
let tmp: string;
beforeEach(async () => { tmp = await fs.mkdtemp(path.join(os.tmpdir(), "ep-ut-")); });
afterEach(async () => { await fs.rm(tmp, { recursive: true, force: true }); });

describe.skipIf(process.platform === "win32")("playit.gg Unix endpoint", () => {
  it("creates a private folder with a short socket path and a token FIFO", async () => {
    const endpoint = await createUnixEndpoint(token(), new AbortController().signal, [tmp]);
    try {
      const directory = path.dirname(endpoint.secret);
      expect(path.dirname(endpoint.socket)).toBe(directory);
      expect(path.dirname(directory)).toBe(tmp);
      expect(endpoint.socket.length).toBeLessThanOrEqual(SOCKET_PATH_LIMIT);
      expect((await fs.stat(directory)).mode & 0o777).toBe(0o700);
      const info = await fs.stat(endpoint.secret);
      expect(info.isFIFO()).toBe(true);
      expect(info.mode & 0o777).toBe(0o600);
      // The FIFO is the only thing in the folder: the token is never stored in a file.
      expect(await fs.readdir(directory)).toEqual(["s"]);
    } finally { await endpoint.close(); }
  });

  it("delivers the token once to whoever opens the FIFO, then removes everything", async () => {
    const secret = token();
    const endpoint = await createUnixEndpoint(secret, new AbortController().signal, [tmp]);
    expect(await fs.readFile(endpoint.secret, "utf8")).toBe(secret);
    await endpoint.close();
    expect(await fs.readdir(tmp)).toEqual([]);
  });

  it("can be closed repeatedly", async () => {
    const endpoint = await createUnixEndpoint(token(), new AbortController().signal, [tmp]);
    await Promise.all([endpoint.close(), endpoint.close()]);
    await endpoint.close();
    expect(await fs.readdir(tmp)).toEqual([]);
  });

  it("does not hang when nothing ever reads the FIFO", async () => {
    const endpoint = await createUnixEndpoint(token(), new AbortController().signal, [tmp]);
    const started = Date.now();
    await endpoint.close();
    expect(Date.now() - started).toBeLessThan(3000);
    expect(await fs.readdir(tmp)).toEqual([]);
  });

  it("does not hang when closed immediately, before the writer has started", async () => {
    for (let index = 0; index < 20; index++) {
      const endpoint = await createUnixEndpoint(token(), new AbortController().signal, [tmp]);
      await endpoint.close();
    }
    expect(await fs.readdir(tmp)).toEqual([]);
  });

  it("cleans up when its signal aborts", async () => {
    const abort = new AbortController();
    await createUnixEndpoint(token(), abort.signal, [tmp]);
    abort.abort();
    await expect.poll(() => fs.readdir(tmp), { timeout: 3000 }).toEqual([]);
  });

  it("creates nothing when already aborted", async () => {
    const abort = new AbortController();
    abort.abort();
    await expect(createUnixEndpoint(token(), abort.signal, [tmp])).rejects.toThrow();
    expect(await fs.readdir(tmp)).toEqual([]);
  });

  it("gives every process its own folder", async () => {
    const [one, two] = await Promise.all([1, 2].map(() => createUnixEndpoint(token(), new AbortController().signal, [tmp])));
    try { expect(path.dirname(one.socket)).not.toBe(path.dirname(two.socket)); }
    finally { await Promise.all([one.close(), two.close()]); }
  });

  it("falls back to a shorter temporary folder, and refuses when none is short enough", async () => {
    const long = path.join(tmp, "x".repeat(90));
    await fs.mkdir(long);
    const endpoint = await createUnixEndpoint(token(), new AbortController().signal, [long, tmp]);
    expect(path.dirname(path.dirname(endpoint.socket))).toBe(tmp);
    await endpoint.close();
    await expect(createUnixEndpoint(token(), new AbortController().signal, [long])).rejects.toThrow(/short enough/);
    expect(await fs.readdir(long)).toEqual([]);
  });

  it("works with this machine's real temporary folder", async () => {
    const endpoint = await createUnixEndpoint(token(), new AbortController().signal);
    try { expect(endpoint.socket.length).toBeLessThanOrEqual(SOCKET_PATH_LIMIT); }
    finally { await endpoint.close(); }
  });
});
