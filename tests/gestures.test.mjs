import test from 'node:test';
import assert from 'node:assert/strict';
import { reorderIds, swipeStep, rubberband } from '../src/gestures.js';

test('reordering returns a new order and leaves the source unchanged', () => {
  const ids = ['a', 'b', 'c', 'd'];
  assert.deepEqual(reorderIds(ids, 1, 3), ['a', 'c', 'd', 'b']);
  assert.deepEqual(ids, ['a', 'b', 'c', 'd']);
});

test('swipe changes one film only for deliberate horizontal intent', () => {
  assert.equal(swipeStep(-70, 10, 0, 320), 1);
  assert.equal(swipeStep(75, -12, 0, 320), -1);
  assert.equal(swipeStep(-25, 55, 0, 320), 0);
  assert.equal(swipeStep(6, 1, 0, 320), 0);
});

test('flick velocity can advance a card and edge motion is damped', () => {
  assert.equal(swipeStep(-20, 2, -0.8, 320), 1);
  assert.ok(rubberband(80, 320) < 80);
});
