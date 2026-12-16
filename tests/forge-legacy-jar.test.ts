import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { promises as fs, createWriteStream } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import yazl from 'yazl';
import { inspectJar, scanMods } from '../src/main/compatibility/metadata';
import { matchesMixinBooterContainer } from '../src/main/compatibility/forge-legacy';
import { checkCompatibility } from '../src/main/compatibility/check';
import { legacyForgeClass } from './helpers/legacy-forge-class';
import { coreContainerClass, corePluginClass, directContainerClass, mixinBridgeClasses } from './helpers/legacy-core-class';
import { ModTransactions } from '../src/main/compatibility/transactions';
import type { BackupService, CatalogService, DownloadService } from '../src/main/contracts';
import type { ModMetadata,ModRecord,ServerRecord } from '../src/shared/types';

let root:string;
beforeEach(async()=>{await fs.mkdir('.local/tests',{recursive:true});root=await fs.mkdtemp(path.resolve('.local/tests/legacy-jar-'));});
afterEach(async()=>{await fs.rm(root,{recursive:true,force:true});});
async function jar(entries:Record<string,string|Buffer>){const file=path.join(root,'mod.jar'),zip=new yazl.ZipFile();for(const [name,value]of Object.entries(entries))zip.addBuffer(Buffer.from(value),name);zip.end();await pipeline(zip.outputStream,createWriteStream(file));return file;}
const record=(metadata:ModMetadata):ModRecord=>({id:metadata.id,name:metadata.name,version:metadata.version,file:metadata.file,enabled:true,metadata});
const server={kind:'forge' as const,minecraftVersion:'1.12.2',loaderVersion:'14.23.5.2860',javaVersion:8};
describe('legacy Forge archive inspection',()=>{
  it('accepts single-quoted legacy author names without changing the JAR or its dependency constraints',async()=>{
    const source='[{"modid":"pipe","name":"Pipe","authorList":[\'Davenonymous\', "A", \'Test Author\'],"requiredMods":[support],"useDependencyInformation":true}]';
    const file=await jar({'mcmod.info':source,'example/RealMod.class':legacyForgeClass({modid:'pipe'})});
    const before=await fs.readFile(file);
    expect(await inspectJar(file,'forge','1.12.2')).toMatchObject([{id:'pipe',name:'Pipe',depends:{support:'*'}}]);
    expect(await fs.readFile(file)).toEqual(before);
  });
  it.each(['"authorList":[\'no end]','"requiredMods":[\'bad\']','"name":\'Quoted\''])('keeps rejecting unsupported single quotes in %s',async field=>{
    const file=await jar({'mcmod.info':'[{"modid":"pipe",'+field+'}]','example/RealMod.class':legacyForgeClass({modid:'pipe'})});
    await expect(inspectJar(file,'forge','1.12.2')).rejects.toThrow(/Invalid JSON/);
  });
  it.each(['','META-INF/libraries/'])('reads an explicitly contained Maven coremod at %s with a constant Minecraft constraint',async prefix=>{
    const content=await fs.readFile(await jar({'META-INF/MANIFEST.MF':'Manifest-Version: 1.0\nMaven-Artifact: org.example:core:0.12.0\nFMLCorePlugin: example.CorePlugin\n\n',
      'example/CorePlugin.class':corePluginClass(),'example/CoreContainer.class':coreContainerClass({minecraftRange:'[1.12,1.13)'})}));
    const parent={'example/Mod.class':legacyForgeClass({modid:'example',dependencies:'required-after:realcore@[0.12,)'})};
    const file=await jar({...parent,'META-INF/MANIFEST.MF':'Manifest-Version: 1.0\nContainedDeps: core.jar\n\n',[prefix+'core.jar']:content});
    const [mod]=await inspectJar(file,'forge','1.12.2');
    expect(mod.nested).toMatchObject([{id:'realcore',version:'0.12.0',depends:{minecraft:'[1.12,1.13)'}}]);
    expect(checkCompatibility([record(mod)],server).filter(i=>i.severity==='error')).toEqual([]);
    const [other]=await inspectJar(await jar({...parent,[prefix+'core.jar']:content}),'forge','1.12.2');
    expect(checkCompatibility([record(other)],server).some(i=>i.severity==='error'&&i.dependencyId==='realcore')).toBe(true);
  });
  it('recognizes pre-Maven ContainedDeps and defers to the actual extracted file on a rescan',async()=>{
    const inner=await fs.readFile(await jar({'META-INF/MANIFEST.MF':'Manifest-Version: 1.0\nFMLCorePlugin: example.CorePlugin\n\n',
      'example/CorePlugin.class':corePluginClass(),'example/CoreContainer.class':coreContainerClass({})}));
    const outer=await jar({'example/Mod.class':legacyForgeClass({modid:'parent',dependencies:'required-after:realcore@[0.12,)'}),
      'META-INF/MANIFEST.MF':'Manifest-Version: 1.0\nContainedDeps: core.jar\n\n','core.jar':inner});
    await fs.mkdir(path.join(root,'mods'));
    await fs.rename(outer,path.join(root,'mods','parent.jar'));
    const core=path.join(root,'mods','Core.jar');
    const scan=()=>scanMods(root,[],'forge','1.12.2');
    expect((await scan())[0].metadata?.nested).toMatchObject([{id:'realcore',legacyExtractedFile:'core.jar'}]);
    await fs.writeFile(core,inner);
    const extracted=await scan();
    expect(extracted.find(m=>m.id==='parent')?.metadata?.nested).toEqual([]);
    expect(checkCompatibility(extracted,server).filter(i=>i.severity==='error')).toEqual([]);
    await fs.copyFile(await jar({'example/Other.class':legacyForgeClass({modid:'other'})}),core);
    expect(checkCompatibility(await scan(),server).some(i=>i.code==='missing-dependency'&&i.dependencyId==='realcore')).toBe(true);
    await fs.unlink(core);
    expect(checkCompatibility(await scan(),server).filter(i=>i.severity==='error')).toEqual([]);
  });
  it('tolerates one leading UTF-8 byte order mark without rewriting strings or masking syntax errors',async()=>{
    const data=JSON.stringify({id:'example',schemaVersion:1,version:'1',name:'A\uFEFFB'});
    const good=await jar({'fabric.mod.json':'\uFEFF'+data});
    expect((await inspectJar(good,'fabric','1.20.1'))[0].name).toBe('A\uFEFFB');
    const bad=await jar({'fabric.mod.json':'\uFEFF'+data+'}'});
    await expect(inspectJar(bad,'fabric','1.20.1')).rejects.toThrow(/Invalid JSON/);
  });
  it('applies the exact 1.10.2 Forge aliases without broadening other intervals or versions',()=>{
    const target={...server,minecraftVersion:'1.10.2',loaderVersion:'12.18.3.2511'};
    const mod:ModMetadata={id:'example',name:'Example',version:'1',file:'a.jar',loader:'forge',legacyForge:true,
      depends:{Forge:'[12.18.1,)'},environment:'both',breaks:{},provides:[]};
    for(const range of ['[1.9.4]','[1.9,1.9.4]','[1.9.4,1.10)','[1.10]']){
      mod.depends.minecraft=range;
      mod.legacyAcceptedMinecraft=undefined;
      expect(checkCompatibility([record(mod)],target).some(i=>i.code==='dependency-version')).toBe(true);
      mod.legacyAcceptedMinecraft=range;
      expect(checkCompatibility([record(mod)],target).filter(i=>i.severity==='error')).toEqual([]);
    }
    expect(checkCompatibility([record(mod)],server).some(i=>i.severity==='error'&&i.dependencyId==='Forge')).toBe(true);
    mod.depends.minecraft='[1.9,1.10]';
    mod.depends.Forge='[12.18.3.2600,)';
    expect(checkCompatibility([record(mod)],target).filter(i=>i.code==='dependency-version')).toHaveLength(2);
  });
  it.each(['normal','interface','version','dynamic','parser'])('requires matching literal core container getters and empty collections (%s)',async variant=>{
    const file=await jar({'META-INF/MANIFEST.MF':'Manifest-Version: 1.0\nFMLCorePlugin: example.CorePlugin\n\n',
      'example/CorePlugin.class':corePluginClass(),'example/CoreContainer.class':directContainerClass(variant)});
    const mods=await inspectJar(file,'forge','1.12.2');
    if(variant==='normal')expect(mods).toMatchObject([{id:'library',version:'2.6',depends:{minecraft:'[1.12,1.13)'}}]);
    else expect(mods.some(m=>m.id==='library')).toBe(false);
  });
  it.each(['modId','version'] as const)('does not invent an ID or version from a static %s field',async staticField=>{
    const file=await jar({'META-INF/MANIFEST.MF':'Manifest-Version: 1.0\nFMLCorePlugin: example.CorePlugin\n\n',
      'example/CorePlugin.class':corePluginClass(),'example/CoreContainer.class':coreContainerClass({staticField})});
    const mods=await inspectJar(file,'forge','1.10.2');
    if(staticField==='version')expect(mods).toMatchObject([{id:'realcore',version:'unknown'}]);
    else expect(mods.some(m=>m.legacyCoremod)).toBe(false);
  });
  it('does not trust an arbitrary class called by the Minecraft range getter',async()=>{
    const file=await jar({'META-INF/MANIFEST.MF':'Manifest-Version: 1.0\nFMLCorePlugin: example.CorePlugin\n\n',
      'example/CorePlugin.class':corePluginClass(),'example/CoreContainer.class':coreContainerClass({minecraftRange:'[1.12,1.13)',unexpectedCall:true})});
    expect((await inspectJar(file,'forge','1.12.2')).some(m=>m.id==='realcore')).toBe(false);
  });
  it('requires a matching descriptor for standalone 1.10.2 API libraries',async()=>{
    const api=legacyForgeClass({owner:'Author',provides:'independent',apiVersion:'2.4.3'},
      {className:'example/api/package-info',descriptor:'Lnet/minecraftforge/fml/common/API;'});
    for(const id of ['independent','unrelated']){
      const file=await jar({'example/api/package-info.class':api,'mcmod.info':JSON.stringify([{modid:id,version:'ignored'}])});
      const mods=await inspectJar(file,'forge','1.10.2');
      expect(mods.some(m=>m.id==='independent'&&m.version==='2.4.3')).toBe(id==='independent');
      expect((await inspectJar(file,'forge','1.12.2')).some(m=>m.id==='independent')).toBe(false);
    }
  });
  it('does not widen an explicit Minecraft dependency that matches a rewritten accepted range',async()=>{
    const target={...server,minecraftVersion:'1.10.2',loaderVersion:'12.18.3.2511'};
    for (const strict of [true,false]){
      const file=await jar({'example/RealMod.class':legacyForgeClass({modid:'example',version:'1',
        acceptedMinecraftVersions:'[1.9.4]',dependencies:strict?'required-after:minecraft@[1.9.4]':''})});
      const mods=await inspectJar(file,'forge','1.10.2');
      expect(mods).toHaveLength(1);
      expect(checkCompatibility(mods.map(record),target).some(i=>i.code==='dependency-version')).toBe(strict);
    }
  });
  it('requires each known MixinBooter container to be paired with its own dependency parser',()=>{
    const pairs=[
      ['81ac8a677c8a541cfc40dd34e14b68fbdaaeda3a18aacf5537dbd8b08f7cf245','13a1b31fe8efc8086053ffa8086cf877cf4af205b21d149826e317b18f5169a5'],
      ['96a2a74da6e6dcc9a90dbd012b44a2377802015d850effea0c73c6633e899365','99ba9fd04b8897379e8dad516abdf4c0afe0af46782b72ea4e7d603276de2a62']
    ];
    for(const [container,companion] of pairs){
      expect(matchesMixinBooterContainer(container,companion)).toBe(true);
      expect(matchesMixinBooterContainer(container,'0'.repeat(64))).toBe(false);
    }
    expect(matchesMixinBooterContainer(pairs[0][0],pairs[1][1])).toBe(false);
  });
  it('does not mix 1.10 and 1.11 optional loader constraints',()=>{
    const target={...server,minecraftVersion:'1.10.2',loaderVersion:'12.18.3.2422'};
    const mod:ModMetadata={id:'both',name:'Both',version:'1',file:'both.jar',loader:'forge',legacyForge:true,
      legacyAcceptedMinecraft:'[1.10]',depends:{minecraft:'[1.10]'},optionalDependencies:{Forge:'[12.18.2.2116,)',forge:'[13.20,)'},environment:'both',breaks:{},provides:[]};
    expect(checkCompatibility([record(mod)],target).filter(i=>i.severity==='error')).toEqual([]);
    mod.depends.forge='[13.20,)';
    expect(checkCompatibility([record(mod)],target)).toContainEqual(expect.objectContaining({code:'missing-dependency',dependencyId:'forge'}));
  });
  it.each(['owner','wrong'])('uses only a package-level API declaration from its owner (%s)',async owner=>{
    const api=legacyForgeClass({owner,provides:'exampleapi',apiVersion:'1.1.0'},{className:'example/api/package-info',descriptor:'Lnet/minecraftforge/fml/common/API;'});
    const [mod]=await inspectJar(await jar({'example/Mod.class':legacyForgeClass({modid:'owner',dependencies:'required-after:exampleapi@[1.0,1.2)'}),
      'example/api/package-info.class':api}),'forge','1.12.2');
    expect(checkCompatibility([record(mod)],server).some(i=>i.severity==='error'&&i.dependencyId==='exampleapi')).toBe(owner!=='owner');
    if(owner==='owner')expect(mod.nested).toMatchObject([{id:'exampleapi',version:'1.1.0'}]);
  });
  it('reads a legacy mcversion in paired curly quotes without loosening dependency parsing or editing the JAR',async()=>{
    const source='[{"modid":"fixture","name":"Keep \u201c1.2\u201d","version":"0.8.7","mcversion": \u201c1.12-1.12.1\u201d,"authorList":[Example]}]';
    const file=await jar({'mcmod.info':source,'example/Fixture.class':legacyForgeClass({modid:'fixture',dependencies:'required-after:library@[2,)'})});
    const before=await fs.readFile(file);
    expect(await inspectJar(file,'forge','1.12.2')).toMatchObject([{id:'fixture',name:'Keep \u201c1.2\u201d',depends:{library:'[2,)'}}]);
    expect(await fs.readFile(file)).toEqual(before);
  });
  it.each(['"mcversion":\u201c1.12','"mcversion":\u201cbad\u201d','"dependencies":[\u201c1.12\u201d]','"modid":\u201c123\u201d'])('keeps rejecting malformed legacy field %s',async field=>{
    const file=await jar({'mcmod.info':'[{"name":"test",'+field+'}]','example/Fixture.class':legacyForgeClass({modid:'fixture'})});
    await expect(inspectJar(file,'forge','1.12.2')).rejects.toThrow(/Invalid JSON/);
  });
  it('reads bare IDs in an Extra Alchemy dependency list while keeping the real annotation range',async()=>{
    const source='[{"modid":"extraalchemy","name":"Extra Alchemy","description":"Text with \\"dependencies\\": [fake]","dependencies":[minerva]}]';
    const file=await jar({'example/Mod.class':legacyForgeClass({modid:'extraalchemy',dependencies:'required-after:minerva@[1.0.13,)'}),'mcmod.info':source});
    const bytes=await fs.readFile(file);
    const [mod]=await inspectJar(file,'forge','1.12.2');
    expect(mod.depends).toEqual({minerva:'[1.0.13,)'});
    expect(checkCompatibility([record(mod)],server)).toContainEqual(expect.objectContaining({code:'missing-dependency',dependencyId:'minerva',severity:'error'}));
    expect(await fs.readFile(file)).toEqual(bytes);
  });
  it('preserves metadata-required and optional IDs in mixed bare and quoted lists',async()=>{
    const info='{"modList":[{"modid":"fixture","name":"A [bare] label","useDependencyInformation":true,"requiredMods": [lib_one,"other@[1,)",more-libs],"dependencies":[maybe],"dependants":[api.external]}]}';
    const [mod]=await inspectJar(await jar({'example/Mod.class':legacyForgeClass({modid:'fixture'}),'mcmod.info':info}),'forge','1.12.2');
    expect(mod).toMatchObject({name:'A [bare] label',depends:{lib_one:'*',other:'[1,)','more-libs':'*'},optionalDependencies:{maybe:'*','api.external':'*'}});
  });
  it('reads JEI Area Fixer’s bare author without changing the JAR or its required dependencies',async()=>{
    const info='[{"modid":"jei_area_fixer","name":"JEI Area Fixer","authorList": [ZZZank],"credits":"ZZZank"}]';
    const file=await jar({'example/Mod.class':legacyForgeClass({modid:'jei_area_fixer',dependencies:'required-after:jei@[4,)'}),'mcmod.info':info});
    const before=await fs.readFile(file);
    const [mod]=await inspectJar(file,'forge','1.12.2');
    expect(mod).toMatchObject({id:'jei_area_fixer',name:'JEI Area Fixer',depends:{jei:'[4,)'}});
    expect(checkCompatibility([record(mod)],server)).toContainEqual(expect.objectContaining({code:'missing-dependency',dependencyId:'jei'}));
    expect(await fs.readFile(file)).toEqual(before);
  });
  it.each(['"name":unquoted','"authors":[unknown]','"authorList":[first last]','"authorList":[name,]','"authorList":[bad:syntax]','"dependencies":[foo bar]','"dependencies":[foo,]','"dependencies":[bad:syntax]'])('rejects unrelated malformed legacy fields %s',async field=>{
    const file=await jar({'example/Mod.class':legacyForgeClass({modid:'fixture'}),'mcmod.info':'[{"modid":"fixture","requiredMods":[minerva],'+field+'}]'});
    await expect(inspectJar(file,'forge','1.12.2')).rejects.toThrow('Invalid JSON in mod.jar!/mcmod.info');
  });
  it.each(['"dependencies":[minerva]','"authorList":[ZZZank]'])('rejects unquoted lists in Fabric metadata %s',async field=>{
    const file=await jar({'fabric.mod.json':'{"id":"fixture","version":"1",'+field+'}'});
    await expect(inspectJar(file,'fabric')).rejects.toThrow('Invalid JSON in mod.jar!/fabric.mod.json');
  });
  it('uses annotated legacy mods before dormant newer TOML and ignores display-only placeholder IDs/MC versions',async()=>{
    const file=await jar({'example/Mod.class':legacyForgeClass({modid:'actual',version:'2',acceptedMinecraftVersions:'[1.12]'}),'mcmod.info':'[{"modid":"examplemod","version":"0","mcversion":"1.9.4"}]','META-INF/mods.toml':'modLoader="javafml"\nloaderVersion="[25,)"\n[[mods]]\nmodId="modern"\nversion="1"'});
    const mods=await inspectJar(file,'forge','1.12.2');
    expect(mods).toHaveLength(1);expect(mods[0]).toMatchObject({id:'actual',version:'2',legacyForge:true,depends:{minecraft:'[1.12,1.12.2]'}});expect(mods[0].languageLoader).toBeUndefined();
    expect(checkCompatibility(mods.map(record),server).filter(issue=>issue.severity==='error')).toEqual([]);
    expect((await inspectJar(file,'forge','1.13.2'))[0]).toMatchObject({id:'modern',languageLoader:{id:'javafml',range:'[25,)'}});
  });
  it('does not invent a mod from an unused mcmod.info entry',async()=>{
    const [mod]=await inspectJar(await jar({'mcmod.info':'[{"modid":"examplemod","name":"Placeholder","version":"1","requiredMods":["Forge"]}]'}),'forge','1.12.2');
    expect(mod.loader).toBe('unknown');expect(mod.id).not.toBe('examplemod');expect(mod.depends).toEqual({});
  });
  it('matches Forge class discovery without hiding real duplicate declarations',async()=>{
    const entry=legacyForgeClass({modid:'scala_mod'});
    const [mod]=await inspectJar(await jar({'example/Mod.class':entry,'example/Mod$.class':entry,'__MACOSX/example/Mod.class':entry}),'forge','1.12.2');
    expect(mod.id).toBe('scala_mod');
    const duplicate=await inspectJar(await jar({'example/Mod.class':entry,'example/Other.class':entry}),'forge','1.12.2');
    expect(checkCompatibility(duplicate.map(record),server).some(issue=>issue.code==='duplicate'&&issue.severity==='error')).toBe(true);
  });
  it('honors manifest discovery exclusions and the presence of the coremod FML marker',async()=>{
    const entry=legacyForgeClass({modid:'actual'});
    for(const manifest of ['ModSide: CLIENT','TweakClass: example.Tweaker','ModType: OTHER','FMLCorePlugin: example.Plugin']){
      const mods=await inspectJar(await jar({'example/Mod.class':entry,'META-INF/MANIFEST.MF':`Manifest-Version: 1.0\r\n${manifest}\r\n\r\n`,'mcmod.info':'[{"modid":"unused"}]'}),'forge','1.12.2');
      expect(mods.some(mod=>mod.id==='actual')).toBe(false);
    }
    const [mod]=await inspectJar(await jar({'example/Mod.class':entry,'META-INF/MANIFEST.MF':'Manifest-Version: 1.0\r\nFMLCorePlugin: example.Plugin\r\nFMLCorePluginContainsFMLMod: false\r\n\r\n'}),'forge','1.12.2');
    expect(mod.id).toBe('actual');
  });
  it('excludes client-only legacy containers while preserving a server mod in the same JAR',async()=>{
    const mods=await inspectJar(await jar({'example/Client.class':legacyForgeClass({modid:'client',clientSideOnly:true,dependencies:'required-after:missing_client_library'}),'example/Server.class':legacyForgeClass({modid:'server',serverSideOnly:true})}),'forge','1.12.2');
    const issues=checkCompatibility(mods.map(record),server);
    expect(mods).toHaveLength(2);expect(issues.filter(issue=>issue.severity==='error')).toEqual([]);expect(issues.some(issue=>issue.code==='environment-dependency'&&issue.modId==='client')).toBe(true);
  });
  it('reads version.properties only for actual annotated IDs',async()=>{
    const [mod]=await inspectJar(await jar({'example/Mod.class':legacyForgeClass({modid:'actual'}),'version.properties':'actual.version=3.2\nexamplemod.version=9\n'}),'forge','1.12.2');
    expect(mod).toMatchObject({id:'actual',version:'3.2'});
  });
  it('resolves only the container declared by the manifest-selected plugin and retains its runtime warning',async()=>{
    const entries={'META-INF/MANIFEST.MF':'Manifest-Version: 1.0\r\nFMLCorePlugin: example.Core\r\n Plugin\r\n\r\n','example/CorePlugin.class':corePluginClass({conditional:true,classLiteral:true}),'example/CoreContainer.class':coreContainerClass(),'example/Unreachable.class':coreContainerClass({id:'unreachable',className:'example/Unreachable'})};
    const [mod]=await inspectJar(await jar(entries),'forge','1.12.2');
    expect(mod).toMatchObject({id:'realcore',legacyCoremod:{plugin:'example.CorePlugin',container:'example.CoreContainer',conditional:true}});
    expect(checkCompatibility([record(mod)],server).some(issue=>issue.code==='legacy-coremod-runtime'&&issue.severity==='warning')).toBe(true);
    const unbound=await inspectJar(await jar({...entries,'example/CoreContainer.class':coreContainerClass({className:'example/Wrong'})}),'forge','1.12.2');
    expect(unbound.some(item=>item.id==='realcore'||item.id==='unreachable')).toBe(false);
  });
  it('requires a Mixin launch bridge and a bound plugin, while preserving the runtime-only registration warning',async()=>{
    const manifest='Manifest-Version: 1.0\r\nTweakClass: org.spongepowered.asm.launch.MixinTweaker\r\nFMLCorePlugin: example.CorePlugin\r\nFMLCorePluginContainsFMLMod: true\r\n';
    const entries={'META-INF/MANIFEST.MF':manifest+'\r\n','example/CorePlugin.class':corePluginClass(),'example/CoreContainer.class':coreContainerClass({displayFields:true}),'example/Unused.class':legacyForgeClass({modid:'unused'})};
    const bridge=mixinBridgeClasses();
    const mods=await inspectJar(await jar({...entries,...bridge}),'forge','1.12.2');
    expect(mods).toHaveLength(1);
    expect(mods[0]).toMatchObject({id:'realcore',version:'0.12.0',legacyCoremod:{conditional:true}});
    expect(checkCompatibility(mods.map(record),server)).toContainEqual(expect.objectContaining({severity:'warning',code:'legacy-coremod-runtime'}));
    for(const files of [
      entries,
      {...entries,...bridge,'META-INF/MANIFEST.MF':manifest+'ModSide: CLIENT\r\n\r\n'},
      {...entries,...bridge,'META-INF/MANIFEST.MF':manifest.replace('org.spongepowered.asm.launch.MixinTweaker','other.Tweaker')+'\r\n'},
      {...entries,...bridge,'example/CoreContainer.class':coreContainerClass({dynamicRequirements:true})},
      {...entries,...bridge,'example/CorePlugin.class':corePluginClass({noContainer:true})},
    ]) {
      expect((await inspectJar(await jar(files),'forge','1.12.2')).some(mod=>mod.id==='realcore'||mod.id==='unused')).toBe(false);
    }
  });
  describe('regular mods in 1.12.2 Mixin tweaker archives',()=>{
    const header='Manifest-Version: 1.0\r\nTweakClass: org.spongepowered.asm.launch.MixinTweaker\r\nFMLCorePlugin: example.CorePlugin\r\nFMLCorePluginContainsFMLMod: true\r\nForceLoadAsMod: true\r\n';
    const entries=(manifest=header,version='1.5.3')=>({
      'META-INF/MANIFEST.MF':manifest+'\r\n',
      'example/CorePlugin.class':corePluginClass({noContainer:true}),
      'example/RealMod.class':legacyForgeClass({modid:'examplelibrary',version,acceptedMinecraftVersions:'[1.12.2]'}),
      'mcmod.info':'[{"modid":"examplelibrary","name":"Example","version":"1.0"},{"modid":"decoy"}]'
    });
    const addon=record({id:'addon',name:'Addon',version:'1',file:'addon.jar',loader:'forge',legacyForge:true,environment:'both',provides:[],depends:{examplelibrary:'[1.5.1,)'},breaks:{}});
    it.each([true,false])('rescans the real @Mod class whether the launcher is bundled or shared (%s)',async bundled=>{
      const mods=await inspectJar(await jar({...entries(header.replace('AsMod: true','AsMod: TrUe')),...(bundled?mixinBridgeClasses():{})}),'forge','1.12.2');
      expect(mods).toMatchObject([{id:'examplelibrary',version:'1.5.3',legacyForge:true}]);
      expect(checkCompatibility([addon,...mods.map(record)],server).filter(i=>i.severity==='error')).toEqual([]);
      expect(checkCompatibility([addon,{...record(mods[0]),enabled:false}],server)).toContainEqual(expect.objectContaining({severity:'error',dependencyId:'examplelibrary'}));
    });
    it('still rejects real version mismatches',async()=>{
      const mods=await inspectJar(await jar(entries(header,'1.5.0')),'forge','1.12.2');
      expect(checkCompatibility([addon,...mods.map(record)],server)).toContainEqual(expect.objectContaining({code:'dependency-version',dependencyId:'examplelibrary'}));
    });
    it('keeps the plugin container and regular mod as separate declarations',async()=>{
      const file=await jar({...entries(),...mixinBridgeClasses(),'example/CorePlugin.class':corePluginClass(),'example/CoreContainer.class':coreContainerClass()});
      expect((await inspectJar(file,'forge','1.12.2')).map(m=>m.id).sort()).toEqual(['examplelibrary','realcore']);
    });
    it('rejects inactive, client-only, fake, misplaced and unrelated classes',async()=>{
      const {'example/CorePlugin.class':plugin,...noPlugin}=entries();
      const {'example/RealMod.class':main,...noMod}=entries();
      for (const bad of [noPlugin,noMod,{...noMod,'fake/RealMod.class':main},
        {...entries(),'example/CorePlugin.class':corePluginClass({className:'example/Wrong'})},
        entries(header.replace('AsMod: true','AsMod: false')),
        entries(header.replace('FMLCorePluginContainsFMLMod','Unrelated')),
        entries(header.replace('MixinTweaker','OtherTweaker')),
        entries(header+'ModSide: CLIENT\r\n'),entries(header+'ModType: OTHER\r\n'),
        entries(header.replace('ForceLoadAsMod: true','\r\nName: section\r\nForceLoadAsMod: true'))
      ]){
        const mods=await inspectJar(await jar(bad),'forge','1.12.2');
        expect(mods.some(m=>m.id==='examplelibrary')).toBe(false);
        expect(checkCompatibility([addon,...mods.map(record)],server)).toContainEqual(expect.objectContaining({code:'missing-dependency',dependencyId:'examplelibrary'}));
      }
    });
  });
  it('compares the SpongeForge release component only when MixinBooter requests it',()=>{
    const versionCheck:ModMetadata={id:'mixinbooter',name:'MixinBooter',file:'loader.jar',version:'9.4',loader:'forge',environment:'unknown',depends:{},optionalDependencies:{spongeforge:'[7.4.8,)'},breaks:{},provides:[],legacyCoremod:{plugin:'zone.rong.mixinbooter.MixinBooterPlugin',container:'Container',conditional:true}};
    const errors=(version?:string)=>checkCompatibility([record(versionCheck),...version?[record({...versionCheck,id:'spongeforge',version,legacyCoremod:undefined,optionalDependencies:{}})]:[]],server).filter(i=>i.severity==='error');
    expect(errors()).toEqual([]);
    expect(errors('1.12.2-2838-7.4.8-RC1')).toEqual([]);
    expect(errors('1.12.2-2838-7.4.7')).toContainEqual(expect.objectContaining({code:'dependency-version',dependencyId:'spongeforge'}));
  });
  it('ignores unreferenced and client-excluded core containers',async()=>{
    const entries={'example/CorePlugin.class':corePluginClass(),'example/CoreContainer.class':coreContainerClass()};
    expect((await inspectJar(await jar(entries),'forge','1.12.2')).some(mod=>mod.id==='realcore')).toBe(false);
    const file=await jar({...entries,'META-INF/MANIFEST.MF':'Manifest-Version: 1.0\r\nFMLCorePlugin: example.CorePlugin\r\nModSide: CLIENT\r\n\r\n'});
    expect((await inspectJar(file,'forge','1.12.2')).some(mod=>mod.id==='realcore')).toBe(false);
  });
  it('preserves required and optional present-version checks, including additional AND constraints',async()=>{
    const [mod]=await inspectJar(await jar({'example/Mod.class':legacyForgeClass({modid:'actual',dependencies:'required-after:core@[1,);required-after:core@(,3);after:optional@[2,)'})}),'forge','1.12.2');
    const library=(id:string,version:string)=>record({...mod,id,version,depends:{},optionalDependencies:{},legacyDependencyConstraints:[]});
    const errors=(libraries:ModRecord[])=>checkCompatibility([record(mod),...libraries],server).filter(issue=>issue.severity==='error');
    expect(errors([]).some(issue=>issue.code==='missing-dependency'&&issue.dependencyId==='core')).toBe(true);
    expect(errors([library('core','2')])).toEqual([]);
    expect(errors([library('core','4')]).some(issue=>issue.code==='dependency-version')).toBe(true);
    expect(errors([library('core','2'),library('optional','1')]).some(issue=>issue.dependencyId==='optional')).toBe(true);
    expect(errors([library('core','2'),library('optional','2')])).toEqual([]);
  });
  it('rejects an annotation-only legacy mod on a modern Forge server',async()=>{
    const [mod]=await inspectJar(await jar({'example/Mod.class':legacyForgeClass({modid:'actual'}),'mcmod.info':'[]'}),'forge','1.20.1');
    expect(checkCompatibility([record(mod)],{...server,minecraftVersion:'1.20.1',loaderVersion:'47.4.20',javaVersion:17}).some(issue=>issue.code==='legacy-forge'&&issue.severity==='error')).toBe(true);
  });
  it('invalidates cached results from changed bytes and isolates callers from cached metadata',async()=>{
    const entry=(version:string)=>({'example/Mod.class':legacyForgeClass({modid:'actual',version,dependencies:'required-after:core@[1,)'})});
    const file=await jar(entry('1')),timestamp=await fs.stat(file);
    const [first]=await inspectJar(file,'forge','1.12.2');first.depends.core='*';
    expect((await inspectJar(file,'forge','1.12.2'))[0].depends.core).toBe('[1,)');
    await jar(entry('2'));await fs.utimes(file,timestamp.atime,timestamp.mtime);
    expect((await inspectJar(file,'forge','1.12.2'))[0].version).toBe('2');
  });
  it('still blocks adding a new standalone client-only JAR before backup or mutation',async()=>{
    const file=await jar({'example/Client.class':legacyForgeClass({modid:'client',clientSideOnly:true})});
    const directory=path.join(root,'server');await fs.mkdir(path.join(directory,'mods'),{recursive:true});await fs.writeFile(path.join(directory,'world-canary'),'untouched');
    const instance:ServerRecord={...server,id:'server',name:'Server',directory,status:'stopped',port:25565,minMemory:256,maxMemory:1024,eulaAccepted:false,runtimeVerified:false,createdAt:new Date().toISOString(),jvmArgs:[]};
    const create=vi.fn(),save=vi.fn();
    const transactions=new ModTransactions({catalog:{} as CatalogService,downloads:{} as DownloadService,backups:{create} as unknown as BackupService,saveMods:save,saveBackup:vi.fn()});
    await expect(transactions.local(instance,[],file)).rejects.toThrow(/only client-side mods/);
    expect(create).not.toHaveBeenCalled();expect(save).not.toHaveBeenCalled();expect(await fs.readdir(path.join(directory,'mods'))).toEqual([]);expect(await fs.readFile(path.join(directory,'world-canary'),'utf8')).toBe('untouched');
  });
});
