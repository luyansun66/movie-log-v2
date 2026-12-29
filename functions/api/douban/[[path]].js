import { handleDoubanApi } from '../../../douban-api.mjs';

export function onRequest({ request, env }) {
  return handleDoubanApi(new URL(request.url), {
    method: request.method,
    origin: request.headers.get('Origin'),
    pagesOrigin: env?.MOVIE_LOG_PAGES_ORIGIN || 'https://luyansun66.github.io'
  });
}
