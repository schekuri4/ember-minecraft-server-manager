import { randomUUID } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { promises as fs } from 'node:fs';
import type { ModRecord, ServerRecord } from '../../shared/types';
import { safePath } from '../files/safety';
import { parseProperties, updateProperties } from '../properties';

export function voicePort(port: number): number {
  // Map the standard Minecraft port to the standard voice port. Adjacent
  // instances get separate UDP ports, even when both are still installing.
  const span = 65536 - 1024;
  return 1024 + ((port - 25565 + 24454 - 1024 + span) % span);
}

async function available(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const socket = createSocket('udp4');
    socket.once('error', () => { socket.close(); resolve(false); });
    socket.bind({port, address:'127.0.0.1', exclusive:true}, () => socket.close(() => resolve(true)));
  });
}

/** Configure fresh catalog packs only. Leave explicit host/port choices alone. */
export async function configureVoiceChat(server: ServerRecord, mods: ModRecord[], warnings: string[]) {
  if (!server.provider || server.eulaAccepted || server.lastPlayed || server.runtimeVerified ||
      !['forge','fabric','quilt','neoforge'].includes(server.kind) ||
      !mods.some(m => m.enabled && m.id === 'voicechat' && m.metadata?.environment !== 'client')) return;
  const directory = await safePath(server.directory, 'config/voicechat');
  const file = await safePath(server.directory, 'config/voicechat/voicechat-server.properties');
  let original = '';
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.size > 256 * 1024) return;
    original = new TextDecoder('utf-8', { fatal: true }).decode(await fs.readFile(file));
  } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const config = parseProperties(original);
  if ((config.port !== undefined && config.port !== '24454') || config.voice_host ||
      (config.bind_address && config.bind_address !== '127.0.0.1')) return;
  let port = voicePort(server.port);
  for (let i = 0; i < 16; i++) {
    if (port !== server.port && await available(port)) {
      if (port === 24454) return;
      await fs.mkdir(directory, { recursive: true });
      const temp = await safePath(directory, '.ember-voice-' + randomUUID() + '.tmp');
      try {
        await fs.writeFile(temp, updateProperties(original, {port:String(port), bind_address:'127.0.0.1'}), {flag:'wx'});
        await fs.rename(temp, file);
      } finally { await fs.rm(temp, {force:true}).catch(()=>{}); }
      warnings.push(`Simple Voice Chat uses local UDP port ${port} to avoid conflicts with other servers. Minecraft's game port is unchanged.`);
      return;
    }
    port = 1024 + ((port - 1024 + 7919) % (65536 - 1024));
  }
  warnings.push('Could not find an available Simple Voice Chat UDP port. Check config/voicechat/voicechat-server.properties before starting.');
}
