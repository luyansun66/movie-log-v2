import {
  geoOrthographic,
  geoPath,
  geoCentroid,
  geoContains,
  feature,
  mesh,
  WORLD_TOPOLOGY,
  NUMERIC_TO_ALPHA2
} from './globe-deps.js?v=20261229-135';
import { FALLBACK_COUNTRY_CENTROIDS } from './globe-fallback-centroids.js?v=20261229-135';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
export const GLOBE_MIN_ZOOM = 1;
export const GLOBE_MAX_ZOOM = 4;
export const GLOBE_MAX_TILT = 80;
const DEFAULT_ROTATION = [-105, -20];
const HIGH_CONTRAST = typeof window !== 'undefined'
  && window.matchMedia?.('(prefers-contrast: more)').matches;
const GLOBE_PALETTE = HIGH_CONTRAST ? {
  ocean: ['#f7faff', '#cddbea', '#a9bdd4'],
  land: '#c7d3e2',
  border: 'rgba(15,23,42,.5)',
  borderWidth: 0.85,
  visited: ['rgba(47,123,246,.5)', 'rgba(47,123,246,.7)', 'rgba(47,123,246,.9)'],
  highlight: 'rgba(15,23,42,.85)',
  glow: 'rgba(47,123,246,.65)',
  glowMid: 'rgba(47,123,246,.34)',
  glowActive: 'rgba(47,123,246,.85)',
  glowActiveMid: 'rgba(47,123,246,.42)',
  marker: '#1d5fdc',
  markerActive: '#1d4ed8',
  rim: 'rgba(255,255,255,.98)'
} : {
  ocean: ['#f8fafd', '#e6edf6', '#cfdae8'],
  land: '#dfe7f0',
  border: 'rgba(255,255,255,.82)',
  borderWidth: 0.65,
  visited: ['rgba(47,123,246,.34)', 'rgba(47,123,246,.52)', 'rgba(47,123,246,.74)'],
  highlight: 'rgba(15,23,42,.6)',
  glow: 'rgba(47,123,246,.5)',
  glowMid: 'rgba(47,123,246,.22)',
  glowActive: 'rgba(47,123,246,.7)',
  glowActiveMid: 'rgba(47,123,246,.32)',
  marker: '#4a8ff8',
  markerActive: '#2f7bf6',
  rim: 'rgba(255,255,255,.95)'
};

const countryFeatures = feature(WORLD_TOPOLOGY, WORLD_TOPOLOGY.objects.countries).features.map(source => {
  const numeric = String(source.id).padStart(3, '0');
  const alpha2 = NUMERIC_TO_ALPHA2[numeric] || '';
  const region = alpha2 === 'TW' || alpha2 === 'HK' ? 'CN' : alpha2;
  return Object.assign({}, source, {
    properties: Object.assign({}, source.properties || {}, { alpha2, region })
  });
});
const landFeature = feature(WORLD_TOPOLOGY, WORLD_TOPOLOGY.objects.land).features[0];
const borderMesh = mesh(
  WORLD_TOPOLOGY,
  WORLD_TOPOLOGY.objects.countries,
  (a, b) => a !== b
);

const featuresByRegion = new Map();
const markerPositions = new Map();
for (const country of countryFeatures) {
  const { alpha2, region } = country.properties;
  if (!region) continue;
  if (!featuresByRegion.has(region)) featuresByRegion.set(region, []);
  featuresByRegion.get(region).push(country);
  if (!markerPositions.has(region) || alpha2 === region) markerPositions.set(region, geoCentroid(country));
}
for (const [alpha2, position] of Object.entries(FALLBACK_COUNTRY_CENTROIDS)) {
  const region = alpha2 === 'TW' || alpha2 === 'HK' ? 'CN' : alpha2;
  if (!markerPositions.has(region) && Array.isArray(position)) markerPositions.set(region, position);
}

export function clampGlobeZoom(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return GLOBE_MIN_ZOOM;
  return Math.max(GLOBE_MIN_ZOOM, Math.min(GLOBE_MAX_ZOOM, numeric));
}

export function globeLevel(filmCount) {
  if (filmCount >= 4) return 3;
  if (filmCount >= 2) return 2;
  return 1;
}

export function clampGlobeTilt(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(-GLOBE_MAX_TILT, Math.min(GLOBE_MAX_TILT, numeric));
}

