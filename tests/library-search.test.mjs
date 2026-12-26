import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  createLibraryEntries,
  filterLibraryEntries,
  getLibraryFilterOptions,
  searchLibrary
} from '../src/library-search.js';

const films = [
  {
    id: 'a', title: '沙丘', originalTitle: 'Dune', year: '2021',
    metadata: { directors: ['丹尼斯·维伦纽瓦'], cast: ['提莫西·查拉梅'], genres: ['科幻', '冒险'], countries: ['美国'] }
  },
  {
    id: 'b', title: '流浪地球', year: '2019',
    metadata: { directors: ['郭帆'], cast: ['吴京'], genres: ['科幻', '灾难'], countries: ['中国大陆'] }
  },
  {
    id: 'c', title: '肖申克的救赎', year: '1994',
    metadata: { originalTitle: 'The Shawshank Redemption', directors: ['弗兰克·德拉邦特'], cast: ['蒂姆·罗宾斯'], genres: ['剧情', '犯罪'], countries: ['美国'] }
  }
];

const viewings = [
  { id: 'v1', filmId: 'a', watchedOn: '2025-03-01', createdAt: '2025-03-01T10:00:00Z', rating: 3, place: '影院', companions: '好友', reflection: '沙漠里的宏大音乐' },
  { id: 'v2', filmId: 'a', watchedOn: '2026-01-01', createdAt: '2026-01-01T10:00:00Z', rating: 5, place: '家中', companions: '独自', reflection: '二刷沙丘' },
  { id: 'v3', filmId: 'b', watchedOn: '2025-05-01', createdAt: '2025-05-01T10:00:00Z', rating: 4, place: '资料馆', companions: '家人', reflection: '带着地球去流浪' }
];

test('library search covers film metadata and personal viewing text', () => {
  const ids = query => searchLibrary(films, viewings, { query }).map(entry => entry.film.id);
  assert.deepEqual(ids('Dune'), ['a']);
  assert.deepEqual(ids('郭帆'), ['b']);
  assert.deepEqual(ids('资料馆'), ['b']);
  assert.deepEqual(ids('独自'), ['a']);
  assert.deepEqual(ids('沙漠里的宏大音乐'), ['a']);
  assert.deepEqual(ids('1994'), ['c']);
  assert.deepEqual(ids('Shawshank'), ['c']);
  assert.deepEqual(ids('不存在的关键词'), []);
  assert.deepEqual(ids('郭帆 科幻'), ['b']);
});

test('viewing filters must be satisfied by the same viewing record', () => {
  const ids = (filters, query = '') => searchLibrary(films, viewings, { query, filters }).map(entry => entry.film.id);
  assert.deepEqual(ids({ year: '2025', rating: '5' }), []);
  assert.deepEqual(ids({ year: '2026', rating: '5' }), ['a']);
  assert.deepEqual(ids({ year: '2025', place: '影院' }), ['a']);
  assert.deepEqual(ids({ year: '2025', place: '家中' }), []);
  assert.deepEqual(ids({ genre: '科幻', year: '2025' }), ['a', 'b']);
  assert.deepEqual(ids({ genre: '剧情', year: '2025' }), []);
  assert.deepEqual(ids({ rating: '4' }), ['a', 'b']);
});

test('library search ranks title matches first and keeps archive order without a query', () => {
  const rankingFilms = [
    { id: 'other', title: '另一部电影', metadata: { cast: ['沙丘'] } },
    { id: 'contains', title: '重返沙丘', metadata: {} },
    { id: 'exact', title: '沙丘', metadata: {} },
    { id: 'prefix', title: '沙丘2', metadata: {} }
  ];
  const ranked = searchLibrary(rankingFilms, [], { query: '沙丘' }).map(entry => entry.film.id);
  assert.equal(ranked[0], 'exact');
  assert.deepEqual(ranked.slice(1, 3), ['prefix', 'contains']);
  assert.equal(ranked[3], 'other');
  assert.deepEqual(searchLibrary(films, viewings).map(entry => entry.film.id), ['a', 'b', 'c']);
  assert.deepEqual(searchLibrary(films, viewings, { filters: { rating: '4' } }).map(entry => entry.film.id), ['a', 'b']);
});

test('filter options are derived from film metadata and viewing history', () => {
  const entries = createLibraryEntries(films, viewings);
  const options = getLibraryFilterOptions(entries);
  assert.deepEqual(options.years, ['2026', '2025']);
  assert.ok(options.genres.includes('剧情'));
  assert.ok(options.genres.includes('犯罪'));
  assert.ok(options.genres.includes('灾难'));
  assert.ok(options.places.includes('影院'));
  assert.ok(options.places.includes('家中'));
  assert.equal(options.hasRatings, true);
  assert.equal(getLibraryFilterOptions(createLibraryEntries(films, [])).hasRatings, false);
  assert.deepEqual(filterLibraryEntries(entries, { query: 'DUNE' }).map(entry => entry.film.id), ['a']);
});

test('bottom dock keeps three navigation tabs and adds a separate circular search control', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../styles/app.css', import.meta.url), 'utf8');
  const tokens = await readFile(new URL('../styles/tokens.css', import.meta.url), 'utf8');
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const detail = await readFile(new URL('../src/detail.js', import.meta.url), 'utf8');
  const dock = html.indexOf('id="tab-dock"');
  const nav = html.indexOf('id="tab-bar"');
  const search = html.indexOf('id="library-search-trigger"');
  assert.ok(dock >= 0 && nav > dock && search > nav);
  assert.match(html, /<button class="library-search-trigger" id="library-search-trigger"[^>]*aria-label="搜索片库"[^>]*aria-expanded="false"/);
  assert.match(css, /\.tab-dock \{[^}]*width:\s*min\(360px,\s*calc\(100vw - 32px\)\)/);
  assert.match(css, /\.tab-bar \{[^}]*flex:\s*1 1 auto/);
  const triggerRule = /\.library-search-trigger \{([^}]*)\}/.exec(css)?.[1] || '';
  assert.match(triggerRule, /border-radius:\s*50%/);
  assert.match(triggerRule, /background:\s*rgba\(15,23,42,\.055\)/);
  assert.match(triggerRule, /backdrop-filter:\s*blur\(24px\) saturate\(180%\)/);
  assert.match(triggerRule, /box-shadow:\s*0 10px 30px rgba\(15,23,42,\.10\), 0 2px 6px rgba\(15,23,42,\.04\), inset 0 1px 0 rgba\(255,255,255,\.55\)/);
  assert.match(triggerRule, /color:\s*var\(--muted\)/);
  assert.match(css, /\.library-search-trigger:focus-visible \{ color: var\(--ink\); \}/);
  assert.match(css, /\.library-search-trigger:hover \{ color: var\(--ink\); \}/);
  assert.match(css, /\.library-search-trigger\[aria-expanded="true"\] \{ color: var\(--ink\)/);
  assert.match(css, /\.library-search-trigger\[aria-expanded="true"\]::after/);
  assert.match(tokens, /--nav-height:\s*clamp\(52px,\s*13\.8vw,\s*58px\)/);
  assert.match(app, /#library-search-trigger/);
  assert.match(app, /openLibrarySearchPanel/);
  assert.match(detail, /#tab-dock/);
  assert.match(sw, /library-search\.js\?v=/);
  assert.match(sw, /library-search\.css\?v=/);
});
