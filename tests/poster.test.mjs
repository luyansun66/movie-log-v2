import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFocalPoint, posterCropRect, posterObjectPosition, posterOutputSize } from '../src/poster.js';
import { normalizeFilm } from '../src/model.js';
import { filmPoster } from '../src/dom.js';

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
