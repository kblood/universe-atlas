import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const url = new URL('tree-impostor-reference-lab.html', process.env.ATLAS_URL || 'http://127.0.0.1:5186/').href;
const lock = await acquireGpuLock({ owner: 'Tree reference comparison lifecycle regression', capture: false, timeoutMs: 30000 });
let browser;
let page;

try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(10000);
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__impostorReferenceLab));

  await page.evaluate(() => {
    const lab = window.__impostorReferenceLab;
    const subtle = crypto.subtle;
    const descriptor = Object.getOwnPropertyDescriptor(subtle, 'digest');
    const originalDigest = subtle.digest;
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const state = {
      digestCalls: 0,
      malformedPair() {
        // Valid magic/version/length, deliberately missing the GLB chunks.
        const bytes = new ArrayBuffer(12);
        const header = new DataView(bytes);
        header.setUint32(0, 0x46546c67, true);
        header.setUint32(4, 2, true);
        header.setUint32(8, bytes.byteLength, true);
        return [bytes, bytes.slice(0)];
      },
      release,
      restoreDigest() {
        if (descriptor) Object.defineProperty(subtle, 'digest', descriptor);
        else delete subtle.digest;
      },
    };
    window.__treeReferenceLifecycleTest = state;
    Object.defineProperty(subtle, 'digest', {
      configurable: true,
      value(...args) {
        state.digestCalls++;
        return gate.then(() => Reflect.apply(originalDigest, subtle, args));
      },
    });
    // Attach both handlers immediately: the intentionally rejected load must
    // never escape as an unhandled browser rejection.
    state.firstLoad = lab.load(...state.malformedPair(), { grid: 8, textureSize: 1024 }).then(
      () => ({ ok: true }),
      error => ({ ok: false, message: error.message }),
    );
  });

  assert.equal(await page.evaluate(() => window.__treeReferenceLifecycleTest.digestCalls), 3,
    'the load reaches all three native hashes before parsing the malformed pair');
  assert.equal(await page.locator('#load').isDisabled(), true);
  assert.match(await page.locator('#capture-feedback').innerText(), /Capturing reference/);
  const busyDispose = await page.evaluate(() => {
    try { window.__impostorReferenceLab.dispose(); return { ok: true }; }
    catch (error) { return { ok: false, message: error.message }; }
  });
  assert.equal(busyDispose.ok, false, 'dispose must reject while a load is pending');
  assert.match(busyDispose.message, /Wait for the reference capture to finish/);
  assert.match(await page.locator('#load').innerText(), /Capturing/,
    'rejected disposal leaves the pending load active');

  const firstLoad = await page.evaluate(async () => {
    const state = window.__treeReferenceLifecycleTest;
    state.release();
    return await state.firstLoad;
  });
  assert.deepEqual(firstLoad, { ok: false, message: 'Expected a complete glTF 2 GLB' },
    'the native hashes complete and failure comes from pre-capture GLB validation');
  assert.equal(await page.evaluate(() => window.__impostorReferenceLab.ready), false);
  assert.equal(await page.locator('#load').isDisabled(), false,
    'a rejected busy disposal must not retire the lab');
  assert.equal(await page.locator('#load').innerText(), 'Capture reference');
  for (const id of ['near', 'mid', 'fix', 'capture-texture-size', 'capture-grid', 'capture-alpha-clamp']) {
    assert.equal(await page.locator(`#${id}`).isDisabled(), false, `${id} is restored for a retry`);
  }
  assert.match(await page.locator('#capture-feedback').innerText(), /Capture could not start: Expected a complete glTF 2 GLB/);
  assert.equal(await page.locator('#diagnostics-download').isDisabled(), true);
  assert.equal(await page.locator('#compare-silhouette').isDisabled(), true);

  const retry = await page.evaluate(async () => {
    const state = window.__treeReferenceLifecycleTest;
    state.restoreDigest();
    try {
      await window.__impostorReferenceLab.load(...state.malformedPair(), { grid: 8, textureSize: 1024 });
      return { ok: true };
    } catch (error) { return { ok: false, message: error.message }; }
  });
  assert.deepEqual(retry, firstLoad,
    'a second load passes lifecycle guards and reaches GLB validation again');
  assert.equal(await page.locator('#load').isDisabled(), false);

  const disposal = await page.evaluate(() => {
    const lab = window.__impostorReferenceLab;
    const renderer = lab.renderer;
    const originalDispose = renderer.dispose;
    let rendererDisposals = 0;
    renderer.dispose = function (...args) {
      rendererDisposals++;
      return Reflect.apply(originalDispose, this, args);
    };
    try {
      lab.dispose();
      lab.dispose();
      return { rendererDisposals, ready: lab.ready };
    } finally { renderer.dispose = originalDispose; }
  });
  assert.deepEqual(disposal, { rendererDisposals: 1, ready: false },
    'repeated successful disposal releases the renderer only once');
  const terminalLoad = await page.evaluate(async () => {
    const state = window.__treeReferenceLifecycleTest;
    try {
      await window.__impostorReferenceLab.load(...state.malformedPair());
      return { ok: true };
    } catch (error) { return { ok: false, message: error.message }; }
  });
  assert.deepEqual(terminalLoad, { ok: false, message: 'Reference lab is disposed' },
    'load after successful disposal rejects before parsing');
  assert.equal(await page.locator('#load').isDisabled(), true);
  assert.equal(await page.locator('#load').innerText(), 'Reload for another capture');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, busyDisposeRejected: true, malformedPairRetryable: true, disposalIdempotent: true, disposalTerminal: true }));
} finally {
  try {
    if (page && !page.isClosed()) await page.evaluate(() => {
      const state = window.__treeReferenceLifecycleTest;
      if (!state) return;
      try { state.restoreDigest(); }
      finally { state.release(); }
    });
  } finally {
    try { await browser?.close(); }
    finally { await lock.release(); }
  }
}
