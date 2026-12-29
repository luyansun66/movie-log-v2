import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  doubanAutofillValues,
  doubanImageProxyUrl,
  doubanApiOrigin,
  normalizeDoubanMovie,
  normalizeDoubanSearch,
  parseDoubanReleaseDate
} from '../src/douban.js';

const poster = 'https://img3.doubanio.com/view/photo/m_ratio_poster/public/p2545472803.jpg';

test('only GitHub Pages uses the configured HTTPS search origin', () => {
  const site = 'luyansun66.github.io';
  const api = 'https://search.example.com';
  assert.equal(doubanApiOrigin(api + '/', site), api);
  assert.equal(doubanApiOrigin(api, '127.0.0.1'), '');
  assert.equal(doubanApiOrigin(api, 'example.github.io.example.com'), '');
  for (const invalid of ['', 'http://example.com', api + '/a', api + '?q=x', api + '#z', 'https://user:pass@search.example.com']) {
    assert.equal(doubanApiOrigin(invalid, site), '');
  }
});

test('Douban search keeps only usable movie candidates and builds a proxy image URL', () => {
  const results = normalizeDoubanSearch({
    subjects: {
      items: [
        {
          target_type: 'movie',
          target_id: '26266893',
          target: { id: '26266893', title: '流浪地球', year: '2019', card_subtitle: '中国大陆 / 科幻 / 郭帆', cover_url: poster }
        },
        { target_type: 'book', target_id: '1', target: { title: '不是电影', cover_url: poster } },
        { target_type: 'movie', target_id: '26266893', target: { title: '重复条目', cover_url: poster } },
        { target_type: 'movie', target_id: 'x1', target: { title: '无效编号', cover_url: poster } },
        { target_type: 'movie', target_id: '35267208', target: { title: '流浪地球2', year: '2023', cover_url: 'https://example.com/poster.jpg' } }
      ]
    }
  });
  assert.deepEqual(results, [
    { id: '26266893', title: '流浪地球', year: '2019', subtitle: '中国大陆 / 科幻 / 郭帆', poster },
    { id: '35267208', title: '流浪地球2', year: '2023', subtitle: '', poster: '' }
  ]);
  assert.equal(doubanImageProxyUrl(poster), '/api/douban/image?url=' + encodeURIComponent(poster));
  assert.equal(doubanImageProxyUrl('https://example.com/poster.jpg'), '');
  assert.equal(doubanImageProxyUrl('http://img3.doubanio.com/poster.jpg'), '');
});

test('Douban movie normalization fills film metadata and limits cast to five', () => {
  const movie = normalizeDoubanMovie({
    id: '26266893',
    type: 'movie',
    title: '流浪地球',
    original_title: 'The Wandering Earth',
    year: '2019',
    pubdate: ['2019-02-05(中国大陆)'],
    countries: ['中国大陆'],
    genres: ['科幻', '冒险', '灾难', '科幻'],
    directors: [{ name: '郭帆' }, { name: '郭帆' }],
    actors: ['吴京', '屈楚萧', '李光洁', '吴孟达', '赵今麦', '隋凯'].map(name => ({ name })),
    pic: { large: poster },
    rating: { value: 7.9 }
  });
  assert.equal(movie.originalTitle, 'The Wandering Earth');
  assert.deepEqual(movie.directors, ['郭帆']);
  assert.deepEqual(movie.cast, ['吴京', '屈楚萧', '李光洁', '吴孟达', '赵今麦']);
  assert.deepEqual(movie.genres, ['科幻', '冒险', '灾难']);
  assert.equal(movie.releaseDate, '2019-02-05');
  assert.equal(movie.poster, poster);
  assert.deepEqual(doubanAutofillValues(movie), {
    title: '流浪地球',
    originalTitle: 'The Wandering Earth',
    directors: '郭帆',
    cast: '吴京、屈楚萧、李光洁、吴孟达、赵今麦',
    genres: '科幻、冒险、灾难',
    countries: '中国大陆',
    releaseDate: '2019-02-05',
    year: ''
  });
});

test('a later re-release is not used as the film release date', () => {
  const movie = normalizeDoubanMovie({
    id: '1292052', type: 'movie', title: '肖申克的救赎', year: '1994',
    original_title: 'The Shawshank Redemption',
    pubdate: ['2026-08-28(中国大陆)'],
    actors: [], directors: [], genres: [], countries: [], pic: {}
  });
  assert.equal(movie.releaseDate, '');
  assert.equal(doubanAutofillValues(movie).year, '1994');
  assert.equal(doubanAutofillValues(movie).releaseDate, '');
  assert.equal(parseDoubanReleaseDate(['2019-02-30(中国大陆)', '2019-02-05(中国大陆)'], '2019'), '2019-02-05');
  assert.equal(parseDoubanReleaseDate(['2018-12-31(电影节)', '2019-02-05(中国大陆)'], '2019'), '2019-02-05');
});

test('non-movie or malformed Douban payloads are rejected, and an identical original title is omitted', () => {
  assert.equal(normalizeDoubanMovie({ id: '1', title: '电视剧', type: 'tv' }), null);
  assert.equal(normalizeDoubanMovie({ id: 'not-a-number', title: '无编号' }), null);
  assert.equal(normalizeDoubanMovie({ id: '1', title: '无类型' })?.title, '无类型');
  const sameTitle = normalizeDoubanMovie({ id: '2', title: '同名', original_title: '同名', type: 'movie' });
  assert.equal(sameTitle.originalTitle, '');
  assert.equal(sameTitle.releaseDate, '');
  assert.equal(sameTitle.poster, '');
});

test('the add form exposes the new film metadata fields and keeps the Douban API out of the offline shell cache', async () => {
  const add = await readFile(new URL('../src/add-movies.js', import.meta.url), 'utf8');
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../styles/app.css', import.meta.url), 'utf8');
  assert.match(add, /name="originalTitle"/);
  assert.match(add, /id="film-year" name="year" type="hidden"/);
  assert.match(add, /data-film-search/);
  assert.match(add, /data-douban-undo>撤销本次填充/);
  assert.match(add, /\.\.\/src\/douban\.js|\.\/douban\.js\?v=/);
  assert.match(sw, /url\.pathname\.startsWith\('\/api\/'\)/);
  assert.match(sw, /\.\/src\/douban\.js\?v=/);
  assert.match(css, /\.film-search__input \{[^}]*font-size:\s*16px/);
});
