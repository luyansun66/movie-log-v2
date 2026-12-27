import {
  geoOrthographic,
  geoPath,
  geoCentroid,
  geoContains,
  feature,
  mesh,
  WORLD_TOPOLOGY,
  NUMERIC_TO_ALPHA2
} from './globe-deps.js?v=20261226-107';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
export const GLOBE_MIN_ZOOM = 1;
export const GLOBE_MAX_ZOOM = 4;
const DEFAULT_ROTATION = [-105, -20];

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

export function globeInitialRotation(groups = []) {
  let x = 0;
  let y = 0;
  let latitude = 0;
  let weight = 0;
  for (const group of groups) {
    const position = markerPositions.get(group?.region);
    if (!position) continue;
    const amount = Math.max(1, Number(group.viewingCount) || Number(group.filmCount) || 1);
    const lon = position[0] * DEG;
    const lat = position[1] * DEG;
    x += Math.cos(lat) * Math.cos(lon) * amount;
    y += Math.cos(lat) * Math.sin(lon) * amount;
    latitude += lat * amount;
    weight += amount;
  }
  if (!weight) return DEFAULT_ROTATION.slice();
  if (Math.hypot(x, y) < 1e-6) return [-180, -(latitude / weight) / DEG];
  return [-Math.atan2(y, x) / DEG, -(latitude / weight) / DEG];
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
      .translate([cssWidth / 2, cssHeight / 2])
      .rotate(currentRotation)
      .clipAngle(90)
      .precision(0.3);
    projection.fitExtent(
      [[padding, padding], [cssWidth - padding, cssHeight - padding]],
      { type: 'Sphere' }
    );
    baseScale = projection.scale();
    const radius = baseScale * currentZoom;
    projection.scale(radius);
    lastProjection = projection;
    lastRadius = radius;

    const cx = cssWidth / 2;
    const cy = cssHeight / 2;
    const path = geoPath(projection, ctx);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    const ocean = ctx.createRadialGradient(
      cx - radius * 0.36, cy - radius * 0.4, radius * 0.05,
      cx, cy, radius * 1.05
    );
    ocean.addColorStop(0, '#f8fafd');
    ocean.addColorStop(0.62, '#e6edf6');
    ocean.addColorStop(1, '#cfdae8');
    ctx.fillStyle = ocean;
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.clip();

    ctx.beginPath();
    path(landFeature);
    ctx.fillStyle = '#dfe7f0';
    ctx.fill();

    const featuresByLevel = [[], [], []];
    for (const country of countryFeatures) {
      const group = groupByRegion.get(country.properties.region);
      if (!group) continue;
      featuresByLevel[globeLevel(group.filmCount) - 1].push(country);
    }
    const visitedFills = ['rgba(47,123,246,.34)', 'rgba(47,123,246,.52)', 'rgba(47,123,246,.74)'];
    for (let index = 0; index < featuresByLevel.length; index++) {
      if (!featuresByLevel[index].length) continue;
      ctx.beginPath();
      path({ type: 'FeatureCollection', features: featuresByLevel[index] });
      ctx.fillStyle = visitedFills[index];
      ctx.fill();
    }

    ctx.beginPath();
    path(borderMesh);
    ctx.strokeStyle = 'rgba(255,255,255,.82)';
    ctx.lineWidth = 0.65;
    ctx.stroke();

    const highlightedRegion = currentHoverRegion || currentActiveRegion;
    if (highlightedRegion) {
      for (const country of featuresByRegion.get(highlightedRegion) || []) {
        ctx.beginPath();
        path(country);
        ctx.strokeStyle = 'rgba(15,23,42,.6)';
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
      const glowRadius = markerRadius * (selected ? 4 : 3.3);
      const glow = ctx.createRadialGradient(point[0], point[1], 0, point[0], point[1], glowRadius);
      glow.addColorStop(0, selected ? 'rgba(47,123,246,.7)' : 'rgba(47,123,246,.5)');
      glow.addColorStop(0.36, selected ? 'rgba(47,123,246,.32)' : 'rgba(47,123,246,.22)');
      glow.addColorStop(1, 'rgba(47,123,246,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(point[0], point[1], glowRadius, 0, TAU);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(point[0], point[1], markerRadius, 0, TAU);
      ctx.fillStyle = selected ? '#2f7bf6' : '#4a8ff8';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.94)';
      ctx.lineWidth = 1.35;
      ctx.stroke();

      markers.push({
        region: group.region,
        group,
        x: point[0],
        y: point[1],
        radius: markerRadius
      });
    }

    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.strokeStyle = 'rgba(255,255,255,.95)';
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
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    draw();
  };

  const hitTest = (x, y) => {
    let best = null;
    let bestDistance = Infinity;
    for (const marker of markers) {
      const distance = Math.hypot(x - marker.x, y - marker.y);
      if (distance <= Math.max(22, marker.radius * 4) && distance < bestDistance) {
        best = marker.group;
        bestDistance = distance;
      }
    }
    if (best) return best;
    if (!lastProjection || Math.hypot(x - cssWidth / 2, y - cssHeight / 2) > lastRadius) return null;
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
      currentRotation = nextRotation.slice();
      draw();
    },
    rotateByPixels(dx) {
      if (!baseScale) return;
      const degreesPerPixel = 180 / (Math.PI * baseScale * currentZoom);
      currentRotation = [currentRotation[0] + dx * degreesPerPixel, currentRotation[1]];
      draw();
    },
    setZoom(value) {
      const nextZoom = clampGlobeZoom(value);
      if (nextZoom === currentZoom) return;
      currentZoom = nextZoom;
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
    getMarkers() { return markers.map(marker => Object.assign({}, marker)); },
    getMarker(region) { return markers.find(marker => marker.region === region) || null; },
    hitTest,
    focusRegion(region) {
      const position = markerPositions.get(region);
      if (!position) return false;
      currentRotation = [-position[0], -position[1]];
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
