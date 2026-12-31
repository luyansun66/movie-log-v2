import { escapeHTML, filmPoster, icon } from './dom.js?v=20261231-163';
import { mountHistoryScrubber } from './history-scrubber.js?v=20261231-163';
import { projectHistory } from './model.js?v=20261231-163';
import { rubberband, swipeStep } from './gestures.js?v=20261231-163';

function shortDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(year, month - 1, day));
}

export function viewingCardMarkup(film, index, clone = false) {
  const viewing = film.latestViewing;
  const date = shortDate(viewing.watchedOn);
  const place = String(viewing.place || '').trim();
  const label = film.title + '，最近观看于 ' + date + (place ? '，' + place : '');
  const poster = filmPoster(film);
  return '<button class="viewing-card" type="button" data-film-id="' + escapeHTML(film.id) + '" data-index="' + index + '"' + (clone ? ' data-clone="true" aria-hidden="true" tabindex="-1"' : '') + ' aria-label="' + escapeHTML(label) + '">' +
    '<span class="viewing-glass">' +
      '<span class="viewing-cover">' + poster + '</span>' +
      '<span class="viewing-caption">' +
        '<span class="viewing-title">' + escapeHTML(film.title) + '</span>' +
        '<span class="viewing-meta">' +
          '<time datetime="' + escapeHTML(viewing.watchedOn) + '">' + escapeHTML(date) + '</time>' +
          (place ? '<span class="viewing-meta__dot" aria-hidden="true"></span><span class="viewing-place">' + escapeHTML(place) + '</span>' : '') +
        '</span>' +
      '</span>' +
    '</span>' +
    '<span class="viewing-aura" aria-hidden="true">' + poster + '</span>' +
  '</button>';
}

