import { beforeEach,afterEach,expect,it,vi } from 'vitest';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { ServerRecord } from '../src/shared/types';
import { lwjgl3ifyLaunch, validateLwjgl3ifyLaunch } from '../src/main/install/lwjgl3ify';
import { selectJavaForMods } from '../src/main/compatibility/java';
import * as downloads from '../src/main/runtime/downloads';

let stage:string, server:ServerRecord;
const patch='lwjgl3ify-forgePatches.jar';
beforeEach(async()=>{
  await fs.mkdir('.local/tests',{recursive:true});
  stage=await fs.mkdtemp(path.resolve('.local/tests/forge-legacy-launcher-'));
  await fs.mkdir(path.join(stage,'mods'));
  server={kind:'forge',provider:'curseforge',versionId:'release',projectId:'pack',directory:stage,
    minecraftVersion:'1.7.10',loaderVersion:'10.13.4.1614-1.7.10',javaVersion:8} as ServerRecord;
});
afterEach(async()=>{
  vi.restoreAllMocks();
  await fs.rm(stage,{recursive:true,force:true});
});
it('keeps ordinary Forge on Java 8 and ignores launcher files outside the supported target',async()=>{
  expect(await lwjgl3ifyLaunch(server,stage)).toBeUndefined();
  await fs.writeFile(path.join(stage,patch),'foreign');
  expect(await lwjgl3ifyLaunch({...server,provider:undefined},stage)).toBeUndefined();
  expect(await lwjgl3ifyLaunch({...server,minecraftVersion:'1.12.2'},stage)).toBeUndefined();
  expect(selectJavaForMods([],server)).toBe(8);
  await expect(lwjgl3ifyLaunch(server,stage)).rejects.toThrow(/official 3.1.0/);
});
it('pins both artifacts on installation and startup and ignores commands in pack files',async()=>{
  await fs.writeFile(path.join(stage,patch),'fixture');
  await fs.writeFile(path.join(stage,'mods/lwjgl3ify-3.1.0.jar'),'fixture');
  await fs.writeFile(path.join(stage,'java9args.txt'),'@unknown -jar untrusted.jar');
  const verify=vi.spyOn(downloads,'verifyFile').mockResolvedValue(undefined);
  const args=(await lwjgl3ifyLaunch(server,stage))!;
  expect(verify).toHaveBeenCalledTimes(2);
  for(const call of verify.mock.calls)expect(call[1]?.sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(args.slice(-3)).toEqual(['-jar',patch,'nogui']);
  expect(args.some(arg=>arg.includes('untrusted')||arg.startsWith('@'))).toBe(false);
  server.launch={javaPath:'managed',args,cwd:stage};
  expect(selectJavaForMods([],server)).toBe(21);
  await expect(validateLwjgl3ifyLaunch(server)).rejects.toThrow(/configuration/);
  server.javaVersion=21;
  await validateLwjgl3ifyLaunch(server);
  expect(verify).toHaveBeenCalledTimes(4);
  verify.mockRestore();
  await expect(validateLwjgl3ifyLaunch(server)).rejects.toThrow(/official 3.1.0/);
  args.unshift('@other');
  await expect(validateLwjgl3ifyLaunch(server)).rejects.toThrow(/configuration/);
});
