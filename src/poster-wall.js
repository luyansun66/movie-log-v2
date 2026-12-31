import { escapeHTML, filmPoster, icon } from './dom.js?v=20261231-163';
import { reorderIds } from './gestures.js?v=20261231-163';

// Freeze the geometry before opening a modal or waiting for images to decode.
export function readWallFrame(grid, films, viewport) {
  const { width, height, offsetLeft, offsetTop } = viewport;
  const tiles = [];
  for (const tile of grid.children) {
    const rect = tile.getBoundingClientRect();
    if (rect.top >= offsetTop + height) break;
    if (rect.bottom <= offsetTop || rect.right <= offsetLeft || rect.left >= offsetLeft + width) continue;
    tiles.push({
      x: rect.left - offsetLeft, y: rect.top - offsetTop, width: rect.width, height: rect.height,
      image: tile.querySelector('img'), focal: films.get(tile.dataset.filmId).posterFocalPoint
    });
  }
  return { width, height, tiles };
}

const EDGE_SCROLL_TOP = 84;
const EDGE_SCROLL_BOTTOM = 164;
const EDGE_SCROLL_MAX_SPEED = 720;

export function edgeScrollIntent(y, height, topZone = EDGE_SCROLL_TOP, bottomZone = EDGE_SCROLL_BOTTOM) {
  if (y < topZone) return { direction: -1, intensity: Math.max(.15, Math.min(1, 1 - Math.max(0, y) / topZone)) };
  if (height - y < bottomZone) return { direction: 1, intensity: Math.max(.15, Math.min(1, 1 - (height - y) / bottomZone)) };
  return { direction: 0, intensity: 0 };
}

