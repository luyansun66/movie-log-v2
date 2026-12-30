import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { newViewingFormMarkup } from '../src/detail-editor.js';

test('add and viewing-sheet save actions use the liquid glass button', async () => {
  const addSource = await readFile(new URL('../src/add-movies.js', import.meta.url), 'utf8');
  const editorSource = await readFile(new URL('../src/detail-editor.js', import.meta.url), 'utf8');
  const sheetMarkup = newViewingFormMarkup();
  assert.match(addSource, /class="glass-button form-submit" type="submit">/);
  assert.doesNotMatch(addSource, /class="primary-button form-submit" type="submit">/);
  assert.match(sheetMarkup, /class="glass-button" type="submit" data-save-viewing>/);
  assert.match(sheetMarkup, /data-save-viewing>.*保存/);
  assert.doesNotMatch(addSource, /glass-button form-submit" type="submit">[^<]*icon\('check'\)/);
  assert.doesNotMatch(sheetMarkup, /<svg/);
  assert.match(addSource, /mountGlassButton\(container\.querySelector\('\.form-submit'\)\)/);
  assert.match(editorSource, /mountGlassButton\(save\)/);
  const { mountGlassButton } = await import('../src/liquid-glass-button.js');
  assert.equal(typeof mountGlassButton, 'function');
});

test('glass save buttons carry the reference rim, highlight, hover and press treatment', async () => {
  const app = await readFile(new URL('../styles/app.css', import.meta.url), 'utf8');
  const detail = await readFile(new URL('../styles/detail.css', import.meta.url), 'utf8');
  assert.match(app, /\.glass-button \{[^}]*border-radius:\s*999px;[^}]*backdrop-filter:\s*blur\(18px\) saturate\(155%\)/);
  assert.match(app, /\.glass-button::before \{[^}]*background:\s*linear-gradient\(90deg, transparent, rgba\(255,255,255,\.96\)/);
  assert.match(app, /\.glass-button::after \{[^}]*background:\s*linear-gradient\(90deg, transparent, rgba\(255,255,255,\.68\), transparent\)/);
  assert.doesNotMatch(app, /\.glass-button \{[^}]*overflow:\s*hidden/);
  assert.match(app, /\.glass-button\[data-glass-ready\]::before, \.glass-button\[data-glass-ready\]::after \{ display: none; \}/);
  assert.match(app, /\.glass-button\[data-glass-ready\]:hover, \.glass-button\[data-glass-ready\]:active \{ transform: none; \}/);
  assert.match(app, /\.glass-button:active \{ transform: scale\(1\.08\)/);
  assert.match(app, /\.glass-button:hover \{ transform: scale\(1\.04\)/);
  assert.match(app, /\.form-submit \{ display: flex; width: auto; min-width: 0; min-height: 48px; margin: 0 auto; padding: 0 24px; font-size: 16px; font-weight: 600; \}/);
  assert.doesNotMatch(app, /\.form-submit \{[^}]*linear-gradient\(180deg, rgba\(52,53,58/);
  assert.match(detail, /\.viewing-sheet-header button:not\(\.glass-button\)/);
  assert.match(detail, /\.viewing-sheet-header \.glass-button \{ justify-self: end; min-height: 40px; padding: 0 20px; font-size: 14px; \}/);
});
