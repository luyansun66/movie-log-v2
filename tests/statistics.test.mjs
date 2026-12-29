import test from 'node:test';
import { JOURNEY_COUNTRY_PREVIEW_COUNT, journeyCountryRowsMarkup, renderAge } from '../src/stats-page.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  availableYears,
  buildMonthGrid,
  getPeriodViewings,
  shiftMonth,
  summarizeAll,
  summarizeAge,
  summarizeCountries,
  summarizePeriod
} from '../src/statistics.js';

const films = [
  { id: 'dune', title: '沙丘', year: '2021', metadata: { countries: ['美国'] } },
  { id: 'earth', title: '流浪地球', year: '2019', metadata: { countries: ['中国大陆'] } },
  { id: 'mood', title: '花样年华', year: '2000', metadata: { countries: ['中国香港'] } },
  { id: 'yi', title: '一一', year: '2000', metadata: { countries: ['中国台湾'] } },
  { id: 'co', title: '合拍片', year: '2010', metadata: { countries: ['中国大陆', '中国香港', '美国'] } },
  { id: 'old', title: '十二怒汉', year: '1957', metadata: { countries: ['美国'] } },
  { id: 'unknown', title: '未知国', year: '2022', metadata: { countries: ['火星'] } },
  { id: 'noyear', title: '无年份', metadata: { countries: ['法国'] } },
  { id: 'future', title: '未来', year: '2030', metadata: { countries: ['日本'] } }
];

const viewings = [
  { id: 'v1', filmId: 'dune', watchedOn: '2026-12-20', createdAt: '2026-12-20T10:00:00Z', rating: 5 },
  { id: 'v2', filmId: 'dune', watchedOn: '2026-12-20', createdAt: '2026-12-20T11:00:00Z', rating: 4 },
  { id: 'v3', filmId: 'earth', watchedOn: '2026-12-01', createdAt: '2026-12-01T10:00:00Z' },
  { id: 'v4', filmId: 'mood', watchedOn: '2026-12-05', createdAt: '2026-12-05T10:00:00Z' },
  { id: 'v5', filmId: 'yi', watchedOn: '2026-11-30', createdAt: '2026-11-30T10:00:00Z' },
  { id: 'v6', filmId: 'co', watchedOn: '2026-12-10', createdAt: '2026-12-10T10:00:00Z' },
  { id: 'v7', filmId: 'old', watchedOn: '2026-12-10', createdAt: '2026-12-10T11:00:00Z' },
  { id: 'v8', filmId: 'unknown', watchedOn: '2026-12-11', createdAt: '2026-12-11T10:00:00Z' },
  { id: 'v9', filmId: 'noyear', watchedOn: '2026-12-12', createdAt: '2026-12-12T10:00:00Z' },
  { id: 'v10', filmId: 'future', watchedOn: '2026-12-13', createdAt: '2026-12-13T10:00:00Z' },
  { id: 'v11', filmId: 'earth', watchedOn: '2025-05-01', createdAt: '2025-05-01T10:00:00Z' }
];

test('month grids start on Sunday, pad the last week, and handle leap years', () => {
  const december = buildMonthGrid(2026, 12);
  assert.equal(december.length, 5);
  assert.equal(december[0][0], null);
  assert.equal(december[0][1], null);
  assert.deepEqual(december[0][2], { day: 1, date: '2026-12-01' });
  assert.equal(december[4][6], null);
  const february = buildMonthGrid(2024, 2);
  assert.equal(february.length, 5);
  assert.ok(february.flat().some(cell => cell?.date === '2024-02-29'));
  assert.deepEqual(shiftMonth(2026, 1, -1), { year: 2025, month: 12 });
  assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
});

