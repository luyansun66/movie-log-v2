import { escapeHTML, icon } from './dom.js?v=20261223-82';
import { posterCropRect, posterObjectPosition, posterOutputSize } from './poster.js?v=20261223-82';
import { openPosterCrop } from './poster-crop.js?v=20261223-82';
import { formatCalendarDate, releaseDateLabel } from './release-date.js?v=20261223-82';

const id = prefix => prefix + '-' + (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36));
const today = () => {
  const now = new Date();
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
};
const values = form => Object.fromEntries(new FormData(form).entries());
export function filmOptionMarkup(film, selected) {
  const releaseDate = releaseDateLabel(film);
  return '<option value="' + escapeHTML(film.id) + '" ' + (film.id === selected ? 'selected' : '') + '>' +
    escapeHTML(film.title) + (releaseDate ? ' (' + releaseDate + ')' : '') + '</option>';
}
const requiredStar = ' <span class="required-star" aria-hidden="true">*</span>';
const MAX_POSTER_BYTES = 24 * 1024 * 1024;

async function decodePoster(url) {
  const image = new Image();
  image.src = url;
  try { await image.decode(); } catch { throw new Error('无法读取这张图片，请换一种格式'); }
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('无法读取这张图片，请换一种格式');
  return image;
}

async function compressPoster(file, focalPoint) {
  if (file.size > MAX_POSTER_BYTES) throw new Error('海报文件不能超过 24 MB');
  const url = URL.createObjectURL(file);
  try {
    const image = await decodePoster(url);
    const crop = posterCropRect(image.naturalWidth, image.naturalHeight, focalPoint);
    const size = posterOutputSize(crop.sw);
    const canvas = document.createElement('canvas');
    canvas.width = size.width; canvas.height = size.height;
    const context = canvas.getContext('2d');
    context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high';
    context.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, size.width, size.height);
    return canvas.toDataURL('image/jpeg', .84);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function cardHead(step, headingId, title) {
  return '<div class="form-card-head"><span class="form-card-step" aria-hidden="true">' + step + '</span><h2 class="form-card-title" id="' + headingId + '">' + title + '</h2></div>';
}

function posterFieldMarkup() {
  return '<div class="field field--poster">' +
    '<label class="poster-file poster-file--tile" for="film-poster" data-poster-picker>' +
      '<span class="poster-file__empty">' + icon('image') + '<span>添加海报</span></span>' +
      '<img class="poster-file__preview" data-poster-preview alt="">' +
      '<span class="poster-file__change">更换海报</span>' +
      '<input id="film-poster" name="poster" type="file" accept="image/*" aria-label="添加海报">' +
    '</label>' +
    '<button class="poster-adjust" type="button" data-poster-adjust hidden>调整位置</button>' +
  '</div>';
}

function dateRowMarkup() {
  return '<label class="archive-row" for="watched-on">' +
    '<span class="archive-row__label">观看时间' + requiredStar + '</span>' +
    '<input class="archive-row__value" id="watched-on" name="watchedOn" type="date" max="' + today() + '" value="' + today() + '" required aria-label="观看时间（必填）">' +
  '</label>';
}

function ratingFieldMarkup() {
  const stars = [1, 2, 3, 4, 5].map(value =>
    '<button class="rating-star" type="button" data-rating-star="' + value + '" aria-label="' + value + ' 星" aria-pressed="false">★</button>'
  ).join('');
  return '<div class="archive-row">' +
    '<span class="archive-row__label" id="rating-label">评分</span>' +
    '<div class="rating-control" data-rating-controller>' +
      '<div class="rating-stars" role="group" aria-labelledby="rating-label">' + stars + '</div>' +
      '<output class="rating-output" data-rating-output aria-live="polite">未评分</output>' +
      '<input id="viewing-rating" name="rating" type="hidden" value="">' +
    '</div>' +
  '</div>';
}

function reflectionFieldMarkup() {
  return '<div class="field field--reflection"><textarea id="viewing-reflection" name="reflection" aria-label="观影感悟" placeholder="记下此刻最想留下的一点感受"></textarea></div>' +
    '<button class="reflection-toggle" type="button" data-reflection-toggle aria-controls="viewing-reflection" aria-expanded="false" hidden>展开</button>';
}

export function archiveFieldsMarkup() {
  return '<div class="archive-item"><label class="archive-row"><span class="archive-row__label">导演</span><input class="archive-row__value" id="film-directors" name="directors" data-summary-label="导演" placeholder="选填"></label></div>' +
    '<div class="archive-item"><label class="archive-row"><span class="archive-row__label">主演</span><input class="archive-row__value" id="film-cast" name="cast" data-summary-label="主演" placeholder="选填"></label></div>' +
    '<div class="archive-item"><label class="archive-row"><span class="archive-row__label">电影类型</span><input class="archive-row__value" id="film-genres" name="genres" data-summary-label="电影类型" placeholder="如：剧情、悬疑"></label></div>' +
    '<div class="archive-item"><label class="archive-row"><span class="archive-row__label">国家 / 地区</span><input class="archive-row__value" id="film-countries" name="countries" data-summary-label="国家 / 地区" placeholder="选填"></label></div>' +
    '<div class="archive-item"><label class="archive-row"><span class="archive-row__label">上映时间</span><input class="archive-row__value" id="film-release-date" name="releaseDate" type="date" min="1888-01-01" max="2100-12-31" data-summary-label="上映时间"></label></div>';
}

function suggestionChipsMarkup(groupLabel, options) {
  return '<div class="archive-chips" role="group" aria-label="' + groupLabel + '快捷选项">' +
    options.map(value => '<button class="archive-chip" type="button" data-suggestion="' + value + '" aria-pressed="false">' + value + '</button>').join('') +
  '</div>';
}

function companionsFieldsMarkup() {
  return '<div class="archive-item"><label class="archive-row"><span class="archive-row__label">同行人</span><input class="archive-row__value" id="viewing-companions" name="companions" autocomplete="off" placeholder="选填" data-summary-label="同行人"></label>' +
      suggestionChipsMarkup('同行人', ['独自', '伴侣', '好友', '家人']) + '</div>' +
    '<div class="archive-item"><label class="archive-row"><span class="archive-row__label">观看地点</span><input class="archive-row__value" id="viewing-place" name="place" autocomplete="off" placeholder="选填" data-summary-label="观看地点"></label>' +
      suggestionChipsMarkup('观看地点', ['影院', '家中', '资料馆', '艺术影院']) + '</div>';
}

function optionalCardMarkup(step, title, placeholder, body) {
  return '<details class="form-card form-card--optional" data-summary-card>' +
    '<summary class="form-card-summary">' +
      '<span class="form-card-step" aria-hidden="true">' + step + '</span>' +
      '<span class="form-card-summary-text"><span class="form-card-title">' + title + '</span><span class="form-card-subtitle" data-summary-text>' + placeholder + '</span></span>' +
      '<span class="form-card-chevron" aria-hidden="true">▾</span>' +
    '</summary>' +
    '<div class="form-card-body">' + body + '</div>' +
  '</details>';
}

let posterDraft = null;

export function renderAddMovies(container, films, { onFirstViewing, onRewatch, onCancel, rewatchFilmId = null }) {
  if (posterDraft) { URL.revokeObjectURL(posterDraft.url); posterDraft = null; }
  let mode = rewatchFilmId ? 'rewatch' : 'first';
  let cropOpen = false;
  let posterLoadToken = 0;
  const syncPosterDraft = () => {
    const preview = container.querySelector('[data-poster-preview]');
    const picker = container.querySelector('[data-poster-picker]');
    const adjust = container.querySelector('[data-poster-adjust]');
    if (!preview || !picker) return;
    if (!posterDraft) {
      picker.removeAttribute('data-chosen');
      preview.removeAttribute('src');
      preview.style.objectPosition = '';
      preview.alt = '';
      if (adjust) adjust.hidden = true;
      return;
    }
    preview.src = posterDraft.url;
    preview.alt = '已选海报预览';
    preview.style.objectPosition = posterObjectPosition(posterDraft.focal);
    picker.setAttribute('data-chosen', '');
    if (adjust) adjust.hidden = false;
    const input = container.querySelector('#film-poster');
    if (input) input.setAttribute('aria-label', '更换海报：' + posterDraft.file.name);
  };
  const draw = () => {
    const isRewatch = mode === 'rewatch';
    const filmLead = isRewatch
      ? '<div class="film-side">' +
          '<label class="archive-row" for="rewatch-film"><span class="archive-row__label">选择电影' + requiredStar + '</span><select class="archive-row__value" id="rewatch-film" name="filmId" required>' + films.map(film => filmOptionMarkup(film, rewatchFilmId)).join('') + '</select></label>' +
          dateRowMarkup() +
          ratingFieldMarkup() +
        '</div>'
      : '<div class="film-draft">' +
          posterFieldMarkup() +
          '<div class="film-side">' +
            '<label class="archive-row archive-row--title" for="film-title"><span class="archive-row__label">片名' + requiredStar + '</span><input class="archive-row__value" id="film-title" name="title" autocomplete="off" placeholder="输入电影名称" required maxlength="140"></label>' +
            dateRowMarkup() +
            ratingFieldMarkup() +
          '</div>' +
        '</div>';
    const modeSwitch = isRewatch ? '<button class="subtle-link" type="button" data-switch-first>添加一部新电影</button>' : '';
    const archiveCard = isRewatch ? '' : optionalCardMarkup('03', '影片档案', '导演 · 主演 · 电影类型 · 国家 / 地区 · 上映时间', archiveFieldsMarkup());
    const placeCard = optionalCardMarkup('04', '同行与地点', '同行人 · 观看地点', companionsFieldsMarkup());
    container.innerHTML = '<section class="screen form-screen">' +
      (isRewatch ? '<div class="form-top"><div><h1>记录一次重看</h1></div></div>' : '') +
      '<form data-film-form>' +
        (modeSwitch ? '<div class="form-mode-switch">' + modeSwitch + '</div>' : '') +
        '<section class="form-card form-card--composer" aria-labelledby="film-card-heading">' +
          cardHead('01', 'film-card-heading', '电影') +
          filmLead +
        '</section>' +
        '<section class="form-card form-card--reflection" aria-labelledby="reflection-card-heading">' +
          cardHead('02', 'reflection-card-heading', '观影感悟') +
          reflectionFieldMarkup() +
        '</section>' +
        archiveCard +
        placeCard +
        '<div class="form-actions"><p class="form-error" role="alert" aria-live="polite"></p><button class="primary-button form-submit" type="submit">保存观影记录</button></div>' +
      '</form></section>';
    syncPosterDraft();

    container.querySelector('[data-switch-first]')?.addEventListener('click', () => { mode = 'first'; rewatchFilmId = null; draw(); });
    const ratingController = container.querySelector('[data-rating-controller]');
    if (ratingController) {
      const ratingInput = container.querySelector('#viewing-rating');
      const ratingStars = [...ratingController.querySelectorAll('[data-rating-star]')];
      const ratingOutput = ratingController.querySelector('[data-rating-output]');
      let rating = 0;
      const showRating = next => {
        rating = Math.max(0, Math.min(ratingStars.length, next));
        ratingStars.forEach((star, index) => {
          const on = index < rating;
          star.classList.toggle('is-on', on);
          star.setAttribute('aria-pressed', String(on));
        });
        ratingInput.value = rating ? String(rating) : '';
        ratingOutput.textContent = rating ? rating + ' 星' : '未评分';
      };
      ratingController.addEventListener('click', event => {
        const star = event.target.closest('[data-rating-star]');
        if (!star) return;
        const value = Number(star.dataset.ratingStar);
        showRating(rating === value ? 0 : value);
      });
      showRating(0);
    }
    const posterInput = container.querySelector('#film-poster');
    const posterAdjust = container.querySelector('[data-poster-adjust]');
    const openCrop = async () => {
      if (!posterDraft || cropOpen) return;
      cropOpen = true;
      try {
        const result = await openPosterCrop({
          src: posterDraft.url, width: posterDraft.width, height: posterDraft.height,
          focalPoint: posterDraft.focal, returnFocus: posterAdjust || posterInput
        });
        if (result) { posterDraft.focal = result; syncPosterDraft(); }
      } finally { cropOpen = false; }
    };
    posterAdjust?.addEventListener('click', openCrop);
    if (posterInput) {
      posterInput.addEventListener('change', async event => {
        const file = event.target.files?.[0];
        if (!file) return;
        const error = container.querySelector('.form-error');
        if (error) error.textContent = '';
        if (file.size > MAX_POSTER_BYTES) {
          if (error) error.textContent = '海报文件不能超过 24 MB';
          posterInput.value = '';
          return;
        }
        const token = ++posterLoadToken;
        const url = URL.createObjectURL(file);
        let image;
        try { image = await decodePoster(url); }
        catch (cause) {
          URL.revokeObjectURL(url);
          if (token === posterLoadToken && error) error.textContent = cause.message || '无法读取这张图片，请换一种格式';
          if (token === posterLoadToken) posterInput.value = '';
          return;
        }
        if (token !== posterLoadToken) { URL.revokeObjectURL(url); return; }
        if (posterDraft) URL.revokeObjectURL(posterDraft.url);
        posterDraft = { file, url, width: image.naturalWidth, height: image.naturalHeight, focal: { x: .5, y: .5 } };
        syncPosterDraft();
        await openCrop();
      });
    }
    const reflection = container.querySelector('#viewing-reflection');
    const reflectionToggle = container.querySelector('[data-reflection-toggle]');
    if (reflection) {
      let reflectionExpanded = false;
      const lineLimit = 15;
      const lineHeight = () => parseFloat(getComputedStyle(reflection).lineHeight) || 28;
      const syncReflection = () => {
        reflection.style.height = 'auto';
        const fullHeight = reflection.scrollHeight;
        const long = fullHeight > lineHeight() * lineLimit + 0.5;
        if (long && !reflectionExpanded) {
          reflection.readOnly = true;
          reflection.tabIndex = -1;
          reflection.style.height = lineHeight() * lineLimit + 'px';
          reflection.style.overflowY = 'hidden';
        } else {
          reflection.readOnly = false;
          reflection.removeAttribute('tabindex');
          reflection.style.height = fullHeight + 'px';
          reflection.style.overflowY = 'hidden';
        }
        if (reflectionToggle) {
          reflectionToggle.hidden = !long;
          reflectionToggle.textContent = reflectionExpanded ? '收起' : '展开';
          reflectionToggle.setAttribute('aria-expanded', String(long && reflectionExpanded));
        }
      };
      reflection.addEventListener('input', syncReflection);
      reflectionToggle?.addEventListener('click', () => {
        reflectionExpanded = !reflectionExpanded;
        syncReflection();
        if (reflectionExpanded) reflection.focus();
        else reflection.blur();
      });
      syncReflection();
    }
    container.querySelectorAll('[data-summary-card]').forEach(card => {
      const target = card.querySelector('[data-summary-text]');
      const fields = [...card.querySelectorAll('[data-summary-label]')];
      const emptyText = target.textContent;
      const update = () => {
        const parts = fields.map(field => {
          const value = field.value.trim();
          const displayValue = field.name === 'releaseDate' ? formatCalendarDate(value) || value : value;
          return displayValue ? field.dataset.summaryLabel + ' ' + displayValue : '';
        }).filter(Boolean);
        target.textContent = parts.join(' · ') || emptyText;
      };
      fields.forEach(field => field.addEventListener('input', update));
      update();
    });
    container.querySelectorAll('.archive-item').forEach(item => {
      const input = item.querySelector('.archive-row__value');
      const chips = [...item.querySelectorAll('.archive-chip')];
      if (!input || !chips.length) return;
      const sync = () => chips.forEach(chip => chip.setAttribute('aria-pressed', String(chip.textContent === input.value.trim())));
      chips.forEach(chip => chip.addEventListener('click', () => {
        input.value = chip.textContent;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        sync();
      }));
      input.addEventListener('input', sync);
      sync();
    });
    container.querySelector('[data-film-form]').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget; const data = values(form); const error = container.querySelector('.form-error');
      error.textContent = '';
      const viewing = { id: id('viewing'), filmId: data.filmId || id('film'), watchedOn: data.watchedOn, createdAt: new Date().toISOString(), rating: data.rating || undefined, place: data.place || undefined, companions: data.companions || undefined, reflection: data.reflection || undefined };
      try {
        if (isRewatch) { await onRewatch(data.filmId, viewing); return; }
        if (cropOpen) return;
        const title = data.title.trim(); if (!title) throw new Error('请填写片名');
        const draft = posterDraft;
        const posterDataUrl = draft ? await compressPoster(draft.file, draft.focal) : undefined;
        const parseList = value => String(value || '').split(/[,，\n]/).map(item => item.trim()).filter(Boolean);
        const film = { id: viewing.filmId, title, sortOrder: 0, metadata: { countries: parseList(data.countries), directors: parseList(data.directors), cast: parseList(data.cast), genres: parseList(data.genres) } };
        if (data.releaseDate) film.releaseDate = data.releaseDate;
        if (posterDataUrl) { film.posterDataUrl = posterDataUrl; film.posterFocalPoint = draft.focal; }
        await onFirstViewing(film, viewing);
      } catch (cause) { error.textContent = cause.message || '保存失败，请重试'; }
    });
  };
  if (mode === 'rewatch' && !films.length) mode = 'first';
  draw();
}
