import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const [html, css] = await Promise.all([
  readFile(new URL('../biome-lab.html', import.meta.url), 'utf8'),
  readFile(new URL('../src/biome-lab.css', import.meta.url), 'utf8'),
]);
const withStyles = html.replace('<head>', `<head><style>${css}</style>`);
const fixture = `${withStyles.split('<script type="module"')[0]}</body></html>`;

test('Biome Lab controls, navigation and long status feedback fit mobile and desktop widths', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(fixture);
    for (const selector of ['#status', '#renderer-status']) {
      await page.locator(selector).evaluate(element => {
        element.textContent = `Biome preview failed: ${'BiomeRendererDiagnosticToken'.repeat(30)}`;
      });
    }
    for (const width of [320, 390, 520, 521, 680, 768, 800, 801, 850, 1024, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const layout = await page.evaluate(() => ({
        viewportWidth: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        feedback: ['#status', '#renderer-status'].map(selector => {
          const element = document.querySelector(selector);
          return { selector, width: element.clientWidth, scrollWidth: element.scrollWidth };
        }),
        targets: [...document.querySelectorAll('button, input, select, .topbar > a, .control-row > a')]
          .filter(element => element.getBoundingClientRect().width > 0)
          .map(element => ({ id: element.id || element.className || element.type || element.tagName, height: element.getBoundingClientRect().height })),
      }));
      assert.ok(layout.documentWidth <= layout.viewportWidth, `document overflows horizontally at ${width}px`);
      for (const feedback of layout.feedback) {
        assert.ok(feedback.scrollWidth <= feedback.width,
          `long diagnostic feedback must wrap inside ${feedback.selector} at ${width}px: ${JSON.stringify(feedback)}`);
      }
      if (width <= 850) {
        for (const target of layout.targets) assert.ok(target.height >= 44, `${target.id} is ${target.height}px high at ${width}px`);
      }
    }
    await page.setViewportSize({ width: 851, height: 844 });
    assert.ok(await page.locator('#biome-seed').evaluate(element => element.getBoundingClientRect().height < 44),
      'desktop controls remain compact above the touch-target breakpoint');
  } finally {
    await browser.close();
  }
});
