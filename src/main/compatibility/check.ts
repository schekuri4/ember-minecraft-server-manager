import semver from "semver";
import { compareVersions, selectFabricCandidates, type FabricSelection } from './fabric-selection';
import { satisfiesMavenVersion } from './maven-version';
import type {
  CompatibilityIssue,
  ModMetadata,
  ModRecord,
  ServerRecord,
} from "../../shared/types";

// Loose npm semver interprets a fourth numeric component as a prerelease.
// Fabric compares every component and zero-pads shorter versions instead.
const extendedNumber = /^\d+(?:\.\d+){3,}(?:-|[+]|$)/;
const numericVersion = /^\d+(?:\.\d+)*(?:-[\w.-]*)?(?:[+][\w.-]+)?$/;
function extendedMatch(version: string, range: string): boolean | undefined {
  if (!numericVersion.test(version) || version.length > 512 || range.length > 4096) return undefined;
  const results = range.split(/\s+/).map(term => {
    const [, operator, target] = /^(>=|<=|>|<|=|~|\^)?(.+)$/.exec(term) ?? [];
    if (!target) return undefined;
    if (!operator || operator==='=') {
      if (/^[xX*]$/.test(target)) return true;
      const prefix=/^(\d+(?:\.\d+)*)(?:\.[xX*])+$/.exec(target)?.[1];
      if (prefix) {
        const actual=version.split(/[+-]/,1)[0].split('.');
        return prefix.split('.').every((part,i)=>Number(part)===Number(actual[i]??0));
      }
    }
    if (!numericVersion.test(target)) return undefined;
    const order = compareVersions(version, target);
    switch (operator) {
      case '>=': return order >= 0;
      case '<=': return order <= 0;
      case '>': return order > 0;
      case '<': return order < 0;
      case '^':
      case '~': {
        const components = (v: string) => v.split(/[+-]/, 1)[0].split('.').map(Number);
        const actual = components(version), expected = components(target);
        return order >= 0 && actual[0] === expected[0] &&
          (operator === '^' || (actual[1] ?? 0) === (expected[1] ?? 0));
      }
      default: return order === 0;
    }
  });
  return results.includes(false) ? false : results.includes(undefined) ? undefined : true;
}

