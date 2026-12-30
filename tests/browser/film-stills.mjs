import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { createMovieLogServer } = await import(new URL('../../server.mjs', import.meta.url));

const server = createMovieLogServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const file = (data, name = 'frame.png') => ({ name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
const ids = page => page.evaluate(async () => {
  const { createArchiveStore } = await import('./src/store.js');
  return (await createArchiveStore().listScreenshots('f')).map(item => item.id);
});
const idle = page => page.waitForFunction(() => document.querySelector('.film-stills')?.getAttribute('aria-busy') === 'false');
async function pick(page, trigger, files) {
  const chooser = page.waitForEvent('filechooser');
  await trigger.tap();
  assert.equal(await page.locator('.stills-editor, [data-stills-save], [data-stills-manage], [data-still-forward], [data-still-back]').count(), 0, 'editing stays in the detail page');
  await (await chooser).setFiles(files);
  await idle(page);
}
async function drag(page, from, to, cancel = false) {
  await page.locator('.stills-grid').scrollIntoViewIfNeeded();
  const a = await page.locator('[data-still-open]').nth(from).boundingBox();
  const b = await page.locator('[data-still-open]').nth(to).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(540);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  if (cancel) await page.keyboard.press('Escape');
  await page.mouse.up();
  await idle(page);
}
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      const page = await context.newPage();
      page.setDefaultTimeout(6500);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin);
      await page.waitForSelector('.home-screen');
      const files = await page.evaluate(async () => {
        const { createArchiveStore } = await import('./src/store.js');
        await createArchiveStore().saveFilmAndFirstViewing({ id: 'f', title: 'Film' }, { id: 'v', filmId: 'f', watchedOn: '2024-01-01' });
        return [[1920,803],[1600,900],[1200,900],[1000,1000],[720,1280],[1600,900],[1200,900],[1800,800]].map(([w,h],i) => {
          const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
          const g = canvas.getContext('2d'); g.fillStyle = 'hsl(' + i*50 + ' 55% 35%)'; g.fillRect(0,0,w,h);
          g.fillStyle = 'white'; g.fillRect(0,h-35,w,35); g.fillStyle = 'black'; g.font = '24px sans-serif'; g.fillText('字幕 ' + i,20,h-8);
          return canvas.toDataURL().split(',')[1];
        });
      });
      await page.reload();
      await page.locator('.poster-tile').tap();
      await page.waitForSelector('.detail-content.is-ready');
      await page.waitForSelector('[data-stills-add]');
      // Fails on the former bottom-sheet implementation.
      await pick(page, page.locator('[data-stills-add]'), files.slice(0,7).map((data,i) => file(data, 'still-' + i + '.png')));
      assert.equal((await ids(page)).length, 7, 'selection is saved without a confirmation button');
      assert.equal(await page.locator('[data-still-open]').count(), 4);
      assert.equal(await page.locator('[data-stills-expand]').textContent(), '查看全部 7 张');
      const card = await page.evaluate(() => {
        const keys = ['backgroundColor','borderTopColor','borderTopWidth','borderRadius','boxShadow','paddingLeft','paddingRight'];
        return [...document.querySelectorAll('.detail-film-card, .film-stills')].map(element => keys.map(key => getComputedStyle(element)[key]));
      });
      assert.deepEqual(card[1], card[0], 'gallery uses the film information card treatment');
      assert.equal(await page.getByText('长按图片拖动排序 · 自动保存', { exact: false }).isVisible(), false, 'sorting hint is absent from the gallery');
      const actionSize = await page.locator('[data-still-more]').first().evaluate(element => {
        const size = node => [node.getBoundingClientRect().width, node.getBoundingClientRect().height];
        return [size(element), size(element.querySelector('span')), size(element.querySelector('svg'))];
      });
      assert.deepEqual(actionSize, [[44,38],[24,20],[14,14]], 'compact action icon retains its click area');
      assert.ok(await page.locator('[data-still-more] span').first().evaluate(e => e.scrollWidth <= e.clientWidth), 'image action icon stays inside its background');
      const layout = await page.locator('.stills-grid').evaluate(e => [getComputedStyle(e).columnGap, getComputedStyle(e).rowGap]);
      assert.deepEqual(layout, ['4px','4px']);
      await page.locator('[data-stills-expand]').tap();
      assert.equal(await page.locator('[data-still-open]').count(), 7);
      for (const [frame,image,mode] of await page.locator('[data-still-open]').evaluateAll(nodes => nodes.map(e => [e.getBoundingClientRect().height,e.querySelector('img').getBoundingClientRect().height,getComputedStyle(e.querySelector('img')).objectFit]))) {
        assert.ok(Math.abs(frame-image)<1); assert.equal(mode, 'contain');
      }
      await page.locator('[data-stills-expand]').tap();
      assert.equal(await page.locator('[data-still-open]').count(), 4);
      await page.locator('.film-stills').screenshot({ path: join(tmpdir(), 'film-stills-' + engine.name() + '.png') });

      await page.locator('[data-stills-expand]').tap();
      await page.locator('[data-still-open]').nth(4).tap();
      await page.waitForFunction(() => document.querySelector('.stills-viewer img')?.naturalWidth > 0);
      assert.equal(await page.locator('[data-still-counter]').textContent(), '5 / 7');
      await page.locator('[data-viewer-zoom]').tap();
      assert.ok(await page.locator('.stills-viewer img').evaluate(e => new DOMMatrix(getComputedStyle(e).transform).a > 2));
      const stage = await page.locator('.stills-stage').boundingBox();
      await page.mouse.move(stage.x+stage.width/2,stage.y+stage.height/2); await page.mouse.down();
      await page.mouse.move(stage.x+stage.width/2+40,stage.y+stage.height/2+30,{steps:5}); await page.mouse.up();
      assert.ok(await page.locator('.stills-viewer img').evaluate(e => Math.abs(new DOMMatrix(getComputedStyle(e).transform).f) > 10));
      await page.locator('[data-viewer-zoom]').tap();
      await page.mouse.move(stage.x+stage.width*.8,stage.y+stage.height/2); await page.mouse.down();
      await page.mouse.move(stage.x+stage.width*.3,stage.y+stage.height/2,{steps:8}); await page.mouse.up();
      assert.equal(await page.locator('[data-still-counter]').textContent(), '6 / 7');
      await page.keyboard.press('Escape'); await page.waitForSelector('.stills-viewer', { state: 'detached' });
      await page.locator('[data-stills-expand]').tap();

      const initial = await ids(page);
      await page.locator('[data-still-more]').first().tap();
      await pick(page, page.locator('[data-still-replace]').first(), file(files[7], 'replacement.png'));
      const replaced = await page.evaluate(async () => {
        const { createArchiveStore } = await import('./src/store.js');
        const first = (await createArchiveStore().listScreenshots('f'))[0]; return [first.id,first.width,first.height];
      });
      assert.deepEqual(replaced, [initial[0],1800,800]);
      await pick(page, page.locator('[data-stills-add]'), { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('invalid') });
      assert.match(await page.locator('[data-stills-feedback]').textContent(), /无法读取/);
      assert.deepEqual(await ids(page), initial);
      assert.equal(await page.locator('[data-stills-add]').isEnabled(), true);

      await drag(page, 0, 1);
      const moved = await ids(page);
      assert.equal(moved[1], initial[0]);
      assert.equal(await page.locator('.stills-viewer').count(), 0, 'drag release must not open the viewer');
      await drag(page, 0, 1, true);
      assert.deepEqual(await ids(page), moved, 'Escape cancels the in-progress drag');
      assert.equal(await page.locator('.detail-overlay').count(), 1);
      await page.locator('[data-still-open]').first().focus();
      await page.keyboard.press('Alt+ArrowRight'); await idle(page);
      assert.deepEqual(await ids(page), initial, 'keyboard movement also saves automatically');

      if (engine === chromium) {
        await page.locator('.stills-grid').scrollIntoViewIfNeeded();
        const a = await page.locator('[data-still-open]').first().boundingBox();
        const b = await page.locator('[data-still-open]').nth(1).boundingBox();
        const session = await context.newCDPSession(page);
        const touch = (type,x,y) => session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
        await touch('touchStart', a.x+a.width/2, a.y+a.height/2); await page.waitForTimeout(540);
        await touch('touchMove', b.x+b.width/2, b.y+b.height/2); await touch('touchEnd'); await idle(page);
        assert.equal((await ids(page))[1], initial[0], 'real touch long-press can reorder');
        await page.locator('.stills-grid').scrollIntoViewIfNeeded();
        const frame = await page.locator('[data-still-open]').first().boundingBox();
        const beforeScroll = await page.locator('.detail-overlay').evaluate(e => e.scrollTop);
        const beforeSwipe = await ids(page);
        await touch('touchStart', frame.x+frame.width/2, frame.y+frame.height/2);
        for (let i=1;i<=6;i++) { await touch('touchMove',frame.x+frame.width/2,frame.y+frame.height/2-i*15); await page.waitForTimeout(18); }
        await touch('touchEnd'); await page.waitForTimeout(200);
        assert.deepEqual(await ids(page), beforeSwipe, 'ordinary scrolling does not reorder');
        assert.ok(await page.locator('.detail-overlay').evaluate(e => e.scrollTop) > beforeScroll+5, 'scroll remains available before the hold activates');
        assert.equal(await page.locator('.stills-viewer').count(), 0);
        await session.detach();
      }
      await page.locator('[data-still-more]').first().tap();
      page.once('dialog', dialog => dialog.dismiss()); await page.locator('[data-still-delete]').first().tap();
      assert.equal((await ids(page)).length, 7);
      await page.locator('[data-still-more]').first().tap();
      page.once('dialog', dialog => dialog.accept()); await page.locator('[data-still-delete]').first().tap(); await idle(page);
      assert.equal((await ids(page)).length, 6);
      assert.equal(await page.locator('[data-still-open]').count(), 4);
      await page.locator('[data-stills-expand]').tap(); assert.equal(await page.locator('[data-still-open]').count(), 6);
      await page.locator('[data-stills-expand]').tap(); assert.equal(await page.locator('[data-still-open]').count(), 4);
      const beforeReload = await ids(page);
      await page.reload(); await page.locator('.poster-tile').tap(); await page.waitForSelector('[data-still-open]'); await idle(page);
      assert.deepEqual(await ids(page), beforeReload); assert.equal(await page.locator('[data-still-open]').count(), 4);
      const roundtrip = await page.evaluate(async () => {
        const { createArchiveStore } = await import('./src/store.js'); const s = createArchiveStore();
        const order = (await s.listScreenshots('f')).map(x => x.id); const backup = await s.exportBackup();
        await s.importBackup(backup, { mode: 'replace' });
        return [backup.version, order.join() === (await s.listScreenshots('f')).map(x => x.id).join()];
      });
      assert.deepEqual(roundtrip, [2,true]);
      await page.setViewportSize({ width: 320, height: 700 });
      assert.ok(await page.locator('.film-stills').evaluate(e => e.scrollWidth <= e.clientWidth));
      await page.setViewportSize({ width: 844, height: 390 }); await page.locator('[data-still-open]').first().tap();
      await page.waitForSelector('.stills-viewer[open]'); await page.keyboard.press('Escape');
      assert.deepEqual(errors, []);

      const legacy = await browser.newContext({ serviceWorkers: 'block' }); const q = await legacy.newPage();
      await q.route('**/migration-fixture', r => r.fulfill({ contentType: 'text/html', body: '<html></html>' })); await q.goto(origin+'/migration-fixture');
      await q.evaluate(() => new Promise((resolve,reject) => {
        const request = indexedDB.open('mujian-modern-archive-v1',1);
        request.onupgradeneeded = () => { const db=request.result;db.createObjectStore('films',{keyPath:'id'});db.createObjectStore('viewings',{keyPath:'id'}).createIndex('filmId','filmId');db.createObjectStore('settings',{keyPath:'key'}); };
        request.onsuccess = () => {const db=request.result;const tx=db.transaction(['films','viewings'],'readwrite');tx.objectStore('films').put({id:'legacy',title:'Legacy',sortOrder:0});tx.objectStore('viewings').put({id:'legacy-v',filmId:'legacy',watchedOn:'2024-01-01'});tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error)};
      }));
      await q.goto(origin); await q.waitForSelector('.poster-tile');
      assert.deepEqual(await q.evaluate(async () => {const {createArchiveStore}=await import('./src/store.js');const s=createArchiveStore();return [(await s.listFilms())[0].title,(await s.listScreenshots('legacy')).length]}), ['Legacy',0]); await legacy.close();

      const offlineContext = await browser.newContext({ viewport: { width: 393,height: 852 }, isMobile:true,hasTouch:true }); const off = await offlineContext.newPage(); off.setDefaultTimeout(12000);
      await off.goto(origin); await off.waitForFunction(() => !!navigator.serviceWorker.controller); await off.waitForSelector('.home-screen');
      const sample = await page.evaluate(async () => {const {createArchiveStore}=await import('./src/store.js');return (await createArchiveStore().listScreenshots('f'))[0]});
      await off.evaluate(async sample => {const {createArchiveStore}=await import('./src/store.js');const s=createArchiveStore();await s.saveFilmAndFirstViewing({id:'f',title:'Offline'},{id:'v',filmId:'f',watchedOn:'2024-01-01'});await s.saveScreenshots('f',[sample]);},sample);
      if (engine===webkit) { // WebKit's harness rejects offline navigation before SW handling.
        await off.reload(); await off.locator('.poster-tile').tap(); await off.waitForSelector('[data-still-open]'); await offlineContext.setOffline(true);
      } else {await offlineContext.setOffline(true);await off.reload();await off.locator('.poster-tile').tap();await off.waitForSelector('[data-still-open]');}
      assert.equal(await off.locator('.stills-grid--single [data-still-open]').count(),1);
      assert.equal(await off.locator('[data-still-open]').evaluate(e=>getComputedStyle(e).aspectRatio),sample.width+' / '+sample.height);
      await off.locator('[data-still-open]').tap();await off.waitForFunction(()=>document.querySelector('.stills-viewer img')?.naturalWidth>0);await offlineContext.close();
      console.log(engine.name()+' PASS, inline import/replacement/deletion, four-image fold, drag/keyboard autosave, card style, viewer, backup/migration, responsive, offline viewing'+(engine===webkit?' (offline reload excluded)':''));
    } finally { await browser.close(); }
  }
} finally { server.close(); }
