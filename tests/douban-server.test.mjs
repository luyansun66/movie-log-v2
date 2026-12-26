import test from 'node:test';
import assert from 'node:assert/strict';
import { createMovieLogServer } from '../server.mjs';

const realFetch = globalThis.fetch;
const jsonResponse = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

async function withServer(fetchImpl, run) {
  const server = createMovieLogServer({ fetchImpl });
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
