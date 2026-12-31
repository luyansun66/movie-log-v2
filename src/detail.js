import { escapeHTML, filmPoster, icon } from './dom.js?v=20261230-154';
import { openNewViewingSheet } from './detail-editor.js?v=20261230-154';
import { releaseDateInputValue, releaseDateLabel } from './release-date.js?v=20261230-154';
import { localDateString, newestViewingFirst, oldestViewingFirst } from './model.js?v=20261230-154';
import { posterSourceDataUrl, posterStyle } from './poster.js?v=20261230-154';
import { openPosterCrop } from './poster-crop.js?v=20261230-154';

import { mountFilmStills } from './film-stills.js?v=20261230-154';

const joined = value => Array.isArray(value) ? value.filter(Boolean).join('、') : String(value || '').trim();
const listValues = value => (Array.isArray(value) ? value : String(value || '').split(/[,，、\n]/)).map(item => String(item).trim()).filter(Boolean);
const parseList = value => String(value || '').split(/[,，、\n]/).map(item => item.trim()).filter(Boolean);
const rectStyle = (rect, radius = '8px') => ({ left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px', borderRadius: radius });
const MAX_POSTER_BYTES = 24 * 1024 * 1024;
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const FIELD_LABELS = { title: '片名', originalTitle: '外文原名', directors: '导演', cast: '主演', genres: '类型', countries: '国家 / 地区', releaseDate: '上映时间', watchedOn: '观影日期', place: '观影地点', companions: '同行人', reflection: '观影感悟' };
const FIELD_PLACEHOLDERS = { originalTitle: '＋ 添加外文原名', directors: '＋ 添加导演', cast: '＋ 添加主演', genres: '＋ 添加类型', countries: '＋ 添加国家 / 地区', releaseDate: '＋ 选择上映时间', watchedOn: '选择观影日期', place: '＋ 添加观影地点', companions: '＋ 添加同行人', reflection: '＋ 添加观影感悟' };
const FILM_LIST_FIELDS = new Set(['directors', 'cast', 'genres', 'countries']);
const REFLECTION_TRIGGER = '[data-edit-field="reflection"]:not(.is-inline-editing)';
const TAP_SLOP = 12;
const DOUBLE_TAP_DELAY = 350;

function reflectionOffsetAt(trigger, x, y) {
  const placeholder = trigger.querySelector('.detail-placeholder');
  const containsPoint = rect => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  if (placeholder) return containsPoint(placeholder.getBoundingClientRect()) ? 0 : null;
  const text = trigger.firstChild;
  if (text?.nodeType !== Node.TEXT_NODE) return null;
  const caret = document.caretPositionFromPoint?.(x, y) || document.caretRangeFromPoint?.(x, y);
  const node = caret?.offsetNode ?? caret?.startContainer;
  const offset = caret?.offset ?? caret?.startOffset;
  if (node !== text) return null;

  // Hit testing can return the nearest caret even in the blank space beside a short line.
  const range = document.createRange();
  for (const index of [offset - 1, offset]) {
    if (index < 0 || index >= text.length || text.data[index] === '\n') continue;
    range.setStart(text, index);
    range.setEnd(text, index + 1);
    if ([...range.getClientRects()].some(containsPoint)) return offset;
  }
  return null;
}

const dateLabel = value => {
  const [year, month, day] = String(value).split('-').map(Number);
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(year, month - 1, day));
};
const weekdayLabel = value => '周' + WEEKDAYS[new Date(value + 'T00:00:00Z').getUTCDay()];

const ratingStarsMarkup = (value, viewingId) => {
  const rated = value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value));
  const rating = rated ? Math.max(0, Math.min(5, Number(value))) : 0;
  const stars = Array.from({ length: 5 }, (_, index) => {
    const star = index + 1;
    const fill = Math.round(Math.max(0, Math.min(1, rating - index)) * 100);
    return '<button type="button" class="detail-star" data-rating-star="' + star + '" aria-label="设为 ' + star + ' 星">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="detail-star-track" d="M12 2.5 14.9 8.4 21.4 9.3 16.7 13.9 17.8 20.4 12 17.3 6.2 20.4 7.3 13.9 2.6 9.3 9.1 8.4Z"/></svg>' +
      '<span class="detail-star-fill" style="width:' + fill + '%" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2.5 14.9 8.4 21.4 9.3 16.7 13.9 17.8 20.4 12 17.3 6.2 20.4 7.3 13.9 2.6 9.3 9.1 8.4Z"/></svg></span>' +
    '</button>';
  }).join('');
  return '<div class="detail-stars" role="group" data-rating-for="' + escapeHTML(viewingId || '') + '" aria-label="' + (rated ? rating + ' 星，满分 5 星' : '尚未评分') + '">' + stars + '</div>';
};

// A zoomed image extends beyond its visible frame. Animate the clipped frame instead.
function posterBounds(element) {
  return (element?.tagName === 'IMG' ? element.parentElement : element)?.getBoundingClientRect();
}

function posterClone(element, title) {
  const clone = document.createElement('div');
  if (element?.tagName === 'IMG') {
    const image = element.cloneNode(true);
    image.className = '';
    clone.append(image);
    return clone;
  }
  clone.className = 'poster-placeholder';
  clone.innerHTML = '<span>' + escapeHTML(title) + '</span>';
  return clone;
}

function inlineValueMarkup(field, value, placeholder, { viewingId = '' } = {}) {
  const text = String(value ?? '').trim();
  return '<span role="button" tabindex="0" class="detail-inline-edit detail-inline-value' + (text ? '' : ' detail-inline-edit--empty') + '" data-edit-field="' + field + '"' +
    (viewingId ? ' data-viewing-id="' + escapeHTML(viewingId) + '"' : '') +
    ' aria-description="点击编辑' + escapeHTML(FIELD_LABELS[field] || field) + '">' +
    (text ? escapeHTML(text) : '<span class="detail-placeholder">' + escapeHTML(placeholder) + '</span>') +
  '</span>';
}