export function globeRegionRotation(region) {
  const position = markerPositions.get(region);
  return position ? [-position[0], clampGlobeTilt(-position[1])] : null;
}

export function globeInitialRotation(groups = []) {
  const samples = [];
  for (const group of groups) {
    const position = markerPositions.get(group?.region);
    if (!position) continue;
    const amount = Math.max(1, Number(group.viewingCount) || Number(group.filmCount) || 1);
    samples.push({ lon: position[0] * DEG, lat: position[1] * DEG, weight: amount });
  }
  if (!samples.length) return DEFAULT_ROTATION.slice();

  const candidates = samples.map(sample => [sample.lon, sample.lat]);
  for (let longitude = -180; longitude < 180; longitude += 20) {
    for (let latitude = -75; latitude <= 75; latitude += 15) {
      candidates.push([longitude * DEG, latitude * DEG]);
    }
  }

  let best = { visible: -1, proximity: -1, lon: DEFAULT_ROTATION[0] * -DEG, lat: DEFAULT_ROTATION[1] * -DEG };
  for (const [centerLon, centerLat] of candidates) {
    let visible = 0;
    let proximity = 0;
    for (const sample of samples) {
      const cosine = Math.sin(sample.lat) * Math.sin(centerLat)
        + Math.cos(sample.lat) * Math.cos(centerLat) * Math.cos(sample.lon - centerLon);
      if (cosine > 0.05) {
        visible += sample.weight;
        proximity += sample.weight * cosine;
      }
    }
    if (visible > best.visible || (visible === best.visible && proximity > best.proximity)) {
      best = { visible, proximity, lon: centerLon, lat: centerLat };
    }
  }
  return [-best.lon / DEG, clampGlobeTilt(-best.lat / DEG)];
}

function isVisible(position, rotation) {
  const latitude = position[1] * DEG;
  const longitude = position[0] * DEG;
  const centerLatitude = -rotation[1] * DEG;
  const centerLongitude = -rotation[0] * DEG;
  const cosine = Math.sin(latitude) * Math.sin(centerLatitude)
    + Math.cos(latitude) * Math.cos(centerLatitude) * Math.cos(longitude - centerLongitude);
  return cosine > 0.02;
}

