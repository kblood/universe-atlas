import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const [html, css] = await Promise.all([
  readFile(new URL('../civilization-observation-lab.html', import.meta.url), 'utf8'),
  readFile(new URL('../src/civilization-observation-lab.css', import.meta.url), 'utf8'),
]);
const withStyles = html.replace('<link rel="stylesheet" href="./src/civilization-observation-lab.css">', `<style>${css}</style>`);
const fixture = `${withStyles.split('<script type="module"')[0]}</body></html>`;

test('Civilization Review navigation links meet mobile touch targets without horizontal overflow', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(fixture);
    for (const width of [320, 390, 680]) {
      await page.setViewportSize({ width, height: 844 });
      const result = await page.evaluate(() => ({
        viewportWidth: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        links: [...document.querySelectorAll('.topbar > a, footer > a')]
          .map(link => ({ text: link.textContent.trim(), height: link.getBoundingClientRect().height })),
      }));
      assert.ok(result.documentWidth <= result.viewportWidth, `document overflows horizontally at ${width}px`);
      for (const link of result.links) assert.ok(link.height >= 44, `${link.text} is ${link.height}px at ${width}px`);
    }
    await page.setViewportSize({ width: 681, height: 844 });
    for (const link of await page.locator('.topbar > a, footer > a').all()) {
      const height = await link.evaluate(element => element.getBoundingClientRect().height);
      assert.ok(height < 44, `desktop link remains compact above the mobile breakpoint, got ${height}px`);
    }
  } finally {
    await browser.close();
  }
});
