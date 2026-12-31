import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { edgeScrollIntent } from '../src/poster-wall.js';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('long-pressing a poster keeps the app gesture without native image preview or menus', async () => {
  const js = await read('src/poster-wall.js');
  const css = await read('styles/poster-wall.css');
  assert.match(css, /\.poster-tile \{[^}]*-webkit-touch-callout:\s*none;[^}]*-webkit-user-select:\s*none;[^}]*user-select:\s*none/);
  assert.match(css, /\.poster-tile > img \{[^}]*pointer-events:\s*none;[^}]*-webkit-user-drag:\s*none;[^}]*-webkit-touch-callout:\s*none/);
  assert.match(js, /addEventListener\('contextmenu', event => \{\s*if \(event\.target\.closest\('\[data-film-id\]'\)\) event\.preventDefault\(\);/);
  assert.match(js, /addEventListener\('dragstart', event => \{\s*if \(event\.target\.closest\('\[data-film-id\]'\)\) event\.preventDefault\(\);/);
  assert.match(js, /addEventListener\('click',[\s\S]*?\[data-cancel-order\][\s\S]*?\[data-save-order\][\s\S]*?if \(suppressClick\)/);
  assert.match(js, /holdTimer = setTimeout\(\(\) => \{\s*holdTimer = null;\s*if \(editing\) return;\s*suppressClick = true;\s*enterEdit\(id\);\s*\}, 480\);/);
  assert.match(js, /Math\.hypot\(event\.clientX - holdX, event\.clientY - holdY\) > 12/);
});

test('poster sorting starts dragging immediately after long-press entry and locks touch scrolling', async () => {
  const js = await read('src/poster-wall.js');
  const css = await read('styles/poster-wall.css');
  assert.match(js, /if \(editing\) \{\s*suppressClick = false;\s*selected = id;\s*dragged = id;/);
  assert.match(js, /tile\.setPointerCapture\(event\.pointerId\)/);
  assert.match(js, /addEventListener\('touchmove', event => \{\s*if \(editing\) event\.preventDefault\(\);\s*\}, \{ passive: false \}\);/);
  assert.match(css, /\.poster-grid\.is-editing \{ touch-action:\s*none; \}/);
  assert.match(css, /body:has\(\.poster-grid\.is-editing\) \{ touch-action:\s*none; overscroll-behavior:\s*none; \}/);
});

test('dragging near the top or bottom screen edge requests auto-scroll with increasing speed', async () => {
  assert.deepEqual(edgeScrollIntent(400, 800), { direction: 0, intensity: 0 });
  const top = edgeScrollIntent(20, 800);
  assert.equal(top.direction, -1);
  assert.ok(top.intensity > 0 && top.intensity < 1);
  assert.deepEqual(edgeScrollIntent(-20, 800), { direction: -1, intensity: 1 });
  const bottom = edgeScrollIntent(780, 800);
  assert.equal(bottom.direction, 1);
  assert.ok(bottom.intensity > 0 && bottom.intensity < 1);
  assert.deepEqual(edgeScrollIntent(820, 800), { direction: 1, intensity: 1 });
});

test('the sort bar stays viewport-fixed and the save button uses the accent color', async () => {
  const appCss = await read('styles/app.css');
  const posterCss = await read('styles/poster-wall.css');
  assert.match(appCss, /\.screen \{[^}]*animation:\s*screen-in 260ms var\(--ease-out\) backwards/);
  assert.match(posterCss, /\.poster-edit-bar \{[^}]*position:\s*fixed/);
  assert.match(posterCss, /\.poster-edit-bar \[data-save-order\] \{[^}]*background:\s*var\(--accent-strong\)/);
  assert.match(posterCss, /\.poster-edit-bar \[data-save-order\]:active \{[^}]*background:\s*#1f6fe5/);
  assert.match(posterCss, /html:has\(\.home-screen\), body:has\(\.home-screen\) \{[^}]*scrollbar-width:\s*none/);
  assert.match(posterCss, /html:has\(\.home-screen\)::-webkit-scrollbar, body:has\(\.home-screen\)::-webkit-scrollbar \{[^}]*display:\s*none/);
});
