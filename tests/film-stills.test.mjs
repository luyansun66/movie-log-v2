import test from 'node:test';
import assert from 'node:assert/strict';
import { isAnimatedStill } from '../src/film-stills-images.js';
import { stillOutputSize } from '../src/film-stills-model.js';
import { createArchiveStore } from '../src/store.js';
const image = (id, filmId = 'f') => ({ id, filmId, width: 1920, height: 1080, dataUrl: 'data:image/jpeg;base64,YQ==', thumbnail: 'data:image/jpeg;base64,Yg==', hash: id, createdAt: '2026-01-01T00:00:00Z' });
function storage() { const map = new Map(); return { getItem: k => map.get(k), setItem: (k,v) => map.set(k,v) }; }
test('adding a film saves the viewing and ordered images together, or none on failure', async () => {
  const localStorage = storage();
  const store = createArchiveStore({ indexedDB: null, localStorage });
  const film = { id: 'f', title: 'First' };
  const viewing = { id: 'v', filmId: 'f', watchedOn: '2024-01-01' };
  await assert.rejects(store.saveFilmAndFirstViewing(film, viewing, [image('a', 'other')]));
  await assert.rejects(store.saveFilmAndFirstViewing(film, viewing, [image('a'), image('a')]));
  const write = localStorage.setItem;
  localStorage.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  await assert.rejects(store.saveFilmAndFirstViewing(film, viewing, [image('a')]));
  localStorage.setItem = write;
  assert.deepEqual(await store.listFilms(), []);
  assert.deepEqual(await store.listViewings(), []);
  assert.deepEqual(await store.listScreenshots('f'), []);
  await store.saveFilmAndFirstViewing(film, viewing, [image('b'), image('a')]);
  assert.deepEqual((await store.listScreenshots('f')).map(item => [item.id, item.sortOrder]), [['b', 0], ['a', 1]]);
  await store.saveViewing({ ...viewing, id: 'v2' }, [image('a')]);
  assert.deepEqual((await store.listScreenshots('f')).map(item => item.id), ['a']);
  await store.saveViewing({ ...viewing, id: 'v3' });
  assert.equal((await store.listScreenshots('f')).length, 1);
});
async function setup() { const localStorage = storage(); const store = createArchiveStore({ indexedDB: null, localStorage }); await store.saveFilmAndFirstViewing({ id: 'f', title: 'Film' }, { id:'v', filmId:'f', watchedOn:'2024-01-01' }); return {store, localStorage}; }
test('film stills persist separately, keep manual order and survive metadata edits', async () => {
 const {store,localStorage} = await setup(); await store.saveScreenshots('f', [image('b'),image('a')]);
 await store.saveFilm({id:'f',title:'Edited'});
 const restored = createArchiveStore({indexedDB:null,localStorage});
 assert.deepEqual((await restored.listScreenshots('f')).map(x=>x.id),['b','a']);
 assert.equal(JSON.stringify(await restored.listFilms()).includes('data:image'),false);
});
test('new backups round-trip stills and merging v1 never erases local images',async()=>{
 const {store}=await setup();await store.saveScreenshots('f',[image('a')]);const backup=await store.exportBackup();assert.equal(backup.version,2);
 const target=createArchiveStore({indexedDB:null,localStorage:storage()});await target.importBackup(backup);await target.importBackup(backup);
 assert.equal((await target.listScreenshots('f')).length,1);
 const {screenshots,...v1}=backup;await target.importBackup({...v1,version:1});assert.equal((await target.listScreenshots('f')).length,1);
 await target.importBackup({...v1,version:1},{mode:'replace'});assert.equal((await target.listScreenshots('f')).length,0);
});
test('removing a rewatch preserves images, removing its last viewing deletes them',async()=>{
 const {store}=await setup();await store.saveScreenshots('f',[image('a')]);await store.saveViewing({id:'v2',filmId:'f',watchedOn:'2024-01-02'});
 await store.deleteViewingAndPruneFilm('v');assert.equal((await store.listScreenshots('f')).length,1);
 await store.deleteViewingAndPruneFilm('v2');assert.deepEqual(await store.listScreenshots('f'),[]);
});
test('direct deletion and legacy orphan cleanup also remove associated images',async()=>{
 const {store}=await setup();await store.saveScreenshots('f',[image('a')]);await store.deleteFilm('f');assert.deepEqual(await store.listScreenshots('f'),[]);
 await store.saveFilm({id:'f',title:'Orphan'});await store.saveScreenshots('f',[image('b')]);await store.pruneOrphanFilms();assert.deepEqual(await store.listScreenshots('f'),[]);
});
test('invalid, foreign, duplicate and oversized batches never overwrite existing stills',async()=>{
 const {store}=await setup();await store.saveScreenshots('f',[image('a')]);
 for(const batch of [[image('x','other')],[image('a'),image('a')],[{...image('x'),dataUrl:'javascript:alert(1)'}],Array.from({length:21},(_,i)=>image(''+i))]) await assert.rejects(store.saveScreenshots('f',batch));
 assert.deepEqual((await store.listScreenshots('f')).map(x=>x.id),['a']);
 const backup=await store.exportBackup();await assert.rejects(store.importBackup({...backup,screenshots:[image('x','missing')]},{mode:'replace'}));assert.equal((await store.listFilms()).length,1);
});
test('quota failure leaves the prior image list and original film intact',async()=>{
 const {store,localStorage}=await setup();await store.saveScreenshots('f',[image('a')]);localStorage.setItem=()=>{throw new DOMException('full','QuotaExceededError');};
 await assert.rejects(store.saveScreenshots('f',[image('b')]));assert.deepEqual((await store.listScreenshots('f')).map(x=>x.id),['a']);
});
test('backup round-trip preserves the manual order independently for each film',async()=>{
 const {store}=await setup();await store.saveFilm({id:'other',title:'Other'});
 await store.saveScreenshots('f',[image('z'),image('a')]);await store.saveScreenshots('other',[image('q','other'),image('b','other')]);
 const target=createArchiveStore({indexedDB:null,localStorage:storage()});await target.importBackup(await store.exportBackup());
 assert.deepEqual((await target.listScreenshots('f')).map(x=>x.id),['z','a']);assert.deepEqual((await target.listScreenshots('other')).map(x=>x.id),['q','b']);
});

test('image compression keeps the full aspect ratio within both pixel limits without upscaling',()=>{
 for(const [w,h] of [[6000,4000],[4000,6000],[3840,1607],[200,300],[10000,100]]) {
 const output=stillOutputSize(w,h);assert.ok(output.width<=Math.min(w,2400));assert.ok(output.height<=Math.min(h,2400));assert.ok(output.width*output.height<=4000000);
 assert.ok(Math.abs(output.width/w-output.height/h)<.011);
 }
 assert.deepEqual(stillOutputSize(200,300),{width:200,height:300});
});

test('animation detection checks container chunks instead of matching compressed pixels',()=>{
 const png=Buffer.alloc(36);png.writeUInt32BE(8,8);png.write('IDAT',12);png.write('acTL',16);
 assert.equal(isAnimatedStill(png,'image/png'),false);
 png.writeUInt32BE(0,28);png.write('acTL',32);assert.equal(isAnimatedStill(png,'image/png'),true);
 const webp=Buffer.alloc(20);webp.write('ANIM',12);assert.equal(isAnimatedStill(webp,'image/webp'),true);
});
