import test from 'node:test';
import assert from 'node:assert/strict';
import { createArchiveStore, MODERN_DB_NAME, MODERN_FALLBACK_KEY } from '../src/store.js';
import { projectHistory } from '../src/model.js';

function memoryStorage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) };
}

test('modern storage uses dedicated archive and fallback identifiers', () => {
  assert.equal(MODERN_DB_NAME, 'mujian-modern-archive-v1');
  assert.equal(MODERN_FALLBACK_KEY, 'mujian-modern-archive-fallback-v1');
});

test('films, viewings, and manual order persist through the isolated fallback', async () => {
  const localStorage = memoryStorage();
  const store = createArchiveStore({ indexedDB: null, localStorage });
  await store.saveFilm({ id: 'f1', title: 'Arrival', sortOrder: 0 });
  await store.saveFilm({ id: 'f2', title: 'Dune', sortOrder: 1 });
  await store.saveViewing({ id: 'v1', filmId: 'f1', watchedOn: '2026-12-18' });
  await store.saveArchiveOrder(['f2', 'f1']);
  const restored = createArchiveStore({ indexedDB: null, localStorage });
  assert.deepEqual((await restored.listFilms()).map(film => [film.id, film.sortOrder]), [['f1', 1], ['f2', 0]]);
  assert.equal((await restored.listViewings())[0].filmId, 'f1');
});

test('re-cropping retains the poster source and framing across reload and backup', async () => {
  const localStorage = memoryStorage();
  const store = createArchiveStore({ indexedDB: null, localStorage });
  const film = { id: 'film', title: 'Arrival', posterDataUrl: 'data:image/jpeg;base64,AA' };
  await store.saveFilm(film);
  const posterFocalPoint = { x: .3, y: .85, zoom: 2.4 };
  await store.saveFilm({ ...film, posterFocalPoint });
  const reopened = createArchiveStore({ indexedDB: null, localStorage });
  assert.deepEqual((await reopened.listFilms())[0].posterFocalPoint, posterFocalPoint);
  const restored = createArchiveStore({ indexedDB: null, localStorage: memoryStorage() });
  await restored.importBackup(await reopened.exportBackup(), { mode: 'replace' });
  const saved = (await restored.listFilms())[0];
  assert.deepEqual(saved.posterFocalPoint, posterFocalPoint);
  assert.equal(saved.posterDataUrl, film.posterDataUrl);
});

test('versioned backup round trips and rejects legacy shapes before writing', async () => {
  const store = createArchiveStore({ indexedDB: null, localStorage: memoryStorage() });
  await store.saveFilm({ id: 'f1', title: 'Arrival' });
  await store.saveViewing({ id: 'v1', filmId: 'f1', watchedOn: '2026-12-18' });
  const backup = await store.exportBackup();
  assert.equal(backup.format, 'mujian-modern-archive');
  const target = createArchiveStore({ indexedDB: null, localStorage: memoryStorage() });
  await target.importBackup(backup, { mode: 'replace' });
  assert.equal((await target.listFilms())[0].title, 'Arrival');
  await assert.rejects(target.importBackup({ works: [{ id: 'legacy' }] }), /备份格式/);
  assert.equal((await target.listFilms()).length, 1);
});

test('a failed backup write leaves the original archive intact in both import modes', async () => {
  const localStorage = memoryStorage();
  const store = createArchiveStore({ indexedDB: null, localStorage });
  await store.saveFilm({ id: 'local', title: 'Local' });
  const original = localStorage.getItem(MODERN_FALLBACK_KEY);
  const backup = {
    ...await store.exportBackup(), films: [{ id: 'new', title: 'New' }],
    viewings: [{ id: 'v', filmId: 'new', watchedOn: '2024-01-01', reflection: 'large entry' }]
  };
  const save = localStorage.setItem;
  localStorage.setItem = (key, value) => {
    if (value.includes('large entry')) throw new Error('quota');
    save(key, value);
  };
  for (const mode of ['merge', 'replace']) {
    await assert.rejects(store.importBackup(backup, { mode }), /quota/);
    assert.equal(localStorage.getItem(MODERN_FALLBACK_KEY), original);
  }
});

