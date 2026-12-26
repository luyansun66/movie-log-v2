import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFilm, normalizeViewing, oldestViewingFirst, orderedFilms, projectHistory } from '../src/model.js';

test('films retain optional poster metadata and normalize titles', () => {
  assert.deepEqual(normalizeFilm({ id: 'f1', title: '  Dune  ', sortOrder: 2 }), {
    id: 'f1', title: 'Dune', sortOrder: 2, metadata: {}
  });
});

test('films retain an optional release date', () => {
  assert.equal(normalizeFilm({ id: 'f1', title: 'Dune', releaseDate: '2021-10-22' }).releaseDate, '2021-10-22');
  assert.equal('releaseDate' in normalizeFilm({ id: 'f1', title: 'Dune' }), false);
});

test('viewings require a local calendar date and reject future dates', () => {
  assert.throws(() => normalizeViewing({ id: 'v1', filmId: 'f1' }, new Date('2026-12-18T12:00:00')), /日期/);
  assert.throws(() => normalizeViewing({ id: 'v1', filmId: 'f1', watchedOn: '2026-12-19' }, new Date('2026-12-18T12:00:00')), /未来/);
});

test('viewing date is required while rating, place, and reflection may be omitted', () => {
  assert.deepEqual(normalizeViewing({ id: 'v1', filmId: 'f1', watchedOn: '2026-12-18', createdAt: '2026-12-18T03:00:00Z' }, new Date('2026-12-18T12:00:00')), {
    id: 'v1', filmId: 'f1', watchedOn: '2026-12-18', createdAt: '2026-12-18T03:00:00Z'
  });
});

test('history shows one card per watched film with its latest viewing', () => {
  const films = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const viewings = [
    { id: 'a-old', filmId: 'a', watchedOn: '2026-12-01', createdAt: '2026-12-01T10:00:00Z' },
    { id: 'a-new', filmId: 'a', watchedOn: '2026-12-18', createdAt: '2026-12-18T16:00:00Z', rating: 5 },
    { id: 'b-new', filmId: 'b', watchedOn: '2026-12-18', createdAt: '2026-12-18T17:00:00Z' }
  ];
  const history = projectHistory(films, viewings);
  assert.deepEqual(history.map(({ id, latestViewing }) => [id, latestViewing.id]), [['a', 'a-new'], ['b', 'b-new']]);
});

test('history sorts earliest-first by the first entry’s viewing date even after newer and backdated rewatches', () => {
  const films = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const first = [
    { id: 'a1', filmId: 'a', watchedOn: '2025-05-10', createdAt: '2025-06-01T10:00:00Z' },
    { id: 'b1', filmId: 'b', watchedOn: '2025-05-15', createdAt: '2025-05-15T10:00:00Z' },
    { id: 'c1', filmId: 'c', watchedOn: '2025-05-05', createdAt: '2025-06-02T10:00:00Z' }
  ];
  const rewatch = { id: 'a2', filmId: 'a', watchedOn: '2025-07-01', createdAt: '2025-07-01T12:00:00Z' };
  const backfill = { id: 'a3', filmId: 'a', watchedOn: '2024-01-01', createdAt: '2025-07-02T12:00:00Z' };
  for (const entries of [first, [rewatch, ...first], [backfill, rewatch, ...first]]) {
    assert.deepEqual(projectHistory(films, entries).map(film => film.id), ['c', 'a', 'b']);
  }
  assert.equal(projectHistory(films, [backfill, rewatch, ...first])[1].latestViewing.id, 'a2');
});

test('same-day cards sort earliest-first using only the first entries’ creation times as the tie-breaker', () => {
  const films = [{ id: 'a' }, { id: 'b' }];
  const viewings = ['a', 'b', 'a'].map((filmId, i) => ({
    id: 'v' + i, filmId, watchedOn: '2025-05-01', createdAt: '2025-05-01T1' + i + ':00:00Z'
  }));
  assert.deepEqual(projectHistory(films, viewings).map(film => film.id), ['a', 'b']);
});

test('viewing records keep their creation order regardless of the watched date', () => {
  const older = { id: 'v1', watchedOn: '2026-12-20', createdAt: '2026-12-18T10:00:00Z' };
  const newer = { id: 'v2', watchedOn: '2024-01-01', createdAt: '2026-12-19T10:00:00Z' };
  assert.deepEqual([newer, older].sort(oldestViewingFirst).map(viewing => viewing.id), ['v1', 'v2']);
});

test('manual poster order is stable for equal sort positions', () => {
  assert.deepEqual(orderedFilms([{ id: 'a', sortOrder: 1 }, { id: 'b', sortOrder: 0 }, { id: 'c', sortOrder: 1 }]).map(film => film.id), ['b', 'a', 'c']);
});

test('viewing companions are kept as optional text', () => {
  const viewing = normalizeViewing({ id: 'v1', filmId: 'f1', watchedOn: '2026-12-18', companions: ' 朋友、家人 ' }, new Date('2026-12-18T12:00:00'));
  assert.equal(viewing.companions, '朋友、家人');
  assert.equal('companions' in normalizeViewing({ id: 'v2', filmId: 'f1', watchedOn: '2026-12-18' }, new Date('2026-12-18T12:00:00')), false);
});
