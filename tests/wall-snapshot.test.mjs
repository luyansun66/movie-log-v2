import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { snapshotSize, drawPoster } from '../src/wall-snapshot.js';
import { readWallFrame } from '../src/poster-wall.js';

test('a snapshot freezes the visible rows, including partial rows and the area behind the dock', () => {
  const tiles = [-200, -50, 100, 250, 400].map((top, i) => ({
    dataset: { filmId: String(i) },
    getBoundingClientRect: () => ({ left: 0, top, width: 100, height: 150, right: 100, bottom: top + 150 }),
    querySelector: () => 'img' + i
  }));
  const films = new Map(tiles.map((_, i) => [String(i), { posterFocalPoint: { x: 0, y: .5, zoom: 2 } }]));
  const frame = readWallFrame({ children: tiles }, films, { offsetTop: 10, offsetLeft: 0, width: 300, height: 390 });
  assert.deepEqual(frame.tiles.map(t => [t.image, t.y]), [['img1', -60], ['img2', 90], ['img3', 240]]);
  assert.equal(frame.tiles[2].focal.zoom, 2);
  assert.equal(frame.height, 390);
});

test('rendering keeps the saved crop and lets the canvas clip partial posters', () => {
  const image = { naturalWidth: 1200, naturalHeight: 1800 };
  const context = { drawImage(...args) { this.args = args; } };
  drawPoster(context, { image, x: 143, y: -80, width: 140, height: 210, focal: { x: .25, y: .75, zoom: 2 } });
  assert.deepEqual(context.args, [image, 150, 675, 600, 900, 143, -80, 140, 210]);
});

test('phone PNG uses native pixels and large screens stay within the canvas budget', () => {
  assert.deepEqual(snapshotSize(430, 932, 3), { width: 1290, height: 2796 });
  const { width, height } = snapshotSize(3840, 2160, 3);
  assert.ok(width * height <= 12000000);
  assert.ok(Math.abs(width / height - 16 / 9) < .001);
});

test('offline shell includes the same on-demand snapshot module as the app', async () => {
  const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
  const app = await read('src/app.js');
  const src = app.match(/import\('\.\/(wall-snapshot\.js\?v=[^']+)'\)/)?.[1];
  assert.ok(src);
  assert.ok((await read('sw.js')).includes('./src/' + src));
});
