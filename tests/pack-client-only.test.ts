import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { buffer } from 'node:stream/consumers';
import path from 'node:path';
import yazl from 'yazl';
import { Catalog } from '../src/main/catalog';
import * as http from '../src/main/catalog/http';
import * as downloads from '../src/main/runtime/downloads';
import { scanMods } from '../src/main/compatibility/metadata';
import { reconcilePackMods } from '../src/main/compatibility/pack-duplicates';
import type { ModRecord, ServerRecord } from '../src/shared/types';

let root: string, server: ServerRecord, mod: ModRecord;
const approved = vi.fn<Catalog['clientOnlyFiles']>();
const catalog = { clientOnlyFiles: approved, curseForgeFiles: vi.fn<Catalog['curseForgeFiles']>() };
const artifact = (file: string) => path.join(root, 'mods', file);
async function jar(file: string, id: string, version: string, requires = '') {
  const archive = new yazl.ZipFile();
  const data = 'modLoader="javafml"\nloaderVersion="[47,)"\n[[mods]]\nmodId="'+id+'"\nversion="'+version+'"\n'+requires;
  archive.addBuffer(Buffer.from(data), 'META-INF/mods.toml');
  const promise = buffer(archive.outputStream);
  archive.end();
  const bytes = await promise;
  await fs.writeFile(artifact(file), bytes);
  return Object.fromEntries(['sha1','sha512'].map(algorithm => [algorithm,createHash(algorithm).update(bytes).digest('hex')]));
}
async function index(env = 'required') {
  await fs.writeFile(path.join(root, '.ember-client-index.json'), JSON.stringify({
    formatVersion: 1, game: 'minecraft', name: 'test', versionId: 'test', dependencies: {minecraft: '1.20.1', forge:'47.4.0'},
    files: [{path:'mods/'+mod.file, hashes:mod.hashes, env:{client:'required',server:env},
      fileSize:(await fs.stat(artifact(mod.file))).size, downloads:['https://cdn.modrinth.com/data/project/versions/release/test.jar']}]
  }));
}
beforeEach(async () => {
  await fs.mkdir('.local/tests', {recursive:true});
  root = await fs.mkdtemp(path.resolve('.local/tests/mr-install-'));
  await fs.mkdir(path.join(root,'mods'));
  server = {directory:root, kind:'forge', minecraftVersion:'1.20.1', loaderVersion:'47.4.0',
    javaVersion:17, status:'installing', provider:'modrinth', projectId:'pack', versionId:'selected'} as ServerRecord;
  const hashes = await jar('test.jar','example','1.0.2');
  const [found] = await scanMods(root,[],server.kind,server.minecraftVersion);
  mod = {...found,provider:'modrinth',projectId:'project',versionId:'release',hashes};
  approved.mockReset().mockResolvedValue(new Set([hashes.sha1]));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(root,{recursive:true,force:true});
});

