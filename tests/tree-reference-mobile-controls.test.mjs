import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const html = await readFile(new URL('../tree-reference-lab.html', import.meta.url), 'utf8');
const fixture = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

test('Tree Reference controls and long status feedback fit mobile and desktop widths', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(fixture);
    await page.locator('[role="status"], #status').evaluateAll(elements => elements.forEach(element => {
      element.hidden = false;
      element.textContent = `Tree comparison failed: ${'TreeDiagnosticToken'.repeat(25)}`;
    }));
    for (const width of [320, 390, 600, 768, 800, 850, 851, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      const layout = await page.evaluate(() => ({
        viewportWidth: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        asideWidth: document.querySelector('aside').clientWidth,
        asideScrollWidth: document.querySelector('aside').scrollWidth,
        feedback: [...document.querySelectorAll('[role="status"], #status')].map(element => ({
          id: element.id,
          width: element.clientWidth,
          scrollWidth: element.scrollWidth,
        })),
        targets: [...document.querySelectorAll('aside input, aside select, aside button, aside .lab-center-link')]
          .filter(element => element.getBoundingClientRect().width > 0)
          .map(element => ({ id: element.id || element.className || element.type, height: element.getBoundingClientRect().height })),
      }));
      assert.ok(layout.documentWidth <= layout.viewportWidth, `document overflows horizontally at ${width}px`);
      assert.ok(layout.asideScrollWidth <= layout.asideWidth, `control panel overflows horizontally at ${width}px`);
      for (const feedback of layout.feedback) {
        assert.ok(feedback.scrollWidth <= feedback.width,
          `long error feedback must wrap inside ${feedback.id} at ${width}px: ${JSON.stringify(feedback)}`);
      }
      if (width <= 850) {
        for (const target of layout.targets) assert.ok(target.height >= 44, `${target.id} is ${target.height}px high at ${width}px`);
      }
    }
    await page.setViewportSize({ width: 851, height: 844 });
    const desktop = await page.locator('#load').evaluate(element => element.getBoundingClientRect().height);
    assert.ok(desktop < 44, `desktop controls remain compact above the mobile breakpoint, got ${desktop}px`);
  } finally {
    await browser.close();
  }
});
