import { escapeHTML, icon } from './dom.js?v=20261231-162';
import { posterSourceDataUrl, posterStyle } from './poster.js?v=20261231-162';
import { openPosterCrop } from './poster-crop.js?v=20261231-162';
import { formatCalendarDate, releaseDateLabel } from './release-date.js?v=20261231-162';
import { mountGlassButton } from './liquid-glass-button.js?v=20261231-162';
import { mountFilmStills } from './film-stills.js?v=20261231-162';
import { doubanAutofillValues, doubanImageProxyUrl, doubanApiOrigin, getDoubanMovie, searchDouban } from './douban.js?v=20261231-162';

const id = prefix => prefix + '-' + (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36));
const today = () => {
  const now = new Date();
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
};
const values = form => Object.fromEntries(new FormData(form).entries());
export function parseFilmList(value) {
  return String(value || '').split(/[,，、\n]/).map(item => item.trim()).filter(Boolean);
}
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

function filmSearchMarkup() {
  return '<div class="film-search" data-film-search>' +
    '<div class="film-search__row">' +
      '<div class="film-search__input-wrap">' +
        '<svg class="film-search__icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg>' +
        '<input class="film-search__input" id="film-search-input" type="search" aria-label="从豆瓣搜索影片" placeholder="输入片名，自动填写" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80" enterkeyhint="search">' +
      '</div>' +
      '<button class="film-search__submit" type="button" data-douban-search-submit>搜索</button>' +
    '</div>' +
    '<div class="film-search__status" data-douban-status role="status" aria-live="polite"></div>' +
    '<ul class="film-search__results" id="film-search-results" data-douban-results aria-label="豆瓣影片搜索结果"></ul>' +
    '<div class="film-search__applied" data-douban-applied role="status" aria-live="polite" hidden><span data-douban-applied-text></span><button class="film-search__undo" type="button" data-douban-undo>撤销本次填充</button></div>' +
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
  return '<div class="archive-item"><label class="archive-row"><span class="archive-row__label">外文原名</span><input class="archive-row__value" id="film-original-title" name="originalTitle" autocomplete="off" data-summary-label="外文原名" placeholder="选填"></label></div>' +
    '<div class="archive-item"><label class="archive-row"><span class="archive-row__label">导演</span><input class="archive-row__value" id="film-directors" name="directors" data-summary-label="导演" placeholder="选填"></label></div>' +
    '<div class="archive-item"><label class="archive-row"><span class="archive-row__label">主演</span><input class="archive-row__value" id="film-cast" name="cast" data-summary-label="主演" placeholder="选填"></label></div>' +
    '<div class="archive-item"><label class="archive-row"><span class="archive-row__label">电影类型</span><input class="archive-row__value" id="film-genres" name="genres" data-summary-label="电影类型" placeholder="如：剧情、悬疑"></label></div>' +
    '<div class="archive-item"><label class="archive-row"><span class="archive-row__label">国家 / 地区</span><input class="archive-row__value" id="film-countries" name="countries" data-summary-label="国家 / 地区" placeholder="选填"></label></div>' +
    '<div class="archive-item"><label class="archive-row"><span class="archive-row__label">上映时间</span><input class="archive-row__value" id="film-release-date" name="releaseDate" type="date" min="1888-01-01" max="2100-12-31" data-summary-label="上映时间"></label></div>' +
    '<input id="film-year" name="year" type="hidden" data-summary-label="上映年份" value="">';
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

function optionalCardMarkup(step, title, placeholder, body, attributes = '') {
  return '<details class="form-card form-card--optional" data-summary-card' + attributes + '>' +
    '<summary class="form-card-summary">' +
      '<span class="form-card-step" aria-hidden="true">' + step + '</span>' +
      '<span class="form-card-summary-text"><span class="form-card-title">' + title + '</span><span class="form-card-subtitle" data-summary-text>' + placeholder + '</span></span>' +
      '<span class="form-card-chevron" aria-hidden="true">▾</span>' +
    '</summary>' +
    '<div class="form-card-body">' + body + '</div>' +
  '</details>';
}

let posterDraft = null;

export function renderAddMovies(container, films, { onFirstViewing, onRewatch, onCancel, rewatchFilmId = null, screenshotStore }) {
  if (posterDraft) { URL.revokeObjectURL(posterDraft.url); posterDraft = null; }
  let mode = rewatchFilmId ? 'rewatch' : 'first';
  const newFilmId = id('film');
  const drafts = new Map();
  let gallery;
  let cropOpen = false;
  let posterLoadToken = 0;
  let requestController = null;
  let searchSequence = 0;
  const syncPosterDraft = () => {
    const preview = container.querySelector('[data-poster-preview]');
    const picker = container.querySelector('[data-poster-picker]');
    const adjust = container.querySelector('[data-poster-adjust]');
    if (!preview || !picker) return;
    if (!posterDraft) {
      picker.removeAttribute('data-chosen');
      preview.removeAttribute('src');
      preview.removeAttribute('style');
      preview.alt = '';
      if (adjust) adjust.hidden = true;
      return;
    }
    preview.src = posterDraft.url;
    preview.alt = '已选海报预览';
    preview.style.cssText = posterStyle(posterDraft.focal);
    picker.setAttribute('data-chosen', '');
    if (adjust) adjust.hidden = false;
    const input = container.querySelector('#film-poster');
    if (input) input.setAttribute('aria-label', '更换海报：' + posterDraft.file.name);
  };
  const draw = () => {
    requestController?.abort();
    requestController = null;
    searchSequence += 1;
    posterLoadToken += 1;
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
    const searchPanel = isRewatch ? '' : filmSearchMarkup();
    const archiveCard = isRewatch ? '' : optionalCardMarkup('04', '影片档案', '外文原名 · 导演 · 主演 · 电影类型 · 国家 / 地区 · 上映时间', archiveFieldsMarkup(), ' data-archive-card');
    const placeCard = optionalCardMarkup(isRewatch ? '04' : '05', '同行与地点', '同行人 · 观看地点', companionsFieldsMarkup());
    container.innerHTML = '<section class="screen form-screen">' +
      (isRewatch ? '<div class="form-top"><div><h1>记录一次重看</h1></div></div>' : '') +
      '<form data-film-form>' +
        (modeSwitch ? '<div class="form-mode-switch">' + modeSwitch + '</div>' : '') +
        '<section class="form-card form-card--composer" aria-labelledby="film-card-heading">' +
          cardHead('01', 'film-card-heading', '电影') +
          searchPanel +
          filmLead +
        '</section>' +
        '<section class="form-card form-card--reflection" aria-labelledby="reflection-card-heading">' +
          cardHead('02', 'reflection-card-heading', '观影感悟') +
          reflectionFieldMarkup() +
        '</section>' +
        '<section data-film-stills aria-labelledby="stills-card-heading"></section>' +
        archiveCard +
        placeCard +
        '<div class="form-actions"><p class="form-error" role="alert" aria-live="polite"></p><button class="glass-button form-submit" type="submit"><span>保存观影记录</span></button></div>' +
      '</form></section>';
    syncPosterDraft();
    mountGlassButton(container.querySelector('.form-submit'));
    const form = container.querySelector('[data-film-form]');
    const submit = form.querySelector('.form-submit');
    const choice = form.querySelector('#rewatch-film');
    const mountGallery = () => {
      gallery?.destroy();
      const filmId = choice?.value || newFilmId;
      gallery = mountFilmStills(form.querySelector('[data-film-stills]'), {
        filmId, store: screenshotStore,
        draft: {
          heading: cardHead('03', 'stills-card-heading', '影片画面'),
          initialItems: drafts.get(filmId) ?? (isRewatch ? undefined : []),
          onChange: items => drafts.set(filmId, items),
          onBusy(locked) {
            submit.disabled = locked;
            if (choice) choice.disabled = locked;
          }
        }
      });
    };
    mountGallery();
    choice?.addEventListener('change', mountGallery);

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
    const clearPoster = () => {
      posterLoadToken += 1;
      if (posterDraft) URL.revokeObjectURL(posterDraft.url);
      posterDraft = null;
      syncPosterDraft();
    };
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
    const loadPosterFile = async (file, { source = 'manual', openCropAfter = false, signal } = {}) => {
      if (file.size > MAX_POSTER_BYTES) throw new Error('海报文件不能超过 24 MB');
      const token = ++posterLoadToken;
      const url = URL.createObjectURL(file);
      let image;
      try { image = await decodePoster(url); }
      catch (cause) {
        URL.revokeObjectURL(url);
        if (token !== posterLoadToken) return false;
        throw new Error(cause.message || '无法读取这张图片，请换一种格式');
      }
      if (token !== posterLoadToken || signal?.aborted || !form.isConnected) {
        URL.revokeObjectURL(url);
        return false;
      }
      if (posterDraft) URL.revokeObjectURL(posterDraft.url);
      posterDraft = { file, url, width: image.naturalWidth, height: image.naturalHeight, focal: { x: .5, y: .5 }, source };
      syncPosterDraft();
      if (openCropAfter) await openCrop();
      return true;
    };
    posterAdjust?.addEventListener('click', openCrop);
    if (posterInput) {
      posterInput.addEventListener('change', async event => {
        const file = event.target.files?.[0];
        if (!file) return;
        const error = container.querySelector('.form-error');
        if (error) error.textContent = '';
        try { await loadPosterFile(file, { source: 'manual', openCropAfter: true }); }
        catch (cause) {
          if (error) error.textContent = cause.message || '无法读取这张图片，请换一种格式';
          posterInput.value = '';
        }
      });
    }
    const searchBox = container.querySelector('[data-film-search]');
    let lastAutoFill = null;
    if (searchBox) {
      const searchInput = searchBox.querySelector('#film-search-input');
      const searchButton = searchBox.querySelector('[data-douban-search-submit]');
      const status = searchBox.querySelector('[data-douban-status]');
      const results = searchBox.querySelector('[data-douban-results]');
      const applied = searchBox.querySelector('[data-douban-applied]');
      const appliedText = searchBox.querySelector('[data-douban-applied-text]');
      const undoButton = searchBox.querySelector('[data-douban-undo]');
      const archiveCard = container.querySelector('[data-archive-card]');
      const fieldNames = ['title', 'originalTitle', 'directors', 'cast', 'genres', 'countries', 'releaseDate', 'year'];
      const setStatus = (message, tone = '') => {
        status.textContent = message;
        if (tone) status.dataset.tone = tone; else delete status.dataset.tone;
      };
      const currentRequest = sequence => sequence === searchSequence && form.isConnected;
      const beginRequest = () => {
        requestController?.abort();
        requestController = new AbortController();
        searchSequence += 1;
        return { sequence: searchSequence, signal: requestController.signal };
      };
      const renderCandidates = candidates => {
        results.innerHTML = candidates.map(candidate => {
          const poster = doubanImageProxyUrl(candidate.poster);
          return '<li class="film-result-item"><button class="film-result" type="button" data-douban-id="' + escapeHTML(candidate.id) + '" data-douban-title="' + escapeHTML(candidate.title) + '" aria-pressed="false">' +
            (poster ? '<img class="film-result__poster" src="' + escapeHTML(poster) + '" alt="" loading="lazy" crossorigin="anonymous" referrerpolicy="no-referrer">' : '<span class="film-result__poster film-result__poster--empty" aria-hidden="true"></span>') +
            '<span class="film-result__copy"><span class="film-result__title">' + escapeHTML(candidate.title) + (candidate.year ? ' <span class="film-result__year">' + escapeHTML(candidate.year) + '</span>' : '') + '</span>' +
            (candidate.subtitle ? '<span class="film-result__meta">' + escapeHTML(candidate.subtitle) + '</span>' : '') +
            '</span><span class="film-result__pick" aria-hidden="true">选择</span></button></li>';
        }).join('');
      };
      const runSearch = async () => {
        const query = searchInput.value.trim();
        if (!query) {
          setStatus('请输入片名。', 'error');
          searchInput.focus();
          return;
        }
        const { sequence, signal } = beginRequest();
        results.innerHTML = '';
        results.removeAttribute('aria-busy');
        searchButton.disabled = true;
        searchButton.textContent = '搜索中…';
        setStatus(doubanApiOrigin() ? '正在搜索豆瓣…首次连接可能需要约一分钟。' : '正在搜索豆瓣…');
        try {
          const candidates = await searchDouban(query, { signal });
          if (!currentRequest(sequence)) return;
          if (!candidates.length) {
            setStatus('没有找到匹配的电影，可以试试更短的片名或外文原名，仍可手动填写。');
            return;
          }
          renderCandidates(candidates);
          setStatus('找到 ' + candidates.length + ' 部电影，请选择匹配项。');
        } catch (error) {
          if (error?.name === 'AbortError' || !currentRequest(sequence)) return;
          results.innerHTML = '';
          setStatus(error?.message || '搜索暂时不可用，请稍后重试或手动填写。', 'error');
        } finally {
          if (currentRequest(sequence)) {
            searchButton.disabled = false;
            searchButton.textContent = '搜索';
          }
        }
      };
      const fillPosterFromMovie = async (movie, signal, sequence) => {
        if (posterDraft && posterDraft.source !== 'douban') return { changed: false, error: '' };
        if (!movie.poster) {
          if (posterDraft?.source === 'douban') clearPoster();
          return { changed: false, error: '' };
        }
        try {
          const response = await fetch(doubanImageProxyUrl(movie.poster), { signal, cache: 'no-store', referrerPolicy: 'no-referrer' });
          if (!response.ok) throw new Error('海报读取失败');
          const blob = await response.blob();
          if (!blob.type.startsWith('image/')) throw new Error('海报读取失败');
          if (!currentRequest(sequence)) return { changed: false, error: '' };
          if (posterDraft && posterDraft.source !== 'douban') return { changed: false, error: '' };
          const file = new File([blob], 'douban-' + movie.id + '.jpg', { type: blob.type || 'image/jpeg' });
          const changed = await loadPosterFile(file, { source: 'douban', openCropAfter: false, signal });
          return { changed, error: '' };
        } catch (error) {
          if (error?.name === 'AbortError') throw error;
          if (!currentRequest(sequence)) return { changed: false, error: '' };
          if (posterDraft?.source === 'douban') clearPoster();
          return { changed: false, error: error?.message || '海报读取失败' };
        }
      };
      const applyMovieFields = movie => {
        const nextValues = doubanAutofillValues(movie);
        const previous = lastAutoFill;
        const undoFields = {};
        let changed = 0;
        let manualKept = false;
        for (const name of fieldNames) {
          const field = form.querySelector('[name="' + name + '"]');
          if (!field) continue;
          const current = field.value;
          const previousEntry = previous?.fields?.[name];
          const wasAuto = Boolean(previousEntry) && current === previousEntry.after;
          if (current !== '' && !wasAuto) {
            manualKept = true;
            continue;
          }
          const next = nextValues[name] ?? '';
          if (current !== next) {
            field.value = next;
            field.dispatchEvent(new Event('input', { bubbles: true }));
            changed += 1;
          }
          undoFields[name] = { before: current, after: next };
        }
        if (archiveCard && Object.entries(undoFields).some(([name, entry]) => name !== 'title' && entry.before !== entry.after)) archiveCard.open = true;
        return { changed, manualKept, undoFields };
      };
      searchButton.addEventListener('click', runSearch);
      searchInput.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
          event.preventDefault();
          runSearch();
        }
      });
      results.addEventListener('click', async event => {
        const button = event.target.closest('[data-douban-id]');
        if (!button) return;
        const { sequence, signal } = beginRequest();
        const posterWasManual = Boolean(posterDraft && posterDraft.source !== 'douban');
        results.querySelectorAll('[data-douban-id]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        results.setAttribute('aria-busy', 'true');
        setStatus('正在读取《' + (button.dataset.doubanTitle || '') + '》的影片资料…');
        try {
          const movie = await getDoubanMovie(button.dataset.doubanId, { signal });
          if (!currentRequest(sequence)) return;
          const posterResult = await fillPosterFromMovie(movie, signal, sequence);
          if (!currentRequest(sequence)) return;
          const fieldResult = applyMovieFields(movie);
          const manualKept = fieldResult.manualKept || posterWasManual || Boolean(posterDraft && posterDraft.source !== 'douban');
          lastAutoFill = { fields: fieldResult.undoFields, posterChanged: posterResult.changed };
          const changed = fieldResult.changed + (posterResult.changed ? 1 : 0);
          const hasOnlyYear = !movie.releaseDate && Boolean(movie.year);
          if (changed > 0) {
            appliedText.textContent = '已根据豆瓣资料自动填写' + (manualKept ? '，保留了手动填写的内容' : '') + '。';
            applied.hidden = false;
          }
          if (posterResult.error) {
            setStatus(changed > 0 ? '影片资料已填入，但海报未能读取，可手动添加。' : '海报未能读取，可手动添加。', 'error');
          } else if (changed > 0) {
            setStatus(hasOnlyYear ? '豆瓣只返回了上映年份 ' + movie.year + '，上映日期可手动补充。' : '');
          } else if (manualKept) {
            setStatus('已读取《' + movie.title + '》，没有覆盖你手动填写的内容。');
          } else {
            setStatus('已读取《' + movie.title + '》，没有可自动填写的资料，仍可手动填写。');
          }
          results.innerHTML = '';
        } catch (error) {
          if (error?.name === 'AbortError' || !currentRequest(sequence)) return;
          setStatus(error?.message || '读取影片资料失败，请稍后重试或手动填写。', 'error');
        } finally {
          if (currentRequest(sequence)) results.removeAttribute('aria-busy');
        }
      });
      undoButton.addEventListener('click', () => {
        if (!lastAutoFill) return;
        let restored = 0;
        for (const [name, entry] of Object.entries(lastAutoFill.fields)) {
          const field = form.querySelector('[name="' + name + '"]');
          if (!field || field.value !== entry.after || field.value === entry.before) continue;
          field.value = entry.before;
          field.dispatchEvent(new Event('input', { bubbles: true }));
          restored += 1;
        }
        if (lastAutoFill.posterChanged && posterDraft?.source === 'douban') {
          clearPoster();
          restored += 1;
        }
        lastAutoFill = null;
        applied.hidden = true;
        setStatus(restored ? '已撤销本次自动填充。' : '没有可撤销的自动填充。');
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
        const hasReleaseDate = fields.some(field => field.name === 'releaseDate' && field.value.trim());
        const parts = fields.map(field => {
          if (field.name === 'year' && hasReleaseDate) return '';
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
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled || form.inert) return;
      const data = values(form); const error = container.querySelector('.form-error');
      error.textContent = '';
      const viewing = { id: id('viewing'), filmId: data.filmId || newFilmId, watchedOn: data.watchedOn, createdAt: new Date().toISOString(), rating: data.rating || undefined, place: data.place || undefined, companions: data.companions || undefined, reflection: data.reflection || undefined };
      const screenshots = drafts.get(viewing.filmId);
      form.inert = true;
      try {
        if (isRewatch) { await onRewatch(data.filmId, viewing, screenshots); return; }
        if (cropOpen) return;
        const title = data.title.trim(); if (!title) throw new Error('请填写片名');
        const draft = posterDraft;
        const posterDataUrl = draft ? posterSourceDataUrl(await decodePoster(draft.url)) : undefined;
        const film = { id: viewing.filmId, title, sortOrder: 0, metadata: { countries: parseFilmList(data.countries), directors: parseFilmList(data.directors), cast: parseFilmList(data.cast), genres: parseFilmList(data.genres) } };
        const originalTitle = String(data.originalTitle || '').trim();
        if (originalTitle) film.metadata.originalTitle = originalTitle;
        if (data.releaseDate) film.releaseDate = data.releaseDate;
        else if (data.year) film.year = data.year;
        if (posterDataUrl) { film.posterDataUrl = posterDataUrl; film.posterFocalPoint = draft.focal; }
        await onFirstViewing(film, viewing, screenshots);
      } catch (cause) {
        error.textContent = cause.name === 'QuotaExceededError' ? '存储空间不足，请减少图片或清理空间后重试' : cause.message || '保存失败，请重试';
      } finally { form.inert = false; }
    });
  };
  if (mode === 'rewatch' && !films.length) mode = 'first';
  draw();
  return () => {
    requestController?.abort();
    gallery?.destroy();
    drafts.clear();
  };
}
