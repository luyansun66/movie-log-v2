import { MAX_POSTER_ZOOM, movePosterCrop, normalizeFocalPoint, posterStyle } from './poster.js?v=20261231-158';

const center = { x: .5, y: .5 };

// Returns the chosen framing, or null when the user cancels.
export function openPosterCrop({ src, width, height, focalPoint, returnFocus }) {
  return new Promise(resolve => {
    let focal = normalizeFocalPoint(focalPoint) || center;
    const overlay = document.createElement('section');
    overlay.className = 'poster-crop';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '裁切海报');
    overlay.innerHTML =
      '<div class="poster-crop__sheet">' +
        '<div class="poster-crop__header"><h2 class="poster-crop__title">裁切海报</h2>' +
          '<button type="button" class="poster-crop__reset" data-crop-reset>重置</button></div>' +
        '<p class="poster-crop__hint">拖动海报调整位置，双指或滑杆缩放。</p>' +
        '<div class="poster-crop__frame" data-crop-frame tabindex="0" role="group" aria-label="2:3 海报裁切预览，可用方向键移动，加减键缩放">' +
          '<img class="poster-crop__image" data-crop-image alt="海报裁切预览" draggable="false">' +
        '</div>' +
        '<div class="poster-crop__tools">' +
          '<button type="button" data-crop-minus aria-label="缩小海报">−</button>' +
          '<input type="range" min="1" max="' + MAX_POSTER_ZOOM + '" step="0.01" data-crop-zoom aria-label="海报缩放">' +
          '<button type="button" data-crop-plus aria-label="放大海报">+</button>' +
          '<output data-crop-value aria-live="off"></output>' +
        '</div>' +
        '<div class="poster-crop__actions">' +
          '<button type="button" class="secondary-button" data-crop-cancel>取消</button>' +
          '<button type="button" class="primary-button" data-crop-confirm>完成</button>' +
        '</div>' +
      '</div>';
    document.body.append(overlay);
    const background = [...document.querySelectorAll('#app, #tab-dock, #overlay-root')].filter(el => !el.inert);
    for (const el of background) el.inert = true;
    const frame = overlay.querySelector('[data-crop-frame]');
    const image = overlay.querySelector('[data-crop-image]');
    const slider = overlay.querySelector('[data-crop-zoom]');
    const value = overlay.querySelector('[data-crop-value]');
    const minus = overlay.querySelector('[data-crop-minus]');
    const plus = overlay.querySelector('[data-crop-plus]');
    image.src = src;
    function render(next) {
      focal = next;
      image.style.cssText = posterStyle(focal);
      const zoom = focal.zoom || 1;
      slider.value = String(zoom);
      value.textContent = Math.round(zoom * 100) + '%';
      slider.setAttribute('aria-valuetext', value.textContent);
      minus.disabled = zoom <= 1;
      plus.disabled = zoom >= MAX_POSTER_ZOOM;
    }
    render(focal);

    function finish(result) {
      overlay.remove();
      for (const el of background) el.inert = false;
      returnFocus?.focus?.({ preventScroll: true });
      resolve(result);
    }
    const zoomTo = (zoom, anchor = center) => render(movePosterCrop(width, height, focal, zoom, anchor, anchor));
    const zoomBy = delta => zoomTo((focal.zoom || 1) + delta);
    const reset = () => render(center);
    slider.addEventListener('input', () => zoomTo(slider.valueAsNumber));
    minus.addEventListener('click', () => zoomBy(-.25));
    plus.addEventListener('click', () => zoomBy(.25));
    overlay.querySelector('[data-crop-reset]').addEventListener('click', reset);
    frame.addEventListener('dblclick', reset);
    const relative = (event, rect) => ({ x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height });
    frame.addEventListener('wheel', event => {
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
      zoomTo((focal.zoom || 1) * Math.exp(-Math.max(-1, Math.min(1, delta * .002))), relative(event, frame.getBoundingClientRect()));
    }, { passive: false });

    const pointers = new Map();
    let gesture;
    function measure(rect) {
      const [first, second] = pointers.values();
      if (!second) return { anchor: relative(first, rect), distance: 0 };
      const mid = { clientX: (first.clientX + second.clientX) / 2, clientY: (first.clientY + second.clientY) / 2 };
      return { anchor: relative(mid, rect), distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY) };
    }
    function beginGesture() {
      const rect = frame.getBoundingClientRect();
      gesture = { rect, focal, ...measure(rect) };
    }
    frame.addEventListener('pointerdown', event => {
      if (event.button !== 0 || pointers.size >= 2) return;
      frame.setPointerCapture?.(event.pointerId);
      pointers.set(event.pointerId, event);
      frame.classList.add('is-dragging');
      beginGesture();
    });
    frame.addEventListener('pointermove', event => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, event);
      const { anchor, distance } = measure(gesture.rect);
      const initial = gesture.focal;
      let zoom = initial.zoom || 1;
      if (pointers.size === 2) {
        zoom *= distance / Math.max(1, gesture.distance);
      } else if (zoom === 1) {
        // At minimum zoom an axis can be locked. Give a deliberate drag room without blank edges.
        const dx = Math.abs(anchor.x - gesture.anchor.x);
        const dy = Math.abs(anchor.y - gesture.anchor.y);
        const lockedMovement = Math.max(width * 3 <= height * 2 ? dx : 0, width * 3 >= height * 2 ? dy : 0);
        if (lockedMovement > .015 && lockedMovement >= Math.max(dx, dy) / 2) zoom += Math.min(.5, 2 * lockedMovement);
      }
      render(movePosterCrop(width, height, initial, zoom, gesture.anchor, anchor));
    });
    const release = event => {
      if (!pointers.delete(event.pointerId)) return;
      if (pointers.size) beginGesture();
      else { gesture = null; frame.classList.remove('is-dragging'); }
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) frame.addEventListener(type, release);
    frame.addEventListener('keydown', event => {
      const step = event.shiftKey ? .1 : .02;
      const offsets = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (event.key === '+' || event.key === '=') zoomBy(.25);
      else if (event.key === '-') zoomBy(-.25);
      else if (event.key === '0') reset();
      else if (offsets[event.key]) {
        const [dx, dy] = offsets[event.key];
        const locked = dx ? width * 3 <= height * 2 : width * 3 >= height * 2;
        render(movePosterCrop(width, height, focal, focal.zoom || (locked ? 1.1 : 1), center, { x: .5 + dx, y: .5 + dy }));
      } else return;
      event.preventDefault();
    });
    overlay.querySelector('[data-crop-cancel]').addEventListener('click', () => finish(null));
    overlay.querySelector('[data-crop-confirm]').addEventListener('click', () => finish({ ...focal }));
    overlay.addEventListener('click', event => { if (event.target === overlay) finish(null); });
    overlay.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); finish(null); }
      if (event.key === 'Tab') {
        const first = overlay.querySelector('[data-crop-reset]');
        const last = overlay.querySelector('[data-crop-confirm]');
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    });
    frame.focus({ preventScroll: true });
  });
}
