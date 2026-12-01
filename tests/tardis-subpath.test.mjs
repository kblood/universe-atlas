import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Sub-path deployment: a production build with base=/atlas/ must make every
// URL the TARDIS page requests (page scripts/links, and the GLB model URLs the
// bundle builds at runtime) resolve to a file in the build output. The build
// goes to a temp dir under os.tmpdir(); dist/ and dist-ship-lab/ are never touched.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const BASE = '/atlas/';
const PAGE = 'tardis-lab.html';
const MODEL_NAMES = ['tardis-exterior.glb', 'tardis-interior.glb'];
const BUILD_TIMEOUT_MS = 300_000;

let outDir;
let buildLog = '';
let buildMs = 0;

before(async () => {
  outDir = await mkdtemp(join(tmpdir(), 'tardis-subpath-'));
  const started = Date.now();
  // Argument array, no shell: the base string reaches Vite untouched.
  const code = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [viteBin, 'build', `--base=${BASE}`, '--outDir', outDir, '--emptyOutDir'], {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const timer = setTimeout(() => child.kill(), BUILD_TIMEOUT_MS);
    child.stdout.on('data', (d) => { buildLog += d; });
    child.stderr.on('data', (d) => { buildLog += d; });
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (c) => { clearTimeout(timer); resolve(c); });
  });
  buildMs = Date.now() - started;
  assert.equal(code, 0, `vite build --base=${BASE} failed (exit ${code}):\n${buildLog.slice(-4000)}`);
});

after(async () => {
  if (outDir) await rm(outDir, { recursive: true, force: true });
});

// Maps a URL as written in the page or bundle to its file in outDir, asserting it is under BASE.
function fileForUrl(url) {
  const pathname = new URL(url, `http://localhost${BASE}${PAGE}`).pathname;
  assert.ok(pathname.startsWith(BASE), `${url} resolves to ${pathname}, which is outside ${BASE}`);
  return join(outDir, decodeURIComponent(pathname.slice(BASE.length)));
}

async function assertBuiltFile(file, url) {
  const info = await stat(file).catch(() => null);
  assert.ok(info?.isFile() && info.size > 0, `${url} -> ${file} is missing or empty in the build`);
}

async function assertGlbFile(file, url) {
  await assertBuiltFile(file, url);
  const magic = (await readFile(file)).subarray(0, 4).toString('latin1');
  assert.equal(magic, 'glTF', `${url} -> ${file} does not start with the glTF magic (got ${JSON.stringify(magic)})`);
}

// Returns the built entry script of the TARDIS page, relative to outDir.
async function tardisEntry(html) {
  const srcs = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
  const entry = srcs.find((s) => /\/tardisLab-[^/]*\.js$/.test(s));
  assert.ok(entry, `no tardisLab entry script in ${PAGE}; scripts: ${srcs.join(', ')}`);
  assert.ok(entry.startsWith(BASE), `entry script ${entry} is not under ${BASE}`);
  return entry;
}

test(`vite build --base=${BASE} succeeded (build time recorded)`, () => {
  assert.ok(buildMs > 0);
  console.log(`# vite build --base=${BASE}: ${(buildMs / 1000).toFixed(1)} s`);
});

test(`${PAGE}: every script/stylesheet under ${BASE} exists, and no root-absolute refs bypass the base`, async () => {
  const html = await readFile(join(outDir, PAGE), 'utf8');
  const refs = [...html.matchAll(/<(?:script|link)[^>]*?\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  const underBase = refs.filter((r) => r.startsWith(BASE));
  assert.ok(underBase.length > 0, `no base-prefixed script/link refs in ${PAGE}; refs: ${refs.join(', ')}`);
  const bypass = refs.filter((r) => r.startsWith('/') && !r.startsWith(BASE));
  assert.deepEqual(bypass, [], `root-absolute refs ignore the base: ${bypass.join(', ')}`);
  for (const ref of underBase) await assertBuiltFile(fileForUrl(ref), ref);
});

test(`${PAGE}: relative navigation links resolve to built pages`, async () => {
  const html = await readFile(join(outDir, PAGE), 'utf8');
  const hrefs = [...html.matchAll(/<a[^>]*\shref="([^"]+)"/g)].map((m) => m[1])
    .filter((h) => !/^(?:[a-z]+:|#|\/\/)/i.test(h));
  assert.ok(hrefs.length > 0, `expected in-site links in ${PAGE}`);
  for (const href of hrefs) await assertBuiltFile(fileForUrl(href), href);
});

test('TARDIS bundle: model URL prefix is under the base, and both GLB models resolve to built files', async () => {
  const html = await readFile(join(outDir, PAGE), 'utf8');
  const entry = await tardisEntry(html);
  const js = await readFile(join(outDir, entry.slice(BASE.length)), 'utf8');

  assert.doesNotMatch(js, /["'`]\/assets\/tardis\//, 'bundle contains a root-absolute /assets/tardis/ URL without the base');

  const prefixes = [...js.matchAll(/["'`]([^"'`]*assets\/tardis\/)["'`]/g)].map((m) => m[1]);
  assert.ok(prefixes.length > 0, 'bundle has no assets/tardis/ URL prefix');
  const prefix = prefixes.find((p) => p === `${BASE}assets/tardis/`);
  assert.ok(prefix, `bundle model prefix is not ${BASE}assets/tardis/; found: ${prefixes.join(', ')}`);

  for (const name of MODEL_NAMES) {
    assert.ok(js.includes(name), `bundle lacks model file name ${name}`);
    const url = `${prefix}${name}`;
    await assertGlbFile(fileForUrl(url), url);
  }
});
