import { JOURNEY_COUNTRY_PREVIEW_COUNT, countryToggleMarkup, toggleCountryRows } from './journey-countries.js?v=20261231-164';
import { escapeHTML, filmPoster } from './dom.js?v=20261231-164';
import { releaseYear } from './statistics.js?v=20261231-164';
import { filmstripArtworkMarkup, filmstripPosterStyle } from './filmstrip-artwork.js?v=20261231-164';
import {
  createGlobeRenderer,
  globeInitialRotation,
  globeRegionRotation,
  clampGlobeZoom,
  clampGlobeTilt
} from './globe-engine.js?v=20261231-164';

const LABELS_KEY = 'mujian-globe-country-labels';
const BACK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
const RESET_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
const SUMMARY_GLOBE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"/></svg>';

function summaryMarkup(summary) {
  return '<span class="globe-summary__icon" aria-hidden="true">' + SUMMARY_GLOBE_ICON + '</span>' +
    '<span class="globe-summary__text">' +
      escapeHTML(summary).replace(/(\d+)(\s*个国家 \/ 地区)/, '<strong class="globe-summary__count">$1</strong>$2') +
    '</span>';
}

function countryNames(film) {
  const raw = film?.metadata?.countries;
  if (Array.isArray(raw)) return raw.map(value => String(value).trim()).filter(Boolean);
  return String(raw ?? '').split(/[,，、\n]/).map(value => value.trim()).filter(Boolean);
}

function countryRowsMarkup(groups) {
  const rows = groups.map((group, index) =>
    '<button class="globe-country" type="button" data-globe-country="' + escapeHTML(group.region) + '"' +
      (index >= JOURNEY_COUNTRY_PREVIEW_COUNT ? ' hidden' : '') + '>' +
      '<span class="globe-country__name">' + escapeHTML(group.label) + '</span>' +
      '<span class="globe-country__count">' + group.filmCount + ' 部 · ' + group.viewingCount + ' 场</span>' +
    '</button>'
  ).join('');
  return '<div class="globe-countries__rows" id="globe-country-rows" role="list">' + rows + '</div>' +
    countryToggleMarkup('globe-country-rows', groups.length);
}