function normalized(version: string): string | null {
  if (extendedNumber.test(version)) return null;
  return (
    semver.valid(version, { loose: true }) ||
    (/^\d+(\.\d+){0,2}$/.test(version)
      ? [
          ...version.split("."),
          ...Array(3 - version.split(".").length).fill("0"),
        ].join(".")
      : null)
  );
}
export function satisfiesVersion(
  version: string,
  range: string | string[],
): boolean | undefined {
  if (Array.isArray(range)) {
    const results = range.map((r) => satisfiesVersion(version, r));
    return results.includes(true)
      ? true
      : results.includes(undefined)
        ? undefined
        : false;
  }
  range = range.trim();
  if (!range || range === "*") return true;
  if (/^[\[(]/.test(range)) return satisfiesMavenVersion(version, range);
  // A Fabric bound such as >1.20 means >1.20.0, not npm's >1.20.x.
  const hasShortBound = /(?:^|\s)(?:>|<=)\d+(?:\.\d+)?(?:\s|$)/.test(range);
  if (hasShortBound || extendedNumber.test(version) || range.split(/\s+/).some(term => extendedNumber.test(term.replace(/^[<>=~^]+/, '')))) {
    return extendedMatch(version, range);
  }
  range = range.replace(
    /(\d+(?:\.\d+){0,2})-(?=\s|$)/g,
    (_all, v: string) => `${normalized(v) || v}-0`,
  );
  if (range === version) return true;
  const v = normalized(version);
  if (!v) return undefined;
  const parsed = semver.validRange(range, { loose: true });
  return parsed
    ? semver.satisfies(v, parsed, { includePrerelease: true, loose: true })
    : undefined;
}
export function satisfiesDependency(mod: ModMetadata, version: string, range: string | string[]): boolean | undefined {
  if (mod.loader !== 'forge' && mod.loader !== 'neoforge') return satisfiesVersion(version, range);
  const outcomes = (Array.isArray(range) ? range : [range]).map(value => {
    const spec = value.trim(); return !spec || spec === '*' ? true : satisfiesMavenVersion(version, spec);
  });
  return outcomes.includes(true) ? true : outcomes.includes(undefined) ? undefined : false;
}
// The loaders retry declared ranges against only these specific built-in versions.
// Forge: VersionSupportMatrix in MinecraftForge/1.16.x and 1.19.x.
// NeoForge: net.neoforged.fml.loading.VersionSupportMatrix from the official
// FancyModLoader 4.0.24, 4.0.43 and 4.0.45 sources and installed loader JARs.
interface LoaderMatrix { minecraft:string[]; loader:string[]; javafml?:string[]; }
function loaderMatrix(server:Pick<ServerRecord,'kind'|'minecraftVersion'|'loaderVersion'>):LoaderMatrix|undefined {
  const {kind,minecraftVersion:mc,loaderVersion:version=''}=server;
  if(kind==='neoforge'&&mc==='1.21.1'&&/^21\.1\.\d+/.test(version))
    return {minecraft:['1.21'],loader:['21.0.166']};
  if(kind!=='forge')return undefined;
  if((mc==='1.16.5'&&/^36\./.test(version))||(mc==='1.16.4'&&/^35\./.test(version)))
    return {minecraft:['1.16.3','1.16.4'],loader:['34.1.42','35.1.37'],javafml:['34','35']};
  if(mc==='1.19.2'&&/^43\./.test(version))
    return {minecraft:['1.19.1'],loader:['42.0.9'],javafml:['42']};
}
function supportedVersion(declared:boolean|undefined,aliases:string[]|undefined,check:(candidate:string)=>boolean|undefined):boolean|undefined {
  if(declared===true||!aliases)return declared;
  const alternate=aliases.map(check);
  return alternate.includes(true)?true:declared===undefined||alternate.includes(undefined)?undefined:false;
}
// Quilt's Fabric VersionPredicateParser uses EQUAL for bare versions.
// In particular "1.19" is 1.19.0, while "1.19.x" is a wildcard.
function quiltFabricGameRange(range: string | string[]): string | string[] {
  const exact = (part: string) => /^=?\d+\.\d+$/.test(part.trim()) ? part.trim() + '.0' : part;
  return Array.isArray(range) ? range.map(exact) : exact(range);
}
export function checkCompatibility(
  mods: ModRecord[],
  server: Pick<
    ServerRecord,
    "kind" | "minecraftVersion" | "loaderVersion" | "javaVersion" | "preserveFabricClientArtifacts"
  >,
  loaderLibraries:ModMetadata[]=[],
): CompatibilityIssue[] {
  const issues: CompatibilityIssue[] = [];
  const matrix=loaderMatrix(server);
  // Verified against ForgeModContainer and FMLModContainer.bindMetadata in
  // Minecraft 1.10.2 Forge 12.18.3.2422 and 12.18.3.2511. This loader registers "Forge"
  // and rewrites only these exact acceptedMinecraftVersions declarations.
  const legacy110 = server.kind==='forge' && server.minecraftVersion==='1.10.2' && ['12.18.3.2422','12.18.3.2511'].includes(server.loaderVersion??'');
  function matches(mod:ModMetadata,id:string,version:string,range:string|string[]) {
    if (legacy110 && mod.legacyForge && !mod.legacyCoremod && id==='minecraft' && version==='1.10.2' &&
        typeof range==='string' && mod.legacyAcceptedMinecraft===range && ['[1.9.4]','[1.9,1.9.4]','[1.9.4,1.10)','[1.10]'].includes(range)) return true;
    if (mod.legacyCoremod?.plugin === 'zone.rong.mixinbooter.MixinBooterPlugin' && id === 'spongeforge') {
      // MixinBooter 9.1 and 9.4 check the SpongeForge release component of full
      // Minecraft-Forge-SpongeForge[-RCn] strings, not the Minecraft prefix.
      const parts = version.split('-');
      if (parts.length > 1) version = parts.at(-1)!.startsWith('RC') ? parts.at(-2)! : parts.at(-1)!;
    }
    if (server.kind === 'quilt' && mod.loader === 'fabric' && id === 'minecraft')
      return satisfiesVersion(version, quiltFabricGameRange(range));
    const aliases=mod.loader!==server.kind?undefined:id==='minecraft'?matrix?.minecraft:id===server.kind?matrix?.loader:undefined;
    return supportedVersion(satisfiesDependency(mod,version,range),aliases,candidate=>satisfiesDependency(mod,candidate,range));
  }
  let selected = new Map<string, ModMetadata>();
  let fabric: FabricSelection | undefined;
  const nested = new Map<string, ModMetadata[]>();
  const quiltClientModules = new Map<string, ModMetadata[]>();
  const builtin: Record<string, string> = Object.assign(Object.create(null), {
    minecraft: server.minecraftVersion,
    java: String(server.javaVersion || 21),
  });
  if (server.kind === "fabric")
    builtin.fabricloader = server.loaderVersion || "unknown";
  if (server.kind === "quilt") {
    builtin.quilt_loader = server.loaderVersion || "unknown";
    builtin.fabricloader = "unknown";
  }
  if (server.kind === "forge")
    builtin.forge = server.loaderVersion || "unknown";
  if (legacy110) {
    builtin.Forge = builtin.forge;
    // Some universal JARs have distinct optional ranges for Forge (1.10)
    // and forge (1.11). The two identifiers are case-sensitive.
    delete builtin.forge;
  }
  if (server.kind === "neoforge")
    builtin.neoforge = server.loaderVersion || "unknown";
  if (server.kind === 'fabric') {
    fabric = selectFabricCandidates(mods,builtin,server.preserveFabricClientArtifacts===true,satisfiesVersion,{},loaderLibraries);
    selected=fabric.selected;
    issues.push(...fabric.issues);
  } else {
  const addNested = (items: ModMetadata[]) => {
    for (const m of items) {
      if (m.environment === "client") {
        if (server.kind === 'quilt' && (m.loader === 'quilt' || m.loader === 'fabric'))
          quiltClientModules.set(m.id, [...(quiltClientModules.get(m.id) || []), m]);
        continue;
      }
      nested.set(m.id, [...(nested.get(m.id) || []), m]);
      if (m.nested) addNested(m.nested);
    }
  };
  for (const record of mods.filter((m) => m.enabled)) {
    if (server.kind === 'quilt' && record.file.endsWith('.disabled')) continue;
    const mod = record.metadata;
    if(mod?.legacyForge&&mod.environment==='client'&&server.kind==='forge'&&/^1\.(?:[0-9]|1[0-2])(?:\.|$)/.test(server.minecraftVersion)){
      issues.push({severity:'info',code:'environment-dependency',modId:mod.id,message:`${mod.name}: legacy Forge skips this client-only declaration on a dedicated server.`});
      continue;
    }
    if (!mod) {
      issues.push({
        severity: "warning",
        code: "unknown-metadata",
        modId: record.id,
        message: `${record.name}: compatibility metadata is unavailable.`,
      });
      continue;
    }
    if (selected.has(mod.id))
      issues.push({
        severity: "error",
        code: "duplicate",
        modId: mod.id,
        message: `${mod.name} declares duplicate ID ${mod.id} in ${selected.get(mod.id)!.file} and ${mod.file}.`,
      });
    selected.set(mod.id, mod);
    for (const alias of mod.provides) {
      if (!selected.has(alias)) selected.set(alias, mod);
    }
    if (mod.nested) addNested(mod.nested);
  }
  for (const [id, versions] of nested)
    if (!selected.has(id)) {
      versions.sort((a, b) => {
        const av = normalized(a.version),
          bv = normalized(b.version);
        return av && bv ? semver.rcompare(av, bv) : 0;
      });
      let chosen = versions[0];
      // Quilt's FabricModMetadataWrapper marks nested Fabric modules IF_POSSIBLE.
      // A single parent may bundle the same adapter release for several games.
      if (server.kind === 'quilt' && chosen.loader === 'fabric' && versions.length > 1 &&
          chosen.depends.minecraft && matches(chosen, 'minecraft', builtin.minecraft, chosen.depends.minecraft) === false) {
        chosen = versions.find(candidate => candidate.loader === 'fabric' && candidate.version === chosen.version &&
          candidate.depends.minecraft && matches(candidate, 'minecraft', builtin.minecraft, candidate.depends.minecraft) === true) ?? chosen;
      }
      selected.set(id, chosen);
      for (const alias of chosen.provides)
        if (!selected.has(alias)) selected.set(alias, chosen);
    }
  }
  const connectorId = server.kind==='forge' && server.minecraftVersion==='1.20.1' ? 'connectormod' :
    server.kind==='neoforge' && server.minecraftVersion==='1.21.1' ? 'connector' : undefined;
  const connector = connectorId
    ? mods.find(m=>m.enabled && m.id===connectorId && m.metadata?.loader===server.kind &&
        m.metadata.environment!=='client' && m.metadata.connectorLoader)?.metadata : undefined;
  const translated = new Map<string,string>();
  if (connector?.connectorLoader) {
    for(const target of selected.values()) if(target.loader===server.kind&&target.environment!=='client')
      for(const alias of target.connectorAliases??[]) translated.set(alias,target.version);
    translated.set('fabricloader',connector.connectorLoader);
    issues.push({severity:'warning',code:'connector-runtime',modId:connector.id,message:'Connector is installed. Start the server to verify that the bundled Fabric mods work with Forge.'});
  }
  for (const mod of new Set(selected.values())) {
    const dependencyVersion=(id:string)=>builtin[id]||selected.get(id)?.version||(mod.loader==='fabric'?translated.get(id):undefined);
    const issue = (
      severity: CompatibilityIssue["severity"],
      code: string,
      message: string,
      dependencyId?: string,
    ) => {
      if(fabric?.status==='unknown'&&severity==='error'&&dependencyId&&['missing-dependency','dependency-version','incompatible'].includes(code)){
        const target=selected.get(dependencyId);
        const definite=fabric.certain.has(mod)&&(Object.hasOwn(builtin,dependencyId)||(code==='missing-dependency'?!fabric.availableIds.has(dependencyId):!!target&&fabric.certain.has(target)));
        if(!definite){severity='warning';message+= ' Candidate selection is unverified.';}
      }
      issues.push({ severity, code, modId: mod.id, message, ...(dependencyId ? {dependencyId} : {}) });
    };
    if (mod.environment === "client")
      issue(
        "error",
        "client-only",
        `${mod.name} is client-only and cannot run on a dedicated server.`,
      );
    if (
      mod.loader !== "unknown" &&
      mod.loader !== server.kind &&
      !(mod.loader === "fabric" && (server.kind === "quilt" || connector)) &&
      !(
        mod.loader === "plugin" &&
        ["paper", "purpur", "folia"].includes(server.kind)
      ) &&
      !(mod.loader === "velocity-plugin" && server.kind === "velocity")
    )
      issue(
        "error",
        "loader",
        `${mod.name} requires ${mod.loader}; this server uses ${server.kind}.`,
      );
    if (
      server.kind === "folia" &&
      mod.loader === "plugin" &&
      mod.plugin?.foliaSupported !== true
    )
      issue(
        "error",
        "folia-support",
        `${mod.name} does not declare Folia support. Choose a plugin explicitly compatible with Folia.`,
      );
    if (mod.loader === "unknown")
      issue(
        "warning",
        "unknown-metadata",
        `${mod.name}: no supported loader metadata was found. Compatibility is unknown.`,
      );
    if (mod.environment === "unknown" && mod.loader !== "unknown")
      issue(
        "warning",
        "unknown-environment",
        `${mod.name}: dedicated-server support is not declared. A runtime check is required.`,
      );
    if(mod.legacyForge&&server.kind==='forge'&&!/^1\.(?:[0-9]|1[0-2])(?:\.|$)/.test(server.minecraftVersion))issue('error','legacy-forge',`${mod.name} declares a legacy Forge mod for Minecraft 1.12.2 or older; this server uses ${server.minecraftVersion}.`);
    if(mod.legacyCoremod)issue('warning','legacy-coremod-runtime',`${mod.name}: its coremod declares ${mod.legacyCoremod.conditional?'conditional ':''}container registration. Startup must verify that it actually registers.`);
    if (mod.languageLoader) {
      const language = mod.languageLoader;
      if (
        server.kind === "forge" &&
        ["javafml", "lowcodefml"].includes(language.id) &&
        server.loaderVersion
      ) {
        // The JavaFML package implementation version is 31.2 for Forge
        // 31.2.56 and 36.2 for 36.2.34. Modern loaders report one component.
        const javaFml=language.id==="javafml";
        const twoParts = /^1\.16(?:\.|$)/.test(server.minecraftVersion) ||
          (server.minecraftVersion==='1.15.2' && server.loaderVersion.startsWith('31.'));
        const providerVersion=server.loaderVersion.split(".").slice(0,javaFml&&twoParts?2:1).join(".");
        // Forge's ModFileInfo uses MavenVersionAdapter for loaderVersion too.
        // A bare version is a recommendation, whereas [version] is exact.
        const matchesLanguage=(candidate:string)=>satisfiesDependency(mod,candidate,language.range);
        const ok=supportedVersion(matchesLanguage(providerVersion),javaFml?matrix?.javafml:undefined,matchesLanguage);
        if (ok === false)
          issue(
            "error",
            "language-loader",
            `${mod.name} requires ${language.id} ${language.range}; Forge language-loader version is ${providerVersion}.`,
          );
        if (ok === undefined)
          issue(
            "warning",
            "language-loader-unknown",
            `${mod.name}: language-loader constraint could not be verified.`,
          );
      } else
        issue(
          "warning",
          "language-loader-unknown",
          `${mod.name} requires ${language.id} ${language.range}. Its separate language-loader version requires runtime validation.`,
        );
    }
    const dependencies=[...Object.entries(mod.depends).map(([id,range])=>({id,range,required:true})),...Object.entries(mod.optionalDependencies??{}).map(([id,range])=>({id,range,required:false})),...(mod.legacyDependencyConstraints??[])];
    for (const {id, range, required} of dependencies) {
      const found = dependencyVersion(id);
      if (!found) {
        if(!required)continue;
        // QuiltRuleDepOnly skips a dependency when all valid candidates are
        // excluded by environment. Only actual, version-matching nested IDs count.
        if (server.kind === 'quilt' && (mod.loader === 'quilt' || mod.loader === 'fabric') &&
            quiltClientModules.get(id)?.some(child => matches(mod, id, child.version, range) === true)) {
          issue('info','environment-dependency',`${mod.name}: Quilt excludes the matching client-only dependency ${id} on this dedicated server.`,id);
          continue;
        }
        const softened=fabric?.canSoften(mod,id,range);
        if(softened===true){
          issue('info','environment-dependency',`${mod.name}: Fabric excludes the matching client-only dependency ${id} on this dedicated server.`,id);
          continue;
        }
        if(softened===undefined&&fabric){
          issue('warning','unknown-constraint',`${mod.name}: the version of environment-disabled dependency ${id} could not be verified. Runtime validation is required.`,id);
          continue;
        }
        issue(
          "error",
          "missing-dependency",
          `${mod.name} requires ${id} ${Array.isArray(range) ? range.join(" or ") : range}, which is missing.`,
          id,
        );
        continue;
      }
      const ok = matches(mod,id,found,range);
      if (ok === false)
        issue(
          "error",
          "dependency-version",
          `${mod.name} requires ${id} ${Array.isArray(range) ? range.join(" or ") : range}; installed version is ${found}.`,
          id,
        );
      if (ok === undefined)
        issue(
          "warning",
          "unknown-constraint",
          `${mod.name}: cannot verify ${id} ${JSON.stringify(range)} against ${found}. Runtime validation is required.`,
          id,
        );
    }
    for (const [id, range] of Object.entries(mod.breaks)) {
      const found = dependencyVersion(id);
      if (found && matches(mod,id,found,range) === true)
        issue(
          "error",
          "incompatible",
          `${mod.name} conflicts with ${id} ${found}.`,
          id,
        );
    }
  }
  if(fabric?.status==='incompatible'&&!issues.some(issue=>issue.severity==='error'))issues.push({severity:'error',code:'fabric-resolution-conflict',message:'Fabric cannot select a mod combination that satisfies all declared dependencies and incompatibilities.'});
  return issues;
}
