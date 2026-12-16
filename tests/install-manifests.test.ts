import { describe, it, expect } from 'vitest';
import { matchForgeBuild } from '../src/main/install/software';
import { allowedMrpackUrl, loaderFromCurseForge, loaderFromMrpack, neoforgeMinecraftVersion, parseCurseForgeManifest, parseMrpack } from '../src/main/install/manifests';

const mr = () => ({ formatVersion: 1, game: 'minecraft', name: 'Example', versionId: '1', dependencies: { minecraft: '1.21.1', 'fabric-loader': '0.16.10' }, files: [{ path: 'mods/example.jar', hashes: { sha1: 'a'.repeat(40), sha512: 'b'.repeat(128) }, downloads: ['https://cdn.modrinth.com/data/a/versions/b/example.jar'], fileSize: 42, env: { client: 'required', server: 'unsupported' } }] });
const cf = () => ({ manifestType: 'minecraftModpack', manifestVersion: 1, name: 'Example', minecraft: { version: '1.20.1', modLoaders: [{ id: 'forge-47.3.0', primary: true }] }, files: [{ projectID: 123, fileID: 456, required: true }], overrides: 'overrides' });

describe('modpack manifests', () => {
  it('matches only declared builds in Forge Maven metadata for the selected game',()=>{
    const releases=['10.13.4.1614-1.7.10','10.13.0.1150'].map(id=>({id,stable:true}));
    for(const id of ['1.7.10-10.13.4.1614-1.7.10','10.13.4.1614','10.13.4.1614-1.7.10'])
      expect(matchForgeBuild(id,'1.7.10',releases)).toBe(releases[0].id);
    expect(matchForgeBuild('1.7.10-10.13.0.1150','1.7.10',releases)).toBe('10.13.0.1150');
    for(const id of ['1.7.2-10.13.4.1614','10.13.4.1613','10.13.4.1614-1.7.2'])
      expect(releases.some(v=>v.id===matchForgeBuild(id,'1.7.10',releases))).toBe(false);
  });
  it('reads exact Minecraft and loader versions and server environment', () => { const manifest = parseMrpack(mr()); expect(loaderFromMrpack(manifest)).toEqual({ kind: 'fabric', version: '0.16.10' }); expect(manifest.files[0].env?.server).toBe('unsupported'); });
  it('requires integrity hashes for every MRPACK file', () => { const input = mr(); input.files[0].hashes.sha1 = ''; expect(() => parseMrpack(input)).toThrow('Invalid MRPACK'); });
  it.each(['../outside.jar', '/absolute.jar', 'C:/escape.jar', 'mods\\escape.jar', 'mods/../../escape.jar', './file.jar','mods//a.jar','mods/a.jar/'])('rejects unsafe path %s', value => { const input = mr(); input.files[0].path = value; expect(() => parseMrpack(input)).toThrow('Unsafe modpack path'); });
  it('treats null optional summary and environment fields as absent and rejects incomplete environment data',()=>{
    const input=mr();
    const pack=parseMrpack({...input,summary:null,files:[{...input.files[0],env:null}]});
    expect(pack.summary).toBeUndefined();
    expect(pack.files[0].env).toBeUndefined();
    expect(()=>parseMrpack({...input,files:[{...input.files[0],env:{server:null}}]})).toThrow();
    expect(()=>parseMrpack({...input,files:[{...input.files[0],hashes:null}]})).toThrow();
  });
  it('downloads identical duplicate references only once', () => {
    const input=mr(); input.files.push(structuredClone(input.files[0]),structuredClone(input.files[0]));
    expect(parseMrpack(input).files).toHaveLength(1);
  });
  it.each([{fileSize:43},{env:{client:'optional',server:'required'}},{downloads:['https://cdn.modrinth.com/other.jar']},
    {hashes:{sha1:'a'.repeat(40),sha512:'c'.repeat(128)}}])('rejects conflicting same-path entries %o',change=>{
    const input=mr(); input.files.push({...input.files[0],...change});
    expect(()=>parseMrpack(input)).toThrow('Duplicate modpack path');
  });
  it('rejects case-folding duplicate paths on Windows', () => { const input = mr(); input.files.push({ ...input.files[0], path: 'MODS/EXAMPLE.JAR' }); expect(() => parseMrpack(input)).toThrow('Duplicate'); });
  it('rejects unknown mandatory runtime components', () => { const input = mr(); Object.assign(input.dependencies, { 'future-loader': '1.2.3' }); expect(() => loaderFromMrpack(parseMrpack(input))).toThrow('unsupported components'); });
  it('rejects competing loaders instead of silently selecting one', () => { const input = mr(); Object.assign(input.dependencies, { forge: '51.0.1' }); expect(() => loaderFromMrpack(parseMrpack(input))).toThrow('multiple incompatible'); });
  it('reads exact CurseForge file IDs and overrides directory', () => { const manifest = parseCurseForgeManifest(cf()); expect(loaderFromCurseForge(manifest)).toEqual({ kind: 'forge', version: '47.3.0' }); expect(manifest.files[0].fileID).toBe(456); });
  it('rejects conflicting duplicate CurseForge projects', () => { const input = cf(); input.files.push({ projectID: 123, fileID: 999, required: true }); expect(() => parseCurseForgeManifest(input)).toThrow('Duplicate CurseForge'); });
  it('rejects unsafe CurseForge overrides', () => { const input = cf(); input.overrides = '../'; expect(() => parseCurseForgeManifest(input)).toThrow('Unsafe modpack path'); });
  it('does not infer arbitrary download host permissions', () => { expect(allowedMrpackUrl('https://cdn.modrinth.com/data/a.jar')).toBe(true); for (const url of ['http://cdn.modrinth.com/a', 'https://127.0.0.1/private', 'https://cdn.modrinth.com.evil.example/a', 'https://user:password@github.com/a', 'https://github.com:444/a']) expect(allowedMrpackUrl(url)).toBe(false); });
  it('retains only permitted download references for skipped client-only files', () => { const input = mr(); input.files[0].downloads.push('https://unapproved.example/client.jar'); const parsed = parseMrpack(input); expect(parsed.files[0].downloads).toEqual([input.files[0].downloads[0]]); expect(parsed.files[0].env?.server).toBe('unsupported'); });
  it('rejects a client-only file with no permitted reference instead of exporting it later', () => { const input = mr(); input.files[0].downloads = ['https://unapproved.example/client.jar']; expect(() => parseMrpack(input)).toThrow('not permitted'); });
  it('rejects reserved paths even when files are client-only', () => { const input = mr(); input.files[0].path = 'config/.EMBER-client-index.json'; expect(() => parseMrpack(input)).toThrow('reserved Ember-managed path'); });
  it.each([['21.1.200', '1.21.1'], ['21.0.100', '1.21'], ['20.4.250', '1.20.4'], ['26.1.0.10-beta', '26.1'], ['26.1.2.6', '26.1.2']])('maps NeoForge %s to Minecraft %s', (loader, minecraft) => { expect(neoforgeMinecraftVersion(loader)).toBe(minecraft); });
});
