import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('standalone iOS pages fill the screen height so the fixed tab bar reaches the bottom edge', async () => {
  const css = await readFile(new URL('../styles/tokens.css', import.meta.url), 'utf8');
  assert.match(css, /@media \(display-mode: standalone\)\s*\{\s*html\s*\{\s*min-height:\s*min\(100lvh,\s*calc\(100% \+ env\(safe-area-inset-top, 0px\)\)\);/);
});

test('editable controls keep at least 16px text so iOS does not zoom the page on focus', async () => {
  const app = await readFile(new URL('../styles/app.css', import.meta.url), 'utf8');
  const detail = await readFile(new URL('../styles/detail.css', import.meta.url), 'utf8');
  assert.match(app, /\.archive-row__value \{[^}]*font-size:\s*max\(16px,\s*\.86rem\)/);
  assert.match(detail, /\.detail-inline-edit\[contenteditable\] \{ font-size: max\(16px, 1em\); \}/);
  assert.match(detail, /\.detail-inline-input \{[^}]*font-size:\s*max\(16px, 1em\)/);
});
