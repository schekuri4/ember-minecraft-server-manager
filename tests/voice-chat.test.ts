import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createSocket } from 'node:dgram';
import { configureVoiceChat, voicePort } from '../src/main/install/voice-chat';
import { parseProperties } from '../src/main/properties';
import type { ModRecord, ServerRecord } from '../src/shared/types';

let server: ServerRecord, file: string;
const voice = {id:'voicechat',enabled:true} as ModRecord;
beforeEach(async()=>{
  await fs.mkdir('.local/tests',{recursive:true});
  const directory=await fs.mkdtemp(path.resolve('.local/tests/voice-'));
  server={kind:'fabric',directory,provider:'modrinth',port:28111} as ServerRecord;
  file=path.join(directory,'config','voicechat','voicechat-server.properties');
});
afterEach(async()=>{ await fs.rm(server.directory,{recursive:true,force:true}); });
describe('per-server voice chat defaults',()=>{
  it('keeps the primary server default and gives adjacent game ports distinct voice ports',async()=>{
    expect(voicePort(25565)).toBe(24454);
    expect(voicePort(25566)).toBe(24455);
    for (const port of [1024,25565,65535]) expect(voicePort(port)).toBeGreaterThanOrEqual(1024);
    const warnings:string[]=[];
    await configureVoiceChat(server,[voice],warnings);
    const settings=parseProperties(await fs.readFile(file,'utf8'));
    expect(settings.bind_address).toBe('127.0.0.1');
    expect(warnings.join(' ')).toContain(settings.port);
    expect(+settings.port).not.toBe(server.port);
  });
  it('avoids an occupied UDP port and preserves unrelated config',async()=>{
    const socket=createSocket('udp4');
    await new Promise<void>((resolve,reject)=>socket.once('error',reject).bind(0,'127.0.0.1',resolve));
    try{
      const busy=socket.address().port;
      server.port=1024+((busy-1024+1111)%(65536-1024));
      expect(voicePort(server.port)).toBe(busy);
      await fs.mkdir(path.dirname(file),{recursive:true});
      await fs.writeFile(file,'# keep\nport=24454\ncodec=VOIP\n');
      await configureVoiceChat(server,[voice],[]);
      const result=await fs.readFile(file,'utf8');
      expect(result).toContain('# keep');
      expect(parseProperties(result).codec).toBe('VOIP');
      expect(+parseProperties(result).port).not.toBe(busy);
    }finally{socket.close();}
  });
  it.each(['port=31011','voice_host=example.org','bind_address=::1'])('preserves pack-specific config %s',async value=>{
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,value);
    await configureVoiceChat(server,[voice],[]);
    expect(await fs.readFile(file,'utf8')).toBe(value);
  });
  it('never creates a config for a disabled mod or an existing played world',async()=>{
    await configureVoiceChat(server,[{...voice,enabled:false}],[]);
    await configureVoiceChat({...server,lastPlayed:'2026-01-01'},[voice],[]);
    await expect(fs.stat(file)).rejects.toMatchObject({code:'ENOENT'});
  });
});
