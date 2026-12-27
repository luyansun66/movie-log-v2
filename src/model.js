import { normalizeFocalPoint } from './poster.js?v=20261226-105';

function requiredText(value, label) {
  const text = String(value ?? '').trim();
  if (!text) throw new Error(`${label}不能为空`);
  return text;
}

export function normalizeFilm(input) {
  const film = {
    id: requiredText(input?.id, '电影 ID'),
    title: requiredText(input?.title, '片名'),
    sortOrder: Number.isFinite(input?.sortOrder) ? input.sortOrder : 0,
    metadata: input?.metadata && typeof input.metadata === 'object' ? { ...input.metadata } : {}
  };
  if (Number.isInteger(input?.archiveNumber) && input.archiveNumber > 0) film.archiveNumber = input.archiveNumber;
  for (const key of ['year', 'releaseDate', 'posterUrl', 'posterDataUrl']) {
    if (input[key] !== undefined && input[key] !== null && input[key] !== '') film[key] = input[key];
  }
  const posterFocalPoint = normalizeFocalPoint(input.posterFocalPoint);
  if (posterFocalPoint) film.posterFocalPoint = posterFocalPoint;
  return film;
}

export function localDateString(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function isCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function normalizeViewing(input, now = new Date()) {
  const watchedOn = requiredText(input?.watchedOn, '观影日期');
  if (!isCalendarDate(watchedOn)) throw new Error('观影日期格式无效');
  if (watchedOn > localDateString(now)) throw new Error('观影日期不能是未来日期');
  const viewing = {
    id: requiredText(input?.id, '观影记录 ID'),
    filmId: requiredText(input?.filmId, '电影 ID'),
    watchedOn,
    createdAt: input?.createdAt || now.toISOString()
  };
  if (input?.rating !== undefined && input.rating !== null && input.rating !== '') {
    const rating = Number(input.rating);
    if (!Number.isFinite(rating)) throw new Error('评分格式无效');
    viewing.rating = rating;
  }
  for (const key of ['place', 'companions', 'reflection']) {
    const value = String(input?.[key] ?? '').trim();
    if (value) viewing[key] = value;
  }
  return viewing;
}

export function orderedFilms(films) {
  return films.map((film, index) => ({ film, index })).sort((a, b) => a.film.sortOrder - b.film.sortOrder || a.index - b.index).map(({ film }) => film);
}

export function newestViewingFirst(a, b) {
  return b.watchedOn.localeCompare(a.watchedOn) || (b.createdAt || '').localeCompare(a.createdAt || '');
}

export function earliestViewingFirst(a, b) {
  return String(a.watchedOn || '').localeCompare(String(b.watchedOn || ''))
    || String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
}

export function oldestViewingFirst(a, b) {
  return String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    || String(a.watchedOn || '').localeCompare(String(b.watchedOn || ''))
    || String(a.id || '').localeCompare(String(b.id || ''));
}

export function projectHistory(films, viewings) {
  // The first entry fixes card order. The latest viewing supplies the caption.
  const first = new Map();
  const latest = new Map();
  for (const viewing of viewings) {
    const original = first.get(viewing.filmId);
    if (!original || oldestViewingFirst(viewing, original) < 0) first.set(viewing.filmId, viewing);
    const current = latest.get(viewing.filmId);
    if (!current || newestViewingFirst(viewing, current) < 0) latest.set(viewing.filmId, viewing);
  }
  return films.flatMap(film => {
    const latestViewing = latest.get(film.id);
    return latestViewing ? [{ ...film, latestViewing }] : [];
  }).sort((a, b) => earliestViewingFirst(first.get(a.id), first.get(b.id)));
}
