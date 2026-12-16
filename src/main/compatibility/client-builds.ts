import type { ModRecord, ServerRecord } from '../../shared/types';
import { safePath } from '../files/safety';
import { verifyFile } from '../runtime/downloads';

// These exact builds loaded unavailable client classes or failed a client
// mixin on a dedicated server. See docs/MODPACK_TESTS_0.3.4.md. Never
// generalize a failure to another release or a differently built JAR.
const incompatibleBuilds = new Map([
  ['fabric/1.20.1/distanthorizons', 'f282957cb0112f4cf2ce0feb0ecac73d388fab2896b8d11c53d724f4d728d863'],
  ['fabric/1.21.1/atlas-client', '6d7fb3417d7420982e6ee2ed85dcb9d57b15dda74e0a5a94dc06827abf6da8e3'],
  ['fabric/1.21.1/cobblemon-ui-tweaks', 'ed107e2486b1e9c0f9fbb4f172f9213faf0b65dcd9320a856391f1d8917626d2'],
  ['forge/1.16.5/enhanced_boss_bars', '6d7550dd38c34f51fffc2db21f30c0bc06aac331dae1a9eda189f5d6313a77de'],
  ['forge/1.18.2/enhancedblockentities', '080a47aa9e10bdf702c1e3ee16ebb2c499fcdc6a89ec1ed4d739590707ab5d75'],
  ['forge/1.18.2/fastquit', 'cdaee6cdf3d7150d88a85ad7aa021a5f8f9ed1445b95089085691a4a4fd0cd94'],
  ['forge/1.18.2/torohealth', '9e748a29fb55acfe8866301e2886967b38a7e783d632b93e8fae0dda0e16dfb6'],
  ['forge/1.20.1/citresewn', 'b7fdf42262e9be2dd599386128ed0383d339dd4b585eea0f73f5bde5f0de5832'],
  ['forge/1.20.1/fogoverrides', '7d5aabcde6f61e34b5c9837063cb407bfe6498e3ca04e003fe9bc71c089de846'],
  ['forge/1.20.1/jecharacters', 'ae0b7ebc5ad61bef682694f12f11ef66b67df205acc0363fa81c84b6b9ca4ed4'],
  ['neoforge/1.21.1/euphoria_patcher', '59a543081b180d4d5da54a30bdeb9aea39ff9394ff6a93918104f73aeecd9cab'],
]);

/** For fresh provider packs only. The caller checks for a world and verifies
 * all remaining dependencies, including embedded libraries, before and after
 * moving any files. Never match a name inferred from a filename. */
export async function knownClientBuilds(server: ServerRecord, mods: ModRecord[]):Promise<ModRecord[]> {
  const matches:ModRecord[]=[];
  for (const mod of mods) {
    const md=mod.metadata;
    if (!mod.enabled || !md || md.id!==mod.id || md.loader!==server.kind || md.environment==='server' ||
        md.environment==='client'|| md.legacyForge || md.connectorLoader || !/^[^/\\]+\.jar$/i.test(mod.file)) continue;
    const sha256=incompatibleBuilds.get(`${server.kind}/${server.minecraftVersion}/${md.id}`);
    if (!sha256 || mods.some(other=>other!==mod && other.enabled &&
        (other.file===mod.file || other.id===mod.id || Object.hasOwn(other.metadata?.depends??{},mod.id))))continue;
    try {
      await verifyFile(await safePath(server.directory,'mods/'+mod.file),{sha256});
      matches.push(mod);
    } catch { /* Unknown or changed artifact. Leave it untouched. */ }
  }
  return matches;
}
