import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FALLBACK_COUNTRY_CENTROIDS } from '../src/globe-fallback-centroids.js';
import {
  globeInitialRotation,
  globeRegionRotation,
  clampGlobeZoom,
  clampGlobeTilt,
  globeLevel,
  GLOBE_MIN_ZOOM,
  GLOBE_MAX_ZOOM
} from '../src/globe-engine.js';

test('globe rotation starts with a stable Asia view and centers a single visited region', () => {
  assert.deepEqual(globeInitialRotation([]), [-105, -20]);
  const [lambda, phi] = globeInitialRotation([{ region: 'CN', viewingCount: 1 }]);
  assert.ok(Math.abs(lambda + 103.4525) < 0.01);
  assert.ok(Math.abs(phi + 36.6834) < 0.01);
});

test('globe zoom stays within its supported range', () => {
  assert.equal(clampGlobeZoom(0), GLOBE_MIN_ZOOM);
  assert.equal(clampGlobeZoom(10), GLOBE_MAX_ZOOM);
  assert.equal(clampGlobeZoom(2.5), 2.5);
  assert.equal(clampGlobeZoom(Number.NaN), GLOBE_MIN_ZOOM);
  assert.equal(clampGlobeTilt(999), 80);
  assert.equal(clampGlobeTilt(-999), -80);
});

test('globe film highlights keep the existing film-count thresholds', () => {
  assert.equal(globeLevel(1), 1);
  assert.equal(globeLevel(2), 2);
  assert.equal(globeLevel(3), 2);
  assert.equal(globeLevel(4), 3);
});

test('small countries missing from the 110m geometry keep a usable globe marker', () => {
  const [lambda, phi] = globeRegionRotation('SG');
  assert.ok(Math.abs(lambda + 103.8) < 0.01);
  assert.ok(Math.abs(phi + 1.3667) < 0.01);
});

test('initial globe view keeps a widely spread set of visited regions in view', () => {
  const rotation = globeInitialRotation(['US', 'CN', 'JP', 'FR', 'SG'].map(region => ({ region, viewingCount: 1 })));
  const centerLon = -rotation[0];
  const centerLat = -rotation[1];
  const radians = Math.PI / 180;
  for (const code of ['US', 'CN', 'JP', 'FR', 'SG']) {
    const [lon, lat] = FALLBACK_COUNTRY_CENTROIDS[code];
    const cosine = Math.sin(lat * radians) * Math.sin(centerLat * radians)
      + Math.cos(lat * radians) * Math.cos(centerLat * radians) * Math.cos((lon - centerLon) * radians);
    assert.ok(cosine > 0.05, code + ' should be on the visible hemisphere');
  }
});

