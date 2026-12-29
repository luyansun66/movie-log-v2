import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api/douban/[[path]].js';
import { onRequestGet } from '../functions/health.js';

const pagesOrigin = 'https://luyansun66.github.io';

function request(path, { origin = pagesOrigin, method = 'GET', env = {} } = {}) {
  return onRequest({
    request: new Request('https://movie-search.pages.dev' + path, { method, headers: origin ? { Origin: origin } : {} }),
    env
  });
}

test('the Pages Functions entry serves health and preserves the API contract', async t => {
  assert.deepEqual(await onRequestGet().json(), { ok: true });
  const bytes = Uint8Array.from([255, 216, 255, 217]);
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.includes('doubanio.com')) {
      assert.equal(init.redirect, 'manual');
      return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg' } });
    }
    if (url.endsWith('/movie/12')) {
      return Response.json({ id: '12', title: '降临', year: '2016', directors: [{ name: '丹尼斯·维伦纽瓦' }] });
    }
    return Response.json({ subjects: { items: [{ target_type: 'movie', target_id: '12', target: { title: '降临' } }] } });
  });

  const searchPath = '/api/douban/search?q=Arrival';
  for (const origin of ['', 'https://another-site.example']) {
    const response = await request(searchPath, { origin });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
    assert.equal(response.headers.get('Vary'), 'Origin');
  }
  assert.equal((await request(searchPath, { method: 'POST' })).status, 405);
  const invalid = await request('/api/douban/search');
  assert.equal(invalid.status, 400);
  assert.equal(invalid.headers.get('Access-Control-Allow-Origin'), pagesOrigin);
  assert.equal((await request('/api/douban/unknown')).status, 404);
  assert.equal((await request('/api/douban/image?url=https://example.com/a.jpg')).status, 400);
  assert.equal(fetch.mock.callCount(), 0);

  const origin = 'https://preview.example';
  const search = await request(searchPath, { origin, env: { MOVIE_LOG_PAGES_ORIGIN: origin } });
  assert.equal(search.headers.get('Access-Control-Allow-Origin'), origin);
  assert.equal((await search.json()).results[0].id, '12');
  const detail = await request('/api/douban/movie/12');
  assert.deepEqual((await detail.json()).movie.directors, ['丹尼斯·维伦纽瓦']);
  const poster = await request('/api/douban/image?url=https://img3.doubanio.com/a.jpg');
  assert.equal(poster.headers.get('Access-Control-Allow-Origin'), pagesOrigin);
  assert.equal(poster.headers.get('Cache-Control'), 'public, max-age=86400');
  assert.deepEqual(new Uint8Array(await poster.arrayBuffer()), bytes);
  assert.equal(fetch.mock.callCount(), 3);
});

const shoplifters = '/api/douban/search?q=' + encodeURIComponent('小偷家族');

test('a temporary search failure still returns selectable movies from Douban suggestions', async t => {
  const poster = 'https://img9.doubanio.com/view/photo/s_ratio_poster/public/p2530599636.jpg';
  const film = { type: 'movie', id: '27622447', title: '小偷家族', sub_title: '万引き家族', year: '2018', img: poster };
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    if (url.startsWith('https://m.douban.com/')) return new Response(null, { status: 503 });
    assert.equal(url, 'https://movie.douban.com/j/subject_suggest?q=' + encodeURIComponent('小偷家族'));
    return Response.json([film, film, { ...film, type: 'celebrity', id: '45' },
      { ...film, id: 'bad' }, { type: 'movie', id: '99', title: '同名电影', img: 'https://example.com/p.jpg' }]);
  });
  const response = await request(shoplifters);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), pagesOrigin);
  assert.deepEqual((await response.json()).results, [
    { id: '27622447', title: '小偷家族', year: '2018', subtitle: '万引き家族', poster },
    { id: '99', title: '同名电影', year: '', subtitle: '', poster: '' }
  ]);
  assert.equal(fetch.mock.callCount(), 2);
});

test('a network failure gets one fallback and does not turn into a false no-match', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    if (url.startsWith('https://m.douban.com/')) throw new TypeError('network failure');
    return Response.json([]);
  });
  const response = await request(shoplifters);
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /连接|超时/);
  assert.equal(fetch.mock.callCount(), 2);
});

test('rate limits, access restrictions and verification pages stop the search immediately', async t => {
  for (const [status, message] of [[429, /频繁/], [403, /限制/], [200, /安全验证/]]) {
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('验证', {
      status, headers: { 'Content-Type': 'text/html' }
    }));
    const response = await request(shoplifters);
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, message);
    assert.equal(fetch.mock.callCount(), 1);
    fetch.mock.restore();
  }
});

test('a server asking us to wait gets no additional search request', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, {
    status: 503, headers: { 'Retry-After': '60' }
  }));
  const response = await request(shoplifters);
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /503/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('the Pages image proxy cancels an oversized response even without a declared size', async t => {
  let cancelled = false;
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(15 * 1024 * 1024 + 1)); },
    cancel() { cancelled = true; }
  }), { headers: { 'Content-Type': 'image/jpeg' } }));
  const response = await request('/api/douban/image?url=https://img3.doubanio.com/a.jpg');
  assert.equal(response.status, 413);
  assert.equal(cancelled, true);
});

test('the Pages image proxy rejects an upstream redirect', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, init) => {
    assert.equal(init.redirect, 'manual');
    return Response.redirect('https://another-site.example/poster.jpg');
  });
  const response = await request('/api/douban/image?url=https://img3.doubanio.com/a.jpg');
  assert.equal(response.status, 502);
  assert.equal(fetch.mock.callCount(), 1);
});
