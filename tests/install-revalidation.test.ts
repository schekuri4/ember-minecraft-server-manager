import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { promises as fs, createWriteStream } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import yazl from 'yazl';
import { Store } from '../src/main/store';
import { AppService, type DesktopActions } from '../src/main/service';
import type { InstallJob, ServerRecord } from '../src/shared/types';
import { validateCommand } from '../src/main/validation';

let root:string,store:Store,service:AppService;
const desktop:DesktopActions={pickFile:async()=>null,openExternal:async()=>{},openFolder:async()=>{},exportFile:async source=>source,getKey:()=>undefined,setKey:()=>{}};
beforeEach(async()=>{
  await fs.mkdir('.local/tests',{recursive:true});root=await fs.mkdtemp(path.resolve('.local/tests/revalidate-'));
  store=await Store.open(root,path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'));
  store.put('settings','app',{googleDriveMode:'api',googleDriveBackupEnabled:false});
  service=new AppService(root,store,()=>{},desktop);await service.initialize();
});
afterEach(async()=>{await service.shutdown();vi.restoreAllMocks();await fs.rm(root,{recursive:true,force:true});});
async function jar(file:string,entries:Record<string,string>){const zip=new yazl.ZipFile();for(const [name,value]of Object.entries(entries))zip.addBuffer(Buffer.from(value),name);zip.end();await pipeline(zip.outputStream,createWriteStream(file));}
async function fixture(accepted=false){
  const directory=path.join(root,'servers','existing');await fs.mkdir(path.join(directory,'mods'),{recursive:true});await fs.mkdir(path.join(directory,'world'));
  await jar(path.join(directory,'server.jar'),{'manifest.txt':'fixture only; never executed'});
  await jar(path.join(directory,'mods','mod.jar'),{'fabric.mod.json':JSON.stringify({schemaVersion:1,id:'fixture',version:'1',depends:{minecraft:'1.21.1'}})});
  await fs.writeFile(path.join(directory,'server.properties'),'# customized\nserver-port=25581\nserver-ip=127.0.0.1\nmotd=keep me\n');
  await fs.writeFile(path.join(directory,'eula.txt'),`# preserve exactly\neula=${accepted}\n`);
  await fs.writeFile(path.join(directory,'world','level.dat'),'original world canary');
  await fs.writeFile(path.join(directory,'.ember-mods.json'),'[]');
  const server:ServerRecord={id:'existing',name:'Existing pack',kind:'fabric',minecraftVersion:'1.21.1',loaderVersion:'0.16.14',javaVersion:21,directory,status:'failed',error:'Old inspection error',port:25581,minMemory:256,maxMemory:1024,eulaAccepted:accepted,runtimeVerified:false,jvmArgs:[],createdAt:new Date().toISOString(),launch:{javaPath:process.execPath,args:['-jar','server.jar','nogui'],cwd:directory}};
  await fs.writeFile(path.join(directory,'.ember-install.json'),JSON.stringify({version:1,kind:server.kind,minecraftVersion:server.minecraftVersion,loaderVersion:server.loaderVersion}));
  store.put('server',server.id,server);
  store.put('job','job',{id:'job',serverId:server.id,name:server.name,phase:'failed',progress:92,message:'Installation needs attention',error:server.error,warnings:[],startedAt:server.createdAt,updatedAt:server.createdAt} satisfies InstallJob);
  return server;
}
async function contents(directory:string){const result:Record<string,string>={};async function walk(folder:string){for(const entry of await fs.readdir(folder,{withFileTypes:true})){const file=path.join(folder,entry.name);if(entry.isDirectory())await walk(file);else result[path.relative(directory,file)]=(await fs.readFile(file)).toString('base64');}}await walk(directory);return result;}
const consent = {action:'accept-for-new-servers',acknowledged:true} as const;
function fakeInstall(prepare?:(server:ServerRecord)=>Promise<void>){
  return vi.spyOn(service.installer,'install').mockImplementation(async(server,request)=>{
    await fs.mkdir(path.join(server.directory,'mods'),{recursive:true});
    if(prepare)await prepare(server);
    return {...server,provider:request.provider,projectId:request.projectId,versionId:request.versionId,javaVersion:21};
  });
}
async function create(kind:ServerRecord['kind']='vanilla',pack=false){
  const s=await service.create({name:'Test',kind,minecraftVersion:'1.21.1',...(pack?{provider:'curseforge' as const,projectId:'123',versionId:'456',loaderVersion:'21.1.268'}:{})});
  await vi.waitFor(()=>expect(store.server(s.id).status).not.toBe('installing'),{timeout:10000});
  return store.server(s.id);
}
describe('profile consent for future servers',()=>{
  it('only persists an explicit agreement and never starts the game',async()=>{
    const start=vi.spyOn(service.runtime,'start');
    fakeInstall();
    const existing=await create();
    expect(existing).toMatchObject({status:'awaiting-eula',eulaAccepted:false});
    expect(()=>validateCommand('app.eulaPreference',{action:'accept-for-new-servers'})).toThrow();
    expect(()=>validateCommand('app.eulaPreference',{...consent,acknowledged:false})).toThrow();
    await expect(service.invoke('app.eulaPreference',{action:consent.action} as typeof consent)).rejects.toThrow(/explicit/i);
    await service.invoke('app.eulaPreference',consent);
    const firstDate=service.bootstrap().futureEulaAcceptedAt;
    expect(firstDate).toBeTruthy();
    await service.invoke('app.settings',{theme:'light'});
    expect(store.server(existing.id).eulaAccepted).toBe(false);
    for(const kind of ['vanilla','custom','neoforge'] as const){
      const s=await create(kind,kind==='neoforge');
      expect(s).toMatchObject({status:'stopped',eulaAccepted:true,runtimeVerified:false});
      expect(await fs.readFile(path.join(s.directory,'eula.txt'),'utf8')).toContain('eula=true');
      expect(store.jobs().find(j=>j.serverId===s.id)?.phase).toBe('validating');
    }
    const proxy=await create('velocity');
    expect(proxy.eulaAccepted).toBe(false);
    await expect(fs.stat(path.join(proxy.directory,'eula.txt'))).rejects.toMatchObject({code:'ENOENT'});
    expect(start).not.toHaveBeenCalled();
    await service.shutdown();
    store=await Store.open(root);
    service=new AppService(root,store,()=>{},desktop);await service.initialize();
    expect(service.bootstrap().futureEulaAcceptedAt).toBe(firstDate);
    await service.invoke('app.eulaPreference',{action:'ask-each-time'});
    expect(service.bootstrap().futureEulaAcceptedAt).toBeUndefined();
    fakeInstall();
    expect((await create()).eulaAccepted).toBe(false);
  });
  it('does not transfer consent across revocation during installation',async()=>{
    await service.invoke('app.eulaPreference',consent);
    fakeInstall(async()=>{
      await service.invoke('app.eulaPreference',{action:'ask-each-time'});
      await service.invoke('app.eulaPreference',consent);
    });
    const s=await create();
    expect(s.eulaAccepted).toBe(false);
    expect(await fs.readFile(path.join(s.directory,'eula.txt'),'utf8')).toContain('eula=false');
  });
});
describe('safe Forge pack repair',()=>{
  async function prepare(s:ServerRecord) {
    const add=(file:string,id:string,v:string,extra='')=>jar(path.join(s.directory,'mods',file),{'META-INF/neoforge.mods.toml':`[[mods]]\nmodId="${id}"\ndisplayName="${id}"\nversion="${v}"\n${extra}`});
    await add('a.jar','computercraft','1.113.1');
    await add('b.jar','computercraft','1.120.2');
    await add('dependent.jar','peripherals','1.0','[[dependencies.peripherals]]\nmodId="computercraft"\ntype="required"\nversionRange="[1.119,)"');
  }
  it('uses the constraints during initial install and never overwrites an existing disabled JAR',async()=>{
    let old:Buffer|undefined;
    fakeInstall(async s=>{await prepare(s);old=await fs.readFile(path.join(s.directory,'mods','a.jar'));});
    const s=await create('neoforge',true);
    expect(s.error).toBeUndefined();
    expect(s.status).toBe('awaiting-eula');
    expect(await fs.readFile(path.join(s.directory,'mods','a.jar.disabled'))).toEqual(old);
    expect(store.mods(s.id).filter(m=>m.enabled).map(m=>m.file)).toEqual(['b.jar','dependent.jar']);
    expect(store.jobs().find(j=>j.serverId===s.id)?.warnings.join(' ')).toContain('a.jar.disabled');
    await fs.copyFile(path.join(s.directory,'mods','a.jar.disabled'),path.join(s.directory,'mods','a.jar'));
    const { reconcilePackMods }=await import('../src/main/compatibility/pack-duplicates');
    const { scanMods }=await import('../src/main/compatibility/metadata');
    const mods=await scanMods(s.directory,[],'neoforge','1.21.1');
    expect(await reconcilePackMods(s,mods,[],service.catalog)).toBe(mods);
    expect(await fs.readFile(path.join(s.directory,'mods','a.jar.disabled'))).toEqual(old);
  });
  it.each(['exact','wrong-project','wrong-release','wrong-hash','optional','world','unavailable'])('checks pack pins against actual JAR bytes (%s)',async scenario=>{
    const lookup=vi.spyOn(service.catalog,'curseForgeFiles');
    fakeInstall(async s=>{
      await prepare(s);
      await fs.unlink(path.join(s.directory,'mods','dependent.jar'));
      if(scenario==='world'){
        await fs.mkdir(path.join(s.directory,'my save'));
        await fs.writeFile(path.join(s.directory,'my save','level.dat'),'preserved');
      }
      await fs.writeFile(path.join(s.directory,'.ember-curseforge.json'),JSON.stringify({
        projectId:'123',versionId:scenario==='wrong-release'?'222':'456',manifest:{
          manifestType:'minecraftModpack',manifestVersion:1,name:'Example',minecraft:{version:'1.21.1',modLoaders:[{id:'neoforge-21.1.268'}]},
          files:[{projectID:111,fileID:222,required:scenario!=='optional'}]
        }
      }));
      const bytes=await fs.readFile(path.join(s.directory,'mods','a.jar'));
      const sha1=createHash('sha1').update(scenario==='wrong-hash'?'different':bytes).digest('hex');
      if(scenario==='unavailable') lookup.mockRejectedValue(new Error('Offline'));
      else lookup.mockResolvedValue([{provider:'curseforge',projectId:scenario==='wrong-project'?'112':'111',id:'222',
        name:'Example',version:'1',gameVersions:['1.21.1'],loaders:['neoforge'],publishedAt:'2026-01-01',releaseType:'release',dependencies:[],
        files:[{id:'222',name:'a.jar',size:bytes.length,hashes:{sha1}}]}]);
    });
    const s=await create('neoforge',true);
    const files=await fs.readdir(path.join(s.directory,'mods'));
    expect(files).toEqual(['a.jar',scenario==='exact'?'b.jar.disabled':'b.jar']);
    if(scenario==='exact'){
      expect(lookup).toHaveBeenCalledWith([222]);
      expect(s.status).toBe('awaiting-eula');
      expect(store.jobs().find(j=>j.serverId===s.id)?.warnings.join(' ')).toContain('verified file checksum');
    } else {
      expect(s.error).toMatch(/duplicate ID/);
      if(['world','wrong-release','optional'].includes(scenario))expect(lookup).not.toHaveBeenCalled();
    }
  });
});
describe('retrying committed installation checks',()=>{
  it.each([false,true])('rechecks the same instance and preserves files and EULA=%s without executing or reinstalling',async accepted=>{
    const server=await fixture(accepted),before=await contents(server.directory);
    const install=vi.spyOn(service.installer,'install'),start=vi.spyOn(service.runtime,'start');
    const recovered=await service.invoke('server.action',{id:server.id,action:'retry'});
    expect(recovered).toMatchObject({id:server.id,name:server.name,directory:server.directory,port:server.port,status:accepted?'stopped':'awaiting-eula',eulaAccepted:accepted,runtimeVerified:false});
    expect(recovered.error).toBeUndefined();expect(store.servers()).toHaveLength(1);expect(store.mods(server.id)[0].id).toBe('fixture');
    expect(store.jobs()[0].error).toBeUndefined();expect(install).not.toHaveBeenCalled();expect(start).not.toHaveBeenCalled();
    expect(await contents(server.directory)).toEqual(before);
  });
  it('keeps genuine missing requirements blocked with the current diagnostic and unchanged files',async()=>{
    const server=await fixture();await jar(path.join(server.directory,'mods','mod.jar'),{'fabric.mod.json':JSON.stringify({schemaVersion:1,id:'fixture',version:'1',depends:{missing_library:'>=1'}})});
    const before=await contents(server.directory);
    await expect(service.invoke('server.action',{id:server.id,action:'retry'})).rejects.toThrow(/missing_library/);
    expect(store.server(server.id)).toMatchObject({status:'failed',runtimeVerified:false,eulaAccepted:false});expect(store.server(server.id).error).toContain('missing_library');
    expect(store.servers()).toHaveLength(1);expect(await contents(server.directory)).toEqual(before);
  });
  it('refuses mismatched provenance instead of clearing the failed installation',async()=>{
    const server=await fixture();await fs.writeFile(path.join(server.directory,'.ember-install.json'),JSON.stringify({version:1,kind:'forge',minecraftVersion:'1.12.2'}));
    await expect(service.invoke('server.action',{id:server.id,action:'retry'})).rejects.toThrow(/provenance does not match/);
    expect(store.server(server.id).error).toBe('Old inspection error');expect(store.mods(server.id)).toEqual([]);
  });
  it('does not bless a missing or replaced launch JAR',async()=>{
    const server=await fixture();await fs.writeFile(path.join(server.directory,'server.jar'),'not a ZIP file but deliberately longer than the minimum');
    await expect(service.invoke('server.action',{id:server.id,action:'retry'})).rejects.toThrow(/not a ZIP archive/);
    expect(store.server(server.id).status).toBe('failed');
  });
  it('keeps the existing safe new-instance fallback for incomplete installations',async()=>{
    const server=await fixture();await fs.unlink(path.join(server.directory,'.ember-install.json'));
    store.put('request',server.id,{name:server.name,kind:server.kind,minecraftVersion:server.minecraftVersion});
    const install=vi.spyOn(service.installer,'install').mockRejectedValue(new Error('Fixture deliberately stops before download'));
    const replacement=await service.invoke('server.action',{id:server.id,action:'retry'});
    expect(replacement.id).not.toBe(server.id);expect(replacement.directory).not.toBe(server.directory);expect(replacement.port).not.toBe(server.port);
    expect(replacement.name).toBe(`${server.name} (retry)`);expect(install).toHaveBeenCalledTimes(1);
    expect(await fs.readFile(path.join(server.directory,'world','level.dat'),'utf8')).toBe('original world canary');
  });
});
