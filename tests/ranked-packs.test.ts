import { expect, it, vi } from 'vitest';
import type { CatalogProject, CatalogVersion, SearchQuery } from '../src/shared/types';
import { rankRelease, rankedPacks, rankQueue, replaceReport } from './ranked-packs';

it('retries transient report locks and immediately surfaces permanent errors',async()=>{
  const lock=Object.assign(new Error('busy'),{code:'EPERM'});
  const change=vi.fn().mockRejectedValueOnce(lock).mockRejectedValueOnce(lock).mockResolvedValue(undefined);
  const pause=vi.fn().mockResolvedValue(undefined);
  await replaceReport(change,pause);
  expect(change).toHaveBeenCalledTimes(3);
  const full=vi.fn().mockRejectedValue(Object.assign(new Error('disk full'),{code:'ENOSPC'}));
  await expect(replaceReport(full,pause)).rejects.toThrow('disk full');
  expect(full).toHaveBeenCalledTimes(1);
  const held=vi.fn().mockRejectedValue(lock);
  await expect(replaceReport(held,pause)).rejects.toThrow('busy');
  expect(held).toHaveBeenCalledTimes(13);
});

const project = (id: string): CatalogProject => ({
  provider:'modrinth', id, slug:id, title:id, author:'', description:'', screenshots:[], downloads:10,
  categories:[], gameVersions:[], loaders:[], websiteUrl:'', projectType:'modpack'
});
const release = (id: string, date: string, type: CatalogVersion['releaseType']='release'): CatalogVersion => ({
  id:date, projectId:id, provider:'modrinth', name:'pack', version:'1', gameVersions:['1.12.2'], loaders:['forge'],
  publishedAt:date, releaseType:type, files:[{name:'pack.mrpack',url:'https://cdn.modrinth.com/pack.mrpack',size:42,hashes:{}}], dependencies:[]
});

it('keeps the provider order across pages, including client-only packs and metadata failures', async () => {
  const pages=[[project('one'),{...project('two'),serverSide:'unsupported' as const}],[project('three'),project('four')]];
  const search=vi.fn(async (query:SearchQuery)=>({projects:pages.shift()!,total:24,offset:query.offset!}));
  const versions=vi.fn(async (_provider:string,id:string)=>{
    if(id==='three')throw new Error('offline');
    return [release(id,'2025-12-01')];
  });
  const rows=await rankedPacks({search,versions},'modrinth',20,4);
  expect(search.mock.calls.map(([q])=>q)).toEqual([4,2].map(limit=>({
    provider:'modrinth',type:'modpack',query:'',sort:'downloads',offset:24-limit,limit
  })));
  expect(versions.mock.calls).toEqual(['one','three','four'].map(id=>['modrinth',id]));
  expect(rows.map(r=>[r.rank,r.status])).toEqual([[21,'queued'],[22,'client-only'],[23,'metadata-error'],[24,'queued']]);
});
it('prioritizes download counts within each provider without mutating ranks',()=>{
  const data=[10,25,25].map((downloads,i)=>rankRelease({...project('x'),downloads},i+1,[release('x','2026-01-01')]));
  expect(rankQueue([...data,{...data[0],downloads:100,status:'restricted'}]).map(x=>x.rank)).toEqual([2,3,1]);
  expect(data.map(x=>x.rank)).toEqual([1,2,3]);
});
it('picks the newest stable native archive regardless of Minecraft version and preserves restrictions',()=>{
  const stable=release('a','2023-02-01');
  const beta={...release('a','2025-01-01','beta'),gameVersions:['1.21']};
  expect(rankRelease(project('a'),1,[release('a','2020-03-01'),beta,stable,release('b','2024-01-01')]))
    .toMatchObject({status:'queued',minecraftVersion:'1.12.2',versionId:stable.id});
  expect(rankRelease(project('a'),1,[beta])).toMatchObject({versionId:beta.id});
  expect(rankRelease(project('a'),1,[{...stable,files:[{...stable.files[0],url:undefined}]}]).status).toBe('restricted');
  expect(rankRelease(project('a'),1,[{...stable,files:[]}]).status).toBe('unavailable');
});
