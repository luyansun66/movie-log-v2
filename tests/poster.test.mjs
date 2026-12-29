import test from 'node:test';
import assert from 'node:assert/strict';
import { movePosterCrop, normalizeFocalPoint, posterCropRect, posterObjectPosition, posterOutputSize } from '../src/poster.js';
import { normalizeFilm } from '../src/model.js';
import { filmPoster } from '../src/dom.js';

test('zoom opens up both axes of a previously saved 2:3 poster', () => {
  const focal = { x: .25, y: .75, zoom: 2 };
  assert.deepEqual(posterCropRect(1200, 1800, focal), { sx: 150, sy: 675, sw: 600, sh: 900 });
  const markup = filmPoster({ title: 'Dune', posterDataUrl: 'data:image/jpeg;base64,AA', posterFocalPoint: focal });
  assert.match(markup, /transform-origin:25% 75%/);
  assert.match(markup, /scale\(2\)/);
});

test('zoom and drag follow the fingers and stop at the edges without exposing empty space', () => {
  const start = { x: .5, y: .5 };
  const zoomed = movePosterCrop(1200, 1800, start, 2, { x: .25, y: .75 }, { x: .25, y: .75 });
  assert.deepEqual(zoomed, { x: .25, y: .75, zoom: 2 });
  const moved = movePosterCrop(1200, 1800, zoomed, 2, { x: .5, y: .5 }, { x: .75, y: .25 });
  assert.deepEqual(moved, { x: 0, y: 1, zoom: 2 });
  assert.deepEqual(posterCropRect(1200, 1800, moved), { sx: 0, sy: 900, sw: 600, sh: 900 });
  assert.deepEqual(posterCropRect(1600, 900, { x: 1, y: 0, zoom: 2 }), { sx: 1300, sy: 0, sw: 300, sh: 450 });
  assert.deepEqual(posterCropRect(900, 1600, { x: 0, y: 1, zoom: 2 }), { sx: 0, sy: 925, sw: 450, sh: 675 });
});

test('invalid zoom levels cannot shrink the image below the frame or inject CSS', () => {
  for (const zoom of [-1, 0, .5, Infinity, '2);color:red']) {
    assert.deepEqual(normalizeFocalPoint({ x: .5, y: .5, zoom }), { x: .5, y: .5 });
  }
  assert.equal(normalizeFocalPoint({ x: .5, y: .5, zoom: 99 }).zoom, 4);
});

test('a 2:3 image keeps its full frame regardless of the focal point', () => {
  assert.deepEqual(posterCropRect(1200, 1800, { x: .2, y: .9 }), { sx: 0, sy: 0, sw: 1200, sh: 1800 });
});

test('wide images crop left and right around the focal point', () => {
  assert.deepEqual(posterCropRect(1600, 900, { x: .5, y: .5 }), { sx: 500, sy: 0, sw: 600, sh: 900 });
  assert.deepEqual(posterCropRect(1600, 900, { x: 0, y: .5 }), { sx: 0, sy: 0, sw: 600, sh: 900 });
  assert.deepEqual(posterCropRect(1600, 900, { x: 1, y: .5 }), { sx: 1000, sy: 0, sw: 600, sh: 900 });
});

test('tall images crop top and bottom around the focal point', () => {
  assert.deepEqual(posterCropRect(900, 1600, { x: .5, y: .25 }), { sx: 0, sy: 62.5, sw: 900, sh: 1350 });
});

test('focal points are clamped to 0–1 and formatted for CSS object-position', () => {
  assert.deepEqual(normalizeFocalPoint({ x: 2, y: -1 }), { x: 1, y: 0 });
  assert.equal(normalizeFocalPoint({ x: NaN, y: .5 }), null);
  assert.equal(normalizeFocalPoint(null), null);
  assert.equal(posterObjectPosition({ x: .25, y: .8 }), '25% 80%');
  assert.equal(posterObjectPosition(undefined), '');
});

test('output stays 2:3, caps at 1200×1800 and never upscales', () => {
  assert.deepEqual(posterOutputSize(1200), { width: 1200, height: 1800 });
  assert.deepEqual(posterOutputSize(600), { width: 600, height: 900 });
  assert.deepEqual(posterOutputSize(5000), { width: 1200, height: 1800 });
  assert.deepEqual(posterOutputSize(401), { width: 400, height: 600 });
});

test('films retain a valid focal point and drop invalid ones', () => {
  const film = normalizeFilm({ id: 'f1', title: 'Dune', posterFocalPoint: { x: .25, y: .8 } });
  assert.deepEqual(film.posterFocalPoint, { x: .25, y: .8 });
  assert.equal('posterFocalPoint' in normalizeFilm({ id: 'f1', title: 'Dune' }), false);
  assert.equal('posterFocalPoint' in normalizeFilm({ id: 'f1', title: 'Dune', posterFocalPoint: { x: 'bad', y: .5 } }), false);
});

test('filmPoster applies the stored focal point to the image', () => {
  const positioned = filmPoster({ title: 'Dune', posterDataUrl: 'data:image/jpeg;base64,AA', posterFocalPoint: { x: .25, y: .8 } });
  assert.match(positioned, /style="object-position:25% 80%"/);
  assert.doesNotMatch(filmPoster({ title: 'Dune', posterDataUrl: 'data:image/jpeg;base64,AA' }), /object-position/);
});
