import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('standalone iOS pages fill the screen height so the fixed tab bar reaches the bottom edge', async () => {
  const css = await readFile(new URL('../styles/tokens.css', import.meta.url), 'utf8');
  assert.match(css, /@media \(display-mode: standalone\)\s*\{\s*html\s*\{\s*min-height:\s*min\(100lvh,\s*calc\(100% \+ env\(safe-area-inset-top, 0px\)\)\);/);
});
