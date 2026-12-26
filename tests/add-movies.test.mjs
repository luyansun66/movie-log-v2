import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveFieldsMarkup, filmOptionMarkup, parseFilmList } from '../src/add-movies.js';

test('add form captures the film release date to the day', () => {
  const markup = archiveFieldsMarkup();
  assert.match(markup, /<span class="archive-row__label">上映时间<\/span><input[^>]*name="releaseDate" type="date"[^>]*min="1888-01-01" max="2100-12-31"/);
});

test('rewatch choices show the release date to the day and fall back to a year', () => {
  assert.match(filmOptionMarkup({ id: 'f1', title: '沙丘', releaseDate: '2021-10-22' }, 'f1'), />沙丘 \(2021年10月22日\)<\/option>/);
  assert.match(filmOptionMarkup({ id: 'f2', title: '旧片', year: '1999' }, ''), />旧片 \(1999\)<\/option>/);
  assert.match(filmOptionMarkup({ id: 'f3', title: '无日期' }, ''), />无日期<\/option>/);
});

test('multi-value film fields accept the Chinese enumeration comma used by autofill', () => {
  assert.deepEqual(parseFilmList('科幻、冒险，灾难,剧情\n悬疑'), ['科幻', '冒险', '灾难', '剧情', '悬疑']);
  assert.deepEqual(parseFilmList(''), []);
});
