export const DOUBAN_SEARCH_LIMIT = 8;
export const DOUBAN_CAST_LIMIT = 5;

const text = value => value === undefined || value === null ? '' : String(value).trim();

function uniqueNames(values, limit = Infinity) {
  const seen = new Set();
  const names = [];
  for (const value of Array.isArray(values) ? values : []) {
    const name = typeof value === 'string' ? value.trim() : text(value?.name);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    names.push(name);
    if (names.length >= limit) break;
  }
  return names;
}

function isValidDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function isDoubanImageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && !url.username && !url.password
      && (url.hostname === 'doubanio.com' || url.hostname.endsWith('.doubanio.com'));
  } catch { return false; }
}

export function doubanImageProxyUrl(value) {
  return isDoubanImageUrl(value) ? '/api/douban/image?url=' + encodeURIComponent(value) : '';
}

/**
 * Douban's mobile payload occasionally only carries a later re-release in
 * `pubdate` (for example, a 1994 film with only a 2026 mainland date). Only
 * accept a date from the film's release year so that a re-release is not
 * silently written into the archive as its original release date.
 */
export function parseDoubanReleaseDate(pubdate, year = '') {
  const entries = Array.isArray(pubdate) ? pubdate : [pubdate];
  const dates = [];
  for (const entry of entries) {
    for (const match of text(entry).matchAll(/\d{4}-\d{2}-\d{2}/g)) {
      if (isValidDate(match[0])) dates.push(match[0]);
    }
  }
  const filmYear = text(year);
  const sameYear = dates.filter(date => !filmYear || date.startsWith(filmYear + '-'));
  return sameYear.sort()[0] || '';
}

export function normalizeDoubanSearch(payload, limit = DOUBAN_SEARCH_LIMIT) {
  const items = payload?.subjects?.items;
  if (!Array.isArray(items)) return [];
  const results = [];
  const seen = new Set();
  for (const item of items) {
    if (item?.target_type !== 'movie') continue;
    const target = item.target || {};
    const id = text(item.target_id ?? target.id);
    const title = text(target.title);
    if (!/^\d+$/.test(id) || !title || seen.has(id)) continue;
    seen.add(id);
    const poster = text(target.cover_url);
    results.push({
      id,
      title,
      year: text(target.year),
      subtitle: text(target.card_subtitle),
      poster: isDoubanImageUrl(poster) ? poster : ''
    });
    if (results.length >= limit) break;
  }
  return results;
}

export function normalizeDoubanMovie(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const id = text(payload.id);
  const title = text(payload.title);
  if (!/^\d+$/.test(id) || !title) return null;
  const type = text(payload.type || payload.subtype);
  if (type && type !== 'movie') return null;
  const year = text(payload.year);
  const originalTitle = text(payload.original_title);
  const poster = text(payload.pic?.large) || text(payload.pic?.normal) || text(payload.cover_url);
  return {
    id,
    title,
    originalTitle: originalTitle && originalTitle !== title ? originalTitle : '',
    year,
    directors: uniqueNames(payload.directors),
    cast: uniqueNames(payload.actors, DOUBAN_CAST_LIMIT),
    genres: uniqueNames(payload.genres),
    countries: uniqueNames(payload.countries),
    releaseDate: parseDoubanReleaseDate(payload.pubdate, year) || parseDoubanReleaseDate(payload.release_date, year),
    poster: isDoubanImageUrl(poster) ? poster : '',
    url: 'https://movie.douban.com/subject/' + id + '/'
  };
}

export function doubanAutofillValues(movie) {
  const releaseDate = text(movie?.releaseDate);
  return {
    title: text(movie?.title),
    originalTitle: text(movie?.originalTitle),
    directors: (movie?.directors || []).join('、'),
    cast: (movie?.cast || []).join('、'),
    genres: (movie?.genres || []).join('、'),
    countries: (movie?.countries || []).join('、'),
    releaseDate,
    year: releaseDate ? '' : text(movie?.year)
  };
}

const SEARCH_UNAVAILABLE = '联网搜索服务不可用，请确认已用 node server.mjs 启动应用。';

async function doubanJson(path, { signal } = {}) {
  let response;
  try {
    response = await fetch(path, { signal, headers: { Accept: 'application/json' }, cache: 'no-store' });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new Error(SEARCH_UNAVAILABLE);
  }
  let payload;
  try {
    if (!(response.headers.get('content-type') || '').includes('application/json')) throw new Error('not json');
    payload = await response.json();
  } catch {
    throw new Error(SEARCH_UNAVAILABLE);
  }
  if (!response.ok) throw new Error(text(payload?.error) || '搜索暂时不可用，请稍后重试或手动填写。');
  return payload;
}

export async function searchDouban(query, options = {}) {
  const q = text(query);
  if (!q) throw new Error('请输入片名。');
  const payload = await doubanJson('/api/douban/search?q=' + encodeURIComponent(q), options);
  return Array.isArray(payload?.results) ? payload.results : [];
}

export async function getDoubanMovie(id, options = {}) {
  const movieId = text(id);
  if (!/^\d+$/.test(movieId)) throw new Error('电影编号无效。');
  const payload = await doubanJson('/api/douban/movie/' + encodeURIComponent(movieId), options);
  if (!payload?.movie) throw new Error('没有读到这部电影的资料，请稍后重试。');
  return payload.movie;
}
