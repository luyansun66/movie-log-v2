import { escapeHTML, filmPoster } from './dom.js?v=20261231-164';
import { formatCalendarDate } from './release-date.js?v=20261231-164';

const EMPTY_FILTERS = { year: '', genre: '', rating: '', place: '' };

const listValues = value => (Array.isArray(value) ? value : String(value ?? '').split(/[,，、\n]/))
  .map(item => String(item).trim()).filter(Boolean);

function normalizeText(value) {
  return String(value ?? '').normalize('NFKC').toLocaleLowerCase('zh-CN');
}

function compareLatest(a, b) {
  return String(b?.watchedOn || '').localeCompare(String(a?.watchedOn || ''))
    || String(b?.createdAt || '').localeCompare(String(a?.createdAt || ''));
}

export function createLibraryEntries(films, viewings) {
  const viewingsByFilm = new Map();
  for (const viewing of Array.isArray(viewings) ? viewings : []) {
    const list = viewingsByFilm.get(viewing.filmId);
    if (list) list.push(viewing); else viewingsByFilm.set(viewing.filmId, [viewing]);
  }
  return (Array.isArray(films) ? films : []).map((film, index) => {
    const records = viewingsByFilm.get(film.id) || [];
    const latestViewing = [...records].sort(compareLatest)[0] || null;
    const metadata = film.metadata || {};
    const searchable = [
      film.title, film.originalTitle, metadata.originalTitle,
      ...listValues(metadata.directors), ...listValues(metadata.cast),
      ...listValues(metadata.genres), ...listValues(metadata.countries),
      film.year, film.releaseDate,
      ...records.flatMap(viewing => [viewing.place, viewing.companions, viewing.reflection, viewing.watchedOn])
    ];
    return {
      film,
      viewings: records,
      latestViewing,
      index,
      haystack: normalizeText(searchable.filter(Boolean).join('\n')),
      titleText: normalizeText(film.title),
      originalTitleText: normalizeText(film.originalTitle || metadata.originalTitle)
    };
  });
}

function titleScore(entry, query, tokens) {
  if (entry.titleText === query) return 600;
  if (entry.originalTitleText && entry.originalTitleText === query) return 560;
  if (entry.titleText.startsWith(query)) return 500;
  if (entry.originalTitleText.startsWith(query)) return 460;
  if (entry.titleText.includes(query)) return 400;
  if (entry.originalTitleText.includes(query)) return 360;
  if (tokens.length && tokens.every(token => entry.titleText.includes(token) || entry.originalTitleText.includes(token))) return 300;
  return 0;
}

export function filterLibraryEntries(entries, { query = '', filters = {} } = {}) {
  const normalizedQuery = normalizeText(query).trim();
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  const selected = {
    year: String(filters.year || ''),
    genre: String(filters.genre || ''),
    rating: String(filters.rating || ''),
    place: String(filters.place || '')
  };
  const matched = entries.filter(entry => {
    if (tokens.some(token => !entry.haystack.includes(token))) return false;
    if (selected.genre && !listValues(entry.film.metadata?.genres).includes(selected.genre)) return false;
    if (selected.year || selected.rating || selected.place) {
      const viewingMatches = entry.viewings.some(viewing => {
        if (selected.year && !String(viewing.watchedOn || '').startsWith(selected.year + '-')) return false;
        if (selected.rating) {
          const rating = Number(viewing.rating);
          if (viewing.rating === '' || viewing.rating === null || viewing.rating === undefined
            || !Number.isFinite(rating) || rating < Number(selected.rating)) return false;
        }
        if (selected.place && String(viewing.place || '').trim() !== selected.place) return false;
        return true;
      });
      if (!viewingMatches) return false;
    }
    return true;
  });
  if (!tokens.length) return matched.sort((a, b) => a.index - b.index);
  return matched
    .map(entry => ({ entry, score: titleScore(entry, normalizedQuery, tokens) }))
    .sort((a, b) => b.score - a.score || compareLatest(a.entry.latestViewing, b.entry.latestViewing) || a.entry.index - b.entry.index)
    .map(({ entry }) => entry);
}

export function searchLibrary(films, viewings, options = {}) {
  return filterLibraryEntries(createLibraryEntries(films, viewings), options);
}