test('the screen journey uses the bundled globe instead of the flat world map', async () => {
  const statsPage = await readFile(new URL('../src/stats-page.js', import.meta.url), 'utf8');
  const statsCss = await readFile(new URL('../styles/stats.css', import.meta.url), 'utf8');
  const explorer = await readFile(new URL('../src/globe-explorer.js', import.meta.url), 'utf8');
  const filmstripFrame = await readFile(new URL('../assets/globe-filmstrip-frame.svg', import.meta.url), 'utf8');
  const engine = await readFile(new URL('../src/globe-engine.js', import.meta.url), 'utf8');
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(statsPage, /data-stats-globe-open/);
  assert.match(statsPage, /createGlobeRenderer\(/);
  assert.match(statsPage, /openGlobeExplorer\(/);
  assert.match(statsPage, /attachPreviewRotation\(/);
  assert.match(statsPage, /renderer\.rotateByPixels\(/);
  assert.doesNotMatch(statsPage, /WORLD_MAP_PATHS|WORLD_MAP_VIEWBOX/);
  assert.match(statsCss, /\.globe-overlay \{[^}]*position:\s*fixed/);
  assert.match(statsCss, /\.stats-globe-preview \{[^}]*touch-action:\s*pan-y/);
  assert.match(statsCss, /\.globe-canvas \{[^}]*touch-action:\s*pan-y/);
  assert.match(statsCss, /\.globe-country-label\[hidden\]/);
  assert.match(explorer, /data-globe-canvas/);
  assert.match(explorer, /addEventListener\('wheel'/);
  assert.match(explorer, /data-globe-year/);
  assert.match(explorer, /data-globe-reset/);
  assert.match(explorer, /globe-filmstrip-dialog/);
  assert.match(explorer, /globe-filmstrip__scroller/);
  assert.match(explorer, /globe-filmstrip__skin/);
  assert.match(explorer, /globe-filmstrip__caption-row/);
  assert.match(filmstripFrame, /id="top-3"/);
  assert.match(filmstripFrame, /id="top-4"/);
  assert.match(filmstripFrame, /id="bottom-2a"/);
  assert.match(filmstripFrame, /id="bottom-3a"/);
  assert.match(filmstripFrame, /id="marker-2a"/);
  assert.match(filmstripFrame, /id="marker-3a"/);
  assert.match(explorer, /globe-filmstrip__film-title/);
  assert.match(explorer, /openFilmstrip\(/);
  assert.match(explorer, /fitFilmstripMeta/);
  assert.match(statsCss, /scroll-snap-type:\s*x proximity/);
  assert.match(statsCss, /globe-filmstrip__frame, \.globe-filmstrip__caption[^\n]*33vw/);
  assert.match(statsCss, /globe-filmstrip__image[^\n]*object-fit:\s*cover/);
  assert.match(sw, /\.\/assets\/globe-filmstrip-frame\.svg\?v=/);
  assert.match(statsCss, /globe-filmstrip-frame\.svg\?v=/);
  assert.match(statsCss, /globe-filmstrip__frame:nth-child\(4n \+ 2\)[^\n]*background-position-x:\s*calc\(100% \/ 3\)/);
  assert.match(statsCss, /globe-filmstrip__film-title[^\n]*text-overflow:\s*ellipsis/);
  assert.match(explorer, /globe-country-labels/);
  assert.match(explorer, /globe-country-label__count/);
  assert.match(explorer, /globe-country-label__dot/);
  assert.match(explorer, /globe-summary__icon/);
  assert.match(explorer, /globe-summary__count/);
  assert.doesNotMatch(explorer, /globe-legend/);
  assert.doesNotMatch(statsCss, /globe-legend/);
  assert.doesNotMatch(explorer, /class="globe-label"/);
  assert.doesNotMatch(explorer, /方向键也可调整/);
  assert.doesNotMatch(explorer, /双指拖动倾斜/);
  assert.match(explorer, /zoomAt/);
  assert.match(explorer, /onTouchStart/);
  assert.match(explorer, /is-globe-gesturing/);
  assert.match(explorer, /data-globe-tilt-slider/);
  assert.match(explorer, /onTiltInput/);
  assert.match(statsCss, /is-globe-gesturing/);
  assert.match(statsCss, /backdrop-filter:\s*blur\(/);
  assert.match(statsCss, /\.globe-stage \{[^}]*margin:\s*10px auto 20px/);
  assert.match(statsCss, /\.globe-tilt__slider/);
  assert.match(statsCss, /\.globe-scope-row \{[^}]*justify-content:\s*flex-end/);
  assert.match(engine, /mesh\(/);
  assert.match(engine, /pinHeight/);
  assert.match(engine, /headX/);
  assert.doesNotMatch(engine, /geoGraticule10/);
  assert.match(statsPage, /requestAnimationFrame/);
  assert.match(explorer, /requestAnimationFrame/);
  assert.match(explorer, /cancelAnimationFrame/);
  assert.match(sw, /\.\/src\/globe-deps\.js\?v=/);
  assert.match(sw, /\.\/src\/globe-engine\.js\?v=/);
  assert.match(sw, /\.\/src\/globe-explorer\.js\?v=/);
  assert.match(sw, /\.\/src\/globe-fallback-centroids\.js\?v=/);
});