test('period summaries count viewings and distinct days, and only include the selected period', () => {
  const december = summarizePeriod(films, viewings, { year: 2026, month: 12 });
  assert.equal(december.viewingCount, 9);
  assert.equal(december.dayCount, 7);
  assert.equal(getPeriodViewings(films, viewings, { year: 2026, month: 11 }).length, 1);
  assert.equal(getPeriodViewings(films, viewings, { year: 2026 }).length, 10);
  assert.deepEqual(availableYears(viewings, 2026), [2026, 2025]);
  assert.deepEqual(availableYears([{ watchedOn: '2020-01-01' }, { watchedOn: '2024-01-01' }], 2026), [2026, 2025, 2024, 2023, 2022, 2021, 2020]);
});

test('film age averages viewing records, excludes missing years, and keeps the oldest film', () => {
  const age = summarizePeriod(films, viewings, { year: 2026, month: 12 }).age;
  assert.equal(age.eligibleCount, 8);
  assert.equal(age.average, 16.5);
  assert.equal(age.averageReleaseYear, 2010);
  assert.equal(age.oldest.film.title, '十二怒汉');
  assert.equal(age.oldest.releaseYear, 1957);
  assert.equal(age.oldest.age, 69);
  assert.deepEqual(age.decades, [
    { decade: 1950, count: 1 }, { decade: 1960, count: 0 }, { decade: 1970, count: 0 },
    { decade: 1980, count: 0 }, { decade: 1990, count: 0 }, { decade: 2000, count: 1 },
    { decade: 2010, count: 2 }, { decade: 2020, count: 3 }, { decade: 2030, count: 1 }
  ]);
  assert.equal(summarizeAge([]).average, null);
});