export function getLibraryFilterOptions(entries) {
  const years = new Set();
  const genreCounts = new Map();
  const placeCounts = new Map();
  let hasRatings = false;
  for (const entry of entries) {
    for (const genre of listValues(entry.film.metadata?.genres)) {
      genreCounts.set(genre, (genreCounts.get(genre) || 0) + 1);
    }
    for (const viewing of entry.viewings) {
      const year = String(viewing.watchedOn || '').slice(0, 4);
      if (/^\d{4}$/.test(year)) years.add(year);
      const place = String(viewing.place || '').trim();
      if (place) placeCounts.set(place, (placeCounts.get(place) || 0) + 1);
      if (viewing.rating !== '' && viewing.rating !== null && viewing.rating !== undefined && Number.isFinite(Number(viewing.rating))) hasRatings = true;
    }
  }
  const sortedCounts = counts => [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
    .map(([value]) => value);
  return {
    years: [...years].sort((a, b) => b.localeCompare(a)),
    genres: sortedCounts(genreCounts),
    places: sortedCounts(placeCounts),
    hasRatings
  };
}

const RATING_OPTIONS = [
  { value: '3', label: '3 星以上' },
  { value: '4', label: '4 星以上' },
  { value: '5', label: '5 星' }
];

const CLOSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
const SEARCH_ICON = '<svg class="library-search__field-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg>';

export function openLibrarySearchPanel({
  root, trigger, films = [], viewings = [], onOpenFilm, onClose, initialState
} = {}) {
  const app = document.querySelector('#app');
  const dock = document.querySelector('#tab-dock') || document.querySelector('#tab-bar');
  const previousInert = [app?.inert, dock?.inert];
  if (app) app.inert = true;
  if (dock) dock.inert = true;
  trigger?.setAttribute('aria-expanded', 'true');

  const overlay = document.createElement('section');
  overlay.className = 'library-search-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'library-search-title');
  overlay.innerHTML =
    '<div class="library-search__sheet">' +
      '<header class="library-search__header">' +
        '<h2 class="library-search__title" id="library-search-title">搜索片库</h2>' +
        '<button class="library-search__close" type="button" data-library-search-close aria-label="关闭搜索">' + CLOSE_ICON + '</button>' +
      '</header>' +
      '<div class="library-search__field">' +
        SEARCH_ICON +
        '<input class="library-search__input" id="library-search-input" type="search" placeholder="搜索片名、导演、主演、地点" aria-label="搜索片库" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">' +
      '</div>' +
      '<div class="library-search__filters" data-library-filters></div>' +
      '<div class="library-search__summary"><span data-library-summary role="status" aria-live="polite"></span><button class="library-search__clear" type="button" data-library-clear hidden>清除条件</button></div>' +
      '<div class="library-search__results" data-library-results></div>' +
    '</div>';
  root.append(overlay);

  const input = overlay.querySelector('#library-search-input');
  const filtersEl = overlay.querySelector('[data-library-filters]');
  const summaryEl = overlay.querySelector('[data-library-summary]');
  const clearButton = overlay.querySelector('[data-library-clear]');
  const resultsEl = overlay.querySelector('[data-library-results]');
  const closeButton = overlay.querySelector('[data-library-search-close]');
  const state = {
    query: initialState?.query || '',
    filters: { ...EMPTY_FILTERS, ...(initialState?.filters || {}) }
  };
  input.value = state.query;
  let entries = createLibraryEntries(films, viewings);
  let closed = false;
  let debounceTimer = 0;
  let composing = false;

  const hasConditions = () => Boolean(state.query.trim() || Object.values(state.filters).some(Boolean));

  const renderFilters = () => {
    const options = getLibraryFilterOptions(entries);
    if (state.filters.year && !options.years.includes(state.filters.year)) state.filters.year = '';
    if (state.filters.genre && !options.genres.includes(state.filters.genre)) state.filters.genre = '';
    if (state.filters.place && !options.places.includes(state.filters.place)) state.filters.place = '';
    if (state.filters.rating && !options.hasRatings) state.filters.rating = '';
    const chip = (name, value, label) =>
      '<button class="library-filter-chip" type="button" data-filter-name="' + name + '" data-filter-value="' + escapeHTML(value) + '" aria-pressed="' + String(state.filters[name] === value) + '">' + escapeHTML(label) + '</button>';
    const group = (name, label, values) => {
      if (!values.length) return '';
      return '<div class="library-filter-group" role="group" aria-label="' + escapeHTML(label) + '">' +
        '<span class="library-filter-label" aria-hidden="true">' + escapeHTML(label) + '</span>' +
        '<div class="library-filter-options">' + chip(name, '', '全部') + values.map(item => chip(name, item.value, item.label)).join('') + '</div>' +
      '</div>';
    };
    filtersEl.innerHTML =
      group('year', '观看年份', options.years.map(year => ({ value: year, label: year }))) +
      group('genre', '电影类型', options.genres.map(genre => ({ value: genre, label: genre }))) +
      group('rating', '我的评分', options.hasRatings ? RATING_OPTIONS : []) +
      group('place', '观看地点', options.places.map(place => ({ value: place, label: place })));
  };

  const resultMarkup = entry => {
    const film = entry.film;
    const metadata = film.metadata || {};
    const directors = listValues(metadata.directors);
    const cast = listValues(metadata.cast);
    const year = String(film.year || (film.releaseDate ? String(film.releaseDate).slice(0, 4) : '')).trim();
    const meta = [
      directors.length ? '导演 ' + directors.slice(0, 2).join('、') : '',
      cast.length ? '主演 ' + cast.slice(0, 3).join('、') : ''
    ].filter(Boolean).join(' · ');
    const latest = entry.latestViewing;
    const viewingText = latest
      ? '最近观看 ' + [formatCalendarDate(latest.watchedOn) || latest.watchedOn, latest.place].filter(Boolean).join(' · ') + (entry.viewings.length > 1 ? ' · 看过 ' + entry.viewings.length + ' 次' : '')
      : '尚未观看';
    return '<li><button class="library-result" type="button" data-search-film-id="' + escapeHTML(film.id) + '" aria-label="' + escapeHTML('打开《' + film.title + '》详情') + '">' +
      '<span class="library-result__poster">' + filmPoster(film, 'library-result__poster-image') + '</span>' +
      '<span class="library-result__body">' +
        '<span class="library-result__title">' + escapeHTML(film.title) + (year ? ' <span class="library-result__year">' + escapeHTML(year) + '</span>' : '') + '</span>' +
        (meta ? '<span class="library-result__meta">' + escapeHTML(meta) + '</span>' : '') +
        '<span class="library-result__viewing">' + escapeHTML(viewingText) + '</span>' +
      '</span>' +
      '<span class="library-result__chevron" aria-hidden="true">›</span>' +
    '</button></li>';
  };

  const renderResults = () => {
    const matched = filterLibraryEntries(entries, state);
    const conditions = hasConditions();
    if (!entries.length) {
      summaryEl.textContent = '片库还是空的';
      resultsEl.innerHTML = '<div class="library-search__empty"><p>片库里还没有电影，先添加一部吧。</p></div>';
    } else if (!matched.length) {
      summaryEl.textContent = '没有找到匹配的电影';
      resultsEl.innerHTML = '<div class="library-search__empty"><p>换个片名、导演或关键词试试。</p>' +
        (conditions ? '<button type="button" data-library-empty-clear>清除搜索和筛选</button>' : '') + '</div>';
    } else {
      summaryEl.textContent = conditions ? '找到 ' + matched.length + ' 部电影' : '共 ' + matched.length + ' 部电影';
      resultsEl.innerHTML = '<ul class="library-search__list">' + matched.map(resultMarkup).join('') + '</ul>';
    }
    clearButton.hidden = !conditions;
  };

  const applySearch = () => {
    clearTimeout(debounceTimer);
    debounceTimer = 0;
    renderResults();
  };
  const scheduleSearch = () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(applySearch, 120);
  };
  const clearConditions = () => {
    state.query = '';
    state.filters = { ...EMPTY_FILTERS };
    input.value = '';
    renderFilters();
    applySearch();
    input.focus({ preventScroll: true });
  };
  const syncPressed = () => {
    filtersEl.querySelectorAll('[data-filter-name]').forEach(chip => {
      chip.setAttribute('aria-pressed', String(state.filters[chip.dataset.filterName] === chip.dataset.filterValue));
    });
  };

  const close = ({ restoreFocus = true } = {}) => {
    if (closed) return;
    closed = true;
    clearTimeout(debounceTimer);
    overlay.remove();
    if (app) app.inert = previousInert[0];
    if (dock) dock.inert = previousInert[1];
    trigger?.setAttribute('aria-expanded', 'false');
    onClose?.();
    if (restoreFocus) trigger?.focus?.({ preventScroll: true });
  };
  const update = (nextFilms, nextViewings) => {
    const focusedId = document.activeElement instanceof Element
      ? document.activeElement.closest('[data-search-film-id]')?.dataset.searchFilmId
      : '';
    entries = createLibraryEntries(nextFilms, nextViewings);
    renderFilters();
    applySearch();
    if (focusedId) resultsEl.querySelector('[data-search-film-id="' + CSS.escape(focusedId) + '"]')?.focus({ preventScroll: true });
  };
  const focusResult = filmId => {
    const button = resultsEl.querySelector('[data-search-film-id="' + CSS.escape(filmId || '') + '"]');
    if (button) button.focus({ preventScroll: true }); else input.focus({ preventScroll: true });
  };

  input.addEventListener('input', () => {
    state.query = input.value;
    if (!composing) scheduleSearch();
  });
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; state.query = input.value; scheduleSearch(); });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      state.query = input.value;
      applySearch();
    }
  });
  filtersEl.addEventListener('click', event => {
    const chip = event.target.closest('[data-filter-name]');
    if (!chip) return;
    const name = chip.dataset.filterName;
    const value = chip.dataset.filterValue;
    state.filters[name] = state.filters[name] === value ? '' : value;
    syncPressed();
    applySearch();
  });
  resultsEl.addEventListener('click', event => {
    if (event.target.closest('[data-library-empty-clear]')) { clearConditions(); return; }
    const button = event.target.closest('[data-search-film-id]');
    if (!button) return;
    const entry = entries.find(item => item.film.id === button.dataset.searchFilmId);
    if (entry) onOpenFilm?.(entry.film, button);
  });
  clearButton.addEventListener('click', clearConditions);
  closeButton.addEventListener('click', () => close());
  overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...overlay.querySelectorAll('button, input, [href], [tabindex]:not([tabindex="-1"])')]
      .filter(element => !element.disabled && !element.hidden && element.getClientRects().length);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first) return;
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });

  renderFilters();
  renderResults();
  input.focus({ preventScroll: true });

  return {
    overlay,
    close,
    update,
    focus: () => input.focus({ preventScroll: true }),
    focusResult,
    setInert(value) { overlay.inert = Boolean(value); },
    isOpen: () => !closed
  };
}