export function createGlobeRenderer(canvas, {
  groups = [],
  rotation = globeInitialRotation(groups),
  zoom = 1,
  activeRegion = null,
  hoverRegion = null
} = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable');

  let currentGroups = groups.slice();
  let groupByRegion = new Map();
  let currentRotation = rotation.slice();
  let currentZoom = clampGlobeZoom(zoom);
  let currentActiveRegion = activeRegion;
  let currentHoverRegion = hoverRegion;
  let cssWidth = 0;
  let cssHeight = 0;
  let dpr = 1;
  let baseScale = 0;
  let lastRadius = 0;
  let viewCenterX = 0;
  let viewCenterY = 0;
  let lastProjection = null;
  let markers = [];
  let destroyed = false;
  let resizeObserver = null;

  const syncGroups = () => {
    groupByRegion = new Map(currentGroups.map(group => [group.region, group]));
    if (currentActiveRegion && !groupByRegion.has(currentActiveRegion)) currentActiveRegion = null;
    if (currentHoverRegion && !groupByRegion.has(currentHoverRegion)) currentHoverRegion = null;
  };
  syncGroups();

  const draw = () => {
    if (destroyed || !cssWidth || !cssHeight || !ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const padding = Math.max(2, Math.min(cssWidth, cssHeight) * 0.015);
    const projection = geoOrthographic()
      .rotate(currentRotation)
      .clipAngle(90)
      .precision(0.3);
    projection.fitExtent(
      [[padding, padding], [cssWidth - padding, cssHeight - padding]],
      { type: 'Sphere' }
    );
    baseScale = projection.scale();
    const radius = baseScale * currentZoom;
    projection.translate([viewCenterX, viewCenterY]);
    projection.scale(radius);
    lastProjection = projection;
    lastRadius = radius;

    const cx = viewCenterX;
    const cy = viewCenterY;
    const path = geoPath(projection, ctx);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    const ocean = ctx.createRadialGradient(
      cx - radius * 0.36, cy - radius * 0.4, radius * 0.05,
      cx, cy, radius * 1.05
    );
    ocean.addColorStop(0, GLOBE_PALETTE.ocean[0]);
    ocean.addColorStop(0.62, GLOBE_PALETTE.ocean[1]);
    ocean.addColorStop(1, GLOBE_PALETTE.ocean[2]);
    ctx.fillStyle = ocean;
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.clip();

    ctx.beginPath();
    path(landFeature);
    ctx.fillStyle = GLOBE_PALETTE.land;
    ctx.fill();

    const featuresByLevel = [[], [], []];
    for (const country of countryFeatures) {
      const group = groupByRegion.get(country.properties.region);
      if (!group) continue;
      featuresByLevel[globeLevel(group.filmCount) - 1].push(country);
    }
    const visitedFills = GLOBE_PALETTE.visited;
    for (let index = 0; index < featuresByLevel.length; index++) {
      if (!featuresByLevel[index].length) continue;
      ctx.beginPath();
      path({ type: 'FeatureCollection', features: featuresByLevel[index] });
      ctx.fillStyle = visitedFills[index];
      ctx.fill();
    }

    ctx.beginPath();
    path(borderMesh);
    ctx.strokeStyle = GLOBE_PALETTE.border;
    ctx.lineWidth = GLOBE_PALETTE.borderWidth;
    ctx.stroke();

    const highlightedRegion = currentHoverRegion || currentActiveRegion;
    if (highlightedRegion) {
      for (const country of featuresByRegion.get(highlightedRegion) || []) {
        ctx.beginPath();
        path(country);
        ctx.strokeStyle = GLOBE_PALETTE.highlight;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }

    markers = [];
    const baseMarkerRadius = Math.max(3.5, Math.min(5.6, Math.min(cssWidth, cssHeight) * 0.014));
    for (const group of currentGroups) {
      const position = markerPositions.get(group.region);
      if (!position || !isVisible(position, currentRotation)) continue;
      const point = projection(position);
      if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) continue;
      const selected = group.region === currentHoverRegion || group.region === currentActiveRegion;
      const markerRadius = baseMarkerRadius * (selected ? 1.24 : 1);
      const pinHeight = markerRadius * 2.55;
      const headX = point[0];
      const headY = point[1] - pinHeight + markerRadius;
      const topY = point[1] - pinHeight;
      const glowRadius = markerRadius * (selected ? 4.8 : 4.1);
      const glow = ctx.createRadialGradient(headX, headY, 0, headX, headY, glowRadius);
      glow.addColorStop(0, selected ? GLOBE_PALETTE.glowActive : GLOBE_PALETTE.glow);
      glow.addColorStop(0.36, selected ? GLOBE_PALETTE.glowActiveMid : GLOBE_PALETTE.glowMid);
      glow.addColorStop(1, 'rgba(47,123,246,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(headX, headY, glowRadius, 0, TAU);
      ctx.fill();

      const pinGradient = ctx.createLinearGradient(headX, topY, headX, point[1]);
      pinGradient.addColorStop(0, selected ? '#a9d2ff' : '#8ec1ff');
      pinGradient.addColorStop(1, selected ? GLOBE_PALETTE.markerActive : GLOBE_PALETTE.marker);
      const pinStart = Math.PI * 0.72;
      const pinEnd = Math.PI * 2.28;
      ctx.beginPath();
      ctx.moveTo(point[0], point[1]);
      ctx.lineTo(headX + Math.cos(pinStart) * markerRadius, headY + Math.sin(pinStart) * markerRadius);
      ctx.arc(headX, headY, markerRadius, pinStart, pinEnd, false);
      ctx.closePath();
      ctx.fillStyle = pinGradient;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.96)';
      ctx.lineWidth = 1.35;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(headX, headY, markerRadius * 0.46, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,.96)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(headX, headY, markerRadius * 0.18, 0, TAU);
      ctx.fillStyle = selected ? GLOBE_PALETTE.markerActive : GLOBE_PALETTE.marker;
      ctx.fill();

      markers.push({
        region: group.region,
        group,
        x: point[0],
        y: point[1],
        headX,
        headY,
        topY,
        radius: markerRadius,
        pinHeight
      });
    }

    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.strokeStyle = GLOBE_PALETTE.rim;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  };

  const resize = () => {
    if (destroyed) return;
    const rect = canvas.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (width === cssWidth && height === cssHeight && ratio === dpr) {
      draw();
      return;
    }
    cssWidth = width;
    cssHeight = height;
    dpr = ratio;
    viewCenterX = width / 2;
    viewCenterY = height / 2;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    draw();
  };

  const hitTest = (x, y) => {
    let best = null;
    let bestDistance = Infinity;
    for (const marker of markers) {
      const distance = Math.hypot(x - marker.headX, y - marker.headY);
      if (distance <= Math.max(22, marker.radius * 4) && distance < bestDistance) {
        best = marker.group;
        bestDistance = distance;
      }
    }
    if (best) return best;
    if (!lastProjection || Math.hypot(x - viewCenterX, y - viewCenterY) > lastRadius) return null;
    const coordinate = lastProjection.invert([x, y]);
    if (!coordinate || !Number.isFinite(coordinate[0]) || !Number.isFinite(coordinate[1])) return null;
    for (const group of currentGroups) {
      for (const country of featuresByRegion.get(group.region) || []) {
        if (geoContains(country, coordinate)) return group;
      }
    }
    return null;
  };

  const renderer = {
    resize,
    draw,
    setGroups(nextGroups) {
      currentGroups = nextGroups.slice();
      syncGroups();
      draw();
    },
    setRotation(nextRotation) {
      currentRotation = [nextRotation[0], clampGlobeTilt(nextRotation[1])];
      draw();
    },
    rotateByPixels(dx) {
      if (!baseScale) return;
      const degreesPerPixel = 180 / (Math.PI * baseScale * currentZoom);
      currentRotation = [currentRotation[0] + dx * degreesPerPixel, currentRotation[1]];
      draw();
    },
    tiltByPixels(dy) {
      if (!baseScale) return;
      const degreesPerPixel = 180 / (Math.PI * baseScale * currentZoom);
      currentRotation = [currentRotation[0], clampGlobeTilt(currentRotation[1] - dy * degreesPerPixel)];
      draw();
    },
    setZoom(value) {
      const nextZoom = clampGlobeZoom(value);
      if (nextZoom === currentZoom) return;
      currentZoom = nextZoom;
      draw();
    },
    zoomAt(x, y, factor) {
      const oldZoom = currentZoom;
      const nextZoom = clampGlobeZoom(oldZoom * factor);
      if (nextZoom === oldZoom) return;
      const oldRadius = baseScale * oldZoom;
      const insideGlobe = Math.hypot(x - viewCenterX, y - viewCenterY) <= oldRadius;
      const anchorX = insideGlobe ? x : viewCenterX;
      const anchorY = insideGlobe ? y : viewCenterY;
      const ratio = nextZoom / oldZoom;
      viewCenterX = anchorX - (anchorX - viewCenterX) * ratio;
      viewCenterY = anchorY - (anchorY - viewCenterY) * ratio;
      currentZoom = nextZoom;
      if (currentZoom === GLOBE_MIN_ZOOM) {
        viewCenterX = cssWidth / 2;
        viewCenterY = cssHeight / 2;
      }
      draw();
    },
    setActiveRegion(region) {
      if (region === currentActiveRegion) return;
      currentActiveRegion = region;
      draw();
    },
    setHoverRegion(region) {
      if (region === currentHoverRegion) return;
      currentHoverRegion = region;
      draw();
    },
    getRotation() { return currentRotation.slice(); },
    getZoom() { return currentZoom; },
    centerView() {
      viewCenterX = cssWidth / 2;
      viewCenterY = cssHeight / 2;
      draw();
    },
    getMarkers() { return markers.map(marker => Object.assign({}, marker)); },
    getMarker(region) { return markers.find(marker => marker.region === region) || null; },
    hitTest,
    resetView() {
      currentRotation = globeInitialRotation(currentGroups);
      currentZoom = GLOBE_MIN_ZOOM;
      viewCenterX = cssWidth / 2;
      viewCenterY = cssHeight / 2;
      currentActiveRegion = null;
      currentHoverRegion = null;
      draw();
    },
    focusRegion(region) {
      const position = markerPositions.get(region);
      if (!position) return false;
      currentRotation = [-position[0], clampGlobeTilt(-position[1])];
      viewCenterX = cssWidth / 2;
      viewCenterY = cssHeight / 2;
      currentActiveRegion = region;
      draw();
      return true;
    },
    destroy() {
      destroyed = true;
      if (resizeObserver) resizeObserver.disconnect();
      resizeObserver = null;
    }
  };

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(canvas);
  } else {
    window.addEventListener('resize', resize);
  }
  resize();
  return renderer;
}
