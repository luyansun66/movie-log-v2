import assert from 'node:assert/strict';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { createMovieLogServer } = await import(new URL('../../server.mjs', import.meta.url));
const server = createMovieLogServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const idle = page => page.waitForFunction(() => document.querySelector('.film-stills')?.getAttribute('aria-busy') === 'false');
const stored = page => page.evaluate(async () => {
  const { createArchiveStore } = await import('./src/store.js');
  return (await createArchiveStore().listScreenshots('f')).map(item => [item.id,item.dataUrl]);
});
const displayed = page => page.locator('[data-still-item]').evaluateAll(nodes => nodes.map(node => node.dataset.stillItem));
async function select(page, trigger, files) {
  const chooser = page.waitForEvent('filechooser'); await trigger.click(); await (await chooser).setFiles(files); await idle(page);
}
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 393,height: 852 }, serviceWorkers: 'block' });
      page.setDefaultTimeout(6000);
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin); await page.waitForSelector('.home-screen');
      const data = await page.evaluate(async () => {
        const { createArchiveStore } = await import('./src/store.js'); const { importStill } = await import('./src/film-stills-images.js');
        const store = createArchiveStore(); await store.saveFilmAndFirstViewing({id:'f',title:'Autosave'},{id:'v',filmId:'f',watchedOn:'2024-01-01'});
        const files = [];
        for (let i=0;i<4;i++) {
          const canvas = document.createElement('canvas');canvas.width=900;canvas.height=500;
          const g=canvas.getContext('2d');g.fillStyle=['#734f42','#526574','#677643','#75547b'][i];g.fillRect(0,0,900,500);
          files.push(new File([await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))],i+'.png',{type:'image/png'}));
        }
        await store.saveScreenshots('f',await Promise.all(files.slice(0,3).map(file=>importStill(file,'f'))));
        return [...new Uint8Array(await files[3].arrayBuffer())];
      });
      const image = { name: 'fourth.png', mimeType: 'image/png', buffer: Buffer.from(data) };
      await page.reload(); await page.waitForSelector('.poster-tile');
      await page.evaluate(async () => {
        const { createArchiveStore } = await import('./src/store.js'); const { openFilmDetail } = await import('./src/detail.js'); const store = createArchiveStore();
        window.stillFault = 'quota';
        window.detail = openFilmDetail({
          film: (await store.listFilms())[0], viewings: await store.listViewings(), sourceElement: document.querySelector('.poster-tile'), root: document.querySelector('#overlay-root'), reduceMotion: true,
          screenshotStore: {
            listScreenshots: (...args) => store.listScreenshots(...args),
            async saveScreenshots(...args) {
              if (window.stillFault === 'quota') throw new DOMException('full','QuotaExceededError');
              if (window.stillFault === 'slow') await new Promise(resolve => { window.finishStillSave = resolve; });
              return store.saveScreenshots(...args);
            }
          }
        });
      });
      await page.waitForSelector('.detail-content.is-ready'); await idle(page);
      const original = await stored(page); const originalIds = original.map(([id]) => id);
      await page.locator('[data-still-open]').first().focus(); await page.keyboard.press('Alt+ArrowRight'); await idle(page);
      assert.deepEqual(await displayed(page),originalIds,'failed order save rolls back the page');
      assert.deepEqual(await stored(page),original,'failed order save keeps stored media');
      assert.equal(await page.evaluate(()=>document.activeElement?.dataset.stillOpen),originalIds[0],'a failed keyboard change keeps focus on its image');
      assert.match(await page.locator('[data-stills-feedback]').textContent(),/空间不足/);
      assert.equal(await page.locator('[data-stills-add]').isEnabled(),true);

      await page.locator('[data-still-more]').first().click(); await select(page,page.locator('[data-still-replace]').first(),image);
      assert.deepEqual(await stored(page),original,'failed replacement retains the original image');
      assert.deepEqual(await displayed(page),originalIds);
      await page.locator('[data-still-more]').first().click(); page.once('dialog',dialog=>dialog.accept()); await page.locator('[data-still-delete]').first().click(); await idle(page);
      assert.deepEqual(await stored(page),original,'failed deletion retains the original image');

      await page.evaluate(()=>{window.stillFault='none'});
      await select(page,page.locator('[data-stills-add]'),[{name:'bad.png',mimeType:'image/png',buffer:Buffer.from('invalid')},image]);
      const mixed = await stored(page); assert.equal(mixed.length,4);
      assert.match(await page.locator('[data-stills-feedback]').textContent(),/已保存 1 张/);
      assert.match(await page.locator('[data-stills-feedback]').textContent(),/无法读取/);
      assert.equal(await page.locator('[data-still-open]').count(),4,'invalid files do not become gallery items');

      await page.evaluate(()=>{window.stillFault='slow'});
      await page.locator('[data-still-open]').first().focus(); await page.keyboard.press('Alt+ArrowRight');
      await page.waitForFunction(()=>typeof window.finishStillSave==='function');
      assert.equal(await page.locator('[data-stills-add]').isDisabled(),true,'overlapping changes cannot overwrite the pending save');
      await page.evaluate(()=>{window.closingDetail=window.detail.close()}); await page.waitForTimeout(80);
      assert.equal(await page.locator('.detail-overlay').count(),1,'returning waits for the pending save');
      assert.deepEqual(await stored(page),mixed);
      await page.evaluate(async()=>{window.finishStillSave();await window.closingDetail});
      await page.waitForSelector('.detail-overlay',{state:'detached'});
      const saved = await stored(page); assert.equal(saved[1][0],mixed[0][0],'order is committed before closing the detail page');
      assert.deepEqual(errors,[]);
      console.log(engine.name()+' PASS, quota rollback for ordering/replacement/deletion, mixed batch, close waits for autosave');
    } finally { await browser.close(); }
  }
} finally { server.close(); }
