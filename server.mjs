import http from 'node:http';
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { handleDoubanApi } from './douban-api.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 4174;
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

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(text);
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
      if (url.pathname.startsWith('/api/') || (pagesOrigin && url.pathname === '/health')) {
        const response = await handleDoubanApi(url, {
          method: req.method, origin: req.headers.origin, pagesOrigin, fetchImpl
        });
        const body = Buffer.from(await response.arrayBuffer());
        res.writeHead(response.status, { ...Object.fromEntries(response.headers), 'content-length': body.length });
        res.end(body);
        return;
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
