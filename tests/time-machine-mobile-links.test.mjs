import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import test from 'node:test';
import { browserArgs } from './browser-options.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';

test('Temporal Transit controls meet touch targets and long status feedback does not overflow', { timeout: 30000 }, async t => {
  const browser = await chromium.launch({ headless: true, args: browserArgs });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(new URL('time-machine-lab.html', base).href, { waitUntil: 'domcontentloaded' });
  for (const selector of ['#status', '#transit-time-error', '#transit-seed-error']) {
    await page.locator(selector).evaluate(element => {
      element.hidden = false;
      element.textContent = `Transit error: ${'StorageDiagnosticToken'.repeat(20)}`;
    });
  }
  for (const width of [320, 390, 560, 561, 680, 768, 850]) {
    await page.setViewportSize({ width, height: 844 });
    const result = await page.locator('button, select, input, a').evaluateAll(elements => {
      const visible = elements.filter(element => {
        const style = getComputedStyle(element);
        return element.getClientRects().length > 0 && style.visibility !== 'hidden';
      });
      return {
      controls: visible.map(element => ({
        id: element.id || element.textContent.trim().slice(0, 35),
        height: element.getBoundingClientRect().height,
      })),
      links: visible.filter(element => element.tagName === 'A').map(element => ({
        id: element.id || element.className,
        height: element.getBoundingClientRect().height,
        minHeight: getComputedStyle(element).minHeight,
      })),
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      feedback: ['#status', '#transit-time-error', '#transit-seed-error'].map(selector => {
        const element = document.querySelector(selector);
        return { selector, width: element.clientWidth, scrollWidth: element.scrollWidth };
      }),
    }; });
    assert.deepEqual(result.links.map(link => link.id), ['return-origin', 'lab-center-link']);
    assert.ok(result.links.every(link => link.height >= 44 && parseFloat(link.minHeight) >= 44),
      `both navigation targets must be at least 44 px high at ${width} px: ${JSON.stringify(result.links)}`);
    assert.equal(result.controls.length, 14, `all 14 expected controls must be visible at ${width} px`);
    assert.ok(result.controls.every(control => control.height >= 44),
      `every visible button, select, input and link must be at least 44 px high at ${width} px: ${JSON.stringify(result.controls)}`);
    assert.ok(result.documentWidth <= result.viewportWidth,
      `Temporal Transit must not scroll horizontally at ${width} px: ${JSON.stringify(result)}`);
    for (const feedback of result.feedback) {
      assert.ok(feedback.scrollWidth <= feedback.width,
        `long feedback must wrap inside ${feedback.selector} at ${width} px: ${JSON.stringify(feedback)}`);
    }
  }
});
