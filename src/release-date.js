const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEAR = /^(?:18|19|20|21)\d{2}/;
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });

export function formatCalendarDate(value) {
  const match = String(value ?? '').match(ISO_DATE);
  if (!match) return '';
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return '';
  return dateFormatter.format(date);
}

export function releaseDateLabel(film) {
  return formatCalendarDate(film?.releaseDate)
    || formatCalendarDate(film?.year)
    || String(film?.year ?? '').match(YEAR)?.[0]
    || '';
}

export function releaseDateInputValue(film) {
  for (const value of [film?.releaseDate, film?.year]) {
    if (formatCalendarDate(value)) return String(value);
  }
  return '';
}
