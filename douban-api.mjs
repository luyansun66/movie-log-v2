import { isDoubanImageUrl, normalizeDoubanMovie, normalizeDoubanSearch } from './src/douban.js';

const MAX_QUERY_LENGTH = 80;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const DOUBAN_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'zh-CN,zh;q=0.9'
};

class UpstreamError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

class TemporaryUpstreamError extends UpstreamError {}

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

async function fetchDoubanJson(url, referer, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { ...DOUBAN_HEADERS, Referer: referer },
      signal: AbortSignal.timeout(10000)
    });
  } catch {
    throw new TemporaryUpstreamError('无法连接豆瓣或等待超时，请稍后重试或手动填写。');
  }
  if (response.status === 404) throw new UpstreamError('豆瓣上没有找到这个电影条目。', 404);
  if (response.status === 429) throw new UpstreamError('豆瓣请求过于频繁，请稍后再试或手动填写。');
  if ([401, 403, 418].includes(response.status)) {
    throw new UpstreamError('豆瓣暂时限制了访问，请稍后再试或手动填写。');
  }
  if (!response.ok) {
    const temporary = (response.status === 408 || response.status >= 500) && !response.headers.has('retry-after');
    const Failure = temporary ? TemporaryUpstreamError : UpstreamError;
    throw new Failure('豆瓣暂时没有返回资料（' + response.status + '），请稍后重试或手动填写。');
  }
  if (!(response.headers.get('content-type') || '').includes('application/json')) {
    throw new UpstreamError('豆瓣要求完成安全验证，暂时无法读取资料。请稍后重试或手动填写。');
  }
  try {
    return await response.json();
  } catch {
    throw new UpstreamError('豆瓣返回了无法识别的资料，请稍后重试或手动填写。');
  }
}

async function searchRoute(url, fetchImpl) {
  const query = (url.searchParams.get('q') || '').trim();
  if (!query) return { status: 400, payload: { error: '请输入片名。' } };
  if (query.length > MAX_QUERY_LENGTH) return { status: 400, payload: { error: '搜索词太长了，请缩短片名后再试。' } };
  const encoded = encodeURIComponent(query);
  let results;
  try {
    const payload = await fetchDoubanJson(
      'https://m.douban.com/rexxar/api/v2/search?type=movie&q=' + encoded,
      'https://m.douban.com/search/',
      fetchImpl
    );
    results = normalizeDoubanSearch(payload);
  } catch (error) {
    if (!(error instanceof TemporaryUpstreamError)) throw error;
    const suggestions = await fetchDoubanJson(
      'https://movie.douban.com/j/subject_suggest?q=' + encoded,
      'https://movie.douban.com/',
      fetchImpl
    );
    if (!Array.isArray(suggestions)) throw error;
    // Share the same movie filtering, deduplication and poster validation as full search.
    const items = suggestions.map(item => ({
      target_type: item?.type,
      target_id: item?.id,
      target: { title: item?.title, year: item?.year, card_subtitle: item?.sub_title, cover_url: item?.img }
    }));
    results = normalizeDoubanSearch({ subjects: { items } });
    if (!results.length) throw error;
  }
  return { status: 200, payload: { results } };
}

async function movieRoute(id, fetchImpl) {
  if (!/^\d{1,12}$/.test(id)) return { status: 400, payload: { error: '电影编号无效。' } };
  const payload = await fetchDoubanJson(
    'https://m.douban.com/rexxar/api/v2/movie/' + id,
    'https://movie.douban.com/',
    fetchImpl
  );
  const movie = normalizeDoubanMovie(payload);
  if (!movie) return { status: 422, payload: { error: '这个豆瓣条目不是可自动填写的电影，请换一部电影或手动填写。' } };
  return { status: 200, payload: { movie } };
}

async function imageRoute(url, fetchImpl) {
  const source = url.searchParams.get('url') || '';
  if (!isDoubanImageUrl(source)) return json(400, { error: '海报地址无效。' });
  const failed = () => json(502, { error: '海报读取失败，请手动添加海报。' });
  const tooLarge = () => json(413, { error: '海报文件过大，请手动添加海报。' });
  try {
    const response = await fetchImpl(source, {
      headers: { ...DOUBAN_HEADERS, Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8', Referer: 'https://movie.douban.com/' },
      signal: AbortSignal.timeout(12000),
      // Both Node and Workers return redirects without following them in this mode.
      redirect: 'manual'
    });
    const type = response.headers.get('content-type') || '';
    if (!response.ok || !isDoubanImageUrl(response.url || source)
      || !/^image\/(?:jpeg|png|webp|gif|avif|apng)(?:;|$)/i.test(type) || !response.body) {
      await response.body?.cancel().catch(() => {});
      return failed();
    }
    if (Number(response.headers.get('content-length') || 0) > MAX_IMAGE_BYTES) {
      await response.body.cancel().catch(() => {});
      return tooLarge();
    }
    const chunks = [];
    let length = 0;
    const reader = response.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > MAX_IMAGE_BYTES) {
          await reader.cancel().catch(() => {});
          return tooLarge();
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    if (!length) return failed();
    const body = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new Response(body, {
      headers: {
        'Content-Type': type,
        'Content-Length': String(length),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=86400'
      }
    });
  } catch {
    return failed();
  }
}

async function route(url, method, fetchImpl) {
  if (method !== 'GET') return json(405, { error: '该接口只支持 GET 请求。' });
  try {
    if (url.pathname === '/api/douban/search') {
      const { status, payload } = await searchRoute(url, fetchImpl);
      return json(status, payload);
    }
    const movieMatch = /^\/api\/douban\/movie\/([^/]+)$/.exec(url.pathname);
    if (movieMatch) {
      const { status, payload } = await movieRoute(movieMatch[1], fetchImpl);
      return json(status, payload);
    }
    if (url.pathname === '/api/douban/image') return await imageRoute(url, fetchImpl);
    return json(404, { error: '接口不存在。' });
  } catch (error) {
    if (error instanceof UpstreamError) return json(error.status, { error: error.message });
    console.error('[api]', error);
    return json(500, { error: '搜索服务出错，请稍后重试或手动填写。' });
  }
}

export async function handleDoubanApi(url, { method = 'GET', origin, pagesOrigin = '', fetchImpl = globalThis.fetch } = {}) {
  if (pagesOrigin && url.pathname === '/health') {
    return method === 'GET' ? json(200, { ok: true }) : json(405, { error: '该接口只支持 GET 请求。' });
  }
  const allowed = !pagesOrigin || origin === pagesOrigin;
  const response = allowed ? await route(url, method, fetchImpl) : json(403, { error: '该来源不能使用搜索服务。' });
  if (pagesOrigin) {
    response.headers.set('Vary', 'Origin');
    if (allowed) {
      response.headers.set('Access-Control-Allow-Origin', pagesOrigin);
      if (response.ok && url.pathname === '/api/douban/image') response.headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
    }
  }
  return response;
}
