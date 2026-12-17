// Run on a native runner using the app installed or extracted from the release.
import { _electron as electron, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { promises as fs } from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const asar = require('@electron/asar');
const { version } = require('../package.json');
const [file, arch] = process.argv.slice(2);
assert.equal(process.arch, arch, 'Run the check on the target architecture');
const executable = path.resolve(file);
const mac = process.platform === 'darwin';
const resources = path.resolve(path.dirname(executable), mac ? '../Resources' : 'resources');
const archive = path.join(resources, 'app.asar');
const entries = asar.listPackage(archive).map(name => name.replaceAll('\\', '/').replace(/^\//, ''));
assert(entries.includes('dist-electron/main.cjs') && entries.includes('dist/index.html'));
assert(!entries.some(name => /^(?:\.env(?:\.|$)|\.git|\.local|videos|tests|attachments)(?:\/|$)|\.(?:dpapi|enc|pem|pfx|sqlite)$/i.test(name)), 'Private or development files found');
for (const entry of entries.filter(name => /^(?:dist-electron|dist)\/.+\.(?:cjs|mjs|js|map|json|html|css)$/.test(name))) {
  const bytes = asar.extractFile(archive, path.normalize(entry));
  assert(bytes.equals(await fs.readFile(entry)), 'Packaged code differs from build output');
  assert(!/\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/.test(bytes.toString()), 'Possible catalog credential found');
}
assert((await fs.readFile(path.join(resources, 'sql-wasm.wasm'))).equals(await fs.readFile('node_modules/sql.js/dist/sql-wasm.wasm')));

await fs.mkdir('.local', { recursive: true });
const profile = await fs.mkdtemp(path.resolve('.local/release-smoke-'));
const env = { ...process.env, EMBER_DATA_DIR: profile, EMBER_NO_BOOTSTRAP_KEY: '1' };
for (const key of ['CURSEFORGE_API_KEY', 'ELECTRON_RUN_AS_NODE', 'EMBER_DEV_URL']) delete env[key];
const desktop = await electron.launch({
  executablePath: executable, env, args: mac ? ['--use-mock-keychain'] : [], timeout: 60000,
});
try {
  const page = await desktop.firstWindow({ timeout: 45000 });
  const app = await desktop.evaluate(({ app }) => ({
    packaged: app.isPackaged, version: app.getVersion(), arch: process.arch, profile: app.getPath('userData'),
  }));
  assert(app.packaged);
  assert.equal(app.arch, arch);
  assert.equal(app.version, version);
  assert.equal(await fs.realpath(app.profile), await fs.realpath(profile));
  await expect(page.getByRole('heading', { name: 'Make room for your next world.' })).toBeVisible({ timeout: 30000 });
  const fresh = await page.evaluate(async () => {
    const state = await window.ember.invoke('app.bootstrap', undefined);
    return state.servers.length === 0 && state.settings.curseforgeConfigured === false && state.drive.configured === false;
  });
  assert(fresh, 'Expected an empty profile and no configured credentials');
  console.log('Verified Ember', version, process.platform, arch, 'package contents, first launch and IPC');
} finally {
  await desktop.close();
}
