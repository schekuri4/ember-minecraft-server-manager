import type { CatalogProject, CatalogVersion, Provider, ServerKind } from '../src/shared/types';
import type { CatalogService } from '../src/main/contracts';

/** A reader on Windows (for example, a progress monitor) can briefly
 * block an atomic replacement. Never delete the previous report first. */
export async function replaceReport(commit:()=>Promise<void>,wait:(ms:number)=>Promise<unknown>){
  for(let attempt=0;;attempt++){
    try { await commit(); return; }
    catch(error){
      const code=(error as NodeJS.ErrnoException).code??'';
      if(!['EPERM','EBUSY','EACCES'].includes(code)||attempt>=12)throw error;
      await wait(Math.min(20*2**attempt,500));
    }
  }
}

export type RankedPack = {
  provider: Provider; rank:number; title:string; projectId:string; downloads:number;
  status:'queued'|'client-only'|'restricted'|'unavailable'|'metadata-error';
  versionId?:string; release?:string; loader?:ServerKind; minecraftVersion?:string; serverArchive?:boolean;
};

export function rankRelease(project:CatalogProject, rank:number, versions:CatalogVersion[]): RankedPack {
  const info={provider:project.provider,rank,projectId:project.id,title:project.title,downloads:project.downloads};
  if(project.serverSide==='unsupported')return {...info,status:'client-only'};
  const candidates=versions.filter(v=>v.provider===project.provider&&v.projectId===project.id&&
    v.files.some(f=>/\.(mrpack|zip)$/i.test(f.name))).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt));
  const release=candidates.find(v=>v.releaseType==='release')??candidates[0];
  if(!release)return {...info,status:'unavailable'};
  const archive=release.files.find(f=>f.primary&&/\.(mrpack|zip)$/i.test(f.name))??release.files.find(f=>/\.(mrpack|zip)$/i.test(f.name));
  // Many old CurseForge files omit the loader tag. The installer reads the
  // authoritative loader and Minecraft version from the selected archive.
  const loader=release.loaders.find(l=>['fabric','forge','neoforge','quilt'].includes(l)) as ServerKind|undefined;
  const minecraftVersion=release.gameVersions.find(v=>/^\d+\.\d+(?:\.\d+)?$/.test(v))??release.gameVersions[0];
  return {...info,versionId:release.id,release:release.name,loader:loader??'vanilla',minecraftVersion,
    serverArchive:!!release.serverPackFileId,status:!archive?.url?'restricted':minecraftVersion?'queued':'unavailable'};
}

/** Catalog positions and current download counters can differ. Preserve
 * provider ranks for auditing, but prefer the higher count within a batch. */
export function rankQueue(rows: RankedPack[]) {
  return rows.filter(row=>row.status==='queued').sort((a,b)=>
    a.provider.localeCompare(b.provider) || b.downloads-a.downloads || a.rank-b.rank);
}

/** Keep each provider's original positions, including projects we cannot launch. */
export async function rankedPacks(catalog:Pick<CatalogService,'search'|'versions'>,provider:Provider,offset:number,limit:number){
  const rows:RankedPack[]=[];
  while(rows.length<limit){
    const page=await catalog.search({provider,type:'modpack',query:'',sort:'downloads',offset:offset+rows.length,limit:Math.min(50,limit-rows.length)});
    if(!page.projects.length)break;
    const batch: RankedPack[]=[];
    for(let i=0;i<page.projects.length;i+=3){
      const group=await Promise.all(page.projects.slice(i,i+3).map(async (project,j):Promise<RankedPack>=>{
        const rank=offset+rows.length+i+j+1;
        try{
          const versions=project.serverSide==='unsupported'?[]:await catalog.versions(provider,project.id);
          return rankRelease(project,rank,versions);
        }catch{
          return {provider,rank,projectId:project.id,title:project.title,downloads:project.downloads,status:'metadata-error'};
        }
      }));
      batch.push(...group);
    }
    rows.push(...batch);
    if(offset+rows.length>=page.total)break;
  }
  return rows;
}
