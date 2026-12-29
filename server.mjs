import http from 'node:http';
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDoubanImageUrl, normalizeDoubanMovie, normalizeDoubanSearch } from './src/douban.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 4174;
const MAX_QUERY_LENGTH = 80;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const DOUBAN_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'zh-CN,zh;q=0.9'
};

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.webp': 'image/webp'
};

class UpstreamError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(text);
}

async function fetchDoubanJson(url, referer, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { ...DOUBAN_HEADERS, Referer: referer },
      signal: AbortSignal.timeout(10000)
    });
  } catch {
    throw new UpstreamError('无法连接豆瓣或等待超时，请稍后重试或手动填写。');
  }
  if (response.status === 404) throw new UpstreamError('豆瓣上没有找到这个电影条目。', 404);
  if (!response.ok) throw new UpstreamError('豆瓣暂时没有返回资料，请稍后重试或手动填写。');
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
  const payload = await fetchDoubanJson(
    'https://m.douban.com/rexxar/api/v2/search?type=movie&q=' + encodeURIComponent(query),
    'https://m.douban.com/search/',
    fetchImpl
  );
  return { status: 200, payload: { results: normalizeDoubanSearch(payload) } };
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

async function imageRoute(url, res, fetchImpl) {
  const source = url.searchParams.get('url') || '';
  if (!isDoubanImageUrl(source)) return sendJson(res, 400, { error: '海报地址无效。' });
  let response;
  try {
    response = await fetchImpl(source, {
      headers: { ...DOUBAN_HEADERS, Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8', Referer: 'https://movie.douban.com/' },
      signal: AbortSignal.timeout(12000),
      redirect: 'error'
    });
  } catch {
    return sendJson(res, 502, { error: '海报读取失败，请手动添加海报。' });
  }
  if (!response.ok || !isDoubanImageUrl(response.url || source)) return sendJson(res, 502, { error: '海报读取失败，请手动添加海报。' });
  const type = response.headers.get('content-type') || '';
  if (!/^image\/(?:jpeg|png|webp|gif|avif|apng)(?:;|$)/i.test(type)) {
    await response.body?.cancel().catch(() => {});
    return sendJson(res, 502, { error: '海报读取失败，请手动添加海报。' });
  }
  const chunks = [];
  let length = 0;
  try {
    if (Number(response.headers.get('content-length') || 0) > MAX_IMAGE_BYTES) {
      await response.body?.cancel();
      return sendJson(res, 413, { error: '海报文件过大，请手动添加海报。' });
    }
    for await (const chunk of response.body || []) {
      length += chunk.byteLength;
      if (length > MAX_IMAGE_BYTES) return sendJson(res, 413, { error: '海报文件过大，请手动添加海报。' });
      chunks.push(chunk);
    }
  } catch {
    return sendJson(res, 502, { error: '海报读取失败，请手动添加海报。' });
  }
  if (!length) return sendJson(res, 502, { error: '海报读取失败，请手动添加海报。' });
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': length,
    'X-Content-Type-Options': 'nosniff',
    ...(res.hasHeader('Access-Control-Allow-Origin') ? { 'Cross-Origin-Resource-Policy': 'cross-origin' } : {}),
    'Cache-Control': 'public, max-age=86400'
  });
  res.end(Buffer.concat(chunks, length));
}

async function apiRoute(req, res, url, fetchImpl) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: '该接口只支持 GET 请求。' });
  try {
    if (url.pathname === '/api/douban/search') {
      const result = await searchRoute(url, fetchImpl);
      return sendJson(res, result.status, result.payload);
    }
    const movieMatch = /^\/api\/douban\/movie\/([^/]+)$/.exec(url.pathname);
    if (movieMatch) {
      const result = await movieRoute(movieMatch[1], fetchImpl);
      return sendJson(res, result.status, result.payload);
    }
    if (url.pathname === '/api/douban/image') return imageRoute(url, res, fetchImpl);
    return sendJson(res, 404, { error: '接口不存在。' });
  } catch (error) {
    if (error instanceof UpstreamError) return sendJson(res, error.status, { error: error.message });
    console.error('[api]', error);
    if (!res.headersSent) return sendJson(res, 500, { error: '搜索服务出错，请稍后重试或手动填写。' });
    res.end();
  }
}

async function staticRoute(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method Not Allowed');
  let relative;
  try { relative = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html'; }
  catch { return sendText(res, 400, 'Bad Request'); }
  if (relative.split('/').some(part => part === '..' || part.startsWith('.'))) return sendText(res, 404, 'Not Found');
  const filePath = path.resolve(ROOT, relative);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) return sendText(res, 404, 'Not Found');
  let info;
  try { info = await stat(filePath); } catch { return sendText(res, 404, 'Not Found'); }
  if (!info.isFile()) return sendText(res, 404, 'Not Found');
  let body;
  try { body = await readFile(filePath); } catch { return sendText(res, 404, 'Not Found'); }
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
    'Content-Length': body.length,
    'Cache-Control': 'no-cache'
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

export function createMovieLogServer({ fetchImpl = globalThis.fetch, pagesOrigin = '' } = {}) {
  return http.createServer(async (req, res) => {
    try {
      let url;
      try { url = new URL(req.url, 'http://localhost'); } catch { return sendText(res, 400, 'Bad Request'); }
      if (pagesOrigin && url.pathname === '/health' && req.method === 'GET') return sendJson(res, 200, { ok: true });
      if (url.pathname.startsWith('/api/')) {
        if (pagesOrigin) {
          res.setHeader('Vary', 'Origin');
          if (req.headers.origin !== pagesOrigin) return sendJson(res, 403, { error: '该来源不能使用搜索服务。' });
          res.setHeader('Access-Control-Allow-Origin', pagesOrigin);
        }
        return await apiRoute(req, res, url, fetchImpl);
      }
      if (pagesOrigin) return sendText(res, 404, 'Not Found');
      return await staticRoute(req, res, url);
    } catch (error) {
      console.error('[server]', error);
      if (!res.headersSent) return sendText(res, 500, 'Internal Server Error');
      res.end();
    }
  });
}

export function startServer({ host = process.env.HOST || DEFAULT_HOST, port = Number(process.env.PORT) || DEFAULT_PORT } = {}) {
  const server = createMovieLogServer({ pagesOrigin: process.env.MOVIE_LOG_PAGES_ORIGIN });
  server.listen(port, host, () => {
    console.log(`幕间已启动：http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}/`);
    console.log('联网搜索是豆瓣非官方实验功能，仅供个人低频使用。');
  });
  server.on('error', error => {
    console.error('启动失败：' + error.message);
    process.exitCode = 1;
  });
  return server;
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) startServer();