test('repeated merges update matching records and keep local numbering and settings', async () => {
  const store = createArchiveStore({ indexedDB: null, localStorage: memoryStorage() });
  await store.saveFilm({ id: 'local', title: 'Local' });
  await store.setSetting('archiveNumberCounter', 8);
  await store.setSetting('localOnly', true);
  const backup = {
    ...await store.exportBackup(), films: [{ id: 'new', title: 'New' }],
    viewings: [{ id: 'v', filmId: 'new', watchedOn: '2024-01-01' }], settings: { archiveNumberCounter: 2 }
  };
  await store.importBackup(backup);
  backup.films[0].title = 'Updated';
  await store.importBackup(backup);
  assert.deepEqual((await store.listFilms()).map(film => [film.title, film.archiveNumber]), [['Local', 1], ['Updated', 9]]);
  assert.equal((await store.listViewings()).length, 1);
  assert.equal(await store.getSetting('archiveNumberCounter'), 9);
  assert.equal(await store.getSetting('localOnly'), true);
});

test('deleting a viewing keeps its film while deleting a film removes its own records', async () => {
  const store = createArchiveStore({ indexedDB: null, localStorage: memoryStorage() });
  await store.saveFilm({ id: 'f1', title: 'Arrival' });
  await store.saveViewing({ id: 'v1', filmId: 'f1', watchedOn: '2026-12-18' });
  await store.deleteViewing('v1');
  assert.equal((await store.listFilms()).length, 1);
  assert.equal((await store.listViewings()).length, 0);
  await store.saveViewing({ id: 'v2', filmId: 'f1', watchedOn: '2026-12-18' });
  await store.deleteFilm('f1');
  assert.equal((await store.listFilms()).length, 0);
  assert.equal((await store.listViewings()).length, 0);
});

test('deleting the last viewing also removes its film, while other films stay in the library', async () => {
  const localStorage = memoryStorage();
  const store = createArchiveStore({ indexedDB: null, localStorage });
  await store.saveFilmAndFirstViewing({ id: 'solo', title: 'Solo', posterUrl: 'https://example.com/solo.jpg' }, { id: 'solo-v1', filmId: 'solo', watchedOn: '2024-02-01' });
  await store.saveFilmAndFirstViewing({ id: 'repeated', title: 'Repeated' }, { id: 'repeat-v1', filmId: 'repeated', watchedOn: '2024-02-02' });
  await store.saveViewing({ id: 'repeat-v2', filmId: 'repeated', watchedOn: '2024-02-03' });

  assert.deepEqual(await store.deleteViewingAndPruneFilm('solo-v1'), { filmDeleted: true, filmId: 'solo' });
  assert.equal((await store.listFilms()).some(film => film.id === 'solo'), false);
  assert.equal((await store.listViewings()).some(viewing => viewing.filmId === 'solo'), false);
  assert.deepEqual((await store.listFilms()).map(film => film.id), ['repeated']);

  assert.deepEqual(await store.deleteViewingAndPruneFilm('repeat-v1'), { filmDeleted: false, filmId: 'repeated' });
  assert.equal((await store.listFilms()).some(film => film.id === 'repeated'), true);
  assert.deepEqual((await store.listViewings()).map(viewing => viewing.id), ['repeat-v2']);

  assert.deepEqual(await store.deleteViewingAndPruneFilm('repeat-v2'), { filmDeleted: true, filmId: 'repeated' });
  assert.equal((await store.listFilms()).length, 0);
  assert.equal((await store.listViewings()).length, 0);

  assert.deepEqual(await store.deleteViewingAndPruneFilm('missing'), { filmDeleted: false, filmId: null });
});

test('legacy films left without any viewings are pruned while valid library data stays', async () => {
  const localStorage = memoryStorage();
  const store = createArchiveStore({ indexedDB: null, localStorage });
  await store.saveFilm({ id: 'orphan', title: '罗小黑战记2', posterDataUrl: 'data:image/jpeg;base64,legacy' });
  await store.saveFilmAndFirstViewing({ id: 'valid', title: '电影一' }, { id: 'v1', filmId: 'valid', watchedOn: '2024-02-01' });
  await store.saveViewing({ id: 'v2', filmId: 'valid', watchedOn: '2024-02-02' });

  assert.deepEqual(await store.pruneOrphanFilms(), [{ id: 'orphan', title: '罗小黑战记2' }]);
  assert.deepEqual(await store.pruneOrphanFilms(), []);
  const reopened = createArchiveStore({ indexedDB: null, localStorage });
  assert.deepEqual((await reopened.listFilms()).map(film => [film.id, film.title]), [['valid', '电影一']]);
  assert.deepEqual((await reopened.listViewings()).map(viewing => viewing.id), ['v1', 'v2']);
});

