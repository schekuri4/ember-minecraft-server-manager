/**
 * Opt-in live check of the macOS playit.gg agent. Run in two phases:
 *
 *   node --import tsx tests/live-playit-macos.ts install
 *   sandbox-exec -f tests/helpers/no-internet.sb node --import tsx tests/live-playit-macos.ts run
 *
 * "install" downloads the pinned official release and verifies it. "run" starts
 * the real agent through Ember's launcher against Ember's real local gateway.
 * playit.gg itself is a local fixture and the sandbox blocks all other
 * networking, so no account is used and nothing leaves this machine. Reaching
 * the "running" phase needs a real playit.gg tunnel server, so this proves the
 * launch, token handoff, authentication and shutdown, not tunnel traffic.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { playitSource } from '../src/main/playit/binary';
import { PlayitApi } from '../src/main/playit/api';
import { PlayitDaemon } from '../src/main/playit/daemon';
import { AgentGateway, GameRelay } from '../src/main/playit/relay';

const run = promisify(execFile);
const root = path.resolve('.local/playit-live');
const phase = process.argv[2];
const ok = (data: unknown) => Response.json({ status: 'success', data });

/** The agent's own view of itself over its IPC socket. */
async function ipcStatus(socketPath: string): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ path: socketPath });
    let buffer = '', step = 0;
    const timer = setTimeout(() => { socket.destroy(); reject(new Error('IPC timeout')); }, 3000);
    socket.setEncoding('utf8').on('error', reject).on('data', (chunk: string) => {
      buffer += chunk;
      let end: number;
      while ((end = buffer.indexOf('\n')) !== -1) {
        const line = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
        if (step++ === 0) socket.write(JSON.stringify({ ipc_version: 3, request_id: 1, request: { type: 'get_status' } }) + '\n');
        else { clearTimeout(timer); socket.destroy(); resolve(line.data.response.data); }
      }
    });
  });
}
/** Ember's private endpoint folders, which exist only while an agent is running. */
const endpointFolders = async () => (await fs.readdir(os.tmpdir())).filter(name => name.startsWith('ember-pl-')).map(name => path.join(os.tmpdir(), name));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

async function install() {
  const source = playitSource();
  const daemon = new PlayitDaemon(root);
  const started = Date.now();
  await daemon.install();
  const file = path.join(root, 'playit', source.fileName);
  const info = await fs.stat(file);
  assert.equal(info.size, (source.member ?? source.download).bytes);
  assert.notEqual(info.mode & 0o111, 0, 'installed agent must be executable');
  // Upstream ships a universal binary whose arm64 slice is ad-hoc signed by the linker and whose
  // x86_64 slice is unsigned, so the whole file never verifies. Apple Silicon only enforces a
  // signature on native arm64 code, which is the slice that matters there.
  const slice = process.arch === 'arm64' ? 'arm64' : 'x86_64';
  const signature = await run('/usr/bin/codesign', ['--verify', '--strict', '--architecture', slice, file]).then(() => 'valid', error => `unsigned: ${(error as Error).message.split('\n').pop()}`);
  if (process.arch === 'arm64') assert.equal(signature, 'valid', 'the arm64 slice must carry a valid signature');
  const architectures = (await run('/usr/bin/lipo', ['-archs', file])).stdout.trim();
  assert.deepEqual((await fs.readdir(path.join(root, 'playit'))).sort(), [source.fileName]);
  console.log(JSON.stringify({ phase, outcome: 'passed', file, bytes: info.size, signatureForThisMac: `${slice}: ${signature}`, architectures, seconds: (Date.now() - started) / 1000 }, null, 2));
}

async function launch() {
  const source = playitSource();
  const executable = path.join(root, 'playit', source.fileName);
  await fs.access(executable);
  const calls: string[] = [];
  const agent = randomUUID();
  const tunnel = { id: randomUUID(), name: 'live', port_type: 'tcp', port_count: 1, tunnel_type: 'minecraft-java', internal_id: 137, display_address: 'live.example.test', disabled_reason: null };
  const api = new PlayitApi(async (input, init) => {
    const url = new URL(new Request(input, init).url);
    calls.push(url.pathname);
    if (url.pathname.endsWith('/agents/routing/get')) return ok({ agent_id: agent, targets4: ['192.0.2.10'], targets6: [], disable_ip6: true });
    return new Response('{}', { status: 404 });
  });
  const abort = new AbortController();
  const relay = new GameRelay();
  await relay.open(abort.signal);
  const gateway = new AgentGateway({
    api, key: randomBytes(32).toString('hex'), agentId: agent,
    permissions: { is_self_managed: true, has_premium: false, account_status: 'verified' },
    selected: () => [{ tunnel, port: relay.port }], onError: () => {},
  });
  assert.deepEqual(await endpointFolders(), [], 'a previous run left a private folder behind');
  const daemon = new PlayitDaemon(root);
  const reports: unknown[] = [];
  let privateFolder: string | undefined;
  try {
    await daemon.start(await gateway.open(), gateway.token, (running, error) => reports.push({ running, error }));
    // The gateway only answers requests that carry the token the agent read from its FIFO.
    const deadline = Date.now() + 15_000;
    while (!calls.length && Date.now() < deadline) await sleep(200);
    assert.ok(calls.includes('/agents/routing/get'), 'agent never authenticated against the gateway with its FIFO token');

    const [folder, ...extra] = await endpointFolders();
    assert.ok(folder && !extra.length, 'expected exactly one private endpoint folder');
    privateFolder = folder;
    const socket = path.join(folder, 'd');
    for (let wait = 0; wait < 50 && !(await fs.stat(socket).catch(() => undefined)); wait++) await sleep(100);
    assert.ok(socket.length <= 100);
    assert.deepEqual(await fs.readdir(folder), ['d', 's']);
    assert.equal((await fs.stat(folder)).mode & 0o777, 0o700);
    assert.ok((await fs.stat(path.join(folder, 's'))).isFIFO());
    const status = await ipcStatus(socket);
    assert.equal(status.has_secret, true);
    const pid = status.pid as number;
    assert.ok(alive(pid), 'agent process not running');
    assert.equal(status.socket_path, socket);
    assert.equal((status.protocol as { ipc_version: number }).ipc_version, 3);

    const stopped = Date.now();
    await daemon.stop();
    const seconds = (Date.now() - stopped) / 1000;
    for (let wait = 0; wait < 30 && alive(pid); wait++) await sleep(100);
    assert.ok(!alive(pid), 'agent still running after stop');
    await assert.rejects(fs.stat(privateFolder), { code: 'ENOENT' });
    assert.deepEqual(await endpointFolders(), []);
    console.log(JSON.stringify({ phase, outcome: 'passed', gatewayCalls: calls, agentPhase: status.phase, hasSecret: status.has_secret, agentVersion: status.version, stopSeconds: seconds, privateFolderRemoved: true, runningReports: reports.length }, null, 2));
  } finally {
    await daemon.stop().catch(() => {});
    gateway.close(); relay.close(); abort.abort();
  }
}

fs.mkdir(root, { recursive: true }).then(() => phase === 'install' ? install() : phase === 'run' ? launch() : Promise.reject(new Error('Usage: live-playit-macos.ts install|run')))
  .then(() => process.exit(0), error => { console.error(JSON.stringify({ phase, outcome: 'failed', error: (error as Error).message, stack: (error as Error).stack?.split('\n').slice(0, 8) }, null, 2)); process.exit(1); });
