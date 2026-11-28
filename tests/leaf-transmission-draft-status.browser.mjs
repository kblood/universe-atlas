import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const gpuLock = await acquireGpuLock({ owner: 'leaf-transmission-draft-status.browser', capture: false });
let browser;
let page;

try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const context = await browser.newContext({ acceptDownloads: true });
  page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const state = { created: [], revoked: [], heldTimers: [], clearedTimers: [], holdCleanup: false };
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    const set = window.setTimeout.bind(window), clear = window.clearTimeout.bind(window);
    Object.defineProperty(window, '__leafReportDownloadLifecycle', { value: state });
    URL.createObjectURL = blob => { const url = create(blob); state.created.push(url); return url; };
    URL.revokeObjectURL = url => { state.revoked.push(url); revoke(url); };
    window.setTimeout = (callback, delay, ...args) => {
      if (state.holdCleanup && delay === 1000) {
        const timer = set(() => {}, 60000); state.heldTimers.push(timer); return timer;
      }
      return set(callback, delay, ...args);
    };
    window.clearTimeout = timer => { state.clearedTimers.push(timer); return clear(timer); };
  });
  await page.goto(`${base}leaf-transmission-lab.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => {
    try {
      const report = JSON.parse(document.querySelector('#report').textContent);
      return report.format === 'universe-atlas-thin-leaf-lighting-report'
        && Number.isFinite(report.result.effective.factor)
        && !document.querySelector('#download-report').disabled;
    } catch { return false; }
  }, undefined, { timeout: 30000 });

  const initial = await page.locator('#report').evaluate(element => JSON.parse(element.textContent));
  assert.equal(initial.result.effective.factor, 0);

  await page.locator('#factor').evaluate(element => {
    element.value = '0.5';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForFunction(() => document.querySelector('#comparison-status').textContent.includes('Controls are a draft'));
  assert.match(await page.locator('#comparison-status').textContent(), /downloadable report still refer to the prior capture/);
  assert.equal(JSON.parse(await page.locator('#report').textContent()).result.effective.factor, 0);
  assert.equal(await page.locator('#download-report').isEnabled(), true);

  await page.locator('#factor').evaluate(element => element.dispatchEvent(new Event('change', { bubbles: true })));
  await page.waitForFunction(() => {
    try {
      const report = JSON.parse(document.querySelector('#report').textContent);
      return report.result.effective.factor === 0.5
        && document.querySelector('#comparison-status').textContent.includes('Measurements are in the report below.');
    } catch { return false; }
  });

  const retainedReport = await page.locator('#report').textContent();
  await page.evaluate(() => {
    window.__leafOriginalCreateObjectURL = URL.createObjectURL.bind(URL);
    URL.createObjectURL = () => { throw new Error('controlled report download failure'); };
  });
  await page.locator('#download-report').click();
  await page.evaluate(() => { URL.createObjectURL = window.__leafOriginalCreateObjectURL; });
  await page.waitForFunction(() => document.querySelector('#download-status').textContent.includes('controlled report download failure'));
  assert.equal(await page.locator('#report').textContent(), retainedReport, 'failed download preserves the applied report');
  assert.equal(await page.locator('#download-report').isEnabled(), true, 'failed download remains retryable');

  await page.evaluate(() => { window.__leafReportDownloadLifecycle.holdCleanup = true; });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#download-report').click(),
  ]);
  assert.equal(download.suggestedFilename(), 'thin-leaf-lighting-report.json');
  const path = await download.path();
  assert.ok(path, 'download should complete to a temporary file');
  const exported = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(exported.result.effective.factor, 0.5);
  const statusAfterDownload = await page.locator('#download-status').textContent();
  const pendingDownload = await page.evaluate(() => ({
    created: [...window.__leafReportDownloadLifecycle.created],
    revoked: [...window.__leafReportDownloadLifecycle.revoked],
    heldTimers: [...window.__leafReportDownloadLifecycle.heldTimers],
  }));
  assert.equal(pendingDownload.created.length, 1, 'the report download creates one tracked object URL');
  assert.deepEqual(pendingDownload.revoked, [], 'the URL remains available until timed cleanup or pagehide');
  assert.equal(pendingDownload.heldTimers.length, 1, 'the normal one-second URL cleanup is held for the lifecycle check');

  await page.evaluate(() => {
    const lab=window.__leafTransmissionLab;
    window.__leafOriginalReadback=lab.renderer.readRenderTargetPixels;
    lab.renderer.readRenderTargetPixels=(_target,_x,_y,_width,_height,pixels)=>pixels.fill(Number.NaN);
    const factor=document.querySelector('#factor');
    factor.value='0.75';factor.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>document.querySelector('#comparison-status').textContent.includes('non-finite readback'));
  const diagnosticReport=JSON.parse(await page.locator('#report').textContent());
  assert.equal(diagnosticReport.result.finite,false,'the rejected readback remains visible as diagnostics');
  assert.equal(await page.locator('#download-report').isDisabled(),true,'an invalid readback is not downloadable as a valid report');
  await page.locator('#factor').evaluate(element=>{
    element.value='0.8';element.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.match(await page.locator('#comparison-status').textContent(),/visible report contains diagnostics from the last probe/);
  assert.doesNotMatch(await page.locator('#comparison-status').textContent(),/refer to the prior capture/,
    'draft feedback distinguishes current failed-readback diagnostics from a retained prior result');
  await page.evaluate(()=>{
    const lab=window.__leafTransmissionLab;
    lab.renderer.readRenderTargetPixels=window.__leafOriginalReadback;
    document.querySelector('#factor').dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>{
    try{return JSON.parse(document.querySelector('#report').textContent).result.effective.factor===0.8
      &&document.querySelector('#download-report').disabled===false;}catch{return false;}
  });

  // A late failed factor must preserve completed measurements and restore the
  // selected view. Only the fourth series readback fails; restoration can render.
  await page.locator('#back').click();
  assert.equal(await page.locator('#back').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#factor').inputValue(), '0.8');
  const readSummaryRows = () => page.locator('#comparison-summary-body tr').evaluateAll(rows =>
    rows.map(row => Array.from(row.children, cell => cell.textContent)));
  const assertSummary = (summaryRows, result) => {
    assert.equal(summaryRows.length, 11, 'one baseline plus two readouts for each of five factors');
    const displayed = (values, signed = false) => values.map(value => Object.is(value, -0)
      ? '-0' : signed && value > 0 ? `+${value}` : String(value));
    assert.deepEqual(summaryRows[0], [
      'Adapter off · shared baseline', result.baseline.status, ...displayed(result.baseline.adapterOff.center),
    ], 'the independently completed shared baseline remains available');
    for (const [index, row] of result.rows.entries()) {
      const complete = row.status === 'complete';
      assert.deepEqual(summaryRows[index * 2 + 1], [
        `${row.factor} · Adapter on`, row.status,
        ...(complete ? displayed(row.adapterOn.center) : ['Unavailable', 'Unavailable', 'Unavailable']),
      ], `factor ${row.factor} absolute readout agrees with its own status`);
      assert.deepEqual(summaryRows[index * 2 + 2], [
        `${row.factor} · On minus shared baseline`, row.status,
        ...(complete ? displayed(row.signedRgbDelta, true) : ['Unavailable', 'Unavailable', 'Unavailable']),
      ], `factor ${row.factor} difference agrees with its own status`);
    }
  };
  const assertCompletedMeasurement = measurement => {
    assert.equal(measurement.finite, true);
    assert.equal(measurement.glError, 0);
    assert.equal(measurement.center.length, 3);
    assert.ok(measurement.center.every(Number.isFinite));
  };
  await page.evaluate(() => {
    const renderer = window.__leafTransmissionLab.renderer;
    window.__leafSeriesOriginalReadback = renderer.readRenderTargetPixels;
    window.__leafSeriesReadCount = 0;
    renderer.readRenderTargetPixels = function (...args) {
      window.__leafSeriesReadCount++;
      if (window.__leafSeriesReadCount === 4) return args[5].fill(Number.NaN);
      return window.__leafSeriesOriginalReadback.apply(this, args);
    };
  });
  try {
    await page.locator('#compare-factor-series').click();
    await page.waitForFunction(() => document.querySelector('#comparison-status').textContent
      .includes('Factor series stopped before all measurements were complete.'));
    const failedSeries = JSON.parse(await page.locator('#report').textContent()).result;
    assert.equal(await page.evaluate(() => window.__leafSeriesReadCount), 5,
      'baseline, two completed factors, failed fourth read and a successful restoration are attempted');
    assert.equal(failedSeries.status, 'incomplete');
    assert.equal(failedSeries.measurementStatus, 'incomplete');
    assert.match(failedSeries.error, /factor 0\.5 was non-finite/);
    assert.equal(failedSeries.baseline.status, 'complete');
    assertCompletedMeasurement(failedSeries.baseline.adapterOff);
    assert.deepEqual(failedSeries.rows.map(row => [row.factor, row.status]), [
      [0, 'complete'], [0.25, 'complete'], [0.5, 'failed'], [0.75, 'not-run'], [1, 'not-run'],
    ]);
    for (const row of failedSeries.rows.slice(0, 2)) {
      assertCompletedMeasurement(row.adapterOn);
      assert.deepEqual(row.signedRgbDelta, row.adapterOn.center.map((value, index) =>
        value - failedSeries.baseline.adapterOff.center[index]));
    }
    assert.equal(failedSeries.rows[2].adapterOn.finite, false, 'failed measurement retains raw diagnostics');
    assert.match(failedSeries.rows[2].detail, /factor 0\.5 was non-finite/);
    assert.equal(failedSeries.rows[2].signedRgbDelta, null);
    for (const row of failedSeries.rows.slice(3)) {
      assert.equal(row.adapterOn, null, 'unrun measurement has no invented readback');
      assert.equal(row.signedRgbDelta, null);
      assert.match(row.detail, /Not run because the series stopped/);
    }
    assert.deepEqual(failedSeries.restoredView, {
      mode: 'back', factor: 0.8, angleDegrees: 0, status: 'restored', error: null,
    });
    assert.equal(await page.locator('#back').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#factor').inputValue(), '0.8');
    assert.equal(await page.locator('#compare-factor-series').isEnabled(), true, 'failed series can be retried');
    assert.equal(await page.locator('#comparison-summary').isVisible(), true);
    assertSummary(await readSummaryRows(), failedSeries);

    assert.equal(await page.locator('#download-report').isEnabled(), true,
      'a partial series report remains downloadable with its explicit per-factor status');
    const [incompleteDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#download-report').click(),
    ]);
    assert.equal(incompleteDownload.suggestedFilename(), 'thin-leaf-lighting-report.json');
    const incompletePath = await incompleteDownload.path();
    assert.ok(incompletePath, 'the incomplete series report download completes');
    const incompleteExport = JSON.parse(await readFile(incompletePath, 'utf8'));
    assert.equal(incompleteExport.format, 'universe-atlas-thin-leaf-lighting-report');
    assert.deepEqual(incompleteExport.result, failedSeries,
      'download preserves the exact partial measurements, raw failure diagnostics, and not-run factors shown in the report');

    await page.locator('#compare-factor-series').click();
    await page.waitForFunction(() => document.querySelector('#comparison-status').textContent
      .includes('Factor series complete. Five synthetic linear-light center RGB comparisons'));
    const retriedSeries = JSON.parse(await page.locator('#report').textContent()).result;
    assert.equal(await page.evaluate(() => window.__leafSeriesReadCount), 12,
      'the one-shot injection allows all six retry measurements and view restoration');
    assert.equal(retriedSeries.status, 'complete');
    assert.equal(retriedSeries.measurementStatus, 'complete');
    assert.equal(retriedSeries.error, null);
    assert.equal(retriedSeries.baseline.status, 'complete');
    assertCompletedMeasurement(retriedSeries.baseline.adapterOff);
    assert.deepEqual(retriedSeries.rows.map(row => [row.factor, row.status]), [
      [0, 'complete'], [0.25, 'complete'], [0.5, 'complete'], [0.75, 'complete'], [1, 'complete'],
    ]);
    for (const row of retriedSeries.rows) {
      assertCompletedMeasurement(row.adapterOn);
      assert.deepEqual(row.signedRgbDelta, row.adapterOn.center.map((value, index) =>
        value - retriedSeries.baseline.adapterOff.center[index]));
    }
    assert.deepEqual(retriedSeries.restoredView, failedSeries.restoredView);
    assert.equal(await page.locator('#back').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#factor').inputValue(), '0.8');
    assert.equal(await page.locator('#compare-factor-series').isEnabled(), true);
    assertSummary(await readSummaryRows(), retriedSeries);

    // Specular isolation must distinguish a completed but invalid readback
    // from rows that were never reached, and keep the selected view retryable.
    await page.evaluate(() => {
      const renderer = window.__leafTransmissionLab.renderer;
      window.__leafSpecularReadCount = 0;
      renderer.readRenderTargetPixels = function (...args) {
        window.__leafSpecularReadCount++;
        if (window.__leafSpecularReadCount === 2) return args[5].fill(Number.NaN);
        return window.__leafSeriesOriginalReadback.apply(this, args);
      };
    });
    await page.locator('#compare-specular-isolation').click();
    await page.waitForFunction(() => document.querySelector('#comparison-status').textContent
      .includes('Black-base specular comparison stopped before all readbacks were valid.'));
    const failedSpecular = JSON.parse(await page.locator('#report').textContent()).result;
    assert.equal(failedSpecular.measurementStatus, 'incomplete');
    assert.match(failedSpecular.error, /On \/ 0 readback was non-finite/);
    assert.deepEqual(failedSpecular.rows.map(row => [row.label, row.status]), [
      ['Off / 0', 'complete'], ['On / 0', 'failed'], ['On / 1', 'not-run'],
    ]);
    assert.equal(failedSpecular.rows[0].readback.effective.baseColor.join(','), '0,0,0');
    assert.equal(failedSpecular.rows[0].readback.effective.specular, 1);
    assert.equal(failedSpecular.rows[1].readback.finite, false);
    assert.equal(failedSpecular.rows[2].readback, null);
    assert.deepEqual(failedSpecular.restoredView, {mode: 'back', status: 'restored'});
    assert.equal(await page.locator('#back').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#factor').inputValue(), '0.8');
    assert.equal(await page.locator('#compare-specular-isolation').isEnabled(), true);
    const failedSpecularRows = await readSummaryRows();
    assert.equal(failedSpecularRows.length, 3);
    assert.deepEqual(failedSpecularRows.map(row => row.slice(0, 2)), [
      ['Off / 0', 'complete'], ['On / 0', 'failed'], ['On / 1', 'not-run'],
    ], 'the comparison table mirrors complete, failed and unrun report rows');

    await page.evaluate(() => {
      window.__leafTransmissionLab.renderer.readRenderTargetPixels = window.__leafSeriesOriginalReadback;
      window.__leafSpecularReadCount = 0;
    });
    await page.locator('#compare-specular-isolation').click();
    await page.waitForFunction(() => document.querySelector('#comparison-status').textContent
      .includes('Black-base specular comparison complete. Three synthetic RGB readbacks'));
    const retriedSpecular = JSON.parse(await page.locator('#report').textContent()).result;
    assert.equal(retriedSpecular.measurementStatus, 'complete');
    assert.equal(retriedSpecular.error, null);
    assert.deepEqual(retriedSpecular.rows.map(row => [row.label, row.status]), [
      ['Off / 0', 'complete'], ['On / 0', 'complete'], ['On / 1', 'complete'],
    ]);
    assert.ok(retriedSpecular.rows.every(row => row.readback.valid && row.readback.center.length === 3
      && row.readback.center.every(Number.isFinite)));
    assert.deepEqual(retriedSpecular.restoredView, failedSpecular.restoredView);
    assert.equal(await page.locator('#back').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#factor').inputValue(), '0.8');
    assert.deepEqual((await readSummaryRows()).map(row => row.slice(0, 2)), [
      ['Off / 0', 'complete'], ['On / 0', 'complete'], ['On / 1', 'complete'],
    ]);
  } finally {
    await page.evaluate(() => {
      window.__leafTransmissionLab.renderer.readRenderTargetPixels = window.__leafSeriesOriginalReadback;
    });
  }
  const pagehideCleanup = await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    return {
      created: [...window.__leafReportDownloadLifecycle.created],
      revoked: [...window.__leafReportDownloadLifecycle.revoked],
      heldTimers: [...window.__leafReportDownloadLifecycle.heldTimers],
      clearedTimers: [...window.__leafReportDownloadLifecycle.clearedTimers],
    };
  });
  assert.deepEqual(pagehideCleanup.revoked, pagehideCleanup.created,
    'pagehide immediately revokes the pending report URL');
  assert.ok(pagehideCleanup.clearedTimers.includes(pagehideCleanup.heldTimers[0]),
    'pagehide cancels the delayed report URL cleanup timer');
  assert.equal(await page.locator('#download-status').textContent(), statusAfterDownload,
    'pagehide cleanup preserves successful report-download feedback');
  assert.deepEqual(pageErrors, []);
  console.log('Leaf Transmission draft status PASS: retained report stays labeled as prior until a fresh capture is applied and exported.');
  await context.close();
} finally {
  try {
    if (page && !page.isClosed()) await page.evaluate(() => {
      if (window.__leafOriginalReadback && window.__leafTransmissionLab) {
        window.__leafTransmissionLab.renderer.readRenderTargetPixels = window.__leafOriginalReadback;
      }
    });
  } finally {
    try { await browser?.close(); } finally { await gpuLock.release(); }
  }
}