test('moving a viewing to an earlier date preserves its content and updates history after reopening', async () => {
  const localStorage = memoryStorage();
  const store = createArchiveStore({ indexedDB: null, localStorage });
  const viewing = { id: 'v1', filmId: 'f1', watchedOn: '2024-02-25', createdAt: '2024-02-25T12:00:00Z', rating: 4.5, reflection: '散场后', companions: '小林', place: '影院' };
  await store.saveFilmAndFirstViewing({ id: 'f1', title: '电影一' }, viewing);
  await store.saveViewing({ id: 'v2', filmId: 'f1', watchedOn: '2024-02-10' });
  await store.saveFilmAndFirstViewing({ id: 'f2', title: '电影二' }, { id: 'v3', filmId: 'f2', watchedOn: '2024-02-15' });
  const updated = { ...viewing, watchedOn: '2024-02-01' };
  await store.saveViewing(updated);
  const reopened = createArchiveStore({ indexedDB: null, localStorage });
  const records = await reopened.listViewings();
  assert.equal(records.length, 3);
  assert.deepEqual(records.find(record => record.id === 'v1'), updated);
  assert.deepEqual(projectHistory(await reopened.listFilms(), records).map(item => item.latestViewing.id), ['v2', 'v3']);
});

test('saving a film with its first viewing writes both records together', async () => {
  const localStorage = memoryStorage();
  const store = createArchiveStore({ indexedDB: null, localStorage });
  await store.saveFilmAndFirstViewing({ id: 'f2', title: 'Arrival' }, { id: 'v2', filmId: 'f2', watchedOn: '2026-12-18' });
  assert.equal((await store.listFilms()).length, 1);
  assert.equal((await store.listViewings()).length, 1);
  await assert.rejects(store.saveFilmAndFirstViewing({ id: 'f3', title: 'Dune' }, { id: 'v3', filmId: 'wrong', watchedOn: '2026-12-18' }), /必须对应/);
  assert.equal((await store.listFilms()).length, 1);
});

test('legacy films receive stable numbers in archive order and new films continue the sequence', async () => {
  const localStorage = memoryStorage();
  localStorage.setItem(MODERN_FALLBACK_KEY, JSON.stringify({
    films: [
      { id: 'later', title: 'Later', sortOrder: 8 },
      { id: 'first', title: 'First', sortOrder: 2 },
      { id: 'middle', title: 'Middle', sortOrder: 4 }
    ], viewings: [], settings: {}
  }));
  const store = createArchiveStore({ indexedDB: null, localStorage });
  assert.deepEqual((await store.listFilms()).map(film => [film.id, film.archiveNumber]), [['later', 3], ['first', 1], ['middle', 2]]);
  await store.saveFilm({ id: 'new', title: 'New', sortOrder: 0 });
  await store.saveArchiveOrder(['new', 'middle', 'first', 'later']);
  const restored = createArchiveStore({ indexedDB: null, localStorage });
  assert.deepEqual((await restored.listFilms()).map(film => [film.id, film.archiveNumber]), [['later', 3], ['first', 1], ['middle', 2], ['new', 4]]);
  await restored.deleteFilm('new');
  await restored.saveFilm({ id: 'another', title: 'Another' });
  assert.equal((await restored.listFilms()).find(film => film.id === 'another').archiveNumber, 5);
});

test('editing a film preserves its number and backups retain assigned numbers', async () => {
  const localStorage = memoryStorage();
  const store = createArchiveStore({ indexedDB: null, localStorage });
  await store.saveFilm({ id: 'f1', title: 'Arrival' });
  await store.saveFilm({ id: 'f1', title: 'Arrival edited' });
  assert.equal((await store.listFilms())[0].archiveNumber, 1);
  const backup = await store.exportBackup();
  const restored = createArchiveStore({ indexedDB: null, localStorage: memoryStorage() });
  await restored.importBackup(backup, { mode: 'replace' });
  assert.equal((await restored.listFilms())[0].archiveNumber, 1);
});
