// Long-press sorting keeps ordinary scrolling available until the hold activates.
export function attachStillSorting(grid, { disabled, onStart, onMove, onEnd, onKeyMove }) {
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  const overlay = grid.closest('.detail-overlay');
  const shell = grid.closest('.app-shell');
  let press = null, timer = null, frame = 0, suppressUntil = 0;

  function finish(cancelled = false) {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    const previous = press;
    press = null;
    grid.classList.remove('is-sorting');
    previous?.element.classList.remove('is-held');
    if (previous?.active) {
      suppressUntil = performance.now() + 500;
      onEnd(cancelled);
    }
  }
  function hit() {
    if (!press?.active) return;
    const target = document.elementFromPoint(press.x, press.y)?.closest('[data-still-item]');
    if (target && grid.contains(target) && target.dataset.stillItem !== press.id) onMove(press.id, target.dataset.stillItem);
  }
  function autoScroll() {
    if (!press?.active) return;
    const scroller = overlay || (shell && getComputedStyle(shell).overflowY === 'auto' ? shell : document.scrollingElement);
    const rect = scroller.getBoundingClientRect();
    const toolbar = scroller.querySelector('.detail-toolbar');
    const top = Math.max(0, rect.top) + (toolbar?.getBoundingClientRect().height || 0) + 48;
    const bottom = Math.min(innerHeight, rect.bottom) - 48;
    const delta = press.y < top ? -Math.min(12, (top - press.y) / 4) : press.y > bottom ? Math.min(12, (press.y - bottom) / 4) : 0;
    if (delta) { scroller.scrollTop += delta; hit(); }
    frame = requestAnimationFrame(autoScroll);
  }
  function begin(target, x, y, pointerId, touch) {
    finish(true);
    if (disabled() || !target.closest('[data-still-open]')) return;
    const element = target.closest('[data-still-item]');
    if (!element || grid.children.length < 2) return;
    suppressUntil = 0;
    press = { id: element.dataset.stillItem, element, x, y, startX: x, startY: y, pointerId, touch, active: false };
    timer = setTimeout(() => {
      if (!press || disabled()) { finish(); return; }
      press.active = true;
      press.element.classList.add('is-held');
      grid.classList.add('is-sorting');
      press.element.querySelector('[data-still-open]').focus({ preventScroll: true });
      onStart();
      frame = requestAnimationFrame(autoScroll);
    }, 480);
  }
  function move(x, y, event) {
    if (!press) return;
    press.x = x; press.y = y;
    if (!press.active) {
      if (Math.hypot(x - press.startX, y - press.startY) > 10) {
        suppressUntil = performance.now() + 500;
        finish();
      }
      return;
    }
    if (event.cancelable) event.preventDefault();
    hit();
  }
  grid.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' || event.button !== 0) return;
    begin(event.target, event.clientX, event.clientY, event.pointerId, false);
  }, options);
  window.addEventListener('pointermove', event => {
    if (press && !press.touch && press.pointerId === event.pointerId) move(event.clientX, event.clientY, event);
  }, { ...options, passive: false });
  window.addEventListener('pointerup', event => {
    if (press && !press.touch && press.pointerId === event.pointerId) finish();
  }, options);
  window.addEventListener('pointercancel', event => {
    if (press && !press.touch && press.pointerId === event.pointerId) finish(true);
  }, options);

  grid.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) { finish(true); return; }
    const point = event.touches[0];
    begin(event.target, point.clientX, point.clientY, point.identifier, true);
  }, { ...options, passive: true });
  window.addEventListener('touchmove', event => {
    if (!press?.touch) return;
    if (event.touches.length !== 1) { finish(true); return; }
    const point = [...event.touches].find(point => point.identifier === press.pointerId);
    if (point) move(point.clientX, point.clientY, event);
  }, { ...options, passive: false });
  const endTouch = event => {
    if (!press?.touch || ![...event.changedTouches].some(point => point.identifier === press.pointerId)) return;
    if (press.active && event.cancelable) event.preventDefault();
    finish(event.type === 'touchcancel');
  };
  window.addEventListener('touchend', endTouch, { ...options, passive: false });
  window.addEventListener('touchcancel', endTouch, options);
  window.addEventListener('blur', () => finish(true), options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish(true); }, options);
  grid.addEventListener('contextmenu', event => { if (event.target.closest('[data-still-open]')) event.preventDefault(); }, options);
  grid.addEventListener('dragstart', event => event.preventDefault(), options);
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && press) { event.preventDefault(); event.stopPropagation(); finish(true); return; }
  }, { ...options, capture: true });
  grid.addEventListener('keydown', event => {
    const trigger = event.target.closest('[data-still-open]');
    if (!trigger || !event.altKey || disabled()) return;
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }[event.key];
    if (delta) { event.preventDefault(); event.stopPropagation(); onKeyMove(trigger.dataset.stillOpen, delta); }
  }, options);
  return {
    suppressesClick: () => performance.now() < suppressUntil,
    cancel: () => finish(true),
    destroy() { finish(true); lifetime.abort(); }
  };
}
