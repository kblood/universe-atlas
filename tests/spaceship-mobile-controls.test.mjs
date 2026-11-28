import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const [html, css] = await Promise.all([
  readFile(new URL('../spaceship-lab.html', import.meta.url), 'utf8'),
  readFile(new URL('../src/spaceship-lab/style.css', import.meta.url), 'utf8'),
]);
const withStyles = html.replace('<link rel="stylesheet" href="./src/spaceship-lab/style.css">', `<style>${css}</style>`);
const fixture = `${withStyles.split('<script type="module"')[0]}</body></html>`;

test('SpaceshipLab controls and Lab Center navigation meet mobile targets without horizontal overflow', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(fixture);
    await page.evaluate(() => {
      const text = `Repair failed: ${'UnbrokenRoomIdentifier'.repeat(12)}`;
      for (const element of document.querySelectorAll('[role="status"], [role="alert"]')) {
        element.removeAttribute('hidden');
        element.textContent = text;
      }
    });
    for (const width of [320, 390, 600, 768, 850, 1024, 1150, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const layout = await page.evaluate(() => ({
        viewportWidth: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        targets: [...document.querySelectorAll('.panel button, .panel input:not([type="checkbox"]), .panel select, header .back')]
          .filter(element => element.getBoundingClientRect().width > 0)
          .map(element => ({ id: element.id || element.className || element.type || element.tagName, height: element.getBoundingClientRect().height })),
        feedback: [...document.querySelectorAll('[role="status"], [role="alert"]')]
          .filter(element => element.getBoundingClientRect().width > 0)
          .map(element => ({ id: element.id || element.getAttribute('aria-label') || element.tagName,
            width: element.clientWidth, scrollWidth: element.scrollWidth,
            height: element.clientHeight, scrollHeight: element.scrollHeight,
            overflowY: getComputedStyle(element).overflowY })),
        notice: {
          width: document.querySelector('#notice').clientWidth,
          scrollWidth: document.querySelector('#notice').scrollWidth,
          height: document.querySelector('#notice').clientHeight,
          scrollHeight: document.querySelector('#notice').scrollHeight,
          footerWidth: document.querySelector('footer').clientWidth,
          footerScrollWidth: document.querySelector('footer').scrollWidth,
        },
      }));
      assert.ok(layout.documentWidth <= layout.viewportWidth, `document overflows horizontally at ${width}px`);
      for (const feedback of layout.feedback) {
        assert.ok(feedback.scrollWidth <= feedback.width,
          `long live feedback must wrap inside ${feedback.id} at ${width}px: ${JSON.stringify(feedback)}`);
        if (feedback.scrollHeight > feedback.height) {
          assert.ok(feedback.overflowY === 'auto' || feedback.overflowY === 'scroll',
            `clipped live feedback must be internally scrollable inside ${feedback.id} at ${width}px: ${JSON.stringify(feedback)}`);
        }
      }
      assert.ok(layout.notice.scrollWidth <= layout.notice.width,
        `long recovery feedback must wrap inside the notice at ${width}px: ${JSON.stringify(layout.notice)}`);
      assert.ok(layout.notice.scrollHeight <= layout.notice.height,
        `long recovery feedback must remain visible at ${width}px: ${JSON.stringify(layout.notice)}`);
      assert.ok(layout.notice.footerScrollWidth <= layout.notice.footerWidth,
        `footer must fit the viewport at ${width}px: ${JSON.stringify(layout.notice)}`);
      if (width <= 850) {
        for (const target of layout.targets) assert.ok(target.height >= 44, `${target.id} is ${target.height}px high at ${width}px`);
      }
    }
    await page.setViewportSize({ width: 851, height: 844 });
    const desktop = await page.locator('.panel button').first().evaluate(element => element.getBoundingClientRect().height);
    const desktopBack = await page.locator('header .back').evaluate(element => element.getBoundingClientRect().height);
    assert.ok(desktop < 44, `desktop controls remain compact above the mobile breakpoint, got ${desktop}px`);
    assert.ok(desktopBack < 44, `desktop navigation remains compact above the mobile breakpoint, got ${desktopBack}px`);
  } finally {
    await browser.close();
  }
});