function posterEditorMarkup(film) {
  const source = film.posterDataUrl || film.posterUrl || '';
  const hasPoster = Boolean(source);
  const style = hasPoster ? posterStyle(film.posterFocalPoint) : '';
  return '<div class="detail-poster-editor">' +
    '<label class="poster-file detail-poster-picker" for="detail-film-poster" data-poster-picker' + (hasPoster ? ' data-chosen' : '') + '>' +
      '<span class="poster-file__empty">' + icon('image') + '<span>添加海报</span></span>' +
      '<img class="poster-file__preview" data-poster-preview alt="电影海报"' + (hasPoster && source ? ' src="' + escapeHTML(source) + '"' : '') + (style ? ' style="' + style + '"' : '') + '>' +
      '<span class="poster-file__change">更换海报</span>' +
      '<input id="detail-film-poster" type="file" accept="image/*" aria-label="更换海报">' +
    '</label>' +
    '<button class="poster-adjust" type="button" data-poster-adjust' + (hasPoster ? '' : ' hidden') + '>重新裁切</button>' +
    '<p class="detail-inline-error detail-poster-error" role="alert"></p>' +
  '</div>';
}

function detailHeroMarkup(film) {
  return '<button type="button" class="detail-hero detail-hero--editable" data-edit-poster aria-label="编辑海报">' + filmPoster(film) + '</button>';
}

function viewingDateMarkup(viewing, panelId, open) {
  const weekday = weekdayLabel(viewing.watchedOn);
  const label = escapeHTML(dateLabel(viewing.watchedOn) + ' ' + weekday);
  return '<div class="detail-date-controls">' +
    '<button type="button" class="detail-when" data-viewing-toggle aria-expanded="' + open + '" aria-controls="' + panelId + '" aria-label="观影记录，' + label + '">' +
      '<time class="detail-date" datetime="' + escapeHTML(viewing.watchedOn) + '">' + escapeHTML(viewing.watchedOn.split('-').join(' · ')) + '</time>' +
      '<span>' + weekday + '</span><svg class="detail-viewing-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>' +
    '</button>' +
    '<button type="button" class="detail-calendar" data-edit-field="watchedOn" data-viewing-id="' + escapeHTML(viewing.id) + '" aria-label="修改观影日期，当前为' + label + '">' + icon('calendar') + '</button>' +
  '</div>';
}

function viewingRecordMarkup(viewing, index, open) {
  const panelId = 'detail-ticket-' + index;
  const reflection = String(viewing.reflection || '');
  const reflectionMarkup = '<div class="detail-reflection detail-inline-edit' + (reflection ? '' : ' detail-reflection--empty') + '" role="button" tabindex="0" data-edit-field="reflection" data-viewing-id="' + escapeHTML(viewing.id) + '" aria-description="双击编辑观影感悟">' +
    (reflection ? escapeHTML(reflection) : '<span class="detail-placeholder">＋ 添加观影感悟</span>') +
  '</div><button class="detail-reflection-toggle" type="button" data-reflection-toggle aria-expanded="false" hidden>展开</button>';
  const experienceMarkup = '<dl class="detail-experience">' +
    '<div><dt>同行人</dt><dd>' + inlineValueMarkup('companions', viewing.companions, FIELD_PLACEHOLDERS.companions, { viewingId: viewing.id }) + '</dd></div>' +
    '<div><dt>观影地点</dt><dd>' + inlineValueMarkup('place', viewing.place, FIELD_PLACEHOLDERS.place, { viewingId: viewing.id }) + '</dd></div>' +
  '</dl>';
  return '<section class="detail-viewing-record" data-viewing-id="' + escapeHTML(viewing.id) + '">' +
    viewingDateMarkup(viewing, panelId, open) +
    '<div class="detail-viewing-rating"><p class="detail-field-label sr-only">评分</p><div class="detail-rating">' + ratingStarsMarkup(viewing.rating, viewing.id) + '</div></div>' +
    '<div class="detail-viewing-body" id="' + panelId + '"' + (open ? '' : ' inert') + '>' +
      '<div class="detail-viewing-inner">' +
        '<div class="detail-ticket">' +
          '<div class="detail-ticket-note"><h2>观影感悟</h2>' + reflectionMarkup + '</div>' +
          experienceMarkup +
        '</div>' +
        '<button class="detail-record-delete" type="button" data-delete-viewing="' + escapeHTML(viewing.id) + '">删除这条记录</button>' +
      '</div>' +
    '</div>' +
  '</section>';
}

