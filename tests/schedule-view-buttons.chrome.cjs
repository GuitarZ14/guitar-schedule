const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const url = 'http://127.0.0.1:8773/';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
  try {
    for (const width of [1440, 390, 320]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort());
      await page.goto(url);
      const buttons = page.locator('#viewToggle button');
      assert.deepEqual(await buttons.allTextContents(), ['周视图', '月视图']);
      assert.equal(await page.locator('#todayBar').isVisible(), true);
      for (const index of [0, 1]) {
        const button = buttons.nth(index);
        await button.click();
        assert.equal(await button.getAttribute('aria-pressed'), 'true');
        const nav = page.locator('#navRange');
        const before = await nav.textContent();
        await page.locator('#navNext').click();
        assert.notEqual(await nav.textContent(), before);
        await page.locator('#navPrev').click();
        assert.equal(await nav.textContent(), before);
        await page.locator('#navToday').click();
        assert.equal(await nav.textContent(), before);
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.evaluate(() => openCourseModal(null));
      const grid = page.locator('#courseModal .cw-status-control .status-radios');
      assert.equal(await grid.locator('label').count(), 4);
      for (const selector of ['#viewToggle', '#courseModal .cw-status-control .status-radios']) {
        const s = await page.locator(selector).evaluate(el => {
          const style = getComputedStyle(el);
          return [style.borderTopWidth, style.backgroundColor, style.boxShadow];
        });
        assert.deepEqual(s, ['0px', 'rgba(0, 0, 0, 0)', 'none']);
      }
      for (const target of [buttons, grid.locator('label')]) {
        assert.ok((await target.evaluateAll(els => els.map(el => getComputedStyle(el).borderRadius)))
          .every(radius => parseFloat(radius) > 0));
      }
      const cancelled = grid.locator('label').filter({has: page.locator('input[value="cancelled"]')});
      await cancelled.click();
      assert.equal(await cancelled.locator('input').isChecked(), true);
      assert.equal(await cancelled.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
      await page.locator('#courseCancel').click();
      assert.equal(await grid.isVisible(), false);
      console.log(width + ': week/month navigation and unframed rounded options PASS');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
