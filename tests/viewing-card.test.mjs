import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { viewingCardMarkup } from '../src/viewing-cards.js';

const cardFilm = viewing => ({ id: 'f1', title: '坠落的审判', latestViewing: { watchedOn: '2026-12-19', ...viewing } });

test('viewing card is one glass container holding poster, title, then date and location', () => {
  const markup = viewingCardMarkup(cardFilm({ place: '百老汇电影中心', rating: 4.5 }), 0);
  assert.match(markup, /^<button class="viewing-card"/);
  assert.match(markup, /<span class="viewing-aura" aria-hidden="true">/);
  assert.match(markup, /<span class="viewing-glass">/);
  const positions = ['viewing-glass', 'viewing-cover', 'viewing-title', 'viewing-meta', 'viewing-place'].map(name => markup.indexOf('class="' + name + '"'));
  assert.ok(positions.every(position => position >= 0));
  assert.ok(positions[0] < positions[1] && positions[1] < positions[2] && positions[2] < positions[3] && positions[3] < positions[4]);
  assert.match(markup, /<time datetime="2026-12-19">2026年12月19日<\/time>/);
  assert.match(markup, /<span class="viewing-meta__dot" aria-hidden="true"><\/span><span class="viewing-place">百老汇电影中心<\/span>/);
  assert.doesNotMatch(markup, /viewing-rating|★/);
});

test('the old paper-card layers are gone and reflection is not part of the card', () => {
  const markup = viewingCardMarkup(cardFilm({ reflection: '一句感悟', rating: 4.5 }), 0);
  assert.doesNotMatch(markup, /viewing-info|viewing-quote|viewing-rule|viewing-reflection|viewing-title__text|viewing-info__paper/);
  assert.doesNotMatch(markup, /一句感悟/);
});

test('missing place leaves the location slot empty with no separator or placeholder', () => {
  const markup = viewingCardMarkup(cardFilm({}), 0);
  assert.match(markup, /<time datetime="2026-12-19">2026年12月19日<\/time><\/span>/);
  assert.doesNotMatch(markup, /viewing-meta__dot|viewing-place|未填|—|undefined|null/);
});

test('card fields are HTML-escaped', () => {
  const base = cardFilm({ place: '<b>影院</b>' });
  const markup = viewingCardMarkup({ ...base, title: 'A & B <script>' }, 0);
  assert.match(markup, /A &amp; B &lt;script&gt;/);
  assert.match(markup, /&lt;b&gt;影院&lt;\/b&gt;/);
  assert.doesNotMatch(markup, /<script>/);
});

test('glass card, blurred aura, 2:3 poster and half-peeking neighbours are in the CSS', async () => {
  const css = await readFile(new URL('../styles/viewing.css', import.meta.url), 'utf8');
  assert.match(css, /\.viewing-glass \{[^}]*background:\s*rgba\(255,\s*255,\s*255,\s*\.56\)/);
  assert.match(css, /\.viewing-glass \{[^}]*backdrop-filter:\s*blur\(/);
  assert.match(css, /\.viewing-aura \{[^}]*filter:\s*blur\(/);
  assert.match(css, /\.viewing-cover \{[^}]*aspect-ratio:\s*2 \/ 3/);
  assert.match(css, /\.viewing-card \{[^}]*flex:\s*0 0 calc\(50cqw - 14px\)/);
  assert.match(css, /\.viewing-track \{[^}]*gap:\s*14px/);
  assert.doesNotMatch(css, /viewing-info|viewing-quote|viewing-rule|viewing-reflection/);
});