export function detailBodyMarkup(film, viewings, { openViewingIds } = {}) {
  const records = [...viewings].sort(oldestViewingFirst);
  const latest = [...records].sort(newestViewingFirst)[0] || film.latestViewing;
  const metadata = film.metadata || {};
  const genres = listValues(metadata.genres);
  const originalTitle = String(film.originalTitle || metadata.originalTitle || '').trim();
  const archiveNumber = Number.isInteger(film.archiveNumber) && film.archiveNumber > 0 ? String(film.archiveNumber).padStart(3, '0') : '';
  const titleBlock = '<div class="detail-title-block detail-title-block--with-original">' +
    '<h1 class="detail-title"><span role="button" tabindex="0" class="detail-inline-edit detail-title-edit" data-edit-field="title" aria-description="点击编辑片名">' + escapeHTML(film.title) + '</span></h1>' +
    '<p class="detail-original-title"><span role="button" tabindex="0" class="detail-inline-edit detail-original-title-edit' + (originalTitle ? '' : ' detail-inline-edit--empty') + '" data-edit-field="originalTitle" aria-description="点击编辑外文原名">' +
      (originalTitle ? escapeHTML(originalTitle) : '<span class="detail-placeholder">' + escapeHTML(FIELD_PLACEHOLDERS.originalTitle) + '</span>') +
    '</span></p>' +
  '</div>';
  const headingGap = '<span class="detail-heading-gap" aria-hidden="true"></span>';
  const ratingBlock = '<div class="detail-rating-block"><p class="detail-field-label sr-only">观后评分</p><div class="detail-rating">' + ratingStarsMarkup(latest?.rating, latest?.id) + '</div></div>';
  const genresMarkup = genres.length
    ? '<span role="button" tabindex="0" class="detail-inline-edit detail-genre-list" data-edit-field="genres" aria-description="点击编辑类型">' + genres.map(genre => '<span class="detail-genre-pill">' + escapeHTML(genre) + '</span>').join('') + '</span>'
    : '<span role="button" tabindex="0" class="detail-inline-edit detail-inline-placeholder" data-edit-field="genres" aria-description="点击添加类型">' + escapeHTML(FIELD_PLACEHOLDERS.genres) + '</span>';
  const genresBlock = '<div class="detail-genres"><p class="detail-field-label sr-only">类型</p>' + genresMarkup + '</div>';
  const credits = '<section class="detail-credits" aria-label="演职人员"><h2 lang="en">CREDITS</h2><dl class="detail-metadata">' +
    '<div><dt>导演</dt><dd>' + inlineValueMarkup('directors', joined(metadata.directors), FIELD_PLACEHOLDERS.directors) + '</dd></div>' +
    '<div><dt>主演</dt><dd>' + inlineValueMarkup('cast', joined(metadata.cast), FIELD_PLACEHOLDERS.cast) + '</dd></div>' +
  '</dl></section>';
  const releaseDate = releaseDateLabel(film);
  const releaseDateMarkup = '<button type="button" class="detail-inline-edit detail-inline-value detail-release-date' + (releaseDate ? '' : ' detail-inline-edit--empty') + '" data-edit-field="releaseDate" aria-description="点击编辑上映时间">' +
    (releaseDate ? escapeHTML(releaseDate) : '<span class="detail-placeholder">' + escapeHTML(FIELD_PLACEHOLDERS.releaseDate) + '</span>') +
  '</button>';
  const facts = '<dl class="detail-facts">' +
    '<div><dt>国家 / 地区</dt><dd>' + inlineValueMarkup('countries', joined(metadata.countries), FIELD_PLACEHOLDERS.countries) + '</dd></div>' +
    '<div><dt>上映时间</dt><dd>' + releaseDateMarkup + '</dd></div>' +
  '</dl>';
  const viewingRecords = records.map((viewing, index) => viewingRecordMarkup(viewing, index, openViewingIds?.has(viewing.id) ?? true)).join('');
  return '<section class="detail-film-card" aria-label="电影信息"><div class="detail-card-masthead"><span lang="en">FILM NOTE</span>' + (archiveNumber ? '<span class="detail-archive-number">No. ' + archiveNumber + '</span>' : '') + '</div>' +
    '<header class="detail-film">' + detailHeroMarkup(film) + '<div class="detail-film-heading">' + titleBlock + headingGap + ratingBlock + headingGap + genresBlock + '</div></header>' +
    credits + facts +
  '</section>' +
  '<section data-film-stills></section>' +
  '<section class="detail-viewings" aria-label="观影记录">' + viewingRecords +
    '<button class="detail-record-add" type="button" data-add-viewing>添加观影记录</button>' +
  '</section>';
}

function toolbarMarkup() {
  return '<header class="detail-toolbar"><button class="detail-close" type="button" aria-label="返回观影记录">' + icon('back') + '</button>' +
    '<span class="detail-toolbar-label">观影记录 <span aria-hidden="true">/</span> <span lang="en">FILM ARCHIVE</span></span></header>';
}

export function filmDetailMarkup(film, viewings, options = {}) {
  // Keep the previous (film, latestViewing, allViewings) call shape working for callers and tests.
  if (!Array.isArray(viewings)) {
    viewings = Array.isArray(options) ? options : [viewings];
    options = {};
  }
  return toolbarMarkup() + '<article class="detail-content">' + detailBodyMarkup(film, viewings, options) + '</article>';
}

async function decodeImage(src) {
  const image = new Image();
  image.src = src;
  try { await image.decode(); } catch { throw new Error('无法读取这张图片，请换一种格式'); }
  return image;
}

