import { lstat, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { safePath, validateRelative } from './files/safety';

function unescapeProperty(value: string) { return value.replace(/\\u([a-fA-F0-9]{4})/g,(_,hex)=>String.fromCharCode(parseInt(hex,16))).replace(/\\([trnf\\:= ])/g,(_,c)=>({t:'\t',r:'\r',n:'\n',f:'\f'}[c as string] ?? c)); }
function escapeProperty(value: string) { return value.replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/\r/g,'\\r').replace(/\t/g,'\\t').replace(/\f/g,'\\f').replace(/^ /,'\\ '); }
function logicalLines(text: string): { text: string; original: string[] }[] {
  const physical = text.split(/\r\n?|\n/); if (physical.at(-1) === '') physical.pop();
  const lines: { text: string; original: string[] }[] = [];
  for (let index = 0; index < physical.length; index++) {
    let logical = physical[index]; const original = [physical[index]];
    while (!/^\s*[#!]/.test(logical) && (logical.match(/\\+$/)?.[0].length ?? 0) % 2 === 1 && index + 1 < physical.length) { index++; original.push(physical[index]); logical = logical.slice(0, -1) + physical[index].trimStart(); }
    lines.push({ text: logical, original });
  }
  return lines;
}
export function parseProperties(text: string): Record<string,string> {
  const values: Record<string,string> = Object.create(null);
  for(const {text:line} of logicalLines(text)) {
    if (/^\s*[#!]/.test(line)||!line.trim()) continue;
    const match=line.match(/^\s*((?:\\.|[^\s:=])+)(?:\s*[:=]\s*|\s+)?(.*)$/);
    if(match) values[unescapeProperty(match[1])]=unescapeProperty(match[2]||'');
  }
  return values;
}
export function updateProperties(text: string, changes: Record<string,string>): string {
  const requested=new Map(Object.entries(changes));const lines:string[]=[];
  for(const {text:line,original} of logicalLines(text)) {
    if (/^\s*[#!]/.test(line)) { lines.push(...original);continue; }
    const match=line.match(/^\s*((?:\\.|[^\s:=])+)/);const key=match?unescapeProperty(match[1]):'';
    if(!requested.has(key)) lines.push(...original);
  }
  // Java uses the last declaration, even if an earlier key used an
  // unfamiliar escape. Terminate an unfinished continuation before adding it.
  if (requested.size && (lines.at(-1)?.match(/\\+$/)?.[0].length ?? 0) % 2 === 1) lines.push('');
  for(const [key,value] of requested) lines.push(`${key}=${escapeProperty(value)}`);
  return lines.join('\n')+'\n';
}
export function validateProperties(values: Record<string,string>) {
  const ranges: Record<string,[number,number]> = { 'server-port':[1024,65535], 'max-players':[1,1000], 'view-distance':[2,32], 'simulation-distance':[2,32], 'spawn-protection':[0,100000], 'max-tick-time':[-1,3600000] };
  const enums: Record<string,string[]> = {difficulty:['peaceful','easy','normal','hard','0','1','2','3'],gamemode:['survival','creative','adventure','spectator','0','1','2','3']};
  const bools=['pvp','online-mode','white-list','enforce-whitelist','enable-command-block','allow-flight','spawn-monsters'];
  for(const [key,value] of Object.entries(values)) {
    if(!/^[a-zA-Z0-9_.-]+$/.test(key)||value.length>16384||/[\r\n\0]/.test(value)) throw new Error(`Invalid property: ${key}`);
    if(ranges[key] && (!/^\d+$|^-1$/.test(value)||+value<ranges[key][0]||+value>ranges[key][1])) throw new Error(`${key} must be between ${ranges[key][0]} and ${ranges[key][1]}.`);
    if(enums[key]&&!enums[key].includes(value)) throw new Error(`Invalid ${key}.`);
    if(bools.includes(key)&&!['true','false'].includes(value)) throw new Error(`${key} must be true or false.`);
    if(key==='level-name'){if(!/^[a-zA-Z0-9 _.-]{1,100}$/.test(value)||value==='.'||value==='..')throw new Error('World name must be a simple folder name.');validateRelative(value);}
    if(key==='server-ip'&&value!=='127.0.0.1'&&value!=='') throw new Error('Use 127.0.0.1 for localhost or leave empty to allow LAN connections.');
  }
}
export async function readProperties(directory: string) { try { return parseProperties(await readFile(await safePath(directory,'server.properties'),'utf8')); } catch(e) { if((e as NodeJS.ErrnoException).code==='ENOENT') return {}; throw e; } }
export async function writeProperties(directory: string, changes: Record<string,string>) {
  validateProperties(changes); const file=await safePath(directory,'server.properties'); let text=''; try { text=await readFile(file,'utf8'); } catch(e) { if((e as NodeJS.ErrnoException).code!=='ENOENT') throw e; }
  await replaceProperties(directory,file,updateProperties(text,changes));
}

/** Some Fabric server archives point to an old, versioned game JAR.
 * The managed installer always downloads and verifies Mojang's server.jar.
 * This is only used in the new installation staging directory. */
export async function prepareFabricLauncher(directory:string) {
  const file=await safePath(directory,'fabric-server-launcher.properties');
  const info=await lstat(file).catch(error=>{if(error.code!=='ENOENT')throw error;});
  if(!info)return; // Fabric's built-in default already selects server.jar.
  if(!info.isFile()||info.size>1024*1024)throw new Error('Invalid Fabric launcher properties.');
  const text=await readFile(file,'utf8');
  await replaceProperties(directory,file,updateProperties(text,{serverJar:'server.jar'}));
}

/** Default Server Properties replaces server.properties from this template
 * during the first launch. Keep the pack's world generation and custom
 * defaults, but never let the template change the chosen bind or world.
 */
export async function prepareFirstLaunchTemplate(directory:string, props:Record<string,string>, port:number) {
  const file=await safePath(directory,'default-server.properties');
  const info=await lstat(file).catch(error=>{if(error.code!=='ENOENT')throw error;});
  if (!info) return;
  if (!info.isFile() || info.size>1024*1024) throw new Error('Invalid default-server.properties file.');
  const marker=await safePath(directory,'local/default-used.marker');
  if (await lstat(marker).catch(error=>{if(error.code!=='ENOENT')throw error;})) return;
  const managed:Record<string,string>={
    'server-ip':props['server-ip']??'127.0.0.1', 'server-port':String(port),
    'online-mode':props['online-mode']??'true', 'enable-status':props['enable-status']??'true',
    'enable-rcon':'false','enable-query':'false','management-server-enabled':'false',
    'level-name':props['level-name']??'world',
  };
  for(const key of ['view-distance','simulation-distance','max-players','level-seed','white-list','enforce-whitelist','spawn-chunk-radius']) {
    if(props[key]!==undefined)managed[key]=props[key];
  }
  validateProperties(managed);
  const source=await readFile(file,'utf8');
  const next=updateProperties(source,managed);
  await replaceProperties(directory,file,next);
}

async function replaceProperties(directory:string,file:string,text:string) {
  const temporary=await safePath(directory,`.ember-properties-${randomUUID()}.tmp`);
  try { await writeFile(temporary,text,{encoding:'utf8',flag:'wx'});await rename(temporary,file); }
  finally { await rm(temporary,{force:true}).catch(()=>{}); }
}
