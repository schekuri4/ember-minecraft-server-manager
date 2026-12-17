import { execFile } from "node:child_process";
import { constants, promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const run = promisify(execFile);

/** sun_path holds 104 bytes on macOS, including its terminator. Stay well inside it. */
export const SOCKET_PATH_LIMIT = 100;
const PREFIX = "ember-pl-";
const SUFFIX = 6; // characters mkdtemp appends

export interface UnixEndpoint {
  /** Where playitd creates its IPC socket. */
  socket: string;
  /** A FIFO that delivers the one-use token once, without writing it to a file. */
  secret: string;
  /** Release the FIFO and remove the private directory. Safe to call repeatedly. */
  close(): Promise<void>;
}

/**
 * Private directory, IPC socket path and token FIFO for one playitd process.
 * The directory is mode 0700 and short enough for a Unix socket path. The token
 * only ever passes through the kernel's pipe buffer, like the Windows named pipe.
 */
export async function createUnixEndpoint(
  token: string,
  signal: AbortSignal,
  roots: string[] = [os.tmpdir(), "/tmp"],
): Promise<UnixEndpoint> {
  signal.throwIfAborted();
  const base = roots.find((root) => path.join(root, PREFIX).length + SUFFIX + "/d".length <= SOCKET_PATH_LIMIT);
  if (!base) throw new Error("No temporary folder is short enough for the playit.gg agent socket.");
  const directory = await fs.mkdtemp(path.join(base, PREFIX));
  const secret = path.join(directory, "s");
  let closing: Promise<void> | undefined;
  try {
    await fs.chmod(directory, 0o700);
    // Absolute path: never resolve helper programs through PATH.
    await run("/usr/bin/mkfifo", ["-m", "600", secret], { timeout: 5000 });
  } catch (error) {
    await fs.rm(directory, { recursive: true, force: true });
    throw error;
  }

  // Opening a FIFO for writing blocks until the daemon opens it for reading, so
  // this must never be awaited inline. It is released on close() in every case.
  const delivered = (async () => {
    const handle = await fs.open(secret, "w");
    try {
      await handle.writeFile(token);
    } finally {
      await handle.close();
    }
  })().then(
    () => true,
    () => true, // EPIPE after a release, or the directory vanished: nothing left to deliver
  );

  const release = async () => {
    // A non-blocking read open completes the pending writer's open() immediately.
    const reader = await fs.open(secret, constants.O_RDONLY | constants.O_NONBLOCK).catch(() => undefined);
    await reader?.close();
  };
  const close = () =>
    (closing ??= (async () => {
      // The writer's open() may not have started yet, so keep releasing until it ends.
      for (let attempt = 0; attempt < 40; attempt++) {
        await release();
        if (await Promise.race([delivered, delay(50).then(() => false)])) break;
      }
      await fs.rm(directory, { recursive: true, force: true });
    })());
  signal.addEventListener("abort", () => void close(), { once: true });
  return { socket: path.join(directory, "d"), secret, close };
}
