import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import test from 'node:test';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';

test('Biosphere controls expose 44 px touch targets through the tablet breakpoint', { timeout: 60000 }, async t => {
  const gpuLock = await acquireGpuLock({ owner: 'Biosphere mobile touch targets', capture: false, timeoutMs: 30000 });
  let browser;
  t.after(async () => {
    try { await browser?.close(); } finally { await gpuLock.release(); }
  });
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(new URL('biosphere-lab.html', base).href, { waitUntil: 'domcontentloaded' });

  for (const width of [390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    const controls = await page.evaluate(() => [...document.querySelectorAll('button,select,input:not([type="checkbox"])')]
      .filter(element => element.getClientRects().length > 0)
      .map(element => ({
        selector: element.id || element.tagName.toLowerCase(),
        minHeight: getComputedStyle(element).minHeight,
        height: element.getBoundingClientRect().height,
      })));
    assert.ok(controls.length >= 20, `expected the main Biosphere controls at ${width}px`);
    assert.ok(controls.every(control => parseFloat(control.minHeight) >= 44 && control.height >= 44),
      `all ${controls.length} visible buttons, selects and non-checkbox inputs are at least 44 px at ${width}px: ${JSON.stringify(controls.filter(control => parseFloat(control.minHeight) < 44 || control.height < 44))}`);
    const ranges = await page.locator('input[type="range"]:visible').evaluateAll(elements => elements.map(element => element.getBoundingClientRect().height));
    assert.ok(ranges.every(height => height >= 44), `range controls are 44 px high at ${width}px`);
    const checkboxes = await page.locator('input[type="checkbox"]:visible').evaluateAll(elements => elements.map(element => getComputedStyle(element).minHeight));
    assert.ok(checkboxes.every(minHeight => minHeight !== '44px'), 'checkboxes keep their compact native targets');
  }

  await page.locator('#renderer-status').evaluate(element => {
    element.textContent = `WebGL unavailable. Biosphere Lab controls are disabled. ${'WebGLDiagnosticToken'.repeat(12)}`;
  });
  for (const selector of ['#status', '#date-error', '#export-json-status']) {
    await page.locator(selector).evaluate(element => {
      element.hidden = false;
      element.textContent = `Biosphere operation failed: ${'DiagnosticToken'.repeat(35)}`;
    });
  }
  for (const width of [320, 390, 560, 768, 850, 851, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    const result = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
      feedback: ['#status', '#renderer-status', '#date-error', '#export-json-status'].map(selector => {
        const element = document.querySelector(selector);
        return { selector, text: element.textContent, width: element.clientWidth, scrollWidth: element.scrollWidth };
      }),
    }));
    assert.match(result.feedback.find(item => item.selector === '#renderer-status').text, /WebGLDiagnosticToken/,
      'the complete renderer diagnostic remains visible');
    for (const feedback of result.feedback) {
      assert.ok(feedback.scrollWidth <= feedback.width,
        `long diagnostic wraps inside ${feedback.selector} at ${width}px: ${JSON.stringify(feedback)}`);
    }
    assert.ok(result.documentWidth <= result.viewportWidth,
      `long diagnostics do not widen the page at ${width}px: ${JSON.stringify(result)}`);
  }
});
