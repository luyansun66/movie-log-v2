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
      assert.deepEqual(await page.locator('.form-card-title').allTextContents().then(titles => titles.map(t => t.trim())),
        ['电影', '观影感悟', '影片画面', '影片档案', '同行与地点']);
      assert.deepEqual(await page.locator('.form-card-step').allTextContents(), ['01', '02', '03', '04', '05']);
      const type = selector => page.locator(selector).first().evaluate(el => {
        const { fontSize, fontWeight, color, lineHeight } = getComputedStyle(el);
        return [fontSize, fontWeight, color, lineHeight];
      });
      const heading = 'rgb(45, 48, 54)', secondary = 'rgb(115, 119, 128)', text = 'rgb(66, 70, 78)';
      assert.deepEqual((await type('.form-card-title')).slice(0, 3), ['16px', '600', heading]);
      assert.deepEqual(await type('#stills-card-heading'), await type('#reflection-card-heading'));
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
      await page.setViewportSize({ width: 393, height: 852 });
      for (const summary of await page.locator('.form-card-summary').all()) await summary.tap();
      const frames = await page.evaluate(() => Array.from({ length: 6 }, (_, i) => {
        const canvas = document.createElement('canvas');
        canvas.width = 640; canvas.height = 360;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = 'hsl(' + (i * 58) + ' 36% 42%)'; ctx.fillRect(0, 0, 640, 360);
        return canvas.toDataURL().split(',')[1];
      }));
      const pick = async (selector, indices) => {
        const chooser = page.waitForEvent('filechooser');
        await page.locator(selector).first().tap();
        await (await chooser).setFiles(indices.map(i => ({ name: i + '.png', mimeType: 'image/png', buffer: Buffer.from(frames[i], 'base64') })));
        await page.waitForSelector('.film-stills[aria-busy="false"]');
      };
      const ids = () => page.locator('[data-still-item]').evaluateAll(rows => rows.map(row => row.dataset.stillItem));
      const archive = () => page.evaluate(async () => (await import('./src/store.js')).createArchiveStore().exportBackup());
      await pick('[data-stills-empty]', [0,1,2,3,4]);
      assert.equal((await ids()).length, 4);
      assert.equal(await page.locator('[data-stills-empty]').isVisible(), false);
      assert.equal((await archive()).screenshots.length, 0);
      await page.locator('[data-stills-expand]').tap();
      const before = await ids();
      assert.equal(before.length, 5);
      await page.locator('[data-still-open]').first().tap();
      await page.locator('[data-viewer-close]').tap();
      await page.locator('[data-still-open]').first().press('Alt+ArrowRight');
      assert.deepEqual(await ids(), [before[1], before[0], ...before.slice(2)]);
      if (engine === chromium) {
        const session = await page.context().newCDPSession(page);
        await page.locator('.stills-grid').evaluate(grid => grid.scrollIntoView({ block: 'center' }));
        const touch = async (type, index) => {
          const box = await page.locator('[data-still-open]').nth(index).boundingBox();
          await session.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }] });
        };
        await touch('touchStart', 0);
        await page.waitForSelector('.stills-item.is-held');
        await touch('touchMove', 1);
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForSelector('.film-stills[aria-busy="false"]');
        assert.deepEqual(await ids(), before, 'long press sorts within the scrollable form');
      }
      await page.locator('[data-still-more]').first().tap();
      await pick('[data-still-replace]', [5]);
      await page.locator('[data-still-more]').last().tap();
      page.once('dialog', dialog => dialog.accept());
      await page.locator('[data-still-delete]').last().tap();
      await page.waitForSelector('[data-stills-expand]', { state: 'hidden' });
      const expected = await ids();
      assert.equal(expected.length, 4);
      await page.locator('.film-stills').screenshot({ path: join(tmpdir(), 'add-stills-' + engine.name() + '.png') });
      // Fail after queuing both the viewing and the first image in IndexedDB.
      await page.evaluate(() => {
        const add = IDBObjectStore.prototype.add;
        let count = 0;
        IDBObjectStore.prototype.add = function (...args) {
          if (this.name === 'screenshots' && ++count === 2) {
            IDBObjectStore.prototype.add = add;
            throw new DOMException('full', 'QuotaExceededError');
          }
          return add.apply(this, args);
        };
      });
      await page.locator('.form-submit').tap();
      await page.getByText(/存储空间不足/).waitFor();
      assert.deepEqual(await ids(), expected);
      const failed = await archive();
      assert.deepEqual([failed.films, failed.viewings, failed.screenshots], [[], [], []]);
      await page.locator('.form-submit').tap();
      await page.waitForSelector('.poster-tile');
      const saved = await archive();
      assert.equal(saved.viewings.length, 1);
      assert.ok(saved.screenshots.every(item => item.filmId === saved.films[0].id));
      await page.reload();
      await page.locator('.poster-tile').tap();
      await page.waitForSelector('[data-still-open]');
      assert.deepEqual(await ids(), expected);
      await page.locator('.detail-close').tap();
      await page.waitForSelector('.detail-overlay', { state: 'detached' });
      await page.locator('button[data-route="add"]').tap();
      await page.waitForSelector('#film-title');
      await pick('[data-stills-add]', [0]);
      assert.equal((await ids()).length, 1);
      await page.locator('button[data-route="home"]').tap();
      await page.waitForSelector('.poster-tile');
      await page.locator('button[data-route="add"]').tap();
      await page.fill('#film-title', '没有截图的电影');
      assert.deepEqual(await ids(), []);
      await page.locator('.form-submit').tap();
      await page.waitForSelector('.poster-tile');
      const after = await archive();
      assert.equal(after.viewings.length, 2);
      assert.deepEqual(after.screenshots, saved.screenshots);
      console.log(engine.name(), 'PASS, draft stills, preview, edit, retry, detail order, discard and save without stills');
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
