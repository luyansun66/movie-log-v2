import assert from 'node:assert/strict';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { createMovieLogServer } = await import(new URL('../../server.mjs', import.meta.url));

const server = createMovieLogServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ serviceWorkers: 'block' });
      // Keep the page in a real non-secure context, as with a LAN HTTP address.
      await context.route('http://movie-log.test:*/**', async route => {
        const url = new URL(route.request().url());
        url.hostname = '127.0.0.1';
        await route.fulfill({ response: await route.fetch({ url: url.href }) });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto('http://movie-log.test:' + server.address().port + '/');
      await page.waitForSelector('.home-screen');
      assert.equal(await page.evaluate(() => isSecureContext), false);
      assert.deepEqual(await page.evaluate(() => [typeof crypto.subtle, typeof crypto.randomUUID]), ['undefined', 'undefined']);
      const data = await page.evaluate(async () => {
        const { createArchiveStore } = await import('./src/store.js');
        await createArchiveStore().saveFilmAndFirstViewing(
          { id: 'film', title: 'HTTP import' },
          { id: 'viewing', filmId: 'film', watchedOn: '2024-01-01' }
        );
        const canvas = document.createElement('canvas');
        canvas.width = 2147;
        canvas.height = 1023;
        const context = canvas.getContext('2d');
        context.fillStyle = '#31567a';
        context.fillRect(0, 0, canvas.width, canvas.height);
        return canvas.toDataURL().split(',')[1];
      });
      const file = { name: 'frame.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
      await page.reload();
      await page.locator('.poster-tile').click();
      await page.waitForSelector('.detail-content.is-ready');
      const idle = () => page.waitForFunction(() => document.querySelector('.film-stills')?.getAttribute('aria-busy') === 'false');
      async function pick(file) {
        const chooser = page.waitForEvent('filechooser');
        await page.locator('[data-stills-add]').click();
        assert.equal(await page.locator('.stills-editor, [data-stills-save]').count(), 0);
        await (await chooser).setFiles(file);
        await idle();
      }
      const started = Date.now();
      await pick(file);
      const elapsed = Date.now() - started;
      assert.deepEqual(errors, [], 'HTTP image import must not crash');
      assert.equal(await page.locator('[data-still-open]').count(), 1);
      await pick(file);
      assert.match(await page.locator('[data-stills-feedback]').textContent(), /已存在/);
      assert.equal(await page.locator('[data-still-open]').count(), 1);
      assert.equal(await page.locator('[data-stills-add]').isEnabled(), true);

      // Empty optional hashes must not make all subsequent images duplicates.
      const secondData = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 1200;
        canvas.height = 800;
        const context = canvas.getContext('2d');
        context.fillStyle = '#745b32';
        context.fillRect(0, 0, canvas.width, canvas.height);
        return canvas.toDataURL().split(',')[1];
      });
      await pick({ name: 'second.png', mimeType: 'image/png', buffer: Buffer.from(secondData, 'base64') });
      assert.equal(await page.locator('[data-still-open]').count(), 2);
      await pick({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('broken') });
      assert.match(await page.locator('[data-stills-feedback]').textContent(), /无法读取/);
      assert.equal(await page.locator('[data-stills-add]').isEnabled(), true);
      assert.equal(await page.locator('[data-still-open]').count(), 2);
      await page.reload();
      await page.locator('.poster-tile').click();
      await page.waitForSelector('[data-still-open] img');
      assert.equal(await page.locator('[data-still-open]').count(), 2);
      assert.deepEqual(errors, []);
      console.log(engine.name() + ' HTTP PASS, 2147x1023 import ' + elapsed + 'ms, duplicates, invalid files, persistence');
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
