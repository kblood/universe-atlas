import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const html = await readFile(new URL('../tree-asset-lab.html', import.meta.url), 'utf8');
const fixture = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

test('Tree Asset Lab error feedback wraps within its panel on narrow screens', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(fixture);
    for (const selector of [
      '#renderer-status', '#status', '#preview-export-status', '#diagnostics-download-status',
    ]) {
      await page.locator(selector).evaluate(element => {
        element.hidden = false;
        element.textContent = `Asset validation failed: ${'TreeAssetDiagnosticToken'.repeat(14)}`;
      });
    }
    for (const width of [320, 390, 560, 600, 768]) {
      await page.setViewportSize({ width, height: 844 });
      const result = await page.evaluate(() => ({
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: innerWidth,
        statuses: ['#renderer-status', '#status', '#preview-export-status', '#diagnostics-download-status'].map(selector => {
          const element = document.querySelector(selector);
          return { selector, width: element.clientWidth, scrollWidth: element.scrollWidth };
        }),
      }));
      assert.ok(result.documentWidth <= result.viewportWidth, `document overflow at ${width}px`);
      for (const status of result.statuses) {
        assert.ok(status.scrollWidth <= status.width,
          `${status.selector} overflows at ${width}px: ${JSON.stringify(status)}`);
      }
    }
  } finally {
    await browser.close();
  }
});
