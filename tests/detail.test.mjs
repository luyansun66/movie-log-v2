import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { filmDetailMarkup } from '../src/detail.js';
import { newViewingFormMarkup } from '../src/detail-editor.js';

const film = {
  id: 'f1',
  title: '坠落的审判',
  year: '2023',
  metadata: { directors: ['茹斯汀·特里耶'], cast: ['桑德拉·惠勒'], genres: ['剧情', '家庭'], countries: ['法国'] }
};
const viewing = {
  id: 'v1', filmId: 'f1', watchedOn: '2026-12-19', createdAt: '2026-12-19T12:00:00Z',
  rating: 4.5, place: '百老汇电影中心', companions: '小林', reflection: '走出影院后，仍在想那段录音。'
};

test('detail shows every viewing in creation order, with all tickets initially expanded', () => {
  const later = { ...viewing, id: 'v2', watchedOn: '2026-12-21', createdAt: '2026-12-20T12:00:00Z', rating: 3 };
  const last = { ...viewing, id: 'v3', watchedOn: '2024-01-01', createdAt: '2026-12-21T12:00:00Z' };
  const markup = filmDetailMarkup(film, [last, later, viewing]);
  const ids = [...markup.matchAll(/class="detail-viewing-record" data-viewing-id="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(ids, ['v1', 'v2', 'v3']);
  assert.equal((markup.match(/data-viewing-toggle aria-expanded="true"/g) || []).length, 3);
  assert.equal((markup.match(/<time /g) || []).length, 3);
  assert.doesNotMatch(markup, /detail-viewings-heading|detail-viewing-summary|<h2>观影记录|3 次/);
  assert.match(markup, /class="detail-stars" role="group" data-rating-for="v2" aria-label="3 星，满分 5 星"/);
});

test('the only add action follows all tickets and the toolbar has no menu', () => {
  const markup = filmDetailMarkup(film, [viewing, { ...viewing, id: 'v2' }], { openViewingIds: new Set() });
  const [toolbar, body] = markup.split('<article class="detail-content">');
  assert.doesNotMatch(toolbar, /data-add-viewing|detail-more|更多操作|<summary/);
  assert.equal((body.match(/data-add-viewing/g) || []).length, 1);
  assert.ok(body.indexOf('data-add-viewing') > body.lastIndexOf('data-delete-viewing'));
  assert.ok(body.includes('</section><button class="detail-record-add" type="button" data-add-viewing>添加观影记录</button>'));
});

test('the viewing sheet keeps all fields and puts both actions above the scrollable fields', () => {
  const markup = newViewingFormMarkup();
  const [header, fields] = markup.split('<div class="viewing-sheet-fields">');
  assert.match(header, /id="new-viewing-heading">添加观影记录/);
  assert.match(header, /type="button" data-cancel-viewing/);
  assert.match(header, /type="submit" data-save-viewing/);
  for (const name of ['watchedOn', 'rating', 'place', 'companions', 'reflection']) {
    assert.ok(fields.includes('name="' + name + '"'));
  }
  assert.equal((fields.match(/data-rating-star=/g) || []).length, 5);
  assert.match(fields, /role="alert"/);
});

test('even same-day tickets fold independently and keep ratings outside the collapsible area', () => {
  const markup = filmDetailMarkup(film, [viewing, { ...viewing, id: 'v2' }], { openViewingIds: new Set(['v2']) });
  const records = markup.split('class="detail-viewing-record"').slice(1);
  assert.equal(records.length, 2);
  for (const [index, record] of records.entries()) {
    const id = record.match(/aria-controls="([^"]+)"/)[1];
    assert.ok(record.includes('data-viewing-toggle aria-expanded="' + Boolean(index) + '"'));
    assert.ok(record.includes('class="detail-viewing-body" id="' + id + '"' + (index ? '>' : ' inert>')));
    assert.ok(record.indexOf('detail-viewing-rating') < record.indexOf('detail-viewing-body'));
    assert.ok(record.indexOf('class="detail-ticket"') > record.indexOf('detail-viewing-body'));
  }
  assert.equal(new Set([...markup.matchAll(/aria-controls="([^"]+)"/g)].map(match => match[1])).size, 2);
});

test('detail exposes inline edit targets for film fields, viewing fields, dates, and star ratings', () => {
  const markup = filmDetailMarkup(film, [viewing]);
  for (const field of ['title', 'originalTitle', 'directors', 'cast', 'genres', 'countries', 'releaseDate', 'watchedOn', 'place', 'companions', 'reflection']) {
    assert.match(markup, new RegExp('data-edit-field="' + field + '"'));
  }
  assert.match(markup, /<span role="button" tabindex="0" class="detail-inline-edit detail-title-edit" data-edit-field="title" aria-description="点击编辑片名">坠落的审判<\/span>/);
  assert.match(markup, /<button type="button" class="detail-calendar" data-edit-field="watchedOn" data-viewing-id="v1" aria-label="修改观影日期/);
  assert.match(markup, /data-rating-for="v1" aria-label="4\.5 星，满分 5 星"><button type="button" class="detail-star" data-rating-star="1"/);
  assert.match(markup, /<button class="detail-record-delete" type="button" data-delete-viewing="v1">删除这条记录<\/button>/);
  assert.match(markup, /data-add-viewing>添加观影记录/);
  assert.doesNotMatch(markup, /data-edit-records|编辑观影记录|detail-date-editor|data-save-record|data-save-film/);
});

test('the reflection body advertises double tap separately from the heading and other fields', () => {
  const reflection = '第一段\n\n第二段';
  const markup = filmDetailMarkup(film, [{ ...viewing, reflection }]);
  assert.match(markup, /<h2>观影感悟<\/h2><div[^>]*data-edit-field="reflection"[^>]*aria-description="双击编辑观影感悟"[^>]*>第一段\n\n第二段<\/div><button[^>]*data-reflection-toggle/);
  assert.match(markup, /data-edit-field="place"[^>]*aria-description="点击编辑观影地点"/);
});

test('labels stay available to screen readers while only the content is visible', () => {
  const markup = filmDetailMarkup(film, [viewing]);
  assert.match(markup, /class="detail-field-label sr-only">观后评分<\/p>/);
  assert.match(markup, /class="detail-field-label sr-only">类型<\/p>/);
  assert.match(markup, /class="detail-field-label sr-only">评分<\/p>/);
  assert.match(markup, /data-viewing-toggle [^>]*aria-label="观影记录，2026年12月19日 周六"/);
});

test('empty optional fields remain visible as clickable placeholders', () => {
  const emptyFilm = { id: 'f2', title: '未命名影片', metadata: {} };
  const emptyViewing = { id: 'v1', filmId: 'f2', watchedOn: '2026-12-19', createdAt: '2026-12-19T12:00:00Z' };
  const markup = filmDetailMarkup(emptyFilm, [emptyViewing]);
  for (const placeholder of ['＋ 添加外文原名', '＋ 添加导演', '＋ 添加主演', '＋ 添加类型', '＋ 添加国家 / 地区', '＋ 选择上映时间', '＋ 添加同行人', '＋ 添加观影地点', '＋ 添加观影感悟']) {
    assert.ok(markup.includes(placeholder), 'missing placeholder: ' + placeholder);
  }
  assert.match(markup, /aria-label="尚未评分"/);
  assert.deepEqual([...markup.matchAll(/class="detail-star-fill" style="width:(\d+)%"/g)].map(match => Number(match[1])), Array(10).fill(0));
  assert.match(markup, /class="detail-field-label sr-only">类型<\/p><span[^>]*data-edit-field="genres"/);
  assert.match(markup, /<dt>国家 \/ 地区<\/dt><dd><span[^>]*data-edit-field="countries"/);
  assert.doesNotMatch(markup, /detail-unrated|detail-year/);
});

test('viewing dates retain leading zeros and show the weekday of the recorded calendar day', () => {
  for (const [watchedOn, date, weekday] of [['2026-12-15', '2026 · 12 · 15', '周二'], ['2024-02-04', '2024 · 02 · 04', '周日']]) {
    const markup = filmDetailMarkup(film, [{ ...viewing, watchedOn }]);
    assert.ok(markup.includes('datetime="' + watchedOn + '"'));
    assert.ok(markup.includes('>' + date + '<'));
    assert.ok(markup.includes('>' + weekday + '<'));
  }
});

test('film card shows the full release date, original title, and archive number', () => {
  const markup = filmDetailMarkup({ ...film, releaseDate: '2023-08-23', originalTitle: 'Anatomy of a Fall', archiveNumber: 18 }, [viewing]);
  assert.match(markup, /<dt>国家 \/ 地区<\/dt><dd><span[^>]*data-edit-field="countries"[^>]*>法国<\/span><\/dd>/);
  assert.match(markup, /<dt>上映时间<\/dt><dd><button[^>]*data-edit-field="releaseDate"[^>]*>2023年8月23日<\/button><\/dd>/);
  assert.match(markup, /class="detail-title-block detail-title-block--with-original"><h1 class="detail-title"><span[^>]*data-edit-field="title"[^>]*>坠落的审判<\/span><\/h1><p class="detail-original-title"><span[^>]*data-edit-field="originalTitle"[^>]*>Anatomy of a Fall<\/span><\/p><\/div>/);
  assert.match(markup, /No\. 018/);
});

test('film card falls back to a legacy year and reads full dates saved in the legacy year field', () => {
  const yearOnly = filmDetailMarkup({ ...film, year: '2023' }, [viewing]);
  assert.match(yearOnly, /data-edit-field="releaseDate"[^>]*>2023<\/button>/);
  const legacyDate = filmDetailMarkup({ ...film, year: '2023-08-23' }, [viewing]);
  assert.match(legacyDate, /data-edit-field="releaseDate"[^>]*>2023年8月23日<\/button>/);
});

test('detail escapes user content and identifiers in all sections', () => {
  const hostile = { ...viewing, id: 'v" onfocus="alert(1)', place: '<img src=x>', companions: '<script>bad</script>', reflection: '<b>感受</b>' };
  const markup = filmDetailMarkup({ ...film, title: '<script>title</script>', metadata: { cast: ['<script>cast</script>'] } }, [hostile]);
  assert.doesNotMatch(markup, /<script>|<b>|<img src=x>|id="v" onfocus=/);
  assert.match(markup, /&lt;b&gt;感受&lt;\/b&gt;/);
  assert.match(markup, /&lt;script&gt;bad&lt;\/script&gt;/);
  assert.match(markup, /&lt;img src=x&gt;/);
  assert.match(markup, /&lt;script&gt;cast/);
});

test('detail card CSS keeps the compact heading and adds inline editing styles', async () => {
  const css = await readFile(new URL('../styles/detail.css', import.meta.url), 'utf8');
  assert.match(css, /\.detail-film-heading \{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*justify-content:\s*center;[^}]*height:\s*var\(--detail-poster-height\)/);
  assert.match(css, /\.detail-heading-gap \{ flex: 0 100 var\(--detail-heading-gap\); min-height: 0; \}/);
  assert.match(css, /\.detail-title \{[^}]*margin:\s*0;[^}]*-webkit-line-clamp:\s*3/);
  assert.match(css, /\.detail-title-block--with-original \.detail-title \{[^}]*line-clamp:\s*2/);
  assert.match(css, /\.detail-inline-edit \{/);
  assert.match(css, /\.detail-overlay \[hidden\] \{ display: none !important; \}/);
  assert.match(css, /\.detail-inline-edit\.is-inline-editing \{/);
  assert.match(css, /\.detail-inline-edit\[contenteditable\]:empty::before \{/);
  assert.match(css, /\.detail-inline-input \{/);
  assert.match(css, /\.detail-viewing-record \{/);
  assert.match(css, /\.detail-genre-pill \{/);
  assert.match(css, /\.detail-hero--editable \{/);
  assert.doesNotMatch(css, /detail-unrated/);
});
