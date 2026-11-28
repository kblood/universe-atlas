import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const html = await readFile(new URL('../leaf-transmission-lab.html', import.meta.url), 'utf8');
const fixture = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

test('Leaf Transmission controls and Lab Center link meet mobile targets without horizontal overflow', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(fixture);
    for (const width of [320, 390, 600, 768, 850]) {
      await page.setViewportSize({ width, height: 844 });
      const layout = await page.evaluate(() => ({
        viewportWidth: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        targets: [...document.querySelectorAll('button, select, input:not([type="checkbox"]), .lab-center-link')]
          .filter(element => element.getBoundingClientRect().width > 0)
          .map(element => ({ id: element.id || element.className || element.type || element.tagName, height: element.getBoundingClientRect().height })),
      }));
      assert.ok(layout.documentWidth <= layout.viewportWidth, `document overflows horizontally at ${width}px`);
      for (const target of layout.targets) assert.ok(target.height >= 44, `${target.id} is ${target.height}px high at ${width}px`);
    }
    await page.setViewportSize({ width: 851, height: 844 });
    const desktop = await page.locator('#front').evaluate(element => element.getBoundingClientRect().height);
    assert.ok(desktop < 44, `desktop controls remain compact above the mobile breakpoint, got ${desktop}px`);
  } finally {
    await browser.close();
  }
});
