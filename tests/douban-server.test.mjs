import test from 'node:test';
import assert from 'node:assert/strict';
import { createMovieLogServer } from '../server.mjs';

const realFetch = globalThis.fetch;
const jsonResponse = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

async function withServer(fetchImpl, run, options = {}) {
  const server = createMovieLogServer({ fetchImpl, ...options });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  try { await run(base); }
  finally {
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
}

test('the local search proxy validates input, calls Douban server-side, and returns only movie results', async () => {
  const calls = [];
  await withServer(async (url, init) => {
    calls.push({ url: String(url), init });
    return jsonResponse({
      subjects: {
        items: [
          { target_type: 'movie', target_id: '26266893', target: { title: '流浪地球', year: '2019', cover_url: 'https://img3.doubanio.com/p.jpg' } },
          { target_type: 'book', target_id: '1', target: { title: '不是电影' } }
        ]
      }
    });
  }, async base => {
    const missing = await realFetch(base + '/api/douban/search?q=%20');
    assert.equal(missing.status, 400);
    assert.equal(calls.length, 0);
    const response = await realFetch(base + '/api/douban/search?q=' + encodeURIComponent('流浪地球'));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json();
    assert.equal(body.results.length, 1);
    assert.equal(body.results[0].title, '流浪地球');
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /^https:\/\/m\.douban\.com\/rexxar\/api\/v2\/search\?type=movie&q=/);
    assert.equal(calls[0].init.headers.Referer, 'https://m.douban.com/search/');
    assert.match(calls[0].init.headers['User-Agent'], /Mozilla\/5\.0/);
  });
});

test('the local detail proxy normalizes film fields and maps upstream verification pages to a readable error', async () => {
  let htmlResponse = false;
  await withServer(async url => {
    if (htmlResponse) return new Response('<html>验证</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    return jsonResponse({
      id: '26266893', type: 'movie', title: '流浪地球', original_title: '', year: '2019',
      pubdate: ['2019-02-05(中国大陆)'], countries: ['中国大陆'], genres: ['科幻'], directors: [{ name: '郭帆' }],
      actors: [{ name: '吴京' }, { name: '屈楚萧' }, { name: '李光洁' }, { name: '吴孟达' }, { name: '赵今麦' }, { name: '隋凯' }],
      pic: { large: 'https://img3.doubanio.com/p.jpg' }
    });
  }, async base => {
    const response = await realFetch(base + '/api/douban/movie/26266893');
    assert.equal(response.status, 200);
    const { movie } = await response.json();
    assert.equal(movie.title, '流浪地球');
    assert.equal(movie.releaseDate, '2019-02-05');
    assert.equal(movie.cast.length, 5);
    assert.equal(movie.rating, undefined);
    htmlResponse = true;
    const blocked = await realFetch(base + '/api/douban/movie/26266893');
    assert.equal(blocked.status, 502);
    assert.match((await blocked.json()).error, /安全验证/);
    const badId = await realFetch(base + '/api/douban/movie/not-an-id');
    assert.equal(badId.status, 400);
  });
});

test('the poster proxy only fetches Douban image hosts and returns image bytes', async () => {
  const calls = [];
  const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
  await withServer(async url => {
    calls.push(String(url));
    return new Response(bytes, { status: 200, headers: { 'content-type': 'image/jpeg', 'content-length': String(bytes.length) } });
  }, async base => {
    const allowed = 'https://img3.doubanio.com/view/photo/p.jpg';
    const blocked = await realFetch(base + '/api/douban/image?url=' + encodeURIComponent('https://example.com/p.jpg'));
    assert.equal(blocked.status, 400);
    assert.equal(calls.length, 0);
    const response = await realFetch(base + '/api/douban/image?url=' + encodeURIComponent(allowed));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
    assert.deepEqual(calls, [allowed]);
  });
});

test('the same server still serves the app shell and refuses traversal paths', async () => {
  await withServer(async () => jsonResponse({}), async base => {
    const home = await realFetch(base + '/');
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-type'), /text\/html/);
    assert.match(await home.text(), /幕间 · 电影档案/);
    const missing = await realFetch(base + '/%2e%2e/package.json');
    assert.equal(missing.status, 404);
  });
});

test('the Pages search server exposes only its API and accepts requests from the configured site', async () => {
  const pagesOrigin = 'https://luyansun66.github.io';
  const upstream = [];
  await withServer(async (url, init) => {
    upstream.push(String(url));
    if (url.includes('doubanio.com')) {
      assert.equal(init.redirect, 'manual');
      return new Response(new Uint8Array([255, 216, 255, 217]), { headers: { 'content-type': 'image/jpeg' } });
    }
    if (url.endsWith('/movie/12')) return jsonResponse({ id: '12', title: '降临', year: '2016' });
    return jsonResponse({ subjects: { items: [] } });
  }, async base => {
    assert.deepEqual(await (await realFetch(base + '/health')).json(), { ok: true });
    assert.equal((await realFetch(base + '/')).status, 404);
    const search = '/api/douban/search?q=Arrival';
    for (const headers of [{}, { Origin: 'https://another-site.example' }]) {
      const response = await realFetch(base + search, { headers });
      assert.equal(response.status, 403);
      assert.equal(response.headers.get('access-control-allow-origin'), null);
      assert.equal(response.headers.get('vary'), 'Origin');
    }
    assert.equal(upstream.length, 0);
    const headers = { Origin: pagesOrigin };
    for (const path of [search, '/api/douban/movie/12', '/api/douban/image?url=https%3A%2F%2Fimg3.doubanio.com%2Fp.jpg']) {
      const response = await realFetch(base + path, { headers });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('access-control-allow-origin'), pagesOrigin);
      assert.equal(response.headers.get('vary'), 'Origin');
    }
    assert.equal(upstream.length, 3);
    const invalid = await realFetch(base + '/api/douban/search', { headers });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.headers.get('access-control-allow-origin'), pagesOrigin);
  }, { pagesOrigin });
});
