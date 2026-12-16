import { describe, it, expect } from 'vitest';
import { planPackRepairs } from '../src/main/compatibility/pack-duplicates';
import type { ModRecord, ServerRecord } from '../src/shared/types';

const server = { kind: 'neoforge', provider:'curseforge', projectId:'1234',versionId:'5678', status:'failed', minecraftVersion:'1.21.1',loaderVersion:'21.1.268',javaVersion:21,runtimeVerified:false,eulaAccepted:false } as ServerRecord;
function mod(id:string, version:string, depends:Record<string,string>={}):ModRecord {
  const file=id+'-'+version+'.jar';
  return { id, version, file, name:id, enabled:true, environment:'unknown', metadata:{ id, version, name:id, file, loader:'neoforge', environment:'unknown', provides:[], depends, breaks:{} } };
}
const copies = () => [mod('computercraft','1.113.1'),mod('computercraft','1.120.2')];
const needs = (range:string) => mod('addon','1',{computercraft:range});
describe('dependency-based pack repairs',()=>{
  it.each([true,false])('identifies the only compatible release in either directory order (reverse %s)', reverse=>{
    const list = [...copies(), needs('[1.119.0,)'),mod('red','1',{computercraft:'[1.114.4,)'})];
    const result=planPackRepairs(server,reverse?list.reverse():list);
    expect(result).toMatchObject([{keep:{version:'1.120.2'},disable:{version:'1.113.1'}}]);
  });
  it('can choose an older version when the newer one is incompatible',()=>{
    expect(planPackRepairs(server,[...copies(),needs('[1.100,1.114)')])[0].keep.version).toBe('1.113.1');
  });
  it('uses a single verified pin only for otherwise compatible candidates',()=>{
    const [a,b]=copies();
    const pins=new Set([a.file]);
    expect(planPackRepairs(server,[a,b],pins)[0].keep).toBe(a);
    expect(planPackRepairs(server,[a,b,needs('[1.119,)')],pins)[0].keep).toBe(b);
    expect(planPackRepairs(server,[a,b,needs('[1.130,)')],pins)).toEqual([]);
    expect(planPackRepairs(server,[a,b],new Set([a.file,b.file]))).toEqual([]);
  });
  it.each(['*','[1.110,)','[1.121,)','[malformed'])('leaves ambiguous or impossible requirements alone (%s)',range=>{
    expect(planPackRepairs(server,[...copies(),needs(range)])).toEqual([]);
  });
  it('does not infer a winner from filenames, disabled mods, or a missing dependency',()=>{
    expect(planPackRepairs(server,copies())).toEqual([]);
    expect(planPackRepairs(server,[...copies(),{...needs('[1.119,)'),enabled:false}])).toEqual([]);
    expect(planPackRepairs(server,[...copies(),needs('[1.119,)'),mod('other','1',{missing:'*'})])).toEqual([]);
  });
  it('leaves multi-mod JARs, loader mismatches, nested libraries and aliases intact',()=>{
    const [a,b] = copies();
    const list=[a,b,needs('[1.119,)')];
    expect(planPackRepairs(server,[...list,{...mod('extra','1'),file:a.file}])).toEqual([]);
    for(const metadata of [{loader:'fabric'},{provides:['alias']},{nested:[mod('lib','1').metadata!]}]){
      expect(planPackRepairs(server,[{...a,metadata:{...a.metadata!,...metadata}},b,needs('[1.119,)')])).toEqual([]);
    }
  });
  it('requires a single verified pin and preserves each embedded library at the same or a newer version',()=>{
    const [old,chosen]=copies();
    const pins=new Set([chosen.file]);
    const children=(version:string,id='library')=>[mod(id,version).metadata!];
    old.metadata!.nested=children('1.1');
    chosen.metadata!.nested=children('1.2');
    expect(planPackRepairs(server,[old,chosen],pins)[0].keep).toBe(chosen);
    expect(planPackRepairs(server,[old,chosen],new Set([old.file,chosen.file]))).toEqual([]);
    expect(planPackRepairs(server,[old,chosen],new Set([old.file]))).toEqual([]);
    expect(planPackRepairs(server,[old,chosen,needs('[1.119,)')])).toEqual([]);
    for(const nested of [children('1.2','other'),[],children('1.0'),children('unknown'),[...children('1.1'),...children('1.1')]]){
      chosen.metadata!.nested=nested;
      expect(planPackRepairs(server,[old,chosen],pins)).toEqual([]);
    }
  });
  it('never performs automatic repairs on a verified, accepted or unmanaged installation',()=>{
    for(const change of [{provider:undefined},{versionId:undefined},{lastPlayed:'2026-01-01'},{runtimeVerified:true},{eulaAccepted:true}]){
      expect(planPackRepairs({...server,...change},[...copies(),needs('[1.119,)')])).toEqual([]);
    }
  });
});
