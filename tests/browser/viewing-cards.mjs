import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { createMovieLogServer } = await import(new URL('../../server.mjs', import.meta.url));
const server = createMovieLogServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      page.setDefaultTimeout(6500);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin);
      await page.waitForSelector('.home-screen');
      await page.evaluate(async () => {
        const { createArchiveStore } = await import('./src/store.js');
        const store = createArchiveStore();
        for (const [index, title, place] of [[0, '一部名字很长很长用来检查单行省略的电影', '一处名字很长很长用来检查地点省略的电影院'], [1, '没有地点的电影', ''], [2, '短片名', '资料馆']]) {
          const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 300;
          const context = canvas.getContext('2d'); context.fillStyle = ['#315c68', '#704c38', '#5b6359'][index]; context.fillRect(0, 0, 200, 300);
          await store.saveFilmAndFirstViewing({ id: 'film-' + index, title, posterDataUrl: canvas.toDataURL() }, { id: 'viewing-' + index, filmId: 'film-' + index, watchedOn: '2026-12-19', createdAt: '2026-12-' + (20 + index) + 'T12:00:00Z', place });
        }
      });
      await page.reload();
      await page.locator('[data-route="history"]').tap();
      await page.waitForSelector('.viewing-card.is-current');
      const card = page.locator('.viewing-card[data-film-id="film-0"]');
      const typography = await card.evaluate(element => {
        const properties = ['fontSize', 'fontWeight', 'color', 'lineHeight', 'letterSpacing', 'textAlign'];
        const styles = selector => { const style = getComputedStyle(element.querySelector(selector)); return properties.map(key => style[key]); };
        return { title: styles('.viewing-title'), meta: styles('.viewing-meta'), caption: getComputedStyle(element.querySelector('.viewing-caption')).padding, gap: getComputedStyle(element.querySelector('.viewing-meta')).marginTop };
      });
      assert.deepEqual(typography.title, ['16px', '600', 'rgb(45, 48, 54)', '22px', 'normal', 'center']);
      assert.deepEqual(typography.meta.slice(0, 5), ['11.5px', '400', 'rgb(115, 119, 128)', '17px', 'normal']);
      assert.equal(typography.caption, '12px 3px 2px');
      assert.equal(typography.gap, '6px');
      const dot = await card.locator('.viewing-meta__dot').evaluate(element => { const style = getComputedStyle(element); return [style.width, style.height, style.backgroundColor, style.opacity]; });
      assert.deepEqual(dot, ['2px', '2px', 'rgb(173, 176, 182)', '1']);
      for (const width of [320, 393, 430, 768]) {
        await page.setViewportSize({ width, height: 852 });
        const layout = await card.evaluate(element => {
          const style = selector => getComputedStyle(element.querySelector(selector));
          const title = element.querySelector('.viewing-title');
          const meta = element.querySelector('.viewing-meta');
          const date = element.querySelector('time');
          const place = element.querySelector('.viewing-place');
          return {
            basis: getComputedStyle(element).flexBasis,
            expectedBasis: Math.min(innerWidth, 760) / 2 - 14,
            posterRatio: style('.viewing-cover').aspectRatio,
            background: style('.viewing-glass').backgroundColor,
            backdrop: style('.viewing-glass').backdropFilter || style('.viewing-glass').webkitBackdropFilter,
            aura: style('.viewing-aura').filter,
            titleOverflow: style('.viewing-title').textOverflow,
            placeOverflow: style('.viewing-place').textOverflow,
            dateFits: date.getBoundingClientRect().width <= meta.clientWidth,
            placeFits: place.getBoundingClientRect().right <= meta.getBoundingClientRect().right + 1,
            dateText: date.textContent,
            titleClipped: title.scrollWidth > title.clientWidth,
            placeClipped: place.scrollWidth > place.clientWidth,
          };
        });
        assert.ok(Math.abs(parseFloat(layout.basis) - layout.expectedBasis) < .1, 'original half-width card geometry remains');
        assert.equal(layout.posterRatio, '2 / 3');
        assert.equal(layout.background, 'rgba(255, 255, 255, 0.56)');
        assert.match(layout.backdrop, /blur\(22px\)/);
        assert.match(layout.aura, /blur\(26px\)/);
        assert.equal(layout.titleOverflow, 'ellipsis');
        assert.equal(layout.placeOverflow, 'ellipsis');
        assert.equal(layout.dateFits, true);
        assert.equal(layout.placeFits, true);
        assert.equal(layout.dateText, '2026年12月19日');
        if (width <= 430) {
          assert.equal(layout.titleClipped, true);
          assert.equal(layout.placeClipped, true);
        }
      }
      const noPlace = page.locator('.viewing-card[data-film-id="film-1"]');
      assert.equal(await noPlace.locator('.viewing-place,.viewing-meta__dot').count(), 0);
      assert.equal(await noPlace.locator('.viewing-meta').evaluate(element => getComputedStyle(element).justifyContent), 'center');
      await page.setViewportSize({ width: 393, height: 852 });
      await page.locator('.viewing-track').evaluate(element => { element.scrollLeft = 0; });
      await page.waitForFunction(() => document.querySelector('.viewing-card.is-current')?.dataset.filmId === 'film-0');
      await page.screenshot({ path: join(tmpdir(), 'viewing-typography-' + engine.name() + '.png') });
      await card.focus();
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => document.querySelector('.viewing-card.is-current')?.dataset.filmId === 'film-1');
      await page.waitForTimeout(500);
      const target = await noPlace.boundingBox();
      await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
      await page.waitForSelector('.detail-content.is-ready');
      assert.deepEqual(errors, []);
      console.log(engine.name() + ' PASS, typography, unchanged poster/glass, responsive ellipsis, missing place, keyboard navigation and opening detail');
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