test('release decades include both boundaries and keep rewatches in the release decade', () => {
  const entries = [1999, 2000, 2009, 2010].map(year => ({
    film: { year }, viewing: { watchedOn: '2024-01-01' }
  }));
  entries.push({ film: entries[1].film, viewing: { watchedOn: '2019-05-01' } });
  entries.push({ film: entries[1].film, viewing: { watchedOn: '' } });
  const stats = summarizeAge(entries);
  assert.equal(stats.eligibleCount, 5);
  assert.deepEqual(stats.decades, [
    { decade: 1990, count: 1 }, { decade: 2000, count: 3 }, { decade: 2010, count: 1 }
  ]);
  const html = renderAge(stats);
  assert.match(html, /is-peak" title="2000–2009 年 · 3 场"/);
  assert.match(html, /1990s.*2000s.*2010s/);
});

test('film age displays a static distribution and explains the calculation even without data', () => {
  const html = renderAge(summarizeAll(films, viewings).age);
  assert.match(html, /上映年代分布，1950 至 1959 年 1 场，1960 至 1969 年 0 场/);
  assert.match(html, /1950s.*1960s.*1970s.*1980s.*1990s.*2000s.*2010s.*2020s.*2030s/);
  assert.doesNotMatch(html, /当年上映|20 年以上/);
  assert.match(html, /全部观影 · 10 场/);
  assert.match(html, /上映最早的一部.*十二怒汉.*1957 年上映 · 2026 年观看/);
  assert.doesNotMatch(html, /<button|<a |data-stats-film-id/);
  const empty = renderAge(summarizeAge([]));
  assert.doesNotMatch(empty, /stats-age__chart|上映最早的一部|NaN/);
  for (const markup of [html, empty]) {
    assert.match(markup, /片龄 = 观看年份 − 上映年份/);
    assert.doesNotMatch(markup, /计入统计|重看单独计算|年份不全/);
  }
});

test('the earliest release shows its poster and latest viewing year without selecting a bar', () => {
  const film = { title: 'A & B', year: '1962', posterUrl: '/poster.jpg' };
  const html = renderAge(summarizeAge(['2020-01-01', '2024-06-03'].map(watchedOn => ({ film, viewing: { watchedOn } }))));
  assert.ok(html.includes('src="/poster.jpg"'));
  assert.match(html, /A &amp; B.*1962 年上映 · 2024 年观看/);
});

test('all-time summary counts every viewing independently of the calendar period', () => {
  const all = summarizeAll(films, viewings);
  assert.equal(all.entries.length, 11);
  assert.equal(all.viewingCount, 11);
  assert.equal(all.dayCount, 9);
  assert.equal(all.age.eligibleCount, 10);
});

test('screen journey groups China regions into one map region while keeping three subregion counts', () => {
  const journey = summarizeCountries(films, viewings);
  const china = journey.groups.find(group => group.region === 'CN');
  const usa = journey.groups.find(group => group.region === 'US');
  assert.equal(china.label, '中国');
  assert.equal(china.filmCount, 4);
  assert.deepEqual([...china.filmIds].sort(), ['co', 'earth', 'mood', 'yi']);
  assert.equal(china.viewingCount, 5);
  assert.deepEqual(china.subregions.map(subregion => [subregion.label, subregion.filmCount, subregion.viewingCount]), [
    ['中国大陆', 2, 3], ['中国香港', 2, 2], ['中国台湾', 1, 1]
  ]);
  assert.equal(usa.filmCount, 3);
  assert.equal(usa.viewingCount, 4);
  assert.equal(journey.regionCount, 4);
  assert.equal(journey.unmapped.filmCount, 1);
  const november = summarizeCountries(films, viewings.filter(viewing => viewing.watchedOn.startsWith('2026-11')));
  assert.equal(november.groups[0].region, 'CN');
  assert.deepEqual(november.groups[0].subregions.map(subregion => [subregion.label, subregion.filmCount]), [
    ['中国大陆', 0], ['中国香港', 0], ['中国台湾', 1]
  ]);
});

test('country list previews the first five countries and exposes an accessible expand/collapse control', () => {
  const groups = [
    { region: 'JP', label: '日本', filmCount: 7, viewingCount: 7, subregions: [] },
    { region: 'US', label: '美国', filmCount: 4, viewingCount: 4, subregions: [] },
    { region: 'CN', label: '中国', filmCount: 3, viewingCount: 3, subregions: [{ label: '中国大陆', filmCount: 3, viewingCount: 3 }, { label: '中国香港', filmCount: 0, viewingCount: 0 }] },
    { region: 'FR', label: '法国', filmCount: 2, viewingCount: 2, subregions: [] },
    { region: 'KR', label: '韩国', filmCount: 2, viewingCount: 2, subregions: [] },
    { region: 'IT', label: '意大利', filmCount: 1, viewingCount: 1, subregions: [] },
    { region: 'GB', label: '英国', filmCount: 1, viewingCount: 1, subregions: [] }
  ];
  assert.equal(JOURNEY_COUNTRY_PREVIEW_COUNT, 5);
  const collapsed = journeyCountryRowsMarkup(groups);
  const collapsedRows = [...collapsed.matchAll(/<div class="stats-journey__row" role="listitem"( hidden)?>/g)];
  assert.equal(collapsedRows.length, 7);
  assert.deepEqual(collapsedRows.map(match => Boolean(match[1])), [false, false, false, false, false, true, true]);
  assert.match(collapsed, /data-stats-journey-toggle aria-expanded="false" aria-controls="stats-journey-countries"/);
  assert.match(collapsed, /data-stats-journey-toggle-label>展开全部 7 个国家</);
  assert.match(collapsed, /id="stats-journey-countries" role="list"/);
  assert.match(collapsed, /中国大陆 3 部/);
  assert.doesNotMatch(collapsed, /中国香港 0 部/);

  const expanded = journeyCountryRowsMarkup(groups, { expanded: true });
  assert.equal((expanded.match(/ hidden>/g) || []).length, 0);
  assert.match(expanded, /data-stats-journey-toggle aria-expanded="true"/);
  assert.match(expanded, /data-stats-journey-toggle-label>收起国家列表</);

  const shortList = journeyCountryRowsMarkup(groups.slice(0, 5));
  assert.equal((shortList.match(/class="stats-journey__row"/g) || []).length, 5);
  assert.doesNotMatch(shortList, /data-stats-journey-toggle|hidden>/);
  assert.equal(journeyCountryRowsMarkup([]), '');
});

test('statistics page is wired to an icon-only history entry and cached with the app shell', async () => {
  const viewingCards = await readFile(new URL('../src/viewing-cards.js', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  const statsPage = await readFile(new URL('../src/stats-page.js', import.meta.url), 'utf8');
  const viewingCss = await readFile(new URL('../styles/viewing.css', import.meta.url), 'utf8');
  const statsCss = await readFile(new URL('../styles/stats.css', import.meta.url), 'utf8');
  assert.match(viewingCards, /class="history-stats-trigger"/);
  assert.match(viewingCards, /aria-label="观影统计与日历"/);
  assert.match(viewingCards, /class="history-stats-trigger__icon"/);
  assert.match(viewingCards, /assets\/clapperboard-reel-logo-gray\.svg\?v=/);
  assert.match(viewingCards, /width="26" height="26"/);
  assert.match(viewingCss, /\.history-stats-trigger \{[^}]*width:\s*40px;[^}]*height:\s*40px;[^}]*background:\s*transparent/);
  assert.match(viewingCss, /\.history-stats-trigger \{[^}]*border:\s*1px solid rgba\(15,23,42,\.06\);[^}]*box-shadow:\s*none/);
  assert.match(viewingCss, /\.history-stats-trigger__icon \{[^}]*width:\s*26px;[^}]*height:\s*26px/);
  assert.match(statsCss, /\.stats-topbar \{[^}]*grid-template-columns:\s*40px 1fr 40px/);
  assert.match(statsCss, /\.stats-back \{[^}]*width:\s*40px;[^}]*height:\s*40px/);
  assert.match(statsCss, /\.stats-view-toggle \{[^}]*padding:\s*2px/);
  assert.match(statsCss, /\.stats-view-toggle__button \{[^}]*min-width:\s*38px;[^}]*min-height:\s*28px/);
  assert.match(statsCss, /\.stats-calendar__head \{[^}]*margin-bottom:\s*40px/);
  assert.match(app, /onStats:\s*\(\)\s*=>\s*openStatsPage\(\)/);
  assert.match(app, /import\('\.\/stats-page\.js\?v=/);
  assert.match(html, /styles\/stats\.css\?v=/);
  assert.match(sw, /\.\/src\/stats-page\.js\?v=/);
  assert.match(sw, /\.\/src\/statistics\.js\?v=/);
  assert.match(sw, /\.\/src\/world-map-data\.js\?v=/);
  assert.match(sw, /\.\/assets\/clapperboard-reel-logo-gray\.svg\?v=/);
  assert.match(statsPage, /data-stats-journey-year/);
  assert.match(statsPage, /id="stats-journey-title">银幕旅程<\/h2><\/div>'/);
  assert.doesNotMatch(statsPage, /球体世界地图/, 'journey card has no map subtitle');
  assert.match(statsPage, /renderOverview\(all\)/);
  assert.match(statsPage, /renderJourney\(years\)/);
  assert.match(statsPage, /data-stats-journey-toggle/);
  assert.match(statsPage, /journeyExpanded/);
  assert.match(statsCss, /\.stats-journey__row\[hidden\] \{ display: none; \}/);
  assert.match(statsCss, /\.stats-journey__toggle \{[^}]*min-height:\s*40px/);
  assert.match(statsPage, /全部观影/);
  assert.doesNotMatch(statsPage, /data-stats-map-scope=/);
  assert.doesNotMatch(statsPage, /mapScope/);
  assert.doesNotMatch(statsPage, /data-stats-prev|data-stats-next/);
  assert.doesNotMatch(statsCss, /\.stats-period__arrow|\.stats-calendar__nav/);
  assert.match(statsPage, /data-stats-view="year"/);
  assert.match(statsPage, /data-stats-month="/);
  assert.doesNotMatch(statsPage, /平均上映于/);
  assert.doesNotMatch(statsCss, /\.stats-age__sub/);
});
