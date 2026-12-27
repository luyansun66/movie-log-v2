import { COUNTRY_ALIASES, COUNTRY_LABELS } from './world-map-data.js?v=20261226-116';

export const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

const pad = value => String(value).padStart(2, '0');

function listValues(value) {
  if (Array.isArray(value)) return value.map(item => String(item).trim()).filter(Boolean);
  return String(value ?? '').split(/[,，、\n]/).map(item => item.trim()).filter(Boolean);
}

export function normalizeCountryKey(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function releaseYear(film) {
  const match = /^(\d{4})/.exec(String(film?.releaseDate || film?.year || '').trim());
  return match ? Number(match[1]) : null;
}

export function shiftMonth(year, month, delta) {
  const date = new Date(year, month - 1 + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}

export function getPeriodViewings(films, viewings, { year, month = null } = {}) {
  const filmById = new Map((films || []).map(film => [film.id, film]));
  const prefix = String(year) + '-' + (month ? pad(month) + '-' : '');
  return (viewings || []).filter(viewing => String(viewing.watchedOn || '').startsWith(prefix))
    .map(viewing => ({ viewing, film: filmById.get(viewing.filmId) }))
    .filter(entry => entry.film);
}

export function getAllViewingEntries(films, viewings) {
  const filmById = new Map((films || []).map(film => [film.id, film]));
  return (viewings || [])
    .map(viewing => ({ viewing, film: filmById.get(viewing.filmId) }))
    .filter(entry => entry.film);
}

export function buildMonthGrid(year, month) {
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells = Array(firstWeekday).fill(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({ day, date: year + '-' + pad(month) + '-' + pad(day) });
  }
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));
  return weeks;
}

export function availableYears(viewings, currentYear) {
  const years = new Set([Number(currentYear)]);
  for (const viewing of viewings || []) {
    const match = /^(\d{4})-/.exec(String(viewing.watchedOn || ''));
    if (match) years.add(Number(match[1]));
  }
  const min = Math.min(...years);
  const max = Math.max(...years);
  const result = [];
  for (let year = max; year >= min; year -= 1) result.push(year);
  return result;
}

export function summarizeAge(entries) {
  const eligible = [];
  for (const entry of entries) {
    const filmYear = releaseYear(entry.film);
    const watchedYear = Number(String(entry.viewing.watchedOn || '').slice(0, 4));
    if (!filmYear || !Number.isFinite(watchedYear)) continue;
    eligible.push({ ...entry, releaseYear: filmYear, age: Math.max(0, watchedYear - filmYear) });
  }
  if (!eligible.length) {
    return { eligibleCount: 0, average: null, averageReleaseYear: null, oldest: null, decades: [] };
  }
  const average = eligible.reduce((sum, entry) => sum + entry.age, 0) / eligible.length;
  const averageReleaseYear = eligible.reduce((sum, entry) => sum + entry.releaseYear, 0) / eligible.length;
  const oldest = [...eligible].sort((a, b) =>
    a.releaseYear - b.releaseYear
    || String(b.viewing.watchedOn || '').localeCompare(String(a.viewing.watchedOn || ''))
    || String(b.viewing.createdAt || '').localeCompare(String(a.viewing.createdAt || ''))
  )[0];
  const counts = new Map();
  for (const entry of eligible) {
    const decade = Math.floor(entry.releaseYear / 10) * 10;
    counts.set(decade, (counts.get(decade) || 0) + 1);
  }
  const decades = [];
  const minDecade = Math.min(...counts.keys());
  const maxDecade = Math.max(...counts.keys());
  for (let decade = minDecade; decade <= maxDecade; decade += 10) {
    decades.push({ decade, count: counts.get(decade) || 0 });
  }
  return { eligibleCount: eligible.length, average, averageReleaseYear, oldest, decades };
}

export function summarizePeriod(films, viewings, { year, month = null } = {}) {
  const entries = getPeriodViewings(films, viewings, { year, month });
  return {
    entries,
    viewingCount: entries.length,
    dayCount: new Set(entries.map(entry => entry.viewing.watchedOn)).size,
    age: summarizeAge(entries)
  };
}

