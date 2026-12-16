import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {promises as fs} from 'node:fs';
import {buffer} from 'node:stream/consumers';
import path from 'node:path';
import yazl from 'yazl';
import {scanMods} from '../src/main/compatibility/metadata';
import {checkCompatibility} from '../src/main/compatibility/check';
import {legacyForgeClass} from './helpers/legacy-forge-class';

let root:string;
const server={kind:'forge' as const,minecraftVersion:'1.20.1',loaderVersion:'47.4.16',javaVersion:17};
async function zip(entries:Record<string,Buffer|string>){
  const archive=new yazl.ZipFile();
  for(const [file,value] of Object.entries(entries))archive.addBuffer(Buffer.from(value),file);
  const contents=buffer(archive.outputStream); archive.end(); return contents;
}
const jar=async(name:string,entries:Record<string,Buffer|string>)=>fs.writeFile(path.join(root,'mods',name),await zip(entries));
const service='META-INF/services/net.minecraftforge.forgespi.locating.IDependencyLocator';
const locator='org.sinytra.connector.locator.ConnectorLocator';
const pathInJar='META-INF/jarjar/connector-mod.jar';
const forge=(id:string,version:string,more='')=>'modLoader="javafml"\nloaderVersion="[47,)"\n[[mods]]\nmodId="'+id+'"\nversion="'+version+'"\n'+more;
async function bridge(id='connectormod',target=pathInJar){
  const loaderClass='net/fabricmc/loader/api/FabricLoader';
  return {
    'META-INF/MANIFEST.MF':'Manifest-Version: 1.0\r\nEmbedded-Dependencies-Mod: '+target.replace('connector-mod','connector-\r\n mod')+'\r\nFabric-Loader-Version: 0.16.5\r\nAutomatic-Module-Name: org.sinytra.connector\r\n\r\n',
    [service]:locator,[locator.replaceAll('.','/')+'.class']:legacyForgeClass({},{className:locator.replaceAll('.','/')}),
    [loaderClass+'.class']:legacyForgeClass({},{className:loaderClass}),
    [pathInJar]:await zip({'META-INF/mods.toml':forge(id,'1.0.0')})
  };
}
async function issues(){
  const mods=await scanMods(root,[],server.kind,server.minecraftVersion);
  return checkCompatibility(mods,server);
}
beforeEach(async()=>{
  await fs.mkdir('.local/tests',{recursive:true});
  root=await fs.mkdtemp(path.resolve('.local/tests/connector-'));
  await fs.mkdir(path.join(root,'mods'));
  await jar('forgified.jar',{'META-INF/mods.toml':forge('fabric_api','0.92.6','provides=["fabric","fabric-api"]')});
  const child=await zip({'fabric.mod.json':JSON.stringify({id:'nested-lib',version:'1.0',schemaVersion:1})});
  await jar('fabric.jar',{'fabric.mod.json':JSON.stringify({schemaVersion:1,id:'example',version:'2',jars:[{file:'lib.jar'}],depends:{fabricloader:'>=0.16',fabric:'>=0.80','nested-lib':'1.0'}}),'lib.jar':child});
  await jar('extras.jar',{'META-INF/mods.toml':forge('extras','1.2','[[dependencies.extras]]\nmodId="connectormod"\nmandatory=true\nversionRange="[1,)"')});
});
afterEach(async()=>{await fs.rm(root,{recursive:true,force:true});});
describe('Forge Connector packs',()=>{
  it('reads the bound embedded descriptor, loader version, Fabric aliases and nested dependencies',async()=>{
    await jar('bridge.jar',await bridge());
    const results=await issues();
    expect(results.filter(i=>i.severity==='error')).toEqual([]);
    expect(results).toContainEqual(expect.objectContaining({code:'connector-runtime',severity:'warning'}));
  });
  it.each([true,false])('recognizes a cross-referenced NeoForge bridge only when its JarJar version matches (%s)',async correct=>{
    const files:Record<string,string|Buffer>=await bridge();
    const entry='META-INF/jarjar/org.sinytra.connector-2.0.0-mod.jar';
    files['META-INF/services/net.neoforged.neoforgespi.locating.IDependencyLocator']=locator;
    files['META-INF/MANIFEST.MF']='Manifest-Version: 1.0\r\nAutomatic-Module-Name: org.sinytra.connector\r\nFabric-Loader-Version: 0.16.5\r\n\r\n';
    files['META-INF/jarjar/metadata.json']=JSON.stringify({jars:[{path:entry,identifier:{group:'org.sinytra',artifact:'connector-mod'},version:{artifactVersion:correct?'2.0.0':'1.0.0'}}]});
    files[entry]=await zip({'META-INF/neoforge.mods.toml':forge('connector','2.0.0').replace('[47,)','*')});
    delete files[pathInJar]; delete files[service];
    await jar('bridge.jar',files);
    await fs.unlink(path.join(root,'mods/extras.jar'));
    await jar('forgified.jar',{'META-INF/neoforge.mods.toml':forge('fabric_api','0.92.6','provides=["fabric","fabric-api"]').replace('[47,)','*')});
    const target={kind:'neoforge' as const,minecraftVersion:'1.21.1',loaderVersion:'21.1.200',javaVersion:21};
    const mods=await scanMods(root,[],target.kind,target.minecraftVersion);
    const results=checkCompatibility(mods,target);
    if(correct)expect(results.filter(i=>i.severity==='error')).toEqual([]);
    else expect(results).toContainEqual(expect.objectContaining({code:'loader',severity:'error'}));
  });
  it.each([true,false])('links Koremods only through the declared Forge locator (%s)',async correct=>{
    const name='wtf.gofancy.koremods.modlauncher.bootstrap.KoremodsModLocator';
    const inner='koremods-modlauncher-1.0.0-mod.jar';
    await jar('core.jar',{
      'META-INF/MANIFEST.MF':'Manifest-Version: 1.0\r\nImplementation-Title: koremods-modlauncher\r\nAdditional-Dependencies-Mod: '+inner+'\r\n\r\n',
      'META-INF/services/net.minecraftforge.forgespi.locating.IModLocator':correct?name:'other.Unrelated',
      [name.replaceAll('.','/')+'.class']:legacyForgeClass({},{className:name.replaceAll('.','/')}),
      [inner]:await zip({'META-INF/mods.toml':forge('koremods','1.0.0')})
    });
    const mods=await scanMods(root,[],server.kind,server.minecraftVersion);
    expect(mods.some(m=>m.id==='koremods'&&m.version==='1.0.0')).toBe(correct);
  });
  it('still blocks genuine loader version mismatches and missing API projects',async()=>{
    const files=await bridge();
    files['META-INF/MANIFEST.MF']=files['META-INF/MANIFEST.MF'].replace('0.16.5','0.12.0');
    await jar('bridge.jar',files);
    await fs.rename(path.join(root,'mods/forgified.jar'),path.join(root,'mods/forgified.jar.disabled'));
    expect(await issues()).toEqual(expect.arrayContaining([expect.objectContaining({code:'dependency-version',dependencyId:'fabricloader'}),
      expect.objectContaining({code:'missing-dependency',dependencyId:'fabric'})]));
  });
  it.each(['wrong-id','wrong-service','wrong-path','disabled','missing-class'])('never accepts a name or incomplete bridge (%s)',async scenario=>{
    const files:Record<string,Buffer|string>=await bridge(scenario==='wrong-id'?'bogus':'connectormod',scenario==='wrong-path'?'../outside.jar':pathInJar);
    if(scenario==='wrong-service')files[service]='example.Other';
    if(scenario==='missing-class')delete files['net/fabricmc/loader/api/FabricLoader.class'];
    await jar('Connector-1.0.jar'+(scenario==='disabled'?'.disabled':''),files);
    const results=await issues();
    expect(results).toContainEqual(expect.objectContaining({code:'loader',severity:'error'}));
    expect(results).toContainEqual(expect.objectContaining({code:'missing-dependency',dependencyId:'fabric'}));
  });
});