export function renderViewingCards(container, films, viewings, selectedFilmId, { onOpen, onAdd, onSelect, onStats }) {
  const history = projectHistory(films, viewings);
  const cardsMarkup = history.map((film, index) => viewingCardMarkup(film, index)).join('');
  const statsButton = '<button class="history-stats-trigger" id="history-stats-trigger" type="button" data-history-stats aria-label="观影统计与日历" aria-haspopup="dialog" aria-expanded="false"><img class="history-stats-trigger__icon" src="./assets/clapperboard-reel-logo-gray.svg?v=20261231-163" alt="" aria-hidden="true" width="26" height="26" draggable="false"></button>';
  container.innerHTML = '<section class="screen history-screen" aria-label="观影记录">' + statsButton +
    (history.length ? '<div class="viewing-stage"><div class="viewing-track" aria-label="左右滑动浏览电影">' + cardsMarkup + '</div></div><div class="history-scrubber"></div>' : '<div class="empty-state"><span class="empty-mark">' + icon('history') + '</span><h2>这里会记下你的观影时刻</h2><p>添加一部电影和首次观看记录，之后随时回来回顾。</p><button class="primary-button" type="button" data-empty-add>＋ 添加电影</button></div>') + '</section>';
  const emptyAdd = container.querySelector('[data-empty-add]');
  emptyAdd?.addEventListener('click', onAdd);
  container.querySelector('[data-history-stats]')?.addEventListener('click', onStats);
  const track = container.querySelector('.viewing-track');
  if (!track) return null;
  const cards = [...track.querySelectorAll('.viewing-card')];
  const last = cards.length - 1;
  const clamp = value => Math.min(last, Math.max(0, value));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const scrubber = container.querySelector('.history-scrubber');
  const updateScrubber = mountHistoryScrubber(scrubber, history, { stop, seek, settle });
  let active = -1, position = -1, frame = 0, destination = null;
  // Card width plus the gap is half the stage width, independent of the 3D transforms.
  let stride = track.getBoundingClientRect().width / 2;
  function paint(value) {
    const next = clamp(value);
    if (next === position) return;
    position = next;
    const index = Math.round(position);
    // Only neighbouring cards can be visible, even during a long jump.
    for (let i = Math.max(0, index - 2); i <= Math.min(last, index + 2); i++) {
      const distance = (i - position) * stride / Math.max(1, stride - 14);
      const angle = Math.max(-48, Math.min(48, -distance * 34));
      cards[i].style.setProperty('--flow-angle', angle + 'deg');
      cards[i].style.setProperty('--flow-scale', String(1 - Math.min(1.5, Math.abs(distance)) * .055));
    }
    updateScrubber(position);
    if (index === active) return;
    cards[active]?.classList.remove('is-current');
    active = index;
    cards[active].classList.add('is-current');
    onSelect(history[active].id, active);
  }
  function readPosition() {
    const value = track.scrollLeft / stride;
    return Math.abs(value - Math.round(value)) * stride < 1 ? Math.round(value) : value;
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    destination = null;
    track.style.scrollSnapType = '';
    // WebKit can restore the previous snap target when snapping is re-enabled.
    track.scrollLeft = position * stride;
  }
  function seek(value) {
    // Native mandatory snapping would round every intermediate drag position to a card.
    track.style.scrollSnapType = 'none';
    track.scrollLeft = clamp(value) * stride;
    paint(value);
  }
  function settle(value, instant = false) {
    const target = Math.round(clamp(value));
    const start = position;
    cancelAnimationFrame(frame);
    if (instant || reduced.matches || Math.abs(target - start) * stride < 1) {
      seek(target); stop(); return;
    }
    destination = target;
    const started = performance.now();
    const duration = Math.min(460, 190 + Math.abs(target - start) * 42);
    function tick(now) {
      const t = Math.max(0, Math.min(1, (now - started) / duration));
      seek(start + (target - start) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
      else stop();
    }
    frame = requestAnimationFrame(tick);
  }
  const preferred = history.findIndex(film => film.id === selectedFilmId);
  settle(preferred < 0 ? last : preferred, true);
  const resize = new ResizeObserver(() => {
    const width = track.getBoundingClientRect().width;
    if (!width || stride === width / 2) return;
    stride = width / 2;
    position = -1;
    // Keep the same film while Safari recalculates scroll offsets after rotation.
    cancelAnimationFrame(frame);
    const target = destination ?? active;
    seek(target);
    frame = requestAnimationFrame(() => settle(target, true));
  });
  resize.observe(track);
  track.addEventListener('scroll', () => {
    // Resize can emit a scroll with the new width before ResizeObserver runs.
    if (!track.style.scrollSnapType && track.clientWidth === Math.round(stride * 2)) paint(readPosition());
  }, { passive: true });
  track.addEventListener('wheel', () => { if (frame) stop(); }, { passive: true });

  let drag = null, pressedCard = null, moved = false;
  track.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    if (frame) stop();
    moved = false;
    pressedCard = event.target.closest('.viewing-card');
    // Touch scrolling uses the browser's momentum and snap physics.
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: track.scrollLeft, at: active, time: event.timeStamp };
    if (event.pointerType !== 'touch') track.setPointerCapture(event.pointerId);
  });
  track.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x;
    if (!moved && (Math.abs(dx) < 10 || Math.abs(dx) <= Math.abs(event.clientY - drag.y))) return;
    moved = true;
    if (event.pointerType === 'touch') return;
    const desired = (drag.start - dx) / stride;
    const overshoot = (clamp(desired) - desired) * stride;
    track.style.transform = overshoot && !reduced.matches ? 'translateX(' + rubberband(overshoot, track.clientWidth) + 'px)' : '';
    seek(desired);
  });
  function finishDrag(event) {
    if (event.pointerId !== drag?.id) return;
    const start = drag;
    drag = null;
    if (event.pointerType === 'touch' || !moved) return;
    track.style.transform = '';
    const dx = event.clientX - start.x;
    const velocity = dx / Math.max(1, event.timeStamp - start.time);
    const step = event.type === 'pointerup' && swipeStep(dx, event.clientY - start.y, velocity, track.clientWidth);
    settle(step && Math.abs(position - start.at) < 1 ? start.at + step : position);
  }
  track.addEventListener('pointerup', finishDrag);
  track.addEventListener('pointercancel', finishDrag);
  track.addEventListener('click', event => {
    const card = event.target.closest('.viewing-card') || pressedCard;
    pressedCard = null;
    if (moved && event.detail) { event.preventDefault(); return; }
    if (card) onOpen(history[Number(card.dataset.index)], card);
  });
  function navigate(event) {
    const current = destination ?? active;
    const targets = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: last };
    if (scrubber.contains(event.target)) {
      targets.ArrowUp = current + 1; targets.ArrowDown = current - 1;
      targets.PageUp = current + 10; targets.PageDown = current - 10;
    }
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    const next = clamp(targets[event.key]);
    if (track.contains(event.target)) cards[next].focus({ preventScroll: true });
    settle(next);
  }
  track.addEventListener('keydown', navigate);
  scrubber.addEventListener('keydown', navigate);
  return {
    goToLatest: () => settle(last),
    destroy() { resize.disconnect(); cancelAnimationFrame(frame); }
  };
}
