import test from 'node:test';
import assert from 'node:assert/strict';
import { homeScreenMarkup } from '../src/home-screen.js';
import { filmPoster } from '../src/dom.js';

test('home shell contains no visible copy outside the navigation', () => {
  const markup = homeScreenMarkup();
  const visibleText = markup.replace(/<[^>]*>/g, '').trim();
  assert.equal(visibleText, '');
  assert.match(markup, /data-wall/);
});

test('poster without artwork has no visible title or year', () => {
  const markup = filmPoster({ title: '测试电影', year: '2026' });
  assert.doesNotMatch(markup, /<span|<small/);
  assert.match(markup, /aria-label="测试电影 海报"/);
});
