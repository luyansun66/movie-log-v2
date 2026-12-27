import { escapeHTML, filmPoster, icon } from './dom.js?v=20261226-102';
import { projectHistory } from './model.js?v=20261226-102';
import { rubberband, swipeStep } from './gestures.js?v=20261226-102';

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
  const statsButton = history.length
    ? '<button class="history-stats-trigger" id="history-stats-trigger" type="button" data-history-stats aria-label="观影统计与日历" aria-haspopup="dialog" aria-expanded="false"><img class="history-stats-trigger__icon" src="./assets/clapperboard-reel-logo-gray.svg?v=20261226-102" alt="" aria-hidden="true" width="26" height="26" draggable="false"></button>'
    : '';
  container.innerHTML = '<section class="screen history-screen" aria-label="观影记录">' + statsButton +
    (history.length ? '<div class="viewing-stage"><div class="viewing-track" aria-label="左右滑动浏览电影">' + cardsMarkup + '</div></div><div class="history-position" aria-live="polite"></div>' : '<div class="empty-state"><span class="empty-mark">' + icon('history') + '</span><h2>这里会记下你的观影时刻</h2><p>添加一部电影和首次观看记录，之后随时回来回顾。</p><button class="primary-button" type="button" data-empty-add>＋ 添加电影</button></div>') + '</section>';
  const emptyAdd = container.querySelector('[data-empty-add]');
  emptyAdd?.addEventListener('click', onAdd);
  container.querySelector('[data-history-stats]')?.addEventListener('click', onStats);
  const track = container.querySelector('.viewing-track');
  if (!track) return history;
  const cards = [...track.querySelectorAll('.viewing-card')];
  let active = Math.max(0, history.findIndex(film => film.id === selectedFilmId));
  let startX = 0; let startY = 0; let startScroll = 0; let startedAt = 0; let moved = false; let activeAtStart = 0; let pressedCard = null;
  let pointerDown = false;
  let touchMoved = false;
  let scrollAnimation = 0;
  const centerCard = (card, behavior = 'auto') => {
    const trackRect = track.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const target = track.scrollLeft + cardRect.left - (trackRect.left + (track.clientWidth - cardRect.width) / 2);
    cancelAnimationFrame(scrollAnimation);
    if (behavior !== 'smooth') { track.scrollTo({ left: target, behavior: 'auto' }); return; }
    const start = track.scrollLeft;
    const startedAt = performance.now();
    const duration = Math.min(420, Math.max(220, Math.abs(target - start) * .7));
    const tick = now => {
      const progress = Math.min(1, (now - startedAt) / duration);
      track.scrollLeft = start + (target - start) * (1 - Math.pow(1 - progress, 3));
      if (progress < 1) scrollAnimation = requestAnimationFrame(tick);
    };
    scrollAnimation = requestAnimationFrame(tick);
  };
  const cardCenter = card => { const rect = card.getBoundingClientRect(); return rect.left + rect.width / 2; };
  const nearestCardFor = index => {
    const center = track.getBoundingClientRect().left + track.clientWidth / 2;
    const candidates = cards.filter(card => Number(card.dataset.index) === index);
    return candidates.reduce((best, card) => Math.abs(cardCenter(card) - center) < Math.abs(cardCenter(best) - center) ? card : best, candidates[0]);
  };
  const updatePosition = () => {
    if (!track.isConnected) return;
    const center = track.getBoundingClientRect().left + track.clientWidth / 2;
    const current = cards.reduce((best, card) =>
      Math.abs(cardCenter(card) - center) < Math.abs(cardCenter(best) - center) ? card : best, cards[0]);
    cards.forEach(card => {
      const distance = (cardCenter(card) - center) / Math.max(1, card.getBoundingClientRect().width);
      const depth = Math.min(1.5, Math.abs(distance));
      const angle = Math.max(-48, Math.min(48, -distance * 34));
      const scale = 1 - depth * 0.055;
      card.style.setProperty('--flow-angle', angle + 'deg');
      card.style.setProperty('--flow-scale', String(scale));
    });
    active = Number(current.dataset.index);
    cards.forEach(card => card.classList.toggle('is-current', card === current));
    container.querySelector('.history-position').textContent = (active + 1) + ' / ' + history.length;
    onSelect(history[active]?.id, active);
  };
  requestAnimationFrame(() => {
    const selected = cards.find(card => Number(card.dataset.index) === active);
    const first = selected || cards[0];
    if (first) centerCard(first);
    updatePosition();
  });
  track.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch') {
      pressedCard = event.target.closest('.viewing-card');
      touchMoved = false;
      startX = event.clientX; startY = event.clientY;
      return;
    }
    cancelAnimationFrame(scrollAnimation);
    pointerDown = true;
    pressedCard = event.target.closest('.viewing-card');
    updatePosition(); activeAtStart = active;
    startX = event.clientX; startY = event.clientY; startScroll = track.scrollLeft; startedAt = performance.now(); moved = false;
    track.setPointerCapture(event.pointerId);
  });
  track.addEventListener('pointercancel', () => { pointerDown = false; });
  track.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') {
      if (pressedCard && Math.abs(event.clientX - startX) > 10) touchMoved = true;
      return;
    }
    if (!pointerDown) return;
    const dx = event.clientX - startX; const dy = event.clientY - startY;
    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
      moved = true;
      const maximum = track.scrollWidth - track.clientWidth;
      const desired = startScroll - dx;
      if (desired < 0) { track.scrollLeft = 0; track.style.transform = 'translateX(' + rubberband(-desired, track.clientWidth) + 'px)'; }
      else if (desired > maximum) { track.scrollLeft = maximum; track.style.transform = 'translateX(' + -rubberband(desired - maximum, track.clientWidth) + 'px)'; }
      else { track.scrollLeft = desired; track.style.transform = ''; }
    }
  });
  track.addEventListener('pointerup', event => {
    if (event.pointerType === 'touch') return;
    pointerDown = false;
    const dx = event.clientX - startX; const dy = event.clientY - startY;
    const velocity = dx / Math.max(1, performance.now() - startedAt);
    if (moved) {
      track.style.transform = '';
      updatePosition();
      const nearest = active;
      const step = swipeStep(dx, dy, velocity, track.clientWidth);
      active = step ? Math.max(0, Math.min(history.length - 1, activeAtStart + step)) : nearest;
      const card = step ? nearestCardFor(active) : cards.find(item => item.classList.contains('is-current'));
      centerCard(card, matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
      setTimeout(updatePosition, 40);
    }
  });
  track.addEventListener('click', event => {
    // Pointer capture retargets the click to the track, so fall back to the card under pointerdown.
    const card = event.target.closest('.viewing-card') || pressedCard;
    pressedCard = null;
    if (touchMoved) { touchMoved = false; event.preventDefault(); return; }
    if (!card) return;
    if (moved) { event.preventDefault(); moved = false; return; }
    onOpen(history.find(film => film.id === card.dataset.filmId), card);
  });
  track.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    active = Math.max(0, Math.min(history.length - 1, active + (event.key === 'ArrowRight' ? 1 : -1)));
    const card = nearestCardFor(active);
    centerCard(card, matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
    updatePosition();
  });
  track.addEventListener('scroll', () => { requestAnimationFrame(updatePosition); }, { passive: true });
  return history;
}
