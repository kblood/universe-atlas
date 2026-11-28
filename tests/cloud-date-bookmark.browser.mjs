import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
let browser, gpuLock;
try {
  gpuLock = await acquireGpuLock({ owner: 'Cloud Lab date bookmark', retryMs: 30000, capture: false });
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(new URL('tests/cloud-comparison.html', base).href, { waitUntil: 'networkidle' });

  const waitForRenderedDate = seconds => page.waitForFunction(expected => {
    try {
      const snapshot = JSON.parse(document.querySelector('#diagnostics').textContent);
      return snapshot.lab === 'cloud-comparison'
        && snapshot.applied.worldDateSeconds === expected
        && snapshot.fieldSample.worldDateSeconds === expected
        && snapshot.renderedFrame.canvas.widthPx > 0
        && snapshot.renderedFrame.canvas.heightPx > 0
        && !document.querySelector('#date-remember').disabled
        && !document.querySelector('#download-diagnostics').disabled;
    } catch { return false; }
  }, seconds, { timeout: 30000 });
  const readDateState = () => page.evaluate(() => ({
    applied: document.querySelector('#date').value,
    exact: document.querySelector('#date-exact').value,
    remembered: document.querySelector('#date-remembered-value').textContent,
    status: document.querySelector('#date-remembered-status').textContent,
    exactInvalid: document.querySelector('#date-exact').getAttribute('aria-invalid'),
    dateError: document.querySelector('#date-error').textContent,
    direction: document.querySelector('#date-direction').value,
    playing: document.querySelector('#date-playback').getAttribute('aria-pressed'),
    rememberDisabled: document.querySelector('#date-remember').disabled,
    returnDisabled: document.querySelector('#date-return-remembered').disabled,
    clearDisabled: document.querySelector('#date-clear-remembered').disabled,
  }));
  await waitForRenderedDate(3700);
  assert.equal((await readDateState()).clearDisabled, true, 'Clear starts disabled without a bookmark');

  const exactDate = page.locator('#date-exact');
  await exactDate.fill('4000');
  await exactDate.press('Enter');
  await waitForRenderedDate(4000);
  // Observe native change events so the two pointer interactions distinguish blur
  // committing a valid draft from replacing it without committing it.
  await exactDate.evaluate(element => {
    window.__cloudBookmarkDateChanges = [];
    element.addEventListener('change', () => window.__cloudBookmarkDateChanges.push(element.value));
  });
  await exactDate.fill('4200');
  assert.equal(await exactDate.evaluate(element => element === document.activeElement), true);
  assert.equal((await readDateState()).applied, '4000', 'typing leaves the previous date applied');
  await page.locator('#date-remember').click();
  await waitForRenderedDate(4200);
  const remembered = await readDateState();
  assert.equal(remembered.applied, '4200', 'Remember naturally blurs and commits the valid draft before saving');
  assert.equal(remembered.remembered, 'Remembered applied date: 4200 seconds.');
  assert.match(remembered.status, /Remembered 4200 seconds from the applied slider date/);
  assert.equal(remembered.returnDisabled, false);
  assert.equal(remembered.clearDisabled, false);
  assert.equal(remembered.playing, 'false');
  assert.deepEqual(await page.evaluate(() => window.__cloudBookmarkDateChanges), ['4200']);

  await exactDate.fill('4201');
  await exactDate.press('Enter');
  const invalidDraft = await readDateState();
  assert.equal(invalidDraft.applied, '4200', 'a step-invalid exact-date draft cannot change the applied date');
  assert.equal(invalidDraft.remembered, remembered.remembered, 'an invalid draft cannot change the saved bookmark');
  assert.equal(invalidDraft.exact, '4201');
  assert.equal(invalidDraft.exactInvalid, 'true');
  assert.match(invalidDraft.dateError, /in steps of 10 seconds/);
  await page.locator('#date-remember').click();
  const rememberWithInvalidDraft = await readDateState();
  assert.equal(rememberWithInvalidDraft.applied, '4200');
  assert.equal(rememberWithInvalidDraft.exact, '4201', 'Remember does not blur-commit a step-invalid draft');
  assert.equal(rememberWithInvalidDraft.remembered, remembered.remembered, 'Remember retains the valid applied date');
  assert.equal(rememberWithInvalidDraft.exactInvalid, 'true');
  await page.locator('#date-return-remembered').click();
  await waitForRenderedDate(4200);
  const invalidDraftReplaced = await readDateState();
  assert.equal(invalidDraftReplaced.exact, '4200', 'Return replaces the rejected draft with the valid bookmark');
  assert.equal(invalidDraftReplaced.exactInvalid, null, 'applying the bookmark clears stale validation');

  await exactDate.fill('5000');
  await exactDate.press('Enter');
  await waitForRenderedDate(5000);
  await exactDate.fill('6400');
  assert.equal(await exactDate.evaluate(element => element === document.activeElement), true);
  assert.equal((await readDateState()).applied, '5000');
  const changesBeforeReturn = await page.evaluate(() => [...window.__cloudBookmarkDateChanges]);
  await page.locator('#date-return-remembered').click();
  await waitForRenderedDate(4200);
  const returned = await readDateState();
  assert.equal(returned.applied, '4200');
  assert.equal(returned.exact, '4200', 'pointer Return replaces the unrelated exact-date draft');
  assert.equal(returned.remembered, remembered.remembered);
  assert.equal(returned.direction, 'forward');
  assert.match(returned.status, /Returned to 4200 seconds/);
  assert.equal(returned.playing, 'false');
  assert.deepEqual(await page.evaluate(() => window.__cloudBookmarkDateChanges), changesBeforeReturn,
    'pointer Return must not blur-commit the focused 6400-second draft');
  const returnedReplayUrl = await page.evaluate(() => JSON.parse(document.querySelector('#diagnostics').textContent).replayUrl);
  assert.deepEqual(new URL(returnedReplayUrl).searchParams.getAll('date'), ['4200'],
    'the replay link uses the returned applied bookmark instead of the discarded exact-date draft');

  await page.locator('#date-direction').selectOption('backward');
  await page.locator('#date-playback').click();
  await page.waitForFunction(() => document.querySelector('#date').value === '4190'
    && document.querySelector('#date-playback').getAttribute('aria-pressed') === 'true', undefined, { timeout: 5000 });
  await page.locator('#date-return-remembered').click();
  await waitForRenderedDate(4200);
  const returnedDuringPlayback = await readDateState();
  assert.equal(returnedDuringPlayback.applied, '4200', 'Return applies the remembered date during active playback');
  assert.equal(returnedDuringPlayback.playing, 'false', 'Return pauses date playback before applying the bookmark');
  assert.match(await page.locator('#date-playback-status').textContent(), /Paused to return to the remembered date/);
  await page.waitForTimeout(300);
  assert.equal((await readDateState()).applied, '4200', 'a cancelled playback timer cannot advance after bookmark return');

  await page.locator('#date-playback').click();
  await page.waitForFunction(() => document.querySelector('#date').value === '4190'
    && document.querySelector('#date-playback').getAttribute('aria-pressed') === 'true', undefined, { timeout: 5000 });
  await page.locator('#reset-fixture-defaults').click();
  await waitForRenderedDate(3700);
  const reset = await readDateState();
  assert.equal(reset.applied, '3700');
  assert.equal(reset.exact, '3700');
  assert.equal(reset.direction, 'forward', 'fixture reset restores the documented default playback direction');
  assert.equal(reset.playing, 'false', 'fixture reset cancels active date playback');
  assert.equal(reset.remembered, remembered.remembered, 'fixture reset retains the tab bookmark');
  assert.equal(reset.returnDisabled, false);
  assert.equal(reset.clearDisabled, false);
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#date').inputValue(), '3700', 'a cancelled playback timer cannot advance after reset');

  await page.reload({ waitUntil: 'networkidle' });
  await waitForRenderedDate(3700);
  const reloaded = await readDateState();
  assert.equal(reloaded.remembered, 'No applied date remembered in this tab.',
    'a page reload clears the in-memory tab bookmark');
  assert.equal(reloaded.clearDisabled, true, 'Clear is disabled after the page reload removes the bookmark');
  assert.equal(reloaded.returnDisabled, true, 'Return is disabled after the page reload removes the bookmark');
  assert.equal(reloaded.applied, '3700', 'reloading retains the default applied Cloud date');
  await page.locator('#date-exact').fill('4200');
  await page.locator('#date-exact').press('Enter');
  await waitForRenderedDate(4200);
  await page.locator('#date-remember').click();
  const rebookmarked = await readDateState();
  assert.equal(rebookmarked.remembered, remembered.remembered,
    'the reloaded tab can save its applied date again before the WebGL recovery check');
  await page.locator('#date-exact').fill('3700');
  await page.locator('#date-exact').press('Enter');
  await waitForRenderedDate(3700);

  await page.evaluate(() => {
    const lab = window.__cloudLab;
    const lose = lab.renderer.getContext().getExtension('WEBGL_lose_context');
    if (!lose) throw new Error('WEBGL_lose_context is unavailable');
    window.__cloudBookmarkContextLost = new Promise(resolve => {
      lab.renderer.domElement.addEventListener('webglcontextlost', () => resolve(true), { once: true });
    });
    lose.loseContext();
  });
  await page.evaluate(() => window.__cloudBookmarkContextLost);
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('WebGL context lost')
    && document.querySelector('#date-remember').disabled
    && document.querySelector('#date-return-remembered').disabled
    && !document.querySelector('#date-clear-remembered').disabled);
  const lost = await readDateState();
  assert.equal(lost.applied, '3700');
  assert.equal(lost.remembered, remembered.remembered);
  assert.equal(lost.rememberDisabled, true, 'Remember requires an available preview');
  assert.equal(lost.returnDisabled, true, 'Return requires an available preview');
  assert.equal(lost.clearDisabled, false, 'Clear remains available for a saved bookmark during context loss');

  await page.locator('#date-clear-remembered').click();
  const cleared = await readDateState();
  assert.equal(cleared.remembered, 'No applied date remembered in this tab.');
  assert.equal(cleared.status, 'Remembered date cleared. The applied date and playback are unchanged.');
  assert.equal(cleared.applied, lost.applied, 'clearing the bookmark leaves the applied date unchanged');
  assert.equal(cleared.exact, lost.exact);
  assert.equal(cleared.playing, lost.playing);
  assert.equal(cleared.clearDisabled, true);
  assert.equal(cleared.rememberDisabled, true);
  assert.equal(cleared.returnDisabled, true);
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, rememberedDate: 4200, rememberBlurCommits: true,
    pointerReturnReplacesDraft: true, resetPreservesBookmark: true, resetCancelsPlaybackAndRestoresForward: true,
    returnPausesActivePlayback: true, reloadClearsTabBookmark: true, clearAvailableWithoutPreview: true }));
} finally {
  try { if (browser) await browser.close(); }
  finally { if (gpuLock) await gpuLock.release(); }
}