describe('Modrinth server pack verification', () => {
  it.each(['fresh','retry','manual','bridge','pinned','version','dependency','conflict','multiple','world','nested'])('handles an unlisted wrong-game Fabric extra in a Forge archive (%s)',async mode=>{
    const extra='older.jar';
    const archive=new yazl.ZipFile();
    const deps={fabricloader:'>=0.11.6',minecraft:mode==='version'?'1.20.x':'1.16.x'};
    archive.addBuffer(Buffer.from(JSON.stringify({schemaVersion:1,id:'legacyextra',version:'3',depends:deps})),'fabric.mod.json');
    const bytes=buffer(archive.outputStream);
    archive.end();
    const contents=await bytes;
    await fs.writeFile(artifact(extra),contents);
    const mods=await scanMods(root,[],'forge','1.20.1');
    const forge=mods.find(m=>m.id==='example')!,fabric=mods.find(m=>m.id==='legacyextra')!;
    expect(forge.metadata?.loader).toBe('forge');
    expect(fabric.metadata?.loader).toBe('fabric');
    if(mode==='manual')server.provider=undefined;
    if(mode==='pinned')fabric.provider='modrinth';
    if(mode==='bridge')forge.metadata!.connectorLoader='0.15.5';
    if(mode==='dependency')forge.metadata!.depends.legacyextra='[3,)';
    if(mode==='nested')fabric.metadata!.nested=[forge.metadata!];
    if(mode==='multiple')mods.push({...fabric,file:'second.jar'});
    if(mode==='conflict')await fs.writeFile(artifact(extra+'.disabled'),'prior');
    if(mode==='world'){await fs.mkdir(path.join(root,'custom'));await fs.writeFile(path.join(root,'custom/level.dat'),'keep');}
    const warnings:string[]=[];
    const result=await reconcilePackMods(server,mods,warnings,catalog,mode==='retry'?'retry':'new-pack');
    if(mode==='fresh'){
      expect(result.find(m=>m.id==='legacyextra')?.enabled).toBe(false);
      expect(await fs.readFile(artifact(extra+'.disabled'))).toEqual(contents);
      expect(warnings.join(' ')).toContain('Fabric file excludes Minecraft');
    }else{
      expect(result).toBe(mods);
      expect(await fs.readFile(artifact(extra))).toEqual(contents);
      if(mode==='conflict')expect(await fs.readFile(artifact(extra+'.disabled'),'utf8')).toBe('prior');
    }
  });
  it.each(['exact','other version','changed','dependency','multimod','retry','world','reserved'])('requires an exact checked client crash build and a clean remaining graph (%s)',async mode=>{
    server.provider='curseforge';
    await jar('visual.jar','citresewn','1.20.1-5');
    if(mode==='dependency')await jar('owner.jar','owner','1','[[dependencies.owner]]\nmodId="citresewn"\nmandatory=true\nversionRange="[1,)"\n');
    const list=await scanMods(root,[],'forge','1.20.1');
    const candidate=list.find(m=>m.id==='citresewn')!;
    if(mode==='other version')server.minecraftVersion='1.19.2';
    if(mode==='multimod')list.push({...list[0],id:'other',file:candidate.file});
    if(mode==='world'){await fs.mkdir(path.join(root,'world'));await fs.writeFile(path.join(root,'world/level.dat'),'keep');}
    if(mode==='reserved')await fs.writeFile(artifact('visual.jar.disabled'),'prior');
    const verify=vi.spyOn(downloads,'verifyFile');
    if(mode!=='changed')verify.mockResolvedValue(undefined);
    const warnings:string[]=[];
    const result=await reconcilePackMods(server,list,warnings,catalog,mode==='retry'?'retry':'new-pack');
    if(mode==='exact'){
      expect(verify.mock.calls[0][1]?.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(result.find(m=>m.id==='citresewn')?.enabled).toBe(false);
      expect(warnings[0]).toContain('exact build');
    }else{
      expect(result).toBe(list);
      expect((await fs.stat(artifact('visual.jar'))).isFile()).toBe(true);
      if(mode==='reserved')expect(await fs.readFile(artifact('visual.jar.disabled'),'utf8')).toBe('prior');
    }
  });
  it('keeps the original bytes of a confirmed client-only file',async () => {
    const before = await fs.readFile(artifact(mod.file));
    const warnings:string[]=[];
    const mods = await reconcilePackMods(server,[mod],warnings,catalog);
    expect(mods).toMatchObject([{file:'test.jar.disabled',enabled:false}]);
    expect(await fs.readFile(artifact(mod.file+'.disabled'))).toEqual(before);
    expect(warnings[0]).toContain('client-only');
  });
  it('excludes a verified universal Fabric artifact but leaves loader-disabled client metadata in place',async()=>{
    const archive = new yazl.ZipFile();
    archive.addBuffer(Buffer.from(JSON.stringify({schemaVersion:1,id:'example',version:'1'})),'fabric.mod.json');
    const bytes=buffer(archive.outputStream);
    archive.end();
    const contents=await bytes;
    await fs.writeFile(artifact(mod.file),contents);
    server.kind='fabric';server.loaderVersion='0.16.10';server.preserveFabricClientArtifacts=true;
    const hashes={sha1:createHash('sha1').update(contents).digest('hex')};
    approved.mockResolvedValueOnce(new Set([hashes.sha1]));
    const scanned=await scanMods(root,[{...mod,hashes}],'fabric','1.20.1');
    const current=scanned[0].metadata!;
    expect(current.environment).toBe('both');
    const disabled=[{...scanned[0],metadata:{...current,environment:'client' as const}}];
    expect(await reconcilePackMods(server,disabled,[],catalog)).toBe(disabled);
    expect(approved).not.toHaveBeenCalled();
    const unresolved=[...scanned,{...scanned[0],file:'other.jar',id:'other',provider:undefined,
      metadata:{...current,file:'other.jar',id:'other',schemaVersion:2}}];
    expect(await reconcilePackMods(server,unresolved,[],catalog)).toBe(unresolved);
    expect(await fs.readFile(artifact(mod.file))).toEqual(contents);
    approved.mockResolvedValueOnce(new Set([hashes.sha1]));
    expect(await reconcilePackMods(server,scanned,[],catalog)).toMatchObject([{enabled:false,file:'test.jar.disabled'}]);
  });
  it.each(['world','played','accepted','manual','multi','unavailable','tampered','required','reserved'])('preserves files for %s',async reason=>{
    const mods=[mod];
    if(reason==='world'){
      await fs.mkdir(path.join(root,'custom'));
      await fs.writeFile(path.join(root,'custom','level.dat'),'world');
    }
    if(reason==='played')server.runtimeVerified=true;
    if(reason==='accepted')server.eulaAccepted=true;
    if(reason==='manual')delete mod.provider;
    if(reason==='multi')mods.push({...mod,id:'second'});
    if(reason==='unavailable')approved.mockRejectedValueOnce(new Error('offline'));
    if(reason==='tampered')await fs.appendFile(artifact(mod.file),'new bytes');
    if(reason==='reserved')await fs.writeFile(artifact('test.jar.disabled'),'existing backup');
    if(reason==='required'){
      await jar('addon.jar','addon','1','[[dependencies.addon]]\nmodId="example"\nmandatory=true\nversionRange="[1,)"');
      mods.push((await scanMods(root,[],server.kind,server.minecraftVersion)).find(m=>m.id==='addon')!);
    }
    expect(await reconcilePackMods(server,mods,[],catalog)).toBe(mods);
    if(['world','played','accepted','manual','multi'].includes(reason))expect(approved).not.toHaveBeenCalled();
    expect((await fs.stat(artifact(mod.file))).size).toBeGreaterThan(0);
    if(reason==='reserved')expect(await fs.readFile(artifact('test.jar.disabled'),'utf8')).toBe('existing backup');
  });
  it.each([true,false])('checks the bytes of equally versioned JARs before disabling one (%s)',async identical=>{
    server.provider='curseforge';
    await fs.copyFile(artifact(mod.file),artifact('other.jar'));
    const scanned=await scanMods(root,[],server.kind,server.minecraftVersion);
    if(!identical)await jar('other.jar','example','1.0.2','displayName="different"');
    const warnings:string[]=[];
    const result=await reconcilePackMods(server,scanned,warnings,catalog);
    expect(result.filter(m=>m.enabled)).toHaveLength(identical?1:2);
    if(identical){
      expect(warnings[0]).toContain('identical SHA-256');
      expect(await fs.readFile(artifact(result[0].file))).toEqual(await fs.readFile(artifact(result[1].file)));
    }else expect(warnings).toHaveLength(0);
  });
  it.each(['required','optional','mismatch'])('resolves duplicate overrides only with the required manifest hash (%s)',async kind=>{
    await jar('override.jar','example','1.0.3');
    await index(kind==='optional'?kind:'required');
    const other=(await scanMods(root,[],server.kind,server.minecraftVersion)).find(m=>m.file==='override.jar')!;
    if(kind==='mismatch')await jar(mod.file,'example','1.0.4');
    approved.mockResolvedValueOnce(new Set());
    const result=await reconcilePackMods(server,[mod,other],[],catalog);
    expect(result.filter(m=>m.enabled)).toHaveLength(kind==='required'?1:2);
    expect(result.some(m=>m.enabled&&m.file==='test.jar')).toBe(true);
  });
  it('confirms the project type, sides, version, project and exact file hash before making a decision',async()=>{
    const service=new Catalog({getCurseforgeKey:()=>undefined});
    const query=vi.spyOn(http,'requestJson');
    const candidates=Array.from({length:8},(_,i)=>({projectId:'p'+i,versionId:'v'+i,sha1:String(i).repeat(40)}));
    query.mockResolvedValueOnce(candidates.map(({projectId},i)=>({id:projectId,project_type:i===1?'modpack':'mod',
      server_side:i===2?'optional':'unsupported',client_side:i===3?'optional':'required'})));
    query.mockResolvedValueOnce(Object.fromEntries(candidates.slice(0,7).map(({projectId,versionId,sha1},i)=>[sha1,{
      id:i===4?'wrong':versionId,project_id:i===5?'wrong':projectId,files:[{hashes:{sha1:i===6?'other':sha1}}]
    }])));
    expect(await service.clientOnlyFiles(candidates)).toEqual(new Set([candidates[0].sha1]));
    expect(query).toHaveBeenCalledTimes(2);
  });
});
