import { escapeHTML, filmPoster, icon } from './dom.js?v=20261230-151';
import { formatCalendarDate } from './release-date.js?v=20261230-151';
import { localDateString } from './model.js?v=20261230-151';
import { COUNTRY_ALIASES, COUNTRY_LABELS } from './world-map-data.js?v=20261230-151';
import { openGlobeExplorer } from './globe-explorer.js?v=20261230-151';
import { createGlobeRenderer, globeInitialRotation } from './globe-engine.js?v=20261230-151';
import {
  availableYears,
  buildMonthGrid,
  getPeriodViewings,
  summarizeAll,
  summarizeCountries,
  summarizePeriod,
  WEEKDAY_LABELS
} from './statistics.js?v=20261230-151';

const pad = value => String(value).padStart(2, '0');
const MONTH_NAMES = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
const BACK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';

export const JOURNEY_COUNTRY_PREVIEW_COUNT = 5;

export function journeyCountryRowsMarkup(groups, { expanded = false } = {}) {
  const collapsible = groups.length > JOURNEY_COUNTRY_PREVIEW_COUNT;
  const hideExtra = collapsible && !expanded;
  const rows = groups.map((group, index) => {
    const visibleSubregions = group.subregions.filter(subregion => subregion.filmCount > 0);
    const subregions = visibleSubregions.length
      ? '<span class="stats-journey__subregions">' + visibleSubregions.map(subregion =>
          escapeHTML(subregion.label) + ' ' + subregion.filmCount + ' 部').join(' · ') + '</span>'
      : '';
    const hidden = hideExtra && index >= JOURNEY_COUNTRY_PREVIEW_COUNT ? ' hidden' : '';
    return '<div class="stats-journey__row" role="listitem"' + hidden + '>' +
      '<span class="stats-journey__name">' + escapeHTML(group.label) + '</span>' +
      '<span class="stats-journey__count">' + group.filmCount + ' 部 · ' + group.viewingCount + ' 场</span>' +
      subregions +
    '</div>';
  }).join('');
  if (!rows) return '';
  const toggle = collapsible
    ? '<button class="stats-journey__toggle" type="button" data-stats-journey-toggle aria-expanded="' + (expanded ? 'true' : 'false') + '" aria-controls="stats-journey-countries">' +
        '<span data-stats-journey-toggle-label>' + (expanded ? '收起国家列表' : '展开全部 ' + groups.length + ' 个国家') + '</span>' +
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>' +
      '</button>'
    : '';
  return '<div class="stats-journey__rows" id="stats-journey-countries" role="list">' + rows + '</div>' + toggle;
}

