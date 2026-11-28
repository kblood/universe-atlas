import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const html = await readFile(new URL('../ship-lab.html', import.meta.url), 'utf8');
const fixture = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

test('Ship Lab controls and Lab Center link meet responsive touch targets without horizontal overflow', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(fixture);
    await page.evaluate(() => {
      document.querySelector('details').open = true;
      document.querySelector('#vertical-connector-status').textContent =
        `Connector validation failed: ${'UnbrokenCompartmentIdentifier'.repeat(8)}`;
      document.querySelector('#file-status').textContent =
        `Blueprint was not applied: ${'UnbrokenModuleIdentifier'.repeat(8)}`;
    });
    for (const width of [320, 390, 520, 521, 768, 900]) {
      await page.setViewportSize({ width, height: 844 });
      const layout = await page.evaluate(() => ({
        viewportWidth: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        targets: [...document.querySelectorAll('aside button, aside select, aside input:not([type="checkbox"]), header .back')]
          .filter(element => element.getBoundingClientRect().width > 0)
          .map(element => ({ id: element.id || element.className || element.type || element.tagName, height: element.getBoundingClientRect().height })),
        feedback: [...document.querySelectorAll('#vertical-connector-status, #file-status')]
          .filter(element => element.getClientRects().length > 0)
          .map(element => ({
            id: element.id,
            width: element.clientWidth,
            scrollWidth: element.scrollWidth,
            height: element.clientHeight,
            scrollHeight: element.scrollHeight,
          })),
      }));
      assert.ok(layout.documentWidth <= layout.viewportWidth, `document overflows horizontally at ${width}px`);
      for (const target of layout.targets) assert.ok(target.height >= 44, `${target.id} is ${target.height}px high at ${width}px`);
      assert.equal(layout.feedback.length, 2, `both import and connector feedback remain visible at ${width}px`);
      for (const status of layout.feedback) {
        assert.ok(status.scrollWidth <= status.width, `${status.id} text overflows at ${width}px: ${JSON.stringify(status)}`);
        assert.ok(status.scrollHeight <= status.height, `${status.id} text is clipped at ${width}px: ${JSON.stringify(status)}`);
      }
    }
    await page.setViewportSize({ width: 901, height: 844 });
    const desktop = await page.locator('button.primary').first().evaluate(element => element.getBoundingClientRect().height);
    const desktopBack = await page.locator('header .back').evaluate(element => element.getBoundingClientRect().height);
    assert.ok(desktop < 44, `desktop controls remain compact above the mobile breakpoint, got ${desktop}px`);
    assert.ok(desktopBack < 44, `desktop navigation remains compact above the mobile breakpoint, got ${desktopBack}px`);
    await page.setViewportSize({ width: 390, height: 844 });
    const filePickerButtonHeight = await page.locator('#import-design').evaluate(element => getComputedStyle(element, '::file-selector-button').minHeight);
    assert.equal(filePickerButtonHeight, '44px', 'native file picker action keeps the full touch target');
  } finally {
    await browser.close();
  }
});