export function summarizeAll(films, viewings) {
  const entries = getAllViewingEntries(films, viewings);
  return {
    entries,
    viewingCount: entries.length,
    dayCount: new Set(entries.map(entry => entry.viewing.watchedOn)).size,
    age: summarizeAge(entries)
  };
}

const CHINA_SUBREGIONS = ['中国大陆', '中国香港', '中国台湾'];
const CHINA_SUBREGION_ALIASES = new Map([
  ['中国大陆', '中国大陆'], ['中国大陆地区', '中国大陆'], ['mainland china', '中国大陆'],
  ['中国香港', '中国香港'], ['香港', '中国香港'], ['hong kong', '中国香港'],
  ['中国台湾', '中国台湾'], ['中国台湾省', '中国台湾'], ['中国台湾地区', '中国台湾'],
  ['台湾', '中国台湾'], ['台湾省', '中国台湾'], ['taiwan', '中国台湾'], ['republic of china', '中国台湾']
]);

function chinaSubregion(label) {
  return CHINA_SUBREGION_ALIASES.get(normalizeCountryKey(label)) || String(label).trim();
}

export function summarizeCountries(films, viewings, {
  aliases = COUNTRY_ALIASES,
  labels = COUNTRY_LABELS
} = {}) {
  const filmById = new Map((films || []).map(film => [film.id, film]));
  const groups = new Map();
  const unmappedLabels = new Set();
  const unmappedFilms = new Set();
  for (const viewing of viewings || []) {
    const film = filmById.get(viewing.filmId);
    if (!film) continue;
    const regionsThisViewing = new Set();
    const subregionsThisViewing = new Set();
    for (const rawLabel of listValues(film.metadata?.countries)) {
      const region = aliases[normalizeCountryKey(rawLabel)];
      if (!region) {
        unmappedLabels.add(rawLabel);
        unmappedFilms.add(film.id);
        continue;
      }
      regionsThisViewing.add(region);
      if (region === 'CN') subregionsThisViewing.add(chinaSubregion(rawLabel));
      let group = groups.get(region);
      if (!group) {
        group = {
          region,
          label: labels[region] || rawLabel,
          films: new Set(),
          viewingCount: 0,
          subregions: new Map(region === 'CN'
            ? CHINA_SUBREGIONS.map(label => [label, { label, films: new Set(), viewingCount: 0 }])
            : [])
        };
        groups.set(region, group);
      }
      group.films.add(film.id);
      if (region === 'CN') {
        const name = chinaSubregion(rawLabel);
        let subregion = group.subregions.get(name);
        if (!subregion) {
          subregion = { label: name, films: new Set(), viewingCount: 0 };
          group.subregions.set(name, subregion);
        }
        subregion.films.add(film.id);
      }
    }
    for (const region of regionsThisViewing) {
      const group = groups.get(region);
      group.viewingCount += 1;
      if (region === 'CN') {
        for (const name of subregionsThisViewing) group.subregions.get(name).viewingCount += 1;
      }
    }
  }
  const result = [...groups.values()].map(group => ({
    region: group.region,
    label: group.region === 'CN' ? '中国' : group.label,
    filmCount: group.films.size,
    filmIds: [...group.films],
    viewingCount: group.viewingCount,
    subregions: [...group.subregions.values()]
      .map(subregion => ({ label: subregion.label, filmCount: subregion.films.size, viewingCount: subregion.viewingCount }))
      .sort((a, b) => {
        const order = CHINA_SUBREGIONS.indexOf(a.label) - CHINA_SUBREGIONS.indexOf(b.label);
        return order || a.label.localeCompare(b.label, 'zh-CN');
      })
  })).sort((a, b) => b.filmCount - a.filmCount || b.viewingCount - a.viewingCount || a.label.localeCompare(b.label, 'zh-CN'));
  return {
    groups: result,
    regionCount: result.length,
    unmapped: { labels: [...unmappedLabels], filmCount: unmappedFilms.size }
  };
}