export function openFilmDetail({ film, viewings, sourceElement, root, screenshotStore, reduceMotion = false, onClose, onSaveFilm, onEditViewing, onAddViewing, onDeleteViewing }) {
  let currentFilm = film;
  let records = [...viewings];
  if (!records.length && film.latestViewing) records.push(film.latestViewing);
  records.sort(oldestViewingFirst);
  if (!records.length) return null;
  const source = sourceElement?.querySelector('img, .poster-placeholder') || sourceElement;
  const sourceRect = posterBounds(source) || { left: 0, top: 0, width: 0, height: 0 };
  const sourceRadius = source ? getComputedStyle(source.parentElement || source).borderRadius : '8px';

  const openViewingIds = new Set(records.map(record => record.id));
  let inlineEditor = null;
  let reflectionTouch = null;
  let lastReflectionTap = null;
  let activeSave = null;
  let posterBusy = false;
  let closing = false;
  let closePromise;
  let openingAnimation;
  let hero;

  const overlay = document.createElement('section');
  overlay.className = 'detail-overlay'; overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', currentFilm.title + ' 电影详情');
  overlay.innerHTML = filmDetailMarkup(currentFilm, records, { openViewingIds });
  root.append(overlay);

  const content = overlay.querySelector('.detail-content');
  const closeButton = overlay.querySelector('.detail-close');
  hero = content.querySelector('.detail-hero');
  const stills = screenshotStore ? mountFilmStills(content.querySelector('[data-film-stills]'), { store: screenshotStore, filmId: film.id }) : null;

  function refreshReflection(record) {
    if (!record || !openViewingIds.has(record.dataset.viewingId)) return;
    const reflection = record.querySelector('.detail-reflection');
    const toggle = record.querySelector('[data-reflection-toggle]');
    if (!reflection || !toggle) return;
    toggle.hidden = true;
    toggle.textContent = '展开';
    toggle.setAttribute('aria-expanded', 'false');
    reflection.classList.remove('is-clamped');
    if (reflection.classList.contains('detail-inline-input')) return;
    const lineHeight = parseFloat(getComputedStyle(reflection).lineHeight) || 28;
    if (reflection.scrollHeight > lineHeight * 15 + 0.5) {
      reflection.classList.add('is-clamped');
      toggle.hidden = false;
    }
  }

  function toggleViewing(button) {
    const record = button.closest('.detail-viewing-record');
    const id = record.dataset.viewingId;
    const open = !openViewingIds.has(id);
    if (open) openViewingIds.add(id);
    else openViewingIds.delete(id);
    button.setAttribute('aria-expanded', String(open));
    record.querySelector('.detail-viewing-body').inert = !open;
    if (open) refreshReflection(record);
  }

  function fieldTrigger(field, viewingId = '') {
    return [...content.querySelectorAll('[data-edit-field]')].find(element =>
      !element.classList.contains('detail-inline-input')
      && element.dataset.editField === field
      && (element.dataset.viewingId || '') === (viewingId || '')
    );
  }

  function renderBody({ focusField = null, focusPoster = false } = {}) {
    const scrollTop = overlay.scrollTop;
    const stillsElement = content.querySelector('[data-film-stills]');
    content.innerHTML = detailBodyMarkup(currentFilm, records, { openViewingIds });
    if (stillsElement) content.querySelector('[data-film-stills]').replaceWith(stillsElement);
    content.querySelectorAll('.detail-viewing-record').forEach(refreshReflection);
    overlay.setAttribute('aria-label', currentFilm.title + ' 电影详情');
    overlay.scrollTop = scrollTop;
    hero = content.querySelector('.detail-hero');
    if (focusPoster) content.querySelector('[data-edit-poster]')?.focus({ preventScroll: true });
    else if (focusField) fieldTrigger(focusField.field, focusField.viewingId)?.focus({ preventScroll: true });
  }
  content.querySelectorAll('.detail-viewing-record').forEach(refreshReflection);

  function fieldSpec(trigger) {
    const field = trigger.dataset.editField;
    const viewingId = trigger.dataset.viewingId || '';
    const metadata = currentFilm.metadata || {};
    if (viewingId) {
      const viewing = records.find(item => item.id === viewingId);
      if (!viewing || !['watchedOn', 'place', 'companions', 'reflection'].includes(field)) return null;
      return {
        scope: 'viewing', field, viewingId,
        value: field === 'reflection' ? String(viewing[field] ?? '').replace(/\r\n?/g, '\n') : String(viewing[field] ?? ''),
        type: field === 'reflection' ? 'multiline' : field === 'watchedOn' ? 'date' : 'text',
        placeholder: FIELD_PLACEHOLDERS[field] || ''
      };
    }
    if (field === 'title') return { scope: 'film', field, value: String(currentFilm.title || ''), type: 'text', placeholder: '' };
    if (field === 'originalTitle') return { scope: 'film', field, value: String(currentFilm.originalTitle || metadata.originalTitle || ''), type: 'text', placeholder: FIELD_PLACEHOLDERS.originalTitle };
    if (FILM_LIST_FIELDS.has(field)) return { scope: 'film', field, value: listValues(metadata[field]).join('、'), type: 'text', placeholder: FIELD_PLACEHOLDERS[field] };
    if (field === 'releaseDate') return { scope: 'film', field, value: releaseDateInputValue(currentFilm), type: 'date', placeholder: FIELD_PLACEHOLDERS.releaseDate };
    return null;
  }

  function normalizedFieldValue(field, raw) {
    return FILM_LIST_FIELDS.has(field) ? parseList(raw).join('、') : String(raw ?? '').trim();
  }

  function showInlineError(editor, message) {
    if (editor.kind !== 'date') return;
    editor.error.textContent = message;
    editor.error.hidden = !message;
    if (message) editor.input.setAttribute('aria-invalid', 'true');
    else editor.input.removeAttribute('aria-invalid');
  }

  function setEditorError(editor, message) {
    if (editor.kind === 'date') showInlineError(editor, message);
    else if (message) showActionError(message);
    else clearActionError();
  }

  function focusInlineEditor(editor, select = false) {
    if (editor.kind === 'date') {
      editor.input.focus({ preventScroll: true });
      return;
    }
    editor.trigger.focus({ preventScroll: true });
    if (select) {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(editor.trigger);
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  }

  function readInlineValue(editor) {
    let raw = editor.kind === 'date' ? editor.input.value : editor.trigger.innerText;
    raw = String(raw ?? '').replace(/\u00a0/g, ' ');
    if (editor.field !== 'reflection') raw = raw.replace(/\r\n?/g, '\n').replace(/\n+/g, ' ');
    return raw;
  }

  function cancelInlineEdit({ focus = true } = {}) {
    if (!inlineEditor) return;
    const editor = inlineEditor;
    inlineEditor = null;
    if (editor.kind === 'date') {
      editor.input.remove();
      editor.error.remove();
      editor.anchor.hidden = false;
    } else {
      editor.trigger.innerHTML = editor.originalHTML;
      editor.trigger.className = editor.originalClass;
      if (editor.originalRole === null) editor.trigger.removeAttribute('role');
      else editor.trigger.setAttribute('role', editor.originalRole);
      if (editor.originalDescription === null) editor.trigger.removeAttribute('aria-description');
      else editor.trigger.setAttribute('aria-description', editor.originalDescription);
      editor.trigger.removeAttribute('contenteditable');
      delete editor.trigger.dataset.placeholder;
      if (editor.field === 'reflection') {
        editor.trigger.removeAttribute('aria-label');
        editor.trigger.removeAttribute('aria-multiline');
        refreshReflection(editor.trigger.closest('.detail-viewing-record'));
      }
    }
    if (focus) editor.trigger.focus({ preventScroll: true });
  }

  function startInlineEdit(trigger, caretOffset = null) {
    if (inlineEditor || activeSave) return;
    const spec = fieldSpec(trigger);
    if (!spec) return;
    clearActionError();
    if (spec.type === 'date') {
      const input = document.createElement('input');
      input.className = 'detail-inline-input detail-inline-input--date';
      input.type = 'date';
      input.value = spec.value;
      input.setAttribute('aria-label', FIELD_LABELS[spec.field] || spec.field);
      if (spec.field === 'watchedOn') input.max = localDateString();
      else { input.min = '1888-01-01'; input.max = '2100-12-31'; }
      if (spec.viewingId) input.dataset.viewingId = spec.viewingId;
      input.dataset.editField = spec.field;
      const error = document.createElement('span');
      error.className = 'detail-inline-error';
      error.setAttribute('role', 'alert');
      error.hidden = true;
      const anchor = trigger.closest('.detail-date-controls') || trigger;
      anchor.hidden = true;
      anchor.after(input);
      input.after(error);
      inlineEditor = { kind: 'date', trigger, anchor, input, error, field: spec.field, scope: spec.scope, viewingId: spec.viewingId || '', initialValue: spec.value, done: false };
      input.focus({ preventScroll: true });
      try { input.showPicker?.(); } catch { /* The visible date input remains usable without a native picker. */ }
      return;
    }
    inlineEditor = {
      kind: 'text', trigger, field: spec.field, scope: spec.scope, viewingId: spec.viewingId || '',
      initialValue: spec.value, done: false, originalHTML: trigger.innerHTML, originalClass: trigger.className,
      originalRole: trigger.getAttribute('role'), originalDescription: trigger.getAttribute('aria-description')
    };
    trigger.classList.add('is-inline-editing');
    trigger.setAttribute('contenteditable', 'plaintext-only');
    trigger.removeAttribute('role');
    trigger.textContent = spec.value;
    if (spec.placeholder) trigger.dataset.placeholder = spec.placeholder;
    else delete trigger.dataset.placeholder;
    if (spec.field === 'reflection') {
      trigger.classList.remove('is-clamped');
      trigger.setAttribute('role', 'textbox');
      trigger.setAttribute('aria-label', FIELD_LABELS.reflection);
      trigger.setAttribute('aria-multiline', 'true');
      trigger.removeAttribute('aria-description');
      const toggle = trigger.closest('.detail-ticket-note')?.querySelector('[data-reflection-toggle]');
      if (toggle) toggle.hidden = true;
      focusInlineEditor(inlineEditor);
      const text = trigger.firstChild;
      window.getSelection()?.collapse(text || trigger, text ? Math.min(caretOffset ?? text.length, text.length) : 0);
    } else {
      focusInlineEditor(inlineEditor, true);
    }
  }

  function buildInlineUpdate(editor) {
    const raw = readInlineValue(editor);
    const value = raw.trim();
    if (editor.scope === 'film') {
      if (editor.field === 'title' && !value) return { error: '片名不能为空' };
      const next = { ...currentFilm, metadata: { ...(currentFilm.metadata || {}) } };
      if (editor.field === 'title') next.title = value;
      else if (editor.field === 'originalTitle') {
        if (value) next.metadata.originalTitle = value; else delete next.metadata.originalTitle;
        next.originalTitle = value || undefined;
      } else if (editor.field === 'releaseDate') {
        next.releaseDate = value || undefined;
        next.year = undefined;
      } else if (FILM_LIST_FIELDS.has(editor.field)) {
        const values = parseList(raw);
        if (values.length) next.metadata[editor.field] = values; else delete next.metadata[editor.field];
      }
      return { kind: 'film', next };
    }
    const index = records.findIndex(item => item.id === editor.viewingId);
    if (index < 0) return { error: '找不到这条观影记录' };
    const next = { ...records[index] };
    if (editor.field === 'watchedOn') {
      if (!raw) return { error: '请选择观影日期' };
      if (raw > localDateString()) return { error: '观影日期不能是未来日期' };
      next.watchedOn = raw;
    } else if (editor.field === 'reflection') {
      if (value) next.reflection = value; else delete next.reflection;
    } else {
      if (value) next[editor.field] = value; else delete next[editor.field];
    }
    return { kind: 'viewing', next, index };
  }

  function commitInlineEdit({ focusAfter = false } = {}) {
    if (activeSave) return activeSave;
    if (!inlineEditor) return Promise.resolve(true);
    if (inlineEditor.done) return activeSave || Promise.resolve(true);
    const editor = inlineEditor;
    if (normalizedFieldValue(editor.field, readInlineValue(editor)) === normalizedFieldValue(editor.field, editor.initialValue)) {
      cancelInlineEdit({ focus: focusAfter });
      return Promise.resolve(true);
    }
    const update = buildInlineUpdate(editor);
    if (update.error) { setEditorError(editor, update.error); focusInlineEditor(editor); return Promise.resolve(false); }
    setEditorError(editor, '');
    editor.done = true;
    if (editor.kind === 'date') editor.input.readOnly = true;
    activeSave = (async () => {
      try {
        if (update.kind === 'film') {
          await onSaveFilm?.(update.next);
          currentFilm = update.next;
        } else {
          await onEditViewing?.(update.next);
          records = records.map(item => item.id === update.next.id ? update.next : item);
          records.sort(oldestViewingFirst);
        }
      } catch (cause) {
        editor.done = false;
        if (editor.kind === 'date') editor.input.readOnly = false;
        setEditorError(editor, cause.message || '保存失败，请重试');
        focusInlineEditor(editor);
        return false;
      } finally {
        activeSave = null;
      }
      inlineEditor = null;
      renderBody({ focusField: focusAfter ? { field: editor.field, viewingId: editor.viewingId } : null });
      return true;
    })();
    return activeSave;
  }

  function showActionError(message) {
    let alert = content.querySelector('.detail-action-error');
    if (!alert) {
      alert = document.createElement('p');
      alert.className = 'detail-action-error';
      alert.setAttribute('role', 'alert');
      content.prepend(alert);
    }
    alert.textContent = message;
  }

  function clearActionError() {
    content.querySelector('.detail-action-error')?.remove();
  }

  async function setRating(viewingId, star) {
    if (activeSave || posterBusy) return;
    const viewing = records.find(item => item.id === viewingId);
    if (!viewing) return;
    const next = { ...viewing };
    if (Number(viewing.rating) === star) delete next.rating; else next.rating = star;
    try {
      await onEditViewing?.(next);
    } catch (cause) {
      showActionError(cause.message || '评分保存失败，请重试');
      return;
    }
    records = records.map(item => item.id === next.id ? next : item);
    renderBody();
  }

  function showPosterEditor() {
    if (inlineEditor || activeSave) return;
    const currentHero = content.querySelector('.detail-hero');
    if (!currentHero) return;
    currentHero.outerHTML = posterEditorMarkup(currentFilm);
    content.querySelector('#detail-film-poster')?.focus({ preventScroll: true });
  }

  async function persistPosterUpdate(updated, error) {
    error.textContent = '';
    try {
      await onSaveFilm?.(updated);
      currentFilm = updated;
    } catch (cause) {
      error.textContent = cause.message || '海报保存失败，请重试';
      return;
    }
    renderBody({ focusPoster: true });
  }

  async function handlePosterFile(fileInput) {
    const file = fileInput.files?.[0];
    if (!file || posterBusy) return;
    const error = fileInput.closest('.detail-poster-editor')?.querySelector('.detail-poster-error');
    if (!error) return;
    posterBusy = true;
    error.textContent = '';
    if (file.size > MAX_POSTER_BYTES) { error.textContent = '海报文件不能超过 24 MB'; fileInput.value = ''; posterBusy = false; return; }
    const url = URL.createObjectURL(file);
    try {
      const image = await decodeImage(url);
      if (closing) return;
      const focal = await openPosterCrop({ src: url, width: image.naturalWidth, height: image.naturalHeight, focalPoint: { x: .5, y: .5 }, returnFocus: fileInput });
      if (!focal) { fileInput.value = ''; return; }
      const updated = { ...currentFilm, posterDataUrl: posterSourceDataUrl(image), posterUrl: undefined, posterFocalPoint: focal };
      await persistPosterUpdate(updated, error);
    } catch (cause) {
      error.textContent = cause.message || '海报处理失败，请重试';
      fileInput.value = '';
    } finally {
      posterBusy = false;
      URL.revokeObjectURL(url);
    }
  }

  async function handlePosterAdjust(button) {
    if (posterBusy || closing) return;
    const error = button.closest('.detail-poster-editor')?.querySelector('.detail-poster-error');
    const source = currentFilm.posterDataUrl || currentFilm.posterUrl;
    if (!source || !error) return;
    posterBusy = true;
    error.textContent = '';
    try {
      const image = await decodeImage(source);
      const focal = await openPosterCrop({ src: source, width: image.naturalWidth, height: image.naturalHeight, focalPoint: currentFilm.posterFocalPoint, returnFocus: button });
      if (!focal) return;
      await persistPosterUpdate({ ...currentFilm, posterFocalPoint: focal }, error);
    } catch (cause) {
      error.textContent = cause.message || '海报处理失败，请重试';
    } finally {
      posterBusy = false;
    }
  }

  function showDeleteConfirmation(viewingId) {
    content.querySelector('.detail-delete-confirm')?.remove();
    const removesFilm = records.length === 1 && records[0]?.id === viewingId;
    const dialog = document.createElement('div');
    dialog.className = 'detail-delete-confirm';
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'detail-delete-title');
    dialog.innerHTML = '<div class="detail-delete-confirm__card"><h2 id="detail-delete-title">' +
      (removesFilm ? '删除最后一条观影记录？' : '删除这条观影记录？') +
      '</h2><p>' + (removesFilm ? '这部电影、海报和影片截图会从片库一并移除，删除后无法恢复。' : '删除后无法恢复。') +
      '</p><div><button type="button" data-cancel-delete>取消</button><button type="button" data-confirm-delete>' +
      (removesFilm ? '删除电影和记录' : '删除记录') + '</button></div></div>';
    content.append(dialog);
    const cancel = dialog.querySelector('[data-cancel-delete]');
    cancel.addEventListener('click', () => dialog.remove());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.remove(); });
    dialog.querySelector('[data-confirm-delete]').addEventListener('click', async event => {
      event.currentTarget.disabled = true;
      try { await onDeleteViewing?.(viewingId, removesFilm); }
      catch (cause) { event.currentTarget.disabled = false; dialog.remove(); showActionError(cause.message || '删除失败，请重试'); }
    });
    cancel.focus();
  }

  content.addEventListener('mousedown', event => {
    // Keep a single pointer press from focusing the read view or selecting its text.
    if (event.button === 0 && event.target.closest(REFLECTION_TRIGGER)) event.preventDefault();
  });

  content.addEventListener('dblclick', event => {
    const trigger = event.target.closest(REFLECTION_TRIGGER);
    if (!trigger) return;
    event.preventDefault();
    const offset = reflectionOffsetAt(trigger, event.clientX, event.clientY);
    if (offset !== null) startInlineEdit(trigger, offset);
  });

  // Handle the second touch directly so iOS can open the keyboard within the gesture.
  content.addEventListener('touchstart', event => {
    const trigger = event.target.closest(REFLECTION_TRIGGER);
    if (!trigger || event.touches.length !== 1 || inlineEditor || activeSave) {
      reflectionTouch = lastReflectionTap = null;
      return;
    }
    const { identifier, clientX, clientY } = event.changedTouches[0];
    reflectionTouch = { trigger, identifier, x: clientX, y: clientY, time: event.timeStamp, scrollTop: overlay.scrollTop };
  }, { passive: true });

  function movedSince(touch, point) {
    return Math.hypot(point.clientX - touch.x, point.clientY - touch.y) > TAP_SLOP;
  }

  content.addEventListener('touchmove', event => {
    const point = [...event.changedTouches].find(item => item.identifier === reflectionTouch?.identifier);
    if (point && movedSince(reflectionTouch, point)) reflectionTouch = lastReflectionTap = null;
  }, { passive: true });

  content.addEventListener('touchcancel', () => { reflectionTouch = lastReflectionTap = null; });

  content.addEventListener('touchend', event => {
    const touch = reflectionTouch;
    reflectionTouch = null;
    if (!touch) return;
    const previous = lastReflectionTap;
    lastReflectionTap = null;
    const point = [...event.changedTouches].find(item => item.identifier === touch.identifier);
    if (!point || movedSince(touch, point) || overlay.scrollTop !== touch.scrollTop || event.timeStamp - touch.time > DOUBLE_TAP_DELAY) return;
    const { clientX: x, clientY: y } = point;
    if (document.elementFromPoint(x, y)?.closest(REFLECTION_TRIGGER) !== touch.trigger) return;
    const offset = reflectionOffsetAt(touch.trigger, x, y);
    if (offset === null) return;
    if (previous?.trigger === touch.trigger && event.timeStamp - previous.time <= DOUBLE_TAP_DELAY && !movedSince(previous, point)) {
      event.preventDefault();
      startInlineEdit(touch.trigger, offset);
    } else {
      lastReflectionTap = { trigger: touch.trigger, x, y, time: event.timeStamp };
    }
  }, { passive: false });

  content.addEventListener('click', event => {
    const viewingToggle = event.target.closest('[data-viewing-toggle]');
    if (viewingToggle) { toggleViewing(viewingToggle); return; }
    const ratingButton = event.target.closest('[data-rating-star]');
    if (ratingButton) {
      const viewingId = ratingButton.closest('[data-rating-for]')?.dataset.ratingFor;
      if (viewingId) setRating(viewingId, Number(ratingButton.dataset.ratingStar));
      return;
    }
    if (event.target.closest('[data-edit-poster]')) { showPosterEditor(); return; }
    const adjust = event.target.closest('[data-poster-adjust]');
    if (adjust) { handlePosterAdjust(adjust); return; }
    const deleteButton = event.target.closest('[data-delete-viewing]');
    if (deleteButton) { showDeleteConfirmation(deleteButton.dataset.deleteViewing); return; }
    if (event.target.closest('[data-add-viewing]')) { showNewViewingForm(); return; }
    const toggle = event.target.closest('[data-reflection-toggle]');
    if (toggle) {
      const record = toggle.closest('.detail-viewing-record');
      const reflection = record?.querySelector('.detail-reflection');
      if (!reflection) return;
      const clamped = reflection.classList.toggle('is-clamped');
      toggle.textContent = clamped ? '展开' : '收起';
      toggle.setAttribute('aria-expanded', String(!clamped));
      return;
    }
    const trigger = event.target.closest('[data-edit-field]');
    if (!trigger || trigger.classList.contains('detail-inline-input')) return;
    if (inlineEditor?.trigger === trigger) return;
    event.preventDefault();
    // Screen readers can activate the button without a pointer or coordinates.
    if (trigger.dataset.editField === 'reflection' && event.detail !== 0) return;
    startInlineEdit(trigger);
  });

  content.addEventListener('change', event => {
    if (event.target.id === 'detail-film-poster') { handlePosterFile(event.target); return; }
    if (event.target.classList.contains('detail-inline-input') && event.target.type === 'date') commitInlineEdit({ focusAfter: true });
  });

  content.addEventListener('focusout', event => {
    if (!inlineEditor) return;
    // Moving focus from the calendar button to its input starts the edit.
    const field = inlineEditor.kind === 'date' ? inlineEditor.input : inlineEditor.trigger;
    if (event.target !== field) return;
    commitInlineEdit();
  });

  content.addEventListener('keydown', event => {
    const editor = inlineEditor;
    const isEditor = editor && (event.target === editor.trigger || event.target === editor.input);
    if (isEditor) {
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        cancelInlineEdit();
        return;
      }
      if (event.isComposing) return;
      if (event.key === 'Enter') {
        if (editor.field === 'reflection') return;
        event.preventDefault(); event.stopPropagation();
        commitInlineEdit({ focusAfter: true });
      }
      return;
    }
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[role="button"][data-edit-field]')) {
      event.preventDefault();
      startInlineEdit(event.target);
    }
  });

  function showNewViewingForm() {
    if (activeSave || closing || overlay.querySelector('dialog[open]')) return;
    if (inlineEditor) cancelInlineEdit({ focus: false });
    openNewViewingSheet(overlay, currentFilm, {
      onSave: onAddViewing,
      onSaved(viewing) {
        records.push(viewing);
        records.sort(oldestViewingFirst);
        openViewingIds.add(viewing.id);
        renderBody();
        const record = content.querySelectorAll('.detail-viewing-record')[records.indexOf(viewing)];
        record.querySelector('[data-viewing-toggle]').focus({ preventScroll: true });
        record.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  const app = document.querySelector('#app');
  const tabBar = document.querySelector('#tab-dock') || document.querySelector('#tab-bar');
  const previousInert = [app?.inert, tabBar?.inert];
  if (app) app.inert = true;
  if (tabBar) tabBar.inert = true;
  const clone = posterClone(source, currentFilm.title);
  clone.classList.add('shared-poster'); Object.assign(clone.style, rectStyle(sourceRect, sourceRadius)); root.append(clone);
  sourceElement?.setAttribute('aria-hidden', 'true');
  const animation = !reduceMotion && !matchMedia('(prefers-reduced-motion: reduce)').matches;

  const close = () => {
    if (overlay.querySelector('dialog[open]')) return;
    if (closePromise) return closePromise;
    closePromise = (async () => {
      if (activeSave) {
        const saved = await activeSave;
        if (!saved) { closePromise = null; return; }
      }
      if (inlineEditor) {
        const saved = await commitInlineEdit();
        if (!saved) { closePromise = null; return; }
      }
      await stills?.whenIdle();
      closing = true;
      content.classList.remove('is-ready');
      const backElement = sourceElement?.isConnected ? sourceElement.querySelector('img, .poster-placeholder') || sourceElement : null;
      const target = posterBounds(backElement);
      const posterVisual = hero?.isConnected ? (hero.querySelector('img, .poster-placeholder') || hero) : content.querySelector('.detail-poster-editor img, .detail-poster-editor .poster-file__empty');
      let movingPoster;
      let start;
      if ((!animation || !backElement || !posterVisual) && clone.isConnected) { openingAnimation?.cancel(); clone.remove(); }
      if (animation && backElement && posterVisual) {
        if (clone.isConnected) {
          start = clone.getBoundingClientRect();
          Object.assign(clone.style, rectStyle(start));
          openingAnimation?.cancel();
          movingPoster = clone;
        } else {
          start = posterBounds(posterVisual);
          movingPoster = posterClone(posterVisual, currentFilm.title);
          movingPoster.classList.add('shared-poster'); Object.assign(movingPoster.style, rectStyle(start)); root.append(movingPoster);
          if (hero?.isConnected) hero.style.opacity = '0';
        }
      }
      const overlayFade = overlay.animate([{ opacity: getComputedStyle(overlay).opacity }, { opacity: 0 }], { duration: animation ? 330 : 150, fill: 'forwards', easing: animation ? 'cubic-bezier(.4,0,.8,.3)' : 'ease-out' });
      const returnMotion = movingPoster ? movingPoster.animate([rectStyle(start), rectStyle(target, sourceRadius)], { duration: 340, fill: 'forwards', easing: 'cubic-bezier(.4,.0,.8,.3)' }) : null;
      await Promise.all([overlayFade.finished.catch(() => {}), returnMotion?.finished.catch(() => {})]);
      stills?.destroy(); movingPoster?.remove(); overlay.remove(); sourceElement?.removeAttribute('aria-hidden');
      if (app) app.inert = previousInert[0];
      if (tabBar) tabBar.inert = previousInert[1];
      onClose?.(); sourceElement?.focus?.({ preventScroll: true });
    })();
    return closePromise;
  };

  closeButton.addEventListener('click', close);
  overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
  overlay.addEventListener('keydown', event => {
    if (event.target.closest('dialog')) return;
    if (event.key === 'Escape') {
      close();
      event.preventDefault();
    }
    if (event.key === 'Tab') {
      const focusable = [...overlay.querySelectorAll('button, input, textarea, select, [tabindex="0"]')].filter(element => !element.closest('[inert]') && element.getClientRects().length);
      const first = focusable[0]; const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  closeButton.focus({ preventScroll: true });
  overlay.animate([{ opacity: 0 }, { opacity: 1 }], { duration: animation ? 200 : 140, fill: 'forwards', easing: 'ease-out' });
  if (hero) hero.style.opacity = '0';
  openingAnimation = clone.animate(animation ? [rectStyle(sourceRect, sourceRadius), rectStyle(hero?.getBoundingClientRect() || { left: 0, top: 0, width: 0, height: 0 })] : [{ opacity: 1 }, { opacity: 0 }], { duration: animation ? 360 : 140, fill: 'forwards', easing: animation ? 'cubic-bezier(.2,.78,.2,1)' : 'ease-out' });
  openingAnimation.finished.then(() => {
    if (closing) return;
    clone.remove(); if (hero) hero.style.opacity = '1'; content.classList.add('is-ready');
  }).catch(() => {});
  return { close, overlay };
}
