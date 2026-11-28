import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const html = await readFile(new URL('./cloud-comparison.html', import.meta.url), 'utf8');
const fixture = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

test('Cloud Lab controls and all live status feedback fit mobile through desktop widths', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(fixture);
    await page.locator('#status').evaluate(element => {
      element.textContent = `Cloud renderer unavailable: ${'WebGLDiagnosticToken'.repeat(12)}`;
    });
    for (const selector of ['#preview-png-status', '#diagnostics-download-status']) {
      await page.locator(selector).evaluate(element => {
        element.textContent = `Export failed: ${'CloudExportDiagnosticToken'.repeat(12)}`;
      });
    }
    for (const selector of ['#weather-seed-error', '#target-resolution-summary', '#scene-samples-summary', '#date-error', '#date-remembered-status', '#date-playback-status', '#replay-sync-status', '#replay-notice']) {
      await page.locator(selector).evaluate(element => {
        element.hidden = false;
        element.textContent = `Cloud operation failed: ${'CloudPlaybackDiagnosticToken'.repeat(12)}`;
      });
    }
    await page.locator('#diagnostics').evaluate(element => {
      element.textContent = JSON.stringify({ seed: 'CloudSeed0123456789'.repeat(4) }, null, 2);
    });
    for (const width of [320, 390, 560, 680, 760, 761, 800, 801, 850, 851, 1024, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const result = await page.evaluate(() => ({
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: innerWidth,
        controls: [...document.querySelectorAll('button, select, input:not([type="checkbox"]), .lab-center-link')]
          .filter(element => element.getClientRects().length)
          .map(element => ({
            id: element.id || element.className || element.tagName,
            height: element.getBoundingClientRect().height,
          })),
        feedback: [...document.querySelectorAll('[role="status"], #diagnostics')].map(element => {
          const selector = element.id ? `#${element.id}` : element.tagName.toLowerCase();
          return { selector, width: element.clientWidth, scrollWidth: element.scrollWidth };
        }),
        exportFeedback: ['#preview-png-status', '#diagnostics-download-status'].map(selector => {
          const element = document.querySelector(selector);
          return { selector, width: element.clientWidth, scrollWidth: element.scrollWidth };
        }),
      }));
      assert.ok(result.documentWidth <= result.viewportWidth, `document overflows horizontally at ${width}px`);
      for (const feedback of result.feedback) {
        assert.ok(feedback.scrollWidth <= feedback.width,
          `long live feedback must wrap inside ${feedback.selector} at ${width}px: ${JSON.stringify(feedback)}`);
      }
      for (const feedback of result.exportFeedback) {
        assert.ok(feedback.scrollWidth <= feedback.width,
          `long export feedback must wrap inside ${feedback.selector} at ${width}px: ${JSON.stringify(feedback)}`);
      }
      if (width <= 850) {
        for (const control of result.controls) {
          assert.ok(control.height >= 44, `${control.id} is ${control.height}px at ${width}px`);
        }
      }
    }
    await page.setViewportSize({ width: 851, height: 844 });
    const desktopHeight = await page.locator('.lab-center-link').evaluate(element => element.getBoundingClientRect().height);
    assert.ok(desktopHeight < 44, `desktop link keeps its compact layout above the mobile breakpoint, got ${desktopHeight}px`);
  } finally {
    await browser.close();
  }
});