export function renderPosterWall(container, films, { onOpen, onOrder }) {
  let order = films.map(film => film.id);
  let original = [...order];
  let editing = false;
  let selected = null;
  let dragged = null;
  let holdTimer;
  let suppressClick = false;
  let holdX = 0;
  let holdY = 0;
  let activePointerId = null;
  let pointerX = 0;
  let pointerY = 0;
  let autoScrollFrame = 0;
  let autoScrollDirection = 0;
  let autoScrollIntensity = 0;
  let autoScrollTime = 0;
  const byId = new Map(films.map(film => [film.id, film]));
  const draw = () => {
    const tiles = order.map(id => {
      const film = byId.get(id);
      return '<button class="poster-tile" type="button" data-film-id="' + escapeHTML(id) + '" aria-label="' + escapeHTML(film.title) + (film.year ? '，' + escapeHTML(film.year) : '') + '" aria-keyshortcuts="Space ArrowUp ArrowDown ArrowLeft ArrowRight">' + filmPoster(film) + '</button>';
    }).join('');
    container.innerHTML = '<div class="poster-grid' + (editing ? ' is-editing' : '') + '" role="list" aria-label="电影档案墙">' + tiles + '</div>' +
      (editing ? '<div class="poster-edit-bar glass" role="group" aria-label="保存海报顺序"><button type="button" data-cancel-order aria-label="取消排序">' + icon('close') + '</button><button type="button" data-save-order aria-label="完成排序">' + icon('check') + '</button></div>' : '');
    if (selected) container.querySelector('[data-film-id="' + CSS.escape(selected) + '"]')?.classList.add('poster-tile--selected');
  };
  const enterEdit = id => {
    if (editing) return;
    editing = true; original = [...order]; selected = id || order[0] || null; draw();
    container.querySelector('[data-film-id="' + CSS.escape(selected || '') + '"]')?.focus({ preventScroll: true });
  };
  const stopAutoScroll = () => {
    if (autoScrollFrame) cancelAnimationFrame(autoScrollFrame);
    autoScrollFrame = 0;
    autoScrollDirection = 0;
    autoScrollIntensity = 0;
    autoScrollTime = 0;
  };
  const placeAfter = (fromId, toId) => {
    const from = order.indexOf(fromId); const to = order.indexOf(toId);
    if (from < 0 || to < 0 || from === to) return;
    order = reorderIds(order, from, to);
    const grid = container.querySelector('.poster-grid');
    const moving = grid.querySelector('[data-film-id="' + CSS.escape(fromId) + '"]');
    const target = grid.querySelector('[data-film-id="' + CSS.escape(toId) + '"]');
    if (from < to) target.after(moving); else target.before(moving);
    selected = fromId;
    container.querySelectorAll('.poster-tile--selected').forEach(el => el.classList.remove('poster-tile--selected'));
    moving.classList.add('poster-tile--selected');
  };
  const moveDraggedTo = (x, y) => {
    if (!dragged) return;
    const target = document.elementsFromPoint(x, y)
      .map(element => element.closest('[data-film-id]'))
      .find(element => element && element.dataset.filmId !== dragged);
    if (target) placeAfter(dragged, target.dataset.filmId);
  };
  const autoScrollStep = now => {
    autoScrollFrame = 0;
    if (!dragged || !autoScrollDirection) return;
    const elapsed = autoScrollTime ? Math.min(40, now - autoScrollTime) : 16;
    autoScrollTime = now;
    window.scrollBy(0, autoScrollDirection * EDGE_SCROLL_MAX_SPEED * autoScrollIntensity * elapsed / 1000);
    moveDraggedTo(pointerX, pointerY);
    autoScrollFrame = requestAnimationFrame(autoScrollStep);
  };
  const updateAutoScroll = y => {
    if (!dragged) return;
    const viewport = window.visualViewport;
    const intent = edgeScrollIntent(y - (viewport?.offsetTop || 0), viewport?.height || window.innerHeight);
    autoScrollDirection = intent.direction;
    autoScrollIntensity = intent.intensity;
    if (!autoScrollDirection) {
      stopAutoScroll();
      return;
    }
    if (!autoScrollFrame) {
      autoScrollTime = 0;
      autoScrollFrame = requestAnimationFrame(autoScrollStep);
    }
  };
  const finishInteraction = event => {
    if (event && activePointerId !== event.pointerId) return;
    clearTimeout(holdTimer); holdTimer = null;
    const moving = dragged ? container.querySelector('[data-film-id="' + CSS.escape(dragged) + '"]') : null;
    if (moving && activePointerId !== null) {
      try { moving.releasePointerCapture(activePointerId); } catch { /* Already released. */ }
    }
    container.querySelector('.is-dragging')?.classList.remove('is-dragging');
    dragged = null;
    activePointerId = null;
    stopAutoScroll();
  };
  const cancel = () => {
    finishInteraction();
    const focusId = selected || original[0];
    order = [...original]; editing = false; selected = null; draw();
    container.querySelector('[data-film-id="' + CSS.escape(focusId || '') + '"]')?.focus({ preventScroll: true });
  };
  const save = async () => {
    finishInteraction();
    const focusId = selected || order[0];
    await onOrder(order); editing = false; selected = null; draw();
    container.querySelector('[data-film-id="' + CSS.escape(focusId || '') + '"]')?.focus({ preventScroll: true });
  };
  draw();
  container.addEventListener('pointerdown', event => {
    const tile = event.target.closest('[data-film-id]');
    if (!tile || event.button > 0 || event.isPrimary === false) return;
    const id = tile.dataset.filmId;
    activePointerId = event.pointerId;
    pointerX = event.clientX; pointerY = event.clientY;
    if (editing) {
      suppressClick = false;
      selected = id;
      dragged = id;
      container.querySelectorAll('.poster-tile--selected').forEach(el => el.classList.remove('poster-tile--selected'));
      tile.classList.add('poster-tile--selected', 'is-dragging');
      try { tile.setPointerCapture(event.pointerId); } catch { /* Pointer capture can be unavailable. */ }
      return;
    }
    holdX = event.clientX; holdY = event.clientY;
    suppressClick = false;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      holdTimer = null;
      if (editing) return;
      suppressClick = true;
      enterEdit(id);
    }, 480);
  });
  container.addEventListener('pointermove', event => {
    if (event.pointerId !== activePointerId) return;
    pointerX = event.clientX; pointerY = event.clientY;
    if (holdTimer && Math.hypot(event.clientX - holdX, event.clientY - holdY) > 12) {
      clearTimeout(holdTimer); holdTimer = null;
      suppressClick = true;
      activePointerId = null;
      return;
    }
    if (!editing || !dragged) return;
    moveDraggedTo(event.clientX, event.clientY);
    updateAutoScroll(event.clientY);
  });
  container.addEventListener('pointerup', finishInteraction);
  container.addEventListener('pointercancel', finishInteraction);
  container.addEventListener('touchmove', event => {
    if (editing) event.preventDefault();
  }, { passive: false });
  container.addEventListener('contextmenu', event => {
    if (event.target.closest('[data-film-id]')) event.preventDefault();
  });
  container.addEventListener('dragstart', event => {
    if (event.target.closest('[data-film-id]')) event.preventDefault();
  });
  container.addEventListener('click', async event => {
    if (event.target.closest('[data-cancel-order]')) { suppressClick = false; cancel(); return; }
    if (event.target.closest('[data-save-order]')) { suppressClick = false; await save(); return; }
    if (suppressClick) { event.preventDefault(); event.stopPropagation(); suppressClick = false; return; }
    const tile = event.target.closest('[data-film-id]');
    if (!tile) return;
    if (editing) { selected = tile.dataset.filmId; container.querySelectorAll('.poster-tile--selected').forEach(el => el.classList.remove('poster-tile--selected')); tile.classList.add('poster-tile--selected'); }
    else onOpen(byId.get(tile.dataset.filmId), tile);
  });
  container.addEventListener('keydown', event => {
    const tile = event.target.closest('[data-film-id]');
    if (!tile) return;
    if (event.key === 'Escape' && editing) { event.preventDefault(); cancel(); return; }
    if (event.code === 'Space' && !editing) { event.preventDefault(); enterEdit(tile.dataset.filmId); return; }
    if (editing && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      const delta = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 1;
      const at = order.indexOf(selected || tile.dataset.filmId); const next = Math.max(0, Math.min(order.length - 1, at + delta));
      if (next !== at) placeAfter(order[at], order[next]);
      container.querySelector('[data-film-id="' + CSS.escape(selected) + '"]')?.focus();
    }
  });
  return {
    get editing() { return editing; },
    readFrame() {
      const viewport = window.visualViewport || { width: innerWidth, height: innerHeight, offsetLeft: 0, offsetTop: 0 };
      return readWallFrame(container.querySelector('.poster-grid'), byId, viewport);
    },
    updateFilm(film) {
      byId.set(film.id, film);
      const tile = container.querySelector('[data-film-id="' + CSS.escape(film.id) + '"]');
      if (tile) tile.innerHTML = filmPoster(film);
    }
  };
}
