import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const html = await readFile(new URL('../tree-impostor-reference-lab.html', import.meta.url), 'utf8');
const fixture = `${html.split('<script type="module"')[0]}</body></html>`;

test('Existing Impostor Comparison controls and navigation meet tablet touch targets without overflow', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(fixture);
    for (const width of [320, 390, 520, 680, 768, 850]) {
      await page.setViewportSize({ width, height: 844 });
      const layout = await page.evaluate(() => ({
        viewportWidth: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        panelWidth: document.querySelector('aside').clientWidth,
        panelScrollWidth: document.querySelector('aside').scrollWidth,
        targets: [...document.querySelectorAll('aside button, aside select, aside input:not([type="checkbox"]), aside a[href="./lab-center.html"]')]
          .filter(element => element.getBoundingClientRect().width > 0)
          .map(element => ({ id: element.id || element.type || element.tagName, height: element.getBoundingClientRect().height })),
      }));
      assert.ok(layout.documentWidth <= layout.viewportWidth, `document overflows horizontally at ${width}px`);
      assert.ok(layout.panelScrollWidth <= layout.panelWidth, `control panel overflows horizontally at ${width}px`);
      for (const target of layout.targets) assert.ok(target.height >= 44, `${target.id} is ${target.height}px high at ${width}px`);
    }
    await page.setViewportSize({ width: 851, height: 844 });
    const desktopButton = await page.locator('#load').evaluate(element => element.getBoundingClientRect().height);
    const desktopLink = await page.locator('aside a[href="./lab-center.html"]').evaluate(element => element.getBoundingClientRect().height);
    assert.ok(desktopButton < 44, `desktop buttons remain compact above the breakpoint, got ${desktopButton}px`);
    assert.ok(desktopLink < 44, `desktop navigation remains compact above the breakpoint, got ${desktopLink}px`);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.locator('#near').evaluate(element => getComputedStyle(element, '::file-selector-button').minHeight), '44px');
  } finally {
    await browser.close();
  }
});