export function openGlobeExplorer({
  root,
  groups = [],
  films = [],
  years = [],
  year = 'all',
  summary = '',
  unmappedCount = 0,
  rotation = null,
  onYearChange,
  onClose
} = {}) {
  const normalizedYears = [...new Set(years.map(String))];
  let currentGroups = groups.slice();
  let groupByRegion = new Map(currentGroups.map(group => [group.region, group]));
  const filmById = new Map(films.map(film => [film.id, film]));
  let currentYear = String(year);
  let currentSummary = summary;
  let currentUnmappedCount = Number(unmappedCount) || 0;

  const yearOptions = '<option value="all"' + (currentYear === 'all' ? ' selected' : '') + '>全部</option>' +
    normalizedYears.map(value => '<option value="' + escapeHTML(value) + '"' + (currentYear === value ? ' selected' : '') + '>' + escapeHTML(value) + '年</option>').join('');

  const overlay = document.createElement('section');
  overlay.className = 'globe-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'globe-title');
  overlay.setAttribute('aria-describedby', 'globe-summary');
  overlay.innerHTML =
    '<div class="globe-page">' +
      '<header class="globe-topbar">' +
        '<button class="globe-back" type="button" data-globe-close aria-label="返回观影统计">' + BACK_ICON + '</button>' +
        '<h1 class="globe-title" id="globe-title">银幕旅程</h1>' +
        '<button class="globe-reset" type="button" data-globe-reset aria-label="重置球体视角">' + RESET_ICON + '</button>' +
      '</header>' +
      '<div class="globe-content">' +
        '<div class="globe-scope-row">' +
          '<label class="stats-select globe-scope"><span class="stats-select__label">年份</span>' +
            '<select class="stats-select__control" data-globe-year aria-label="银幕旅程年份"' + (onYearChange ? '' : ' disabled') + '>' + yearOptions + '</select>' +
          '</label>' +
        '</div>' +
        '<div class="globe-stage" data-globe-stage>' +
          '<canvas class="globe-canvas" data-globe-canvas tabindex="0" role="img" aria-label="世界球体地图。左右拖动旋转，双指或滚轮缩放；也可用方向键旋转和倾斜，加减号缩放，Home 重置视角；倾斜角度可用下方滑杆调整。"></canvas>' +
          '<div class="globe-country-labels" data-globe-country-labels aria-hidden="true"></div>' +
        '</div>' +
        '<button type="button" class="globe-label-toggle" role="switch" aria-checked="true" data-globe-label-toggle>' +
          '国家标签<span aria-hidden="true"></span>' +
        '</button>' +
        '<p class="globe-summary" id="globe-summary" data-globe-summary>' + summaryMarkup(currentSummary) + '</p>' +
        '<label class="globe-tilt" data-globe-tilt>' +
          '<span class="globe-tilt__label">视角倾斜</span>' +
          '<span class="globe-tilt__end">下俯</span>' +
          '<input class="globe-tilt__slider" type="range" min="-80" max="80" step="1" value="0" data-globe-tilt-slider aria-label="视角倾斜：向左下俯，向右上仰">' +
          '<span class="globe-tilt__end">上仰</span>' +
        '</label>' +
        '<section class="globe-countries" aria-labelledby="globe-countries-title">' +
          '<h2 id="globe-countries-title">电影来自的国家 / 地区</h2>' +
          '<div data-globe-country-rows>' + countryRowsMarkup(currentGroups) + '</div>' +
          '<p class="globe-empty" data-globe-empty' + (currentGroups.length ? ' hidden' : '') + '>这个范围还没有可标记的国家 / 地区。</p>' +
        '</section>' +
        '<p class="globe-note" data-globe-unmapped' + (currentUnmappedCount ? '' : ' hidden') + '>' +
          (currentUnmappedCount ? '另有 ' + currentUnmappedCount + ' 部电影的国家 / 地区未识别，暂未标在球体上。' : '') +
        '</p>' +
      '</div>' +
    '</div>';

  root.append(overlay);

  const canvas = overlay.querySelector('[data-globe-canvas]');
  const stage = overlay.querySelector('[data-globe-stage]');
  const labelsLayer = overlay.querySelector('[data-globe-country-labels]');
  const labelsToggle = overlay.querySelector('[data-globe-label-toggle]');
  try {
    labelsLayer.hidden = localStorage.getItem(LABELS_KEY) === 'false';
  } catch { /* Storage may be unavailable in private browsing. */ }
  labelsToggle.setAttribute('aria-checked', String(!labelsLayer.hidden));
  const summaryEl = overlay.querySelector('[data-globe-summary]');
  const yearSelect = overlay.querySelector('[data-globe-year]');
  const tiltSlider = overlay.querySelector('[data-globe-tilt-slider]');
  const rowsEl = overlay.querySelector('[data-globe-country-rows]');
  const emptyEl = overlay.querySelector('[data-globe-empty]');
  const unmappedEl = overlay.querySelector('[data-globe-unmapped]');
  const backButton = overlay.querySelector('[data-globe-close]');
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;

  const renderer = createGlobeRenderer(canvas, {
    groups: currentGroups,
    rotation: rotation || globeInitialRotation(currentGroups)
  });

  const pointers = new Map();
  let pinch = null;
  let drag = null;
  let pendingRotation = 0;
  let rotationFrame = 0;
  let pinchFrame = 0;
  let pendingPinch = null;
  let inertiaFrame = 0;
  let inertiaVelocity = 0;
  let viewAnimationFrame = 0;
  let gestureMoved = false;
  let gesturePinched = false;
  let activeRegion = null;
  let hoveredRegion = null;
  let labelElements = new Map();
  let labelSizes = new Map();
  let labelResizeObserver = null;
  let touchScrollLocked = false;
  let filmstripDialog = null;
  let closed = false;

  const pointFor = event => {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  };

  const labelOverlaps = (a, b) => !(
    a.right + 2 < b.left || a.left > b.right + 2
    || a.bottom + 2 < b.top || a.top > b.bottom + 2
  );

  const rebuildCountryLabels = () => {
    if (labelsLayer.hidden) return;
    labelsLayer.innerHTML = currentGroups.map(group =>
      '<span class="globe-country-label" data-globe-label-region="' + escapeHTML(group.region) + '">' +
        '<span class="globe-country-label__name">' + escapeHTML(group.label) + '</span>' +
        '<span class="globe-country-label__dot" aria-hidden="true">·</span>' +
        '<span class="globe-country-label__count">' + group.filmCount + '</span>' +
      '</span>'
    ).join('');
    labelElements = new Map([...labelsLayer.children].map(element => [element.dataset.globeLabelRegion, element]));
    labelSizes = new Map();
    for (const [region, element] of labelElements) {
      element.hidden = false;
      labelSizes.set(region, { width: element.offsetWidth, height: element.offsetHeight });
      element.hidden = true;
    }
  };

  const updateCountryLabels = () => {
    const tiltValue = Math.round(-renderer.getRotation()[1]);
    if (Number(tiltSlider.value) !== tiltValue) tiltSlider.value = String(tiltValue);
    if (labelsLayer.hidden) return;
    const markers = renderer.getMarkers().slice();
    const active = hoveredRegion || activeRegion;
    const stageWidth = stage.clientWidth;
    const stageHeight = stage.clientHeight;
    const placed = [];
    const used = new Set();
    markers.sort((a, b) =>
      Number(b.region === active) - Number(a.region === active)
      || (b.group.filmCount || 0) - (a.group.filmCount || 0)
      || (b.group.viewingCount || 0) - (a.group.viewingCount || 0)
      || String(a.region).localeCompare(String(b.region))
    );
    for (const marker of markers) {
      const element = labelElements.get(marker.region);
      const size = labelSizes.get(marker.region);
      if (!element || !size) continue;
      if (marker.headX < -16 || marker.headX > stageWidth + 16
        || marker.headY < -16 || marker.headY > stageHeight + 16) continue;
      const baseTop = marker.topY - size.height - 6;
      const candidates = [{ left: marker.headX - size.width / 2, top: baseTop }];
      for (let level = 1; level <= 2; level++) {
        candidates.push({ left: marker.headX - size.width / 2, top: baseTop - level * (size.height + 4) });
      }
      let chosen = null;
      for (const candidate of candidates) {
        const left = Math.max(4, Math.min(stageWidth - size.width - 4, candidate.left));
        const top = candidate.top;
        if (top < 4 || top + size.height > stageHeight - 4) continue;
        const rect = { left, top, right: left + size.width, bottom: top + size.height };
        if (placed.some(other => labelOverlaps(rect, other))) continue;
        chosen = rect;
        break;
      }
      if (!chosen) {
        element.hidden = true;
        continue;
      }
      element.hidden = false;
      element.style.transform = 'translate(' + Math.round(chosen.left) + 'px, ' + Math.round(chosen.top) + 'px)';
      element.classList.toggle('is-active', marker.region === active);
      placed.push(chosen);
      used.add(marker.region);
    }
    for (const [region, element] of labelElements) {
      if (!used.has(region)) element.hidden = true;
    }
  };

  const fitFilmstripMeta = (dialog, groupFilms) => {
    const captions = [...dialog.querySelectorAll('[data-globe-filmstrip-caption]')];
    captions.forEach((caption, index) => {
      const film = groupFilms[index];
      if (!film) return;
      const countries = countryNames(film);
      const meta = caption.querySelector('[data-globe-filmstrip-meta]');
      const countriesEl = meta?.querySelector('[data-globe-filmstrip-countries]');
      if (!meta || !countriesEl || !countries.length) return;
      countriesEl.textContent = countries.join('、');
      if (meta.scrollWidth <= meta.clientWidth + 0.5) return;
      for (let count = countries.length - 1; count >= 1; count--) {
        countriesEl.textContent = countries.slice(0, count).join('、') + '…';
        if (meta.scrollWidth <= meta.clientWidth + 0.5) return;
      }
      countriesEl.textContent = '…';
    });
  };

  const openFilmstrip = region => {
    const group = groupByRegion.get(region);
    const groupFilms = (group?.filmIds || []).map(id => filmById.get(id)).filter(Boolean);
    if (!group || !groupFilms.length) return;
    if (filmstripDialog) filmstripDialog.close();
    const artwork = groupFilms.map(film =>
      '<div class="globe-filmstrip__frame" role="listitem" aria-label="' + escapeHTML(film.title) + '海报">' +
        '<div class="globe-filmstrip__artwork">' +
          '<span class="globe-filmstrip__poster">' + filmPoster(film, 'globe-filmstrip__image') + '</span>' +
        '</div>' +
      '</div>'
    ).join('');
    const filmStrip = filmstripArtworkMarkup(groupFilms.length);
    const captions = groupFilms.map(film => {
      const countries = countryNames(film);
      const year = releaseYear(film);
      return '<div class="globe-filmstrip__caption" data-globe-filmstrip-caption>' +
          '<div class="globe-filmstrip__film-title">' + escapeHTML(film.title) + '</div>' +
          '<div class="globe-filmstrip__meta" data-globe-filmstrip-meta>' +
            (countries.length ? '<span class="globe-filmstrip__countries" data-globe-filmstrip-countries>' + escapeHTML(countries.join('、')) + '</span>' : '') +
            (countries.length && year ? '<span class="globe-filmstrip__sep">·</span>' : '') +
            (year ? '<span class="globe-filmstrip__year">' + year + '</span>' : '') +
          '</div>' +
      '</div>';
    }).join('');
    const dialog = document.createElement('dialog');
    dialog.className = 'globe-filmstrip-dialog';
    dialog.setAttribute('aria-labelledby', 'globe-filmstrip-title');
    dialog.innerHTML =
      '<div class="globe-filmstrip">' +
        '<header class="globe-filmstrip__header">' +
          '<h2 class="globe-filmstrip__title" id="globe-filmstrip-title">' + escapeHTML(group.label) +
            '<span class="globe-filmstrip__count">' + groupFilms.length + ' 部电影</span></h2>' +
          '<button class="globe-filmstrip__close" type="button" data-globe-filmstrip-close aria-label="关闭胶卷">' + CLOSE_ICON + '</button>' +
        '</header>' +
        '<div class="globe-filmstrip__scroller" tabindex="0" role="region" aria-label="' + escapeHTML(group.label) + '的电影海报，可左右滚动">' +
          '<div class="globe-filmstrip__track">' +
            '<div class="globe-filmstrip__artwork-row" role="list" aria-label="' + escapeHTML(group.label) + '的电影列表" style="' + filmstripPosterStyle() + '">' + artwork + filmStrip + '</div>' +
            '<div class="globe-filmstrip__caption-row">' + captions + '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    overlay.append(dialog);
    filmstripDialog = dialog;
    dialog.querySelector('[data-globe-filmstrip-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => {
      if (filmstripDialog === dialog) filmstripDialog = null;
      dialog.remove();
    });
    dialog.showModal();
    fitFilmstripMeta(dialog, groupFilms);
  };

  const setHover = region => {
    if (hoveredRegion === region) return;
    hoveredRegion = region;
    renderer.setHoverRegion(region);
    canvas.style.cursor = region ? 'pointer' : 'grab';
    updateCountryLabels();
  };

  const setActive = region => {
    activeRegion = region;
    renderer.setActiveRegion(region);
    updateCountryLabels();
  };

  const clearHover = () => setHover(null);

  const lockTouchScroll = () => {
    touchScrollLocked = true;
    overlay.classList.add('is-globe-gesturing');
  };

  const unlockTouchScroll = () => {
    touchScrollLocked = false;
    overlay.classList.remove('is-globe-gesturing');
  };

  const stopInertia = () => {
    if (inertiaFrame) cancelAnimationFrame(inertiaFrame);
    inertiaFrame = 0;
    inertiaVelocity = 0;
  };

  const stopViewAnimation = () => {
    if (viewAnimationFrame) cancelAnimationFrame(viewAnimationFrame);
    viewAnimationFrame = 0;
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
      updateCountryLabels();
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
      updateCountryLabels();
    });
  };

  const flushPinch = () => {
    if (pinchFrame) {
      cancelAnimationFrame(pinchFrame);
      pinchFrame = 0;
    }
    if (!pendingPinch) return;
    const pending = pendingPinch;
    pendingPinch = null;
    const zoom = pending.zoom;
    const factor = zoom / renderer.getZoom();
    if (Math.abs(factor - 1) > 0.0001) renderer.zoomAt(pending.anchorX, pending.anchorY, factor);
    updateCountryLabels();
  };

  const queuePinch = (zoom, anchorX, anchorY) => {
    if (!pendingPinch) pendingPinch = { zoom: renderer.getZoom(), anchorX, anchorY };
    pendingPinch.zoom = zoom;
    pendingPinch.anchorX = anchorX;
    pendingPinch.anchorY = anchorY;
    if (pinchFrame) return;
    pinchFrame = requestAnimationFrame(() => {
      pinchFrame = 0;
      flushPinch();
    });
  };

  const startInertia = velocity => {
    if (reduceMotion || Math.abs(velocity) < 0.8) return;
    stopInertia();
    inertiaVelocity = Math.max(-36, Math.min(36, velocity));
    const step = () => {
      if (closed || !inertiaVelocity) {
        inertiaFrame = 0;
        return;
      }
      renderer.rotateByPixels(inertiaVelocity);
      updateCountryLabels();
      inertiaVelocity *= 0.93;
      if (Math.abs(inertiaVelocity) < 0.15) {
        inertiaFrame = 0;
        inertiaVelocity = 0;
        return;
      }
      inertiaFrame = requestAnimationFrame(step);
    };
    inertiaFrame = requestAnimationFrame(step);
  };

  const animateView = (targetRotation, targetZoom, duration = 260) => {
    stopViewAnimation();
    stopInertia();
    flushRotation();
    const startRotation = renderer.getRotation();
    const startZoom = renderer.getZoom();
    let deltaLon = targetRotation[0] - startRotation[0];
    deltaLon = ((deltaLon + 180) % 360 + 360) % 360 - 180;
    const targetLon = startRotation[0] + deltaLon;
    const targetLat = clampGlobeTilt(targetRotation[1]);
    if (reduceMotion) {
      renderer.setRotation([targetLon, targetLat]);
      renderer.setZoom(targetZoom);
      updateCountryLabels();
      return;
    }
    const startTime = performance.now();
    const step = now => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      renderer.setRotation([
        startRotation[0] + (targetLon - startRotation[0]) * eased,
        startRotation[1] + (targetLat - startRotation[1]) * eased
      ]);
      renderer.setZoom(startZoom + (targetZoom - startZoom) * eased);
      updateCountryLabels();
      if (progress < 1) {
        viewAnimationFrame = requestAnimationFrame(step);
      } else {
        viewAnimationFrame = 0;
      }
    };
    viewAnimationFrame = requestAnimationFrame(step);
  };

  const resetView = () => {
    stopInertia();
    stopViewAnimation();
    unlockTouchScroll();
    if (pinchFrame) {
      cancelAnimationFrame(pinchFrame);
      pinchFrame = 0;
    }
    pendingPinch = null;
    if (rotationFrame) {
      cancelAnimationFrame(rotationFrame);
      rotationFrame = 0;
    }
    pendingRotation = 0;
    activeRegion = null;
    hoveredRegion = null;
    renderer.resetView();
    canvas.style.cursor = 'grab';
    updateCountryLabels();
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
    stopInertia();
    stopViewAnimation();
    if (pointers.size === 0) unlockTouchScroll();
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try { canvas.setPointerCapture(event.pointerId); } catch { /* pointer capture can be unavailable */ }
    if (pointers.size === 1) {
      drag = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastDx: 0,
        lastTime: event.timeStamp,
        axis: null
      };
      pinch = null;
      gestureMoved = false;
      gesturePinched = false;
      canvas.style.cursor = 'grabbing';
    } else if (pointers.size === 2) {
      flushRotation();
      lockTouchScroll();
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
      const midX = (points[0].x + points[1].x) / 2;
      const midY = (points[0].y + points[1].y) / 2;
      const rect = canvas.getBoundingClientRect();
      const targetZoom = pinch.distance > 0
        ? clampGlobeZoom(pinch.zoom * distance / pinch.distance)
        : renderer.getZoom();
      queuePinch(targetZoom, midX - rect.left, midY - rect.top);
      return;
    }
    if (!drag || drag.id !== event.pointerId) return;
    const totalX = event.clientX - drag.startX;
    const totalY = event.clientY - drag.startY;
    if (!drag.axis && Math.max(Math.abs(totalX), Math.abs(totalY)) > 6) {
      drag.axis = Math.abs(totalX) >= Math.abs(totalY) ? 'x' : 'y';
    }
    if (Math.max(Math.abs(totalX), Math.abs(totalY)) > 4) gestureMoved = true;
    const dx = event.clientX - drag.lastX;
    drag.lastX = event.clientX;
    drag.lastDx = dx;
    drag.lastTime = event.timeStamp;
    if (drag.axis !== 'x' || Math.abs(dx) < 0.1) return;
    queueRotation(dx);
  };

  const releasePointer = event => {
    if (!pointers.has(event.pointerId)) return;
    const dragState = drag;
    const hadOnePointer = pointers.size === 1;
    flushPinch();
    flushRotation();
    pointers.delete(event.pointerId);
    if (pointers.size < 2) unlockTouchScroll();
    try { canvas.releasePointerCapture(event.pointerId); } catch { /* already released */ }
    if (pointers.size === 1) {
      const [pointerId, point] = pointers.entries().next().value;
      drag = {
        id: pointerId,
        startX: point.x,
        startY: point.y,
        lastX: point.x,
        lastDx: 0,
        lastTime: event.timeStamp,
        axis: null
      };
      pinch = null;
      return;
    }
    if (pointers.size === 0) {
      const shouldTap = event.type === 'pointerup' && !gestureMoved && !gesturePinched;
      if (shouldTap) {
        const [x, y] = pointFor(event);
        const tappedGroup = renderer.hitTest(x, y);
        setActive(tappedGroup?.region || null);
        if (tappedGroup) openFilmstrip(tappedGroup.region);
        setHover(null);
      }
      let velocity = 0;
      if (event.type === 'pointerup' && hadOnePointer && dragState && dragState.axis === 'x' && gestureMoved && !gesturePinched) {
        const elapsed = event.timeStamp - dragState.lastTime;
        if (elapsed > 0 && elapsed < 90) velocity = dragState.lastDx / elapsed * 16.667;
      }
      finishGesture();
      if (velocity) startInertia(velocity);
    }
  };

  const onPointerUp = event => releasePointer(event);
  const onPointerCancel = event => releasePointer(event);

  const onPointerLeave = () => {
    if (!pointers.size) clearHover();
  };

  const onTouchStart = event => {
    if (event.touches.length >= 2) {
      event.preventDefault();
      lockTouchScroll();
    }
  };

  const onTouchMove = event => {
    if (event.touches.length >= 2 || touchScrollLocked) event.preventDefault();
  };

  const onTouchEnd = event => {
    if (event.touches.length < 2) unlockTouchScroll();
  };

  const onWheel = event => {
    event.preventDefault();
    stopInertia();
    stopViewAnimation();
    unlockTouchScroll();
    if (pinchFrame) {
      cancelAnimationFrame(pinchFrame);
      pinchFrame = 0;
    }
    pendingPinch = null;
    const strength = event.ctrlKey ? 0.01 : 0.0015;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
    const rect = canvas.getBoundingClientRect();
    renderer.zoomAt(
      event.clientX - rect.left,
      event.clientY - rect.top,
      Math.exp(-event.deltaY * unit * strength)
    );
    updateCountryLabels();
  };

  const onCanvasKeyDown = event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const rotation = renderer.getRotation();
    const tiltStep = 8;
    let handled = true;
    if (event.key === 'ArrowLeft') renderer.setRotation([rotation[0] - tiltStep, rotation[1]]);
    else if (event.key === 'ArrowRight') renderer.setRotation([rotation[0] + tiltStep, rotation[1]]);
    else if (event.key === 'ArrowUp') renderer.setRotation([rotation[0], clampGlobeTilt(rotation[1] - tiltStep)]);
    else if (event.key === 'ArrowDown') renderer.setRotation([rotation[0], clampGlobeTilt(rotation[1] + tiltStep)]);
    else if (event.key === '+' || event.key === '=') renderer.setZoom(renderer.getZoom() * 1.25);
    else if (event.key === '-' || event.key === '_') renderer.setZoom(renderer.getZoom() / 1.25);
    else if (event.key === 'Home') resetView();
    else handled = false;
    if (!handled) return;
    event.preventDefault();
    if (event.key !== 'Home') {
      stopInertia();
      stopViewAnimation();
      flushRotation();
      updateCountryLabels();
    }
  };

  const onTiltInput = event => {
    if (!event.target.matches('[data-globe-tilt-slider]')) return;
    stopInertia();
    stopViewAnimation();
    const rotation = renderer.getRotation();
    renderer.setRotation([rotation[0], -Number(event.target.value)]);
    updateCountryLabels();
  };

  const onYearSelectChange = event => {
    if (!event.target.matches('[data-globe-year]')) return;
    const nextYear = event.target.value;
    if (nextYear === currentYear || !onYearChange) return;
    stopInertia();
    stopViewAnimation();
    unlockTouchScroll();
    if (pinchFrame) {
      cancelAnimationFrame(pinchFrame);
      pinchFrame = 0;
    }
    pendingPinch = null;
    if (rotationFrame) {
      cancelAnimationFrame(rotationFrame);
      rotationFrame = 0;
    }
    pendingRotation = 0;
    const result = onYearChange(nextYear);
    if (!result) return;
    currentYear = nextYear;
    currentGroups = result.groups || [];
    groupByRegion = new Map(currentGroups.map(group => [group.region, group]));
    currentSummary = result.summary || '';
    currentUnmappedCount = Number(result.unmappedCount) || 0;
    activeRegion = null;
    hoveredRegion = null;
    summaryEl.innerHTML = summaryMarkup(currentSummary);
    rowsEl.innerHTML = countryRowsMarkup(currentGroups);
    emptyEl.hidden = currentGroups.length > 0;
    unmappedEl.hidden = !currentUnmappedCount;
    unmappedEl.textContent = currentUnmappedCount
      ? '另有 ' + currentUnmappedCount + ' 部电影的国家 / 地区未识别，暂未标在球体上。' : '';
    yearSelect.value = currentYear;
    rebuildCountryLabels();
    renderer.setGroups(currentGroups);
    renderer.resetView();
    canvas.style.cursor = 'grab';
    updateCountryLabels();
  };

  const onOverlayClick = event => {
    const countryToggle = event.target.closest('[data-stats-journey-toggle]');
    if (countryToggle) {
      toggleCountryRows(countryToggle);
      return;
    }
    if (labelsToggle.contains(event.target)) {
      labelsLayer.hidden = !labelsLayer.hidden;
      const checked = String(!labelsLayer.hidden);
      labelsToggle.setAttribute('aria-checked', checked);
      try { localStorage.setItem(LABELS_KEY, checked); } catch { /* Keep the current view usable. */ }
      rebuildCountryLabels();
      updateCountryLabels();
      return;
    }
    if (event.target.closest('[data-globe-close]')) {
      close();
      return;
    }
    if (event.target.closest('[data-globe-reset]')) {
      resetView();
      return;
    }
    const countryLabel = event.target.closest('[data-globe-label-region]');
    if (countryLabel) {
      const region = countryLabel.dataset.globeLabelRegion;
      if (!groupByRegion.has(region)) return;
      setHover(null);
      setActive(region);
      openFilmstrip(region);
      return;
    }
    const countryButton = event.target.closest('[data-globe-country]');
    if (countryButton) {
      const region = countryButton.dataset.globeCountry;
      if (!groupByRegion.has(region)) return;
      setHover(null);
      setActive(region);
      const target = globeRegionRotation(region);
      if (target) {
        renderer.centerView();
        animateView(target, renderer.getZoom());
      } else {
        renderer.focusRegion(region);
        updateCountryLabels();
      }
      openFilmstrip(region);
    }
  };

  const close = () => {
    if (closed) return;
    closed = true;
    if (filmstripDialog) {
      filmstripDialog.close();
      filmstripDialog = null;
    }
    if (labelResizeObserver) labelResizeObserver.disconnect();
    labelResizeObserver = null;
    stopInertia();
    stopViewAnimation();
    unlockTouchScroll();
    if (pinchFrame) {
      cancelAnimationFrame(pinchFrame);
      pinchFrame = 0;
    }
    pendingPinch = null;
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
    canvas.removeEventListener('keydown', onCanvasKeyDown);
    canvas.removeEventListener('touchstart', onTouchStart);
    canvas.removeEventListener('touchmove', onTouchMove);
    canvas.removeEventListener('touchend', onTouchEnd);
    canvas.removeEventListener('touchcancel', onTouchEnd);
    overlay.removeEventListener('change', onYearSelectChange);
    overlay.removeEventListener('input', onTiltInput);
    overlay.removeEventListener('click', onOverlayClick);
    overlay.removeEventListener('keydown', onKeyDown);
    overlay.remove();
    onClose?.();
  };

  const onKeyDown = event => {
    if (overlay.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...overlay.querySelectorAll('button, [href], input, select, textarea, canvas[tabindex], [tabindex]:not([tabindex="-1"])')]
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
  canvas.addEventListener('keydown', onCanvasKeyDown);
  canvas.addEventListener('touchstart', onTouchStart, { passive: false });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('touchend', onTouchEnd, { passive: true });
  canvas.addEventListener('touchcancel', onTouchEnd, { passive: true });
  overlay.addEventListener('change', onYearSelectChange);
  overlay.addEventListener('input', onTiltInput);
  overlay.addEventListener('click', onOverlayClick);
  overlay.addEventListener('keydown', onKeyDown);

  rebuildCountryLabels();
  updateCountryLabels();
  if (typeof ResizeObserver !== 'undefined') {
    labelResizeObserver = new ResizeObserver(() => {
      renderer.resize();
      updateCountryLabels();
    });
    labelResizeObserver.observe(stage);
  }
  backButton.focus({ preventScroll: true });

  return { close, renderer };
}
