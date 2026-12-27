import { escapeHTML } from './dom.js?v=20261226-107';
import { createGlobeRenderer, globeInitialRotation } from './globe-engine.js?v=20261226-107';

const BACK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';

export function openGlobeExplorer({
  root,
  groups = [],
  summary = '',
  unmappedCount = 0,
  rotation = null,
  onClose
} = {}) {
  const overlay = document.createElement('section');
  overlay.className = 'globe-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'globe-title');
  overlay.setAttribute('aria-describedby', 'globe-summary');

  const rows = groups.map(group => {
    const subregions = group.subregions?.length
      ? '<span class="globe-country__subregions">' + group.subregions.map(subregion =>
          escapeHTML(subregion.label) + ' ' + subregion.filmCount + ' 部').join(' · ') + '</span>'
      : '';
    return '<button class="globe-country" type="button" data-globe-country="' + escapeHTML(group.region) + '">' +
      '<span class="globe-country__name">' + escapeHTML(group.label) + '</span>' +
      '<span class="globe-country__count">' + group.filmCount + ' 部 · ' + group.viewingCount + ' 场</span>' +
      subregions +
    '</button>';
  }).join('');

  overlay.innerHTML =
    '<div class="globe-page">' +
      '<header class="globe-topbar">' +
        '<button class="globe-back" type="button" data-globe-close aria-label="返回观影统计">' + BACK_ICON + '</button>' +
        '<h1 class="globe-title" id="globe-title">银幕旅程</h1>' +
        '<span class="globe-topbar__spacer" aria-hidden="true"></span>' +
      '</header>' +
      '<div class="globe-content">' +
        '<p class="globe-summary" id="globe-summary">' + escapeHTML(summary) + '</p>' +
        '<div class="globe-stage" data-globe-stage>' +
          '<canvas class="globe-canvas" data-globe-canvas role="img" aria-label="可左右旋转和缩放的世界球体地图。点击或悬停高亮国家查看名称与场次。"></canvas>' +
          '<div class="globe-label" data-globe-label role="status" aria-live="polite" hidden></div>' +
        '</div>' +
        '<p class="globe-hint">左右拖动旋转 · 双指或滚轮缩放 · 悬停或点击国家</p>' +
        '<section class="globe-countries" aria-labelledby="globe-countries-title">' +
          '<h2 id="globe-countries-title">抵达的国家 / 地区</h2>' +
          (rows ? '<div class="globe-countries__rows">' + rows + '</div>' : '<p class="globe-empty">这个范围还没有可标记的国家 / 地区。</p>') +
        '</section>' +
        (unmappedCount ? '<p class="globe-note">另有 ' + unmappedCount + ' 部电影的国家 / 地区未识别，暂未标在球体上。</p>' : '') +
      '</div>' +
    '</div>';

  root.append(overlay);

  const canvas = overlay.querySelector('[data-globe-canvas]');
  const stage = overlay.querySelector('[data-globe-stage]');
  const label = overlay.querySelector('[data-globe-label]');
  const backButton = overlay.querySelector('[data-globe-close]');
  const groupByRegion = new Map(groups.map(group => [group.region, group]));
  const renderer = createGlobeRenderer(canvas, {
    groups,
    rotation: rotation || globeInitialRotation(groups)
  });

  const pointers = new Map();
  let pinch = null;
  let drag = null;
  let pendingRotation = 0;
  let rotationFrame = 0;
  let gestureMoved = false;
  let gesturePinched = false;
  let activeRegion = null;
  let hoveredRegion = null;
  let closed = false;

  const pointFor = event => {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  };

  const setHover = region => {
    if (hoveredRegion === region) return;
    hoveredRegion = region;
    renderer.setHoverRegion(region);
    canvas.style.cursor = region ? 'pointer' : 'grab';
    updateLabel();
  };

  const setActive = region => {
    activeRegion = region;
    renderer.setActiveRegion(region);
    updateLabel();
  };

  function updateLabel() {
    const region = hoveredRegion || activeRegion;
    const group = region ? groupByRegion.get(region) : null;
    const marker = region ? renderer.getMarker(region) : null;
    if (!group || !marker) {
      label.hidden = true;
      label.textContent = '';
      return;
    }
    const subregions = group.subregions?.length
      ? '<span class="globe-label__sub">' + group.subregions.map(subregion =>
          escapeHTML(subregion.label) + ' ' + subregion.filmCount + ' 部').join(' · ') + '</span>'
      : '';
    label.innerHTML =
      '<strong class="globe-label__name">' + escapeHTML(group.label) + '</strong>' +
      '<span class="globe-label__meta">' + group.filmCount + ' 部 · ' + group.viewingCount + ' 场</span>' +
      subregions;
    label.hidden = false;
    const width = label.offsetWidth;
    const height = label.offsetHeight;
    const stageWidth = stage.clientWidth;
    const stageHeight = stage.clientHeight;
    let left = marker.x - width / 2;
    let top = marker.y - height - 18;
    if (top < 6) top = marker.y + 18;
    left = Math.max(8, Math.min(stageWidth - width - 8, left));
    top = Math.max(8, Math.min(stageHeight - height - 8, top));
    label.style.left = Math.round(left) + 'px';
    label.style.top = Math.round(top) + 'px';
  }

  const clearHover = () => setHover(null);

  const flushRotation = () => {
    if (rotationFrame) {
      cancelAnimationFrame(rotationFrame);
      rotationFrame = 0;
    }
    if (pendingRotation) {
      const step = pendingRotation;
      pendingRotation = 0;
      renderer.rotateByPixels(step);
      updateLabel();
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
      updateLabel();
    });
  };

  const finishGesture = () => {
    drag = null;
    pinch = null;
    gestureMoved = false;
    gesturePinched = false;
    canvas.style.cursor = 'grab';
  };

  const onPointerDown = event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try { canvas.setPointerCapture(event.pointerId); } catch { /* pointer capture can be unavailable */ }
    if (pointers.size === 1) {
      drag = { id: event.pointerId, lastX: event.clientX };
      pinch = null;
      gestureMoved = false;
      gesturePinched = false;
      canvas.style.cursor = 'grabbing';
    } else if (pointers.size === 2) {
      drag = null;
      gesturePinched = true;
      clearHover();
      const points = [...pointers.values()];
      pinch = {
        distance: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y),
        zoom: renderer.getZoom()
      };
    }
  };

  const onPointerMove = event => {
    if (!pointers.has(event.pointerId)) {
      if (event.pointerType === 'mouse') {
        const [x, y] = pointFor(event);
        setHover(renderer.hitTest(x, y)?.region || null);
      }
      return;
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2 && pinch) {
      const points = [...pointers.values()];
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      if (pinch.distance > 0) renderer.setZoom(pinch.zoom * distance / pinch.distance);
      updateLabel();
      return;
    }
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.lastX;
    drag.lastX = event.clientX;
    if (Math.abs(dx) < 0.1) return;
    if (Math.abs(dx) > 2) gestureMoved = true;
    queueRotation(dx);
  };

  const releasePointer = event => {
    if (!pointers.has(event.pointerId)) return;
    flushRotation();
    pointers.delete(event.pointerId);
    try { canvas.releasePointerCapture(event.pointerId); } catch { /* already released */ }
    if (pointers.size === 1) {
      const [pointerId, point] = pointers.entries().next().value;
      drag = { id: pointerId, lastX: point.x };
      pinch = null;
      return;
    }
    if (pointers.size === 0) {
      const shouldTap = event.type === 'pointerup' && !gestureMoved && !gesturePinched;
      if (shouldTap) {
        const [x, y] = pointFor(event);
        setActive(renderer.hitTest(x, y)?.region || null);
        setHover(null);
      }
      finishGesture();
    }
  };

  const onPointerUp = event => releasePointer(event);
  const onPointerCancel = event => releasePointer(event);

  const onPointerLeave = () => {
    if (!pointers.size) clearHover();
  };

  const onWheel = event => {
    event.preventDefault();
    const strength = event.ctrlKey ? 0.01 : 0.0015;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
    renderer.setZoom(renderer.getZoom() * Math.exp(-event.deltaY * unit * strength));
    updateLabel();
  };

  const onOverlayClick = event => {
    if (event.target.closest('[data-globe-close]')) {
      close();
      return;
    }
    const countryButton = event.target.closest('[data-globe-country]');
    if (countryButton) {
      const region = countryButton.dataset.globeCountry;
      if (!groupByRegion.has(region)) return;
      setHover(null);
      activeRegion = region;
      renderer.focusRegion(region);
      updateLabel();
    }
  };

  const close = () => {
    if (closed) return;
    closed = true;
    if (rotationFrame) {
      cancelAnimationFrame(rotationFrame);
      rotationFrame = 0;
    }
    pendingRotation = 0;
    renderer.destroy();
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerCancel);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('wheel', onWheel);
    overlay.remove();
    onClose?.();
  };

  const onKeyDown = event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...overlay.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter(element => !element.disabled && !element.hidden && element.getClientRects().length);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  overlay.addEventListener('click', onOverlayClick);
  overlay.addEventListener('keydown', onKeyDown);

  backButton.focus({ preventScroll: true });

  return { close, renderer };
}
