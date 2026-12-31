export const JOURNEY_COUNTRY_PREVIEW_COUNT = 5;

function toggleLabel(count, expanded) {
  return expanded ? '收起国家列表' : '展开全部 ' + count + ' 个国家';
}

export function countryToggleMarkup(listId, count, expanded = false) {
  if (count <= JOURNEY_COUNTRY_PREVIEW_COUNT) return '';
  return '<button class="stats-journey__toggle" type="button" data-stats-journey-toggle aria-expanded="' + expanded + '" aria-controls="' + listId + '">' +
    '<span data-stats-journey-toggle-label>' + toggleLabel(count, expanded) + '</span>' +
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>' +
  '</button>';
}

export function toggleCountryRows(button) {
  const expanded = button.getAttribute('aria-expanded') !== 'true';
  const rows = document.getElementById(button.getAttribute('aria-controls')).children;
  for (let index = JOURNEY_COUNTRY_PREVIEW_COUNT; index < rows.length; index++) {
    rows[index].hidden = !expanded;
  }
  button.setAttribute('aria-expanded', String(expanded));
  button.querySelector('[data-stats-journey-toggle-label]').textContent = toggleLabel(rows.length, expanded);
  return expanded;
}