function formatAge(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function renderAge(age) {
  const header = '<section class="stats-card stats-age" aria-labelledby="stats-age-title">' +
    '<header class="stats-card__head"><h2 id="stats-age-title">片龄</h2>' +
      '<span class="stats-card__eyebrow">全部观影 · ' + age.eligibleCount + ' 场</span></header>';
  const note = '<p class="stats-age__note">片龄 = 观看年份 − 上映年份，最低为 0 年。</p>';
  if (!age.eligibleCount) {
    return header + '<p class="stats-card__empty">还没有可以计算片龄的观影记录。</p>' + note + '</section>';
  }
  const maxCount = Math.max(...age.decades.map(item => item.count));
  const bars = age.decades.map(({ decade, count }) =>
    '<div class="stats-age__group' + (count === maxCount ? ' is-peak' : '') + '" title="' + decade + '–' + (decade + 9) + ' 年 · ' + count + ' 场">' +
      '<strong>' + count + '</strong>' +
      '<span class="stats-age__bar" style="height:' + (count / maxCount * 100) + '%"></span>' +
      '<span class="stats-age__range">' + decade + 's</span>' +
    '</div>'
  ).join('');
  const description = age.decades.map(({ decade, count }) => decade + ' 至 ' + (decade + 9) + ' 年 ' + count + ' 场').join('，');
  const { film, releaseYear, viewing } = age.oldest;
  const watchedYear = String(viewing.watchedOn).slice(0, 4);
  return header +
    '<div class="stats-age__average"><strong class="stats-age__number">' + formatAge(age.average) + '</strong> 年</div>' +
    '<p class="stats-age__label">平均片龄</p>' +
    note +
    '<div class="stats-age__chart-head"><span>上映年代分布</span><span>观影场次</span></div>' +
    '<div class="stats-age__scroll">' +
      '<div class="stats-age__chart" role="img" aria-label="上映年代分布，' + description + '">' + bars + '</div>' +
    '</div>' +
    '<div class="stats-age__oldest">' +
      '<div class="stats-age__cover" aria-hidden="true">' + filmPoster(film, 'stats-age__poster') + '</div>' +
      '<div class="stats-age__details">' +
        '<span>上映最早的一部</span>' +
        '<strong>' + escapeHTML(film.title) + '</strong>' +
        '<span>' + releaseYear + ' 年上映 · ' + watchedYear + ' 年观看</span>' +
      '</div>' +
    '</div>' +
  '</section>';
}

function weekdayName(date) {
  const [year, month, day] = String(date).split('-').map(Number);
  return '星期' + WEEKDAY_LABELS[new Date(year, month - 1, day).getDay()];
}

function compareDayEntries(a, b) {
  return String(a.viewing.createdAt || '').localeCompare(String(b.viewing.createdAt || ''))
    || String(a.viewing.id || '').localeCompare(String(b.viewing.id || ''));
}

function groupByDate(entries) {
  const byDate = new Map();
  for (const entry of entries) {
    const date = entry.viewing.watchedOn;
    const list = byDate.get(date);
    if (list) list.push(entry); else byDate.set(date, [entry]);
  }
  for (const list of byDate.values()) list.sort(compareDayEntries);
  return byDate;
}

export function openStatsPagePanel({
  root, trigger, films = [], viewings = [], onOpenFilm, onClose, onImport, onExport
} = {}) {
  const app = document.querySelector('#app');
  const dock = document.querySelector('#tab-dock') || document.querySelector('#tab-bar');
  const previousInert = [app?.inert, dock?.inert];
  if (app) app.inert = true;
  if (dock) dock.inert = true;
  trigger?.setAttribute('aria-expanded', 'true');

  const today = localDateString(new Date());
  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));
  const state = { view: 'month', year: currentYear, month: currentMonth, journeyYear: 'all', journeyExpanded: false };
  let currentFilms = films;
  let currentViewings = viewings;
  let currentFilmsById = new Map(films.map(film => [film.id, film]));
  let currentJourney = null;
  let previewRenderer = null;
  let globeExplorer = null;
  let closed = false;

  const overlay = document.createElement('section');
  overlay.className = 'stats-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'stats-title');
  overlay.innerHTML =
    '<div class="stats-page">' +
      '<header class="stats-topbar">' +
        '<button class="stats-back" type="button" data-stats-close aria-label="返回观影记录">' + BACK_ICON + '</button>' +
        '<h1 class="stats-title" id="stats-title">观影统计</h1>' +
        '<span class="stats-topbar__spacer" aria-hidden="true"></span>' +
      '</header>' +
      '<div class="stats-content" data-stats-content></div>' +
      '<div class="stats-card stats-transfer">' +
        '<button type="button" data-stats-import><span>' + icon('import') + '导入数据</span></button>' +
        '<button type="button" data-stats-export><span>' + icon('export') + '导出数据</span></button>' +
        '<input type="file" accept=".json,application/json" data-stats-file hidden>' +
      '</div>' +
    '</div>';
  root.append(overlay);

  const content = overlay.querySelector('[data-stats-content]');
  const closeButton = overlay.querySelector('[data-stats-close]');
  const importButton = overlay.querySelector('[data-stats-import]');
  const exportButton = overlay.querySelector('[data-stats-export]');
  const fileInput = overlay.querySelector('[data-stats-file]');
  async function transfer(action) {
    if (importButton.disabled) return;
    importButton.disabled = exportButton.disabled = true;
    try {
      await action();
    } finally {
      importButton.disabled = exportButton.disabled = false;
    }
  }
  importButton.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (file) transfer(() => onImport(file, currentFilms.length > 0));
  });
  exportButton.addEventListener('click', () => transfer(onExport));

  const close = ({ restoreFocus = true } = {}) => {
    if (closed) return;
    if (globeExplorer) globeExplorer.close();
    previewRenderer?.destroy();
    previewRenderer = null;
    closed = true;
    overlay.remove();
    if (app) app.inert = previousInert[0];
    if (dock) dock.inert = previousInert[1];
    trigger?.setAttribute('aria-expanded', 'false');
    onClose?.();
    if (restoreFocus) {
      const target = trigger?.isConnected ? trigger : document.querySelector('#history-stats-trigger');
      target?.focus?.({ preventScroll: true });
    }
  };

  const setInert = value => { overlay.inert = Boolean(value); };

  const getBounds = () => {
    const years = availableYears(currentViewings, currentYear);
    const minYear = years[years.length - 1];
    const maxYear = Math.min(currentYear, years[0]);
    return { years, minYear, maxYear };
  };

  const clampState = () => {
    const { minYear, maxYear } = getBounds();
    state.year = Math.max(minYear, Math.min(maxYear, state.year));
    const maxMonth = state.year === currentYear ? currentMonth : 12;
    state.month = Math.max(1, Math.min(maxMonth, state.month));
  };

  const openFilm = (film, sourceElement) => {
    if (film) onOpenFilm?.(film, sourceElement);
  };

  const openDayDialog = date => {
    const entries = getPeriodViewings(currentFilms, currentViewings, { year: state.year, month: state.month })
      .filter(entry => entry.viewing.watchedOn === date)
      .sort(compareDayEntries);
    if (!entries.length) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'stats-day-dialog';
    dialog.setAttribute('aria-labelledby', 'stats-day-title');
    const rows = entries.map(entry => {
      const film = entry.film;
      const viewing = entry.viewing;
      const rating = viewing.rating === undefined || viewing.rating === null || viewing.rating === ''
        ? '' : '<span class="stats-day-row__rating">' + escapeHTML(viewing.rating) + ' 星</span>';
      const place = viewing.place ? '<span>' + escapeHTML(viewing.place) + '</span>' : '';
      return '<button class="stats-day-row" type="button" data-stats-day-film="' + escapeHTML(film.id) + '">' +
        '<span class="stats-day-row__poster" aria-hidden="true">' + filmPoster(film, 'stats-day-row__poster-image') + '</span>' +
        '<span class="stats-day-row__copy"><strong>' + escapeHTML(film.title) + '</strong>' +
          '<span class="stats-day-row__meta">' + rating + place + '</span></span>' +
        '<span class="stats-day-row__chevron" aria-hidden="true">›</span>' +
      '</button>';
    }).join('');
    dialog.innerHTML =
      '<div class="stats-day-dialog__sheet">' +
        '<header class="stats-day-dialog__header">' +
          '<div><p class="stats-day-dialog__eyebrow">' + escapeHTML(weekdayName(date)) + '</p>' +
            '<h2 id="stats-day-title">' + escapeHTML(formatCalendarDate(date) || date) + '</h2></div>' +
          '<button class="stats-day-dialog__close" type="button" data-stats-day-close aria-label="关闭当天记录">' + CLOSE_ICON + '</button>' +
        '</header>' +
        '<p class="stats-day-dialog__count">' + entries.length + ' 场观影</p>' +
        '<div class="stats-day-dialog__rows">' + rows + '</div>' +
      '</div>';
    overlay.append(dialog);
    dialog.querySelector('[data-stats-day-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    dialog.querySelectorAll('[data-stats-day-film]').forEach(button => {
      button.addEventListener('click', () => {
        const film = currentFilmsById.get(button.dataset.statsDayFilm);
        if (!film) return;
        dialog.close();
        openFilm(film, button);
      });
    });
    dialog.addEventListener('close', () => dialog.remove());
    dialog.showModal();
  };

  const renderViewToggle = () => {
    const monthView = state.view === 'month';
    return '<div class="stats-view-toggle" role="group" aria-label="日历视图">' +
      '<button class="stats-view-toggle__button" type="button" data-stats-view="month" aria-pressed="' + String(monthView) + '">月</button>' +
      '<button class="stats-view-toggle__button" type="button" data-stats-view="year" aria-pressed="' + String(!monthView) + '">年</button>' +
    '</div>';
  };

  const renderPeriodControls = (years) => {
    const monthView = state.view === 'month';
    const maxMonth = state.year === currentYear ? currentMonth : 12;
    const monthOptions = Array.from({ length: maxMonth }, (_, index) => index + 1);
    return '<div class="stats-period" role="group" aria-label="选择日历时间">' +
        '<label class="stats-select"><span class="stats-select__label">年份</span>' +
          '<select class="stats-select__control" data-stats-year-select aria-label="年份">' +
            years.map(year => '<option value="' + year + '"' + (year === state.year ? ' selected' : '') + '>' + year + '年</option>').join('') +
          '</select></label>' +
        (monthView ? '<label class="stats-select"><span class="stats-select__label">月份</span>' +
          '<select class="stats-select__control" data-stats-month-select aria-label="月份">' +
            monthOptions.map(month => '<option value="' + month + '"' + (month === state.month ? ' selected' : '') + '>' + month + '月</option>').join('') +
          '</select></label>' : '') +
    '</div>';
  };

  const renderOverview = summary => {
    return '<section class="stats-card stats-overview" aria-labelledby="stats-overview-title">' +
      '<header class="stats-card__head"><h2 id="stats-overview-title">全部观影</h2></header>' +
      '<div class="stats-overview__metrics">' +
        '<div class="stats-overview__metric"><strong>' + summary.viewingCount + '<small>场</small></strong><span>观影场次</span></div>' +
        '<div class="stats-overview__metric"><strong>' + summary.dayCount + '<small>天</small></strong><span>观影天数</span></div>' +
      '</div>' +
      (summary.viewingCount ? '' : '<p class="stats-card__empty">这个时期还没有观影记录。</p>') +
    '</section>';
  };

  const renderMonthCalendar = (year, month, byDate) => {
    const weeks = buildMonthGrid(year, month);
    const cells = weeks.flat().map(cell => {
      if (!cell) return '<span class="stats-day stats-day--blank" aria-hidden="true"></span>';
      const entries = byDate.get(cell.date) || [];
      const isToday = cell.date === today;
      const number = '<span class="stats-day__number">' + cell.day + '</span>';
      if (!entries.length) {
        return '<span class="stats-day' + (isToday ? ' is-today' : '') + '">' + number + '</span>';
      }
      const titles = entries.map(entry => '《' + entry.film.title + '》').join('、');
      const label = (isToday ? '今天，' : '') + month + '月' + cell.day + '日，' + entries.length + ' 场观影：' + titles;
      const posters = entries.slice(0, 2).map(entry => '<span class="stats-day__poster">' + filmPoster(entry.film, 'stats-day__poster-image') + '</span>').join('');
      const extra = entries.length > 2 ? '<span class="stats-day__more" aria-hidden="true">+' + (entries.length - 2) + '</span>' : '';
      return '<button class="stats-day stats-day--viewed' + (isToday ? ' is-today' : '') + '" type="button" data-stats-day="' + cell.date + '" aria-label="' + escapeHTML(label) + '">' +
        number + '<span class="stats-day__posters" aria-hidden="true">' + posters + '</span>' + extra +
      '</button>';
    }).join('');
    const empty = byDate.size ? '' : '<p class="stats-calendar__empty">这个月还没有观影记录。</p>';
    return '<div class="stats-month">' +
      '<div class="stats-weekdays" aria-hidden="true">' + WEEKDAY_LABELS.map(label => '<span>' + label + '</span>').join('') + '</div>' +
      '<div class="stats-month-grid">' + cells + '</div>' + empty +
    '</div>';
  };

  const renderYearCalendar = (year, byDate) => {
    const months = Array.from({ length: 12 }, (_, index) => {
      const month = index + 1;
      const weeks = buildMonthGrid(year, month);
      const cells = weeks.flat().map(cell => {
        if (!cell) return '<span class="stats-mini-day stats-mini-day--blank" aria-hidden="true"></span>';
        const entries = byDate.get(cell.date) || [];
        const isToday = cell.date === today;
        const poster = entries.length ? '<span class="stats-mini-day__poster" aria-hidden="true">' + filmPoster(entries[0].film, 'stats-mini-day__image') + '</span>' : '';
        const badge = entries.length > 1 ? '<span class="stats-mini-day__badge" aria-hidden="true">' + entries.length + '</span>' : '';
        return '<span class="stats-mini-day' + (entries.length ? ' stats-mini-day--viewed' : '') + (isToday ? ' is-today' : '') + '">' +
          '<span class="stats-mini-day__number">' + cell.day + '</span>' + poster + badge + '</span>';
      }).join('');
      const monthEntries = [...byDate.entries()].filter(([date]) => date.startsWith(year + '-' + pad(month) + '-')).reduce((sum, [, entries]) => sum + entries.length, 0);
      const label = year + '年' + month + '月，' + monthEntries + ' 场观影，查看月历';
      return '<button class="stats-year-month' + (year === currentYear && month === currentMonth ? ' is-current-month' : '') + '" type="button" data-stats-month="' + month + '" aria-label="' + escapeHTML(label) + '">' +
        '<span class="stats-year-month__title">' + MONTH_NAMES[index] + '</span>' +
        '<span class="stats-year-month__grid" aria-hidden="true">' + cells + '</span>' +
      '</button>';
    }).join('');
    return '<div class="stats-year">' + months + '</div>';
  };

  const renderCalendar = (summary, byDate, years) => {
    const periodLabel = state.view === 'year' ? state.year + '年' : state.month + '月';
    const periodSummary = periodLabel + ' · ' + summary.viewingCount + ' 场 · ' + summary.dayCount + ' 天';
    return '<section class="stats-card stats-calendar" aria-labelledby="stats-calendar-title">' +
      '<header class="stats-card__head stats-calendar__head">' +
        '<h2 id="stats-calendar-title">观影日历</h2>' +
        renderViewToggle() +
        renderPeriodControls(years) +
      '</header>' +
      (state.view === 'year' ? renderYearCalendar(state.year, byDate) : renderMonthCalendar(state.year, state.month, byDate)) +
      '<p class="stats-calendar__summary">' + periodSummary + '</p>' +
    '</section>';
  };

  const renderJourney = years => {
    const journeyYear = state.journeyYear === 'all' ? null : Number(state.journeyYear);
    const scopeViewings = journeyYear === null
      ? currentViewings
      : currentViewings.filter(viewing => String(viewing.watchedOn || '').startsWith(journeyYear + '-'));
    const journey = summarizeCountries(currentFilms, scopeViewings, { aliases: COUNTRY_ALIASES, labels: COUNTRY_LABELS });
    const scopeLabel = journeyYear === null ? '至今' : journeyYear + '年';
    const scopeSummary = journey.regionCount
      ? scopeLabel + '看过的电影来自 ' + journey.regionCount + ' 个国家 / 地区'
      : scopeLabel + '还没有可标记的国家 / 地区';
    currentJourney = Object.assign({}, journey, { scopeLabel, scopeSummary });
    const countries = journeyCountryRowsMarkup(journey.groups, { expanded: state.journeyExpanded });
    const unmapped = journey.unmapped.filmCount
      ? '<p class="stats-journey__note">另有 ' + journey.unmapped.filmCount + ' 部电影的国家 / 地区未识别，暂未标在地图上。</p>' : '';
    const previewLabel = '球体预览，可左右拖动旋转；点击进入独立探索视图，' + scopeSummary;
    return '<section class="stats-card stats-journey" aria-labelledby="stats-journey-title">' +
      '<header class="stats-card__head stats-journey__head">' +
        '<div><h2 id="stats-journey-title">银幕旅程</h2></div>' +
        '<label class="stats-select stats-journey__scope"><span class="stats-select__label">银幕旅程年份</span>' +
          '<select class="stats-select__control" data-stats-journey-year aria-label="银幕旅程年份">' +
            '<option value="all"' + (journeyYear === null ? ' selected' : '') + '>全部</option>' +
            years.map(year => '<option value="' + year + '"' + (journeyYear === year ? ' selected' : '') + '>' + year + '年</option>').join('') +
          '</select>' +
        '</label>' +
      '</header>' +
      '<p class="stats-journey__summary">' + scopeSummary + '</p>' +
      '<button class="stats-globe-preview" type="button" data-stats-globe-open aria-label="' + escapeHTML(previewLabel) + '">' +
        '<canvas class="stats-globe-preview__canvas" data-stats-globe-preview aria-hidden="true"></canvas>' +
        '<span class="stats-globe-preview__hint">拖动旋转 · 点击探索</span>' +
      '</button>' +
      countries + unmapped +
    '</section>';
  };

  const render = ({ focusSelector } = {}) => {
    clampState();
    const { years } = getBounds();
    if (state.journeyYear !== 'all' && !years.includes(Number(state.journeyYear))) state.journeyYear = 'all';
    currentFilmsById = new Map(currentFilms.map(film => [film.id, film]));
    const calendar = summarizePeriod(currentFilms, currentViewings, {
      year: state.year,
      month: state.view === 'month' ? state.month : null
    });
    const all = summarizeAll(currentFilms, currentViewings);
    const byDate = groupByDate(calendar.entries);
    previewRenderer?.destroy();
    previewRenderer = null;
    content.innerHTML =
      renderOverview(all) +
      renderCalendar(calendar, byDate, years) +
      renderJourney(years) +
      renderAge(all.age);
    const previewCanvas = content.querySelector('[data-stats-globe-preview]');
    if (previewCanvas && currentJourney) {
      try {
        previewRenderer = createGlobeRenderer(previewCanvas, {
          groups: currentJourney.groups,
          rotation: globeInitialRotation(currentJourney.groups),
          zoom: 1
        });
        attachPreviewRotation(content.querySelector('[data-stats-globe-open]'), previewRenderer);
      } catch (error) {
        console.error('银幕旅程球体预览渲染失败', error);
        previewRenderer = null;
      }
    }
    if (focusSelector) content.querySelector(focusSelector)?.focus({ preventScroll: true });
  };

  const attachPreviewRotation = (button, renderer) => {
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastDx = 0;
    let lastTime = 0;
    let axis = null;
    let moved = false;
    let pendingRotation = 0;
    let rotationFrame = 0;
    let inertiaFrame = 0;
    let inertiaVelocity = 0;
    let suppressClick = false;
    let suppressTimer = 0;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;

    const stopInertia = () => {
      if (inertiaFrame) cancelAnimationFrame(inertiaFrame);
      inertiaFrame = 0;
      inertiaVelocity = 0;
    };

    const flushRotation = () => {
      if (rotationFrame) {
        cancelAnimationFrame(rotationFrame);
        rotationFrame = 0;
      }
      if (pendingRotation) {
        const step = pendingRotation;
        pendingRotation = 0;
        renderer.rotateByPixels(step);
      }
    };

    const queueRotation = step => {
      pendingRotation += step;
      if (rotationFrame) return;
      rotationFrame = requestAnimationFrame(() => {
        rotationFrame = 0;
        if (Math.abs(pendingRotation) < 0.1) {
          pendingRotation = 0;
          return;
        }
        const rotate = pendingRotation;
        pendingRotation = 0;
        renderer.rotateByPixels(rotate);
      });
    };

    const startInertia = velocity => {
      if (reduceMotion || Math.abs(velocity) < 0.8) return;
      stopInertia();
      inertiaVelocity = Math.max(-30, Math.min(30, velocity));
      const step = () => {
        if (!button.isConnected || !inertiaVelocity) {
          inertiaFrame = 0;
          return;
        }
        renderer.rotateByPixels(inertiaVelocity);
        inertiaVelocity *= 0.92;
        if (Math.abs(inertiaVelocity) < 0.15) {
          inertiaFrame = 0;
          inertiaVelocity = 0;
          return;
        }
        inertiaFrame = requestAnimationFrame(step);
      };
      inertiaFrame = requestAnimationFrame(step);
    };

    const finish = allowInertia => {
      if (pointerId === null) return;
      const id = pointerId;
      pointerId = null;
      flushRotation();
      try { button.releasePointerCapture(id); } catch { /* already released */ }
      button.style.cursor = '';
      if (moved && allowInertia) {
        suppressClick = true;
        clearTimeout(suppressTimer);
        suppressTimer = window.setTimeout(() => { suppressClick = false; }, 350);
      }
      const velocity = allowInertia && moved && axis === 'x'
        ? lastDx / Math.max(1, performance.now() - lastTime) * 16.667
        : 0;
      moved = false;
      axis = null;
      if (velocity) startInertia(velocity);
    };

    const onPointerDown = event => {
      if (pointerId !== null) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      stopInertia();
      suppressClick = false;
      clearTimeout(suppressTimer);
      pointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      lastX = event.clientX;
      lastDx = 0;
      lastTime = performance.now();
      axis = null;
      moved = false;
      try { button.setPointerCapture(pointerId); } catch { /* pointer capture can be unavailable */ }
      button.style.cursor = 'grabbing';
    };

    const onPointerMove = event => {
      if (pointerId === null || event.pointerId !== pointerId) return;
      const totalX = event.clientX - startX;
      const totalY = event.clientY - startY;
      if (!axis && Math.max(Math.abs(totalX), Math.abs(totalY)) > 6) {
        axis = Math.abs(totalX) >= Math.abs(totalY) ? 'x' : 'y';
      }
      const dx = event.clientX - lastX;
      lastX = event.clientX;
      lastDx = dx;
      lastTime = performance.now();
      if (Math.max(Math.abs(totalX), Math.abs(totalY)) > 4) moved = true;
      if (axis !== 'x' || Math.abs(dx) < 0.1) return;
      queueRotation(dx);
    };

    const onPointerUp = event => {
      if (event.pointerId === pointerId) finish(true);
    };

    const onPointerCancel = event => {
      if (event.pointerId === pointerId) finish(false);
    };

    const onClickCapture = event => {
      if (!suppressClick) return;
      suppressClick = false;
      clearTimeout(suppressTimer);
      event.preventDefault();
      event.stopPropagation();
    };

    button.addEventListener('pointerdown', onPointerDown);
    button.addEventListener('pointermove', onPointerMove);
    button.addEventListener('pointerup', onPointerUp);
    button.addEventListener('pointercancel', onPointerCancel);
    button.addEventListener('click', onClickCapture, true);
  };

  overlay.addEventListener('click', event => {
    if (event.target.closest('[data-stats-close]')) { close(); return; }
    const viewButton = event.target.closest('[data-stats-view]');
    if (viewButton) {
      state.view = viewButton.dataset.statsView;
      render({ focusSelector: '[data-stats-view="' + state.view + '"]' });
      return;
    }
    const monthButton = event.target.closest('[data-stats-month]');
    if (monthButton) {
      state.view = 'month';
      state.month = Number(monthButton.dataset.statsMonth);
      render({ focusSelector: '[data-stats-month-select]' });
      return;
    }
    const dayButton = event.target.closest('[data-stats-day]');
    if (dayButton) {
      const date = dayButton.dataset.statsDay;
      const entries = getPeriodViewings(currentFilms, currentViewings, { year: state.year, month: state.month })
        .filter(entry => entry.viewing.watchedOn === date);
      if (entries.length === 1) openFilm(entries[0].film, dayButton);
      else openDayDialog(date);
      return;
    }
    const journeyToggle = event.target.closest('[data-stats-journey-toggle]');
    if (journeyToggle) {
      state.journeyExpanded = !state.journeyExpanded;
      const rows = [...content.querySelectorAll('#stats-journey-countries .stats-journey__row')];
      rows.forEach((row, index) => {
        row.hidden = !state.journeyExpanded && index >= JOURNEY_COUNTRY_PREVIEW_COUNT;
      });
      journeyToggle.setAttribute('aria-expanded', String(state.journeyExpanded));
      const label = journeyToggle.querySelector('[data-stats-journey-toggle-label]');
      if (label) {
        label.textContent = state.journeyExpanded ? '收起国家列表' : '展开全部 ' + rows.length + ' 个国家';
      }
      return;
    }
    const globeButton = event.target.closest('[data-stats-globe-open]');
    if (globeButton) {
      if (globeExplorer || !currentJourney) return;
      const { years } = getBounds();
      setInert(true);
      try {
        globeExplorer = openGlobeExplorer({
          root,
          groups: currentJourney.groups,
          films: currentFilms,
          years,
          year: state.journeyYear,
          summary: currentJourney.scopeSummary,
          unmappedCount: currentJourney.unmapped.filmCount,
          rotation: previewRenderer?.getRotation() || null,
          onYearChange: value => {
            state.journeyYear = value;
            render();
            return {
              groups: currentJourney.groups,
              summary: currentJourney.scopeSummary,
              unmappedCount: currentJourney.unmapped.filmCount
            };
          },
          onClose: () => {
            globeExplorer = null;
            setInert(false);
            const currentButton = overlay.querySelector('[data-stats-globe-open]');
            (currentButton || closeButton).focus({ preventScroll: true });
          }
        });
      } catch (error) {
        console.error('银幕旅程球体探索视图打开失败', error);
        globeExplorer = null;
        setInert(false);
      }
      return;
    }
  });
  overlay.addEventListener('change', event => {
    if (event.target.matches('[data-stats-year-select]')) {
      state.year = Number(event.target.value);
      render({ focusSelector: '[data-stats-year-select]' });
    } else if (event.target.matches('[data-stats-month-select]')) {
      state.month = Number(event.target.value);
      render({ focusSelector: '[data-stats-month-select]' });
    } else if (event.target.matches('[data-stats-journey-year]')) {
      state.journeyYear = event.target.value;
      render({ focusSelector: '[data-stats-journey-year]' });
    }
  });
  closeButton.addEventListener('click', () => close());
  overlay.addEventListener('keydown', event => {
    if (overlay.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key !== 'Tab') return;
    const focusable = [...overlay.querySelectorAll('button, select, input, [href], [tabindex]:not([tabindex="-1"])')]
      .filter(element => !element.disabled && !element.hidden && element.getClientRects().length);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first) return;
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });

  const update = (nextFilms, nextViewings) => {
    currentFilms = nextFilms;
    currentViewings = nextViewings;
    render();
  };
  const focus = () => closeButton.focus({ preventScroll: true });

  render();
  closeButton.focus({ preventScroll: true });
  return { overlay, close, update, focus, setInert, isOpen: () => !closed };
}
