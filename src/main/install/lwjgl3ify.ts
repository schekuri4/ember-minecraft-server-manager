import { lstat } from 'node:fs/promises';
import type { ServerRecord } from '../../shared/types';
import { safePath } from '../files/safety';
import { verifyFile } from '../runtime/downloads';

// Published asset digests and dedicated server entry point from
// https://github.com/GTNewHorizons/lwjgl3ify/releases/tag/3.1.0
// https://github.com/GTNewHorizons/lwjgl3ify/blob/3.1.0/README.MD
const launcher='lwjgl3ify-forgePatches.jar';
const assets=[
  [launcher,7907045,'d23da7c37b2787b7b5581d40eac04df86550a053b1a850f42107115f59d75699'],
  ['mods/lwjgl3ify-3.1.0.jar',8281686,'ca1b5a8cbc2312189b722e0352f7eea22247ac8bfc639bdd5de3313071baf0c1']
] as const;

// Explicit Windows module access required by the verified launcher. No pack
// script, JVM argument file or value from the downloaded manifest is invoked.
const basePackages=[
  'java.io','java.lang.invoke','java.lang.ref','java.lang.reflect','java.lang','java.net.spi','java.net',
  'java.nio.channels','java.nio.charset','java.nio.file','java.nio','java.text','java.time.chrono',
  'java.time.format','java.time.temporal','java.time.zone','java.time','java.util.concurrent.atomic',
  'java.util.concurrent.locks','java.util.jar','java.util.zip','java.util','jdk.internal.loader',
  'jdk.internal.misc','jdk.internal.ref','jdk.internal.reflect','sun.nio.ch',
];
const opens=[
  ...basePackages.map(pkg=>'java.base/'+pkg),
  'java.desktop/com.sun.imageio.plugins.png','java.desktop/sun.awt.image','java.desktop/sun.awt',
  'java.sql.rowset/javax.sql.rowset.serial','jdk.dynalink/jdk.dynalink.beans',
];
const args=[
  '-Dfile.encoding=UTF-8',
  '-Djava.system.class.loader=com.gtnewhorizons.retrofuturabootstrap.RfbSystemClassLoader',
  ...opens.flatMap(pkg=>['--add-opens',pkg+'=ALL-UNNAMED']),
  '--add-opens','jdk.naming.dns/com.sun.jndi.dns=ALL-UNNAMED,java.naming',
  '-jar',launcher,'nogui'
];
function target(server:ServerRecord) {
  return server.kind==='forge' && server.minecraftVersion==='1.7.10' &&
    server.loaderVersion==='10.13.4.1614-1.7.10' && !!server.provider && !!server.projectId && !!server.versionId;
}

export function usesLwjgl3ify(server: ServerRecord) {
  const command=server.launch?.args;
  return target(server)&&!!command&&command.length===args.length&&command.every((arg,i)=>arg===args[i]);
}

async function verifyAssets(root:string) {
  for(const [name,size,sha256] of assets){
    const file=await safePath(root,name);
    if(!(await lstat(file)).isFile()) throw new Error('LWJGL3ify requires regular JAR files.');
    try{await verifyFile(file,{sha256},size);}
    catch{throw new Error('The LWJGL3ify launcher and mod must match the official 3.1.0 release. No pack launcher was run.');}
  }
}

export async function lwjgl3ifyLaunch(server: ServerRecord, stage: string) {
  if(!target(server))return;
  try{await lstat(await safePath(stage,launcher));}
  catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return;throw error;}
  await verifyAssets(stage);
  return [...args];
}

export async function validateLwjgl3ifyLaunch(server: ServerRecord) {
  if(!server.launch?.args.includes(launcher))return;
  if(!usesLwjgl3ify(server)||server.javaVersion!==21)throw new Error('Invalid LWJGL3ify launch configuration.');
  await verifyAssets(server.directory);
}
