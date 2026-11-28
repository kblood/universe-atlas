import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const html = await readFile(new URL('../leaf-transmission-lab.html', import.meta.url), 'utf8');
const fixture = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

test('Leaf Transmission live status and report errors wrap without page overflow', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(fixture);
    await page.locator('[role="status"]').evaluateAll(elements => elements.forEach(element => {
      element.hidden = false;
      element.textContent = `Leaf lighting operation failed: ${'WebGLDiagnosticToken'.repeat(25)}`;
    }));
    await page.locator('#report').evaluate(element => {
      element.textContent = `Detailed WebGL report: ${'ReportDiagnosticToken'.repeat(25)}`;
    });

    for (const width of [320, 390, 560, 680, 800, 850, 851, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      const layout = await page.evaluate(() => ({
        viewportWidth: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        feedback: [...document.querySelectorAll('[role="status"], #report')].map(element => ({
          id: element.id,
          width: element.clientWidth,
          scrollWidth: element.scrollWidth,
        })),
      }));
      assert.ok(layout.documentWidth <= layout.viewportWidth,
        `long leaf diagnostics do not widen the page at ${width}px: ${JSON.stringify(layout)}`);
      for (const feedback of layout.feedback) {
        assert.ok(feedback.scrollWidth <= feedback.width,
          `long error feedback wraps inside ${feedback.id} at ${width}px: ${JSON.stringify(feedback)}`);
      }
    }
  } finally {
    await browser.close();
  }
});
