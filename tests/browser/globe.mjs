import assert from 'node:assert/strict';
import { createMovieLogServer } from '../../server.mjs';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const server = createMovieLogServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin);
      const open = () => page.evaluate(async () => {
        const { openGlobeExplorer } = await import('./src/globe-explorer.js');
        const groups = ['中国','日本','韩国','越南','伊朗','丹麦','法国','意大利','瑞士','德国','英国','比利时','波兰','西班牙','瑞典','美国','加拿大','巴西'].map((label, i) => ({
          label, region: 'CN JP KR VN IR DK FR IT CH DE GB BE PL ES SE US CA BR'.split(' ')[i],
          filmCount: [7,10,3,1,1,1,7,2][i] || 1, viewingCount: 1, filmIds: ['film']
        }));
        groups.find(group => group.region === 'US').filmCount = 11;
        const ranked = groups.map(group => ({ ...group, viewingCount: group.filmCount }))
          .sort((a, b) => b.filmCount - a.filmCount);
        openGlobeExplorer({ root: document.body, groups: ranked, films: [{ id: 'film', title: '测试电影' }], years: [2026, 2025, 2024],
          summary: '至今看过的电影来自 18 个国家 / 地区', rotation: [-85, -44],
          onYearChange: year => ({ groups: year === '2026' ? [groups[1]] : ranked.slice(0, { 2025: 5, 2024: 6 }[year] ?? ranked.length) }) });
      });
      await open();
      const toggle = page.getByRole('switch', { name: '国家标签' });
      const labels = page.locator('[data-globe-label-region]:visible');
      const canvas = page.locator('[data-globe-canvas]');
      const summary = page.locator('[data-globe-summary]');
      await labels.first().waitFor();
      const [map, control, text] = await Promise.all([canvas.boundingBox(), toggle.boundingBox(), summary.boundingBox()]);
      assert.ok(control.y >= map.y + map.height + 12 && control.y + control.height <= text.y);
      const tiltRow = await page.locator('[data-globe-summary] + [data-globe-tilt]').boundingBox();
      assert.equal(Math.round(tiltRow.y - text.y - text.height), 20);
      assert.ok(Math.abs(control.x + control.width / 2 - text.x - text.width / 2) < 1);
      assert.ok(control.height >= 44 && control.width < 120);
      assert.ok(await toggle.isChecked());
      if (process.env.GLOBE_PREVIEW) await page.screenshot({ path: process.env.GLOBE_PREVIEW + '/' + engine.name() + '-on.png' });
      await toggle.tap({ position: { x: 20, y: 22 } });
      assert.equal(await labels.count(), 0);
      if (process.env.GLOBE_PREVIEW) await page.screenshot({ path: process.env.GLOBE_PREVIEW + '/' + engine.name() + '-off.png', animations: 'disabled' });
      const tilt = page.locator('[data-globe-tilt-slider]');
      const initialTilt = Number(await tilt.inputValue());
      await canvas.press('ArrowUp');
      assert.equal(Number(await tilt.inputValue()), initialTilt + 8);
      await page.locator('[data-globe-year]').selectOption('2026');
      assert.equal(await labels.count(), 0);
      await canvas.tap();
      await page.locator('[data-globe-filmstrip-close]').tap();
      await toggle.locator('span').tap();
      assert.equal(await labels.count(), 1);
      assert.match(await labels.innerText(), /日本/);
      await toggle.press('Space');
      await page.locator('[data-globe-close]').tap();
      await page.reload();
      await open();
      assert.equal(await toggle.isChecked(), false);
      assert.equal(await labels.count(), 0);
      await toggle.tap();
      await labels.first().waitFor();
      const rows = page.locator('[data-globe-country]:visible');
      const expand = page.locator('[aria-controls="globe-country-rows"]');
      const year = page.locator('[data-globe-year]');
      assert.equal(await rows.count(), 5);
      assert.equal(await expand.textContent(), '展开全部 18 个国家');
      assert.equal(await expand.getAttribute('aria-expanded'), 'false');
      if (process.env.GLOBE_PREVIEW) await page.locator('.globe-countries').screenshot({ path: process.env.GLOBE_PREVIEW + '/' + engine.name() + '-countries.png' });
      await expand.tap();
      assert.equal(await rows.count(), 18);
      assert.equal(await expand.textContent(), '收起国家列表');
      assert.equal(await expand.getAttribute('aria-expanded'), 'true');
      await rows.nth(5).tap();
      await page.locator('[data-globe-filmstrip-close]').tap();
      await expand.tap();
      assert.equal(await rows.count(), 5);
      await expand.tap();
      await year.selectOption('2024');
      assert.equal(await rows.count(), 5);
      assert.equal(await expand.textContent(), '展开全部 6 个国家');
      await year.selectOption('2025');
      assert.equal(await rows.count(), 5);
      assert.equal(await expand.count(), 0);
      await year.selectOption('2026');
      assert.equal(await rows.count(), 1);
      assert.equal(await expand.count(), 0);
      for (const width of [320, 375, 393, 430, 768]) {
        await page.setViewportSize({ width, height: 852 });
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const track = await tilt.boundingBox();
        const ratio = track.width / width;
        assert.ok(ratio >= .76 && ratio <= .82, 'tilt slider width ' + track.width + ' at ' + width);
        assert.ok(Math.abs(track.x + track.width / 2 - width / 2) < 1, 'centered tilt slider at ' + width);
      }
      assert.deepEqual(errors, []);
      console.log(engine.name(), 'globe labels and country list passed');
    } finally { await browser.close(); }
  }
} finally { server.close(); }
