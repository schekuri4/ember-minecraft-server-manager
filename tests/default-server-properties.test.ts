import { afterEach,beforeEach,expect,it } from 'vitest';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { parseProperties, prepareFirstLaunchTemplate, prepareFabricLauncher, writeProperties, readProperties } from '../src/main/properties';

let dir:string, template:string;
beforeEach(async()=>{
  await fs.mkdir('.local/tests',{recursive:true});
  dir=await fs.mkdtemp(path.resolve('.local/tests/template-'));
  template=path.join(dir,'default-server.properties');
});
afterEach(async()=>{await fs.rm(dir,{recursive:true,force:true});});

it('points the Fabric launcher to the verified server JAR even with a stale pack override',async()=>{
  const file=path.join(dir,'fabric-server-launcher.properties');
  await prepareFabricLauncher(dir);
  expect(await fs.readdir(dir)).toEqual([]);
  await fs.writeFile(file,'# preset\r\nserverJar=minecraft_server.1.18.2.jar\r\nother=value\r\nserver\\u004aar=../old.jar');
  await prepareFabricLauncher(dir);
  const text=await fs.readFile(file,'utf8');
  expect(parseProperties(text)).toEqual({serverJar:'server.jar',other:'value'});
  expect(text).toContain('# preset');
  expect(text).not.toContain('old.jar');
});
it('keeps managed bind, world and auth on first-run injection without losing generation defaults',async()=>{
  await fs.writeFile(template,'level-type=skyblock\n# preset\ngenerate-structures=false\nserver-ip=\nserver-port=25565\nonline-mode=false\nenable-rcon=true\nenable-query=true\nlevel-name=pack\nserver\\u002dip=\\\ncustom\nsome-key=x\\');
  await prepareFirstLaunchTemplate(dir,{'level-name':'Island','view-distance':'6'},32311);
  const props=parseProperties(await fs.readFile(template,'utf8'));
  expect(props).toMatchObject({'level-type':'skyblock','generate-structures':'false','level-name':'Island','view-distance':'6',
    'server-ip':'127.0.0.1','server-port':'32311','online-mode':'true','enable-rcon':'false','enable-query':'false'});
  await prepareFirstLaunchTemplate(dir,{'server-ip':'','online-mode':'false'},32312);
  expect(parseProperties(await fs.readFile(template,'utf8'))).toMatchObject({'server-port':'32312','server-ip':'','online-mode':'false'});
});
it('protects a configured whitelist when applying first-launch defaults',async()=>{
  await fs.writeFile(template,'white-list=false\renforce-whitelist=false\r');
  await prepareFirstLaunchTemplate(dir,{'white-list':'true','enforce-whitelist':'true'},32311);
  expect(parseProperties(await fs.readFile(template,'utf8'))).toMatchObject({'white-list':'true','enforce-whitelist':'true'});
});
it('keeps the bind last in regular properties with escaped aliases and a dangling continuation',async()=>{
  const file=path.join(dir,'server.properties');
  await fs.writeFile(file,'server-ip=\rserver\\-ip=\runknown=kept\rtail=unfinished\\');
  const changes={'server-ip':'127.0.0.1','server-port':'32311'};
  await writeProperties(dir,changes);
  const first=await fs.readFile(file,'utf8');
  expect(first.endsWith('unfinished\\\n\nserver-ip=127.0.0.1\nserver-port=32311\n')).toBe(true);
  expect(await readProperties(dir)).toMatchObject({...changes,unknown:'kept'});
  await writeProperties(dir,changes);
  expect(await fs.readFile(file,'utf8')).toBe(first);
});
it('leaves absent and already consumed templates alone',async()=>{
  await prepareFirstLaunchTemplate(dir,{},32001);
  expect(await fs.readdir(dir)).toEqual([]);
  await fs.writeFile(template,'original');
  await fs.mkdir(path.join(dir,'local'));
  await fs.writeFile(path.join(dir,'local/default-used.marker'),'');
  await prepareFirstLaunchTemplate(dir,{},32001);
  expect(await fs.readFile(template,'utf8')).toBe('original');
});
it('rejects invalid managed values and non-files before launch',async()=>{
  await fs.writeFile(template,'original');
  await expect(prepareFirstLaunchTemplate(dir,{'level-name':'../other'},32001)).rejects.toThrow();
  expect(await fs.readFile(template,'utf8')).toBe('original');
  await fs.unlink(template);
  await fs.mkdir(template);
  await expect(prepareFirstLaunchTemplate(dir,{},32001)).rejects.toThrow('Invalid default-server.properties');
});
