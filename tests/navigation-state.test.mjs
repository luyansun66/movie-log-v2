import test from 'node:test';
import assert from 'node:assert/strict';
import { createNavigationState, NAV_ITEMS, navigationMarkup } from '../src/navigation.js';

test('stale async route renders cannot replace the latest route', () => {
  const state = createNavigationState();
  const homeRequest = state.begin('home');
  const historyRequest = state.begin('history');

  assert.equal(state.isCurrent(historyRequest), true);
  assert.equal(state.isCurrent(homeRequest), false);
  assert.equal(state.active, 'history');
});

test('navigation only offers library, add, and viewings tabs', () => {
  assert.deepEqual(NAV_ITEMS.map(item => item.label), ['片库', '添加', '观影']);
  assert.deepEqual(NAV_ITEMS.map(item => item.route), ['home', 'add', 'history']);
  const markup = navigationMarkup();
  assert.equal((markup.match(/data-route=/g) || []).length, 3);
  assert.equal((markup.match(/data-tab-option/g) || []).length, 3);
  assert.doesNotMatch(markup, /data-route="(stats|settings)"/);
});
