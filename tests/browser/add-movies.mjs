import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMovieLogServer } from '../../server.mjs';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const server = createMovieLogServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 393, height: 852 } });
      page.setDefaultTimeout(6000);
      await page.goto('http://127.0.0.1:' + server.address().port);
      await page.locator('[data-route="add"]').tap();
      await page.waitForSelector('#film-title');
      const type = selector => page.locator(selector).first().evaluate(el => {
        const { fontSize, fontWeight, color, lineHeight } = getComputedStyle(el);
        return [fontSize, fontWeight, color, lineHeight];
      });
      const heading = 'rgb(45, 48, 54)', secondary = 'rgb(115, 119, 128)', text = 'rgb(66, 70, 78)';
      assert.deepEqual((await type('.form-card-title')).slice(0, 3), ['16px', '600', heading]);
      assert.deepEqual((await type('.archive-row__label')).slice(0, 3), ['13px', '400', secondary]);
      assert.deepEqual(await type('.form-card-subtitle'), ['12px', '400', secondary, '18px']);
      // WebKit reports the input's own style for ::placeholder. Compare rendered text instead.
      const fields = ['#film-title', '#film-search-input', '#viewing-reflection'];
      const capture = selector => page.locator(selector).screenshot({ animations: 'disabled' });
      const original = [];
      for (const field of fields) original.push(await capture(field));
      const reference = await page.addStyleTag({ content: fields.map(field =>
        field + '::placeholder { color: #858a93 !important; font-weight: 400 !important; font-size: inherit !important; opacity: 1 !important; }'
      ).join('\n') });
      for (const [index, field] of fields.entries()) assert.ok(original[index].equals(await capture(field)), field);
      await reference.evaluate(style => style.remove());
      await page.fill('#film-title', '玻璃海岸');
      await page.fill('#viewing-reflection', '黄昏时，海面上的小船慢慢驶向远处。');
      assert.deepEqual((await type('#film-title')).slice(0, 3), ['18px', '600', heading]);
      assert.deepEqual(await type('#viewing-reflection'), ['16px', '400', text, '28px']);
      assert.deepEqual((await type('.form-submit')).slice(0, 2), ['16px', '600']);
      await page.locator('#viewing-reflection').blur();
      await page.screenshot({ path: join(tmpdir(), 'add-movies-' + engine.name() + '.png') });
      for (const summary of await page.locator('.form-card-summary').all()) await summary.tap();
      await page.fill('#film-directors', '林海');
      await page.locator('[data-suggestion="资料馆"]').tap();
      assert.equal(await page.inputValue('#viewing-place'), '资料馆');
      for (const selector of ['#watched-on', '#film-directors', '#viewing-place']) {
        assert.deepEqual((await type(selector)).slice(0, 3), ['16px', '400', text]);
      }
      for (const width of [320, 360, 393, 430, 768]) {
        await page.setViewportSize({ width, height: 852 });
        assert.ok(await page.locator('.form-screen').evaluate(el => el.scrollWidth <= el.clientWidth), 'form fits ' + width);
      }
      console.log(engine.name(), 'PASS, add form typography, placeholders, expanded fields, quick choices and screen widths');
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
