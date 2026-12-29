import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import {
  FILMSTRIP_PERFORATIONS,
  FILMSTRIP_POSTER_BLEED,
  FILMSTRIP_TILE_HEIGHT,
  FILMSTRIP_TILE_WIDTH,
  FILMSTRIP_WINDOW,
  filmstripArtworkMarkup,
  filmstripFilmPath,
  filmstripPosterStyle
} from '../src/filmstrip-artwork.js';

test('filmstrip frames share one continuous SVG film base with one set of cutouts per frame', () => {
  const markup = filmstripArtworkMarkup(3);
  const path = filmstripFilmPath(3);
  assert.match(markup, /viewBox="0 0 1512 861"/);
  assert.equal((markup.match(/<path class="globe-filmstrip__film"/g) || []).length, 1);
  assert.equal((markup.match(/<svg /g) || []).length, 1);
  assert.doesNotMatch(markup, /film-strip/);
  assert.match(path, /^M0 0H1512V861H0Z/);
  assert.equal((path.match(/M/g) || []).length, 1 + 3 * (1 + FILMSTRIP_PERFORATIONS.length));
  assert.match(markup, /id="top-3"/);
  assert.match(markup, /id="bottom-2a"/);
  assert.match(markup, /id="marker-3a"/);
});

test('the taller window and both five-hole rows stay centred in the original film size', () => {
  assert.deepEqual([FILMSTRIP_TILE_WIDTH, FILMSTRIP_TILE_HEIGHT], [504, 861]);
  const frame = FILMSTRIP_WINDOW;
  assert.equal(frame.width, 454);
  assert.ok(frame.height > 604);
  assert.equal(frame.y * 2 + frame.height, FILMSTRIP_TILE_HEIGHT);
  assert.equal(FILMSTRIP_PERFORATIONS.length, 10);
  const top = FILMSTRIP_PERFORATIONS.slice(0, 5);
  const bottom = FILMSTRIP_PERFORATIONS.slice(5);
  const pitch = top[1].x - top[0].x;
  assert.ok(pitch > top[0].width);
  assert.equal(top[0].x + top[4].x + top[4].width, FILMSTRIP_TILE_WIDTH);
  for (const [index, hole] of top.entries()) {
    assert.equal(hole.x, top[0].x + pitch * index);
    assert.equal(hole.y, top[0].y);
    assert.equal(hole.width / 52.5, hole.height / 72.5);
    assert.ok(hole.width < 52.5);
    assert.deepEqual(bottom[index], { ...hole, y: FILMSTRIP_TILE_HEIGHT - hole.y - hole.height });
    const gap = frame.y - hole.y - hole.height;
    assert.ok(gap > 14);
  }
});

test('poster boxes overscan their apertures without reaching sprocket holes', () => {
  assert.ok(FILMSTRIP_POSTER_BLEED >= 1);
  // At the narrowest frame, the CSS bleed covers the most SVG units.
  const bleed = FILMSTRIP_POSTER_BLEED * FILMSTRIP_TILE_WIDTH / 128;
  const aperture = {
    left: FILMSTRIP_WINDOW.x - bleed,
    top: FILMSTRIP_WINDOW.y - bleed,
    right: FILMSTRIP_WINDOW.x + FILMSTRIP_WINDOW.width + bleed,
    bottom: FILMSTRIP_WINDOW.y + FILMSTRIP_WINDOW.height + bleed
  };
  assert.ok(aperture.left > 0 && aperture.top > 0);
  assert.ok(aperture.right < FILMSTRIP_TILE_WIDTH && aperture.bottom < FILMSTRIP_TILE_HEIGHT);
  for (const hole of FILMSTRIP_PERFORATIONS) {
    const overlaps = aperture.left < hole.x + hole.width
      && aperture.right > hole.x
      && aperture.top < hole.y + hole.height
      && aperture.bottom > hole.y;
    assert.equal(overlaps, false, 'poster bleed must never paint over a perforation');
  }
  const style = filmstripPosterStyle();
  assert.match(style, /--film-window-left:\s*4\.960317%/);
  assert.match(style, /--film-window-top:\s*12\.833914%/);
  assert.match(style, /--film-window-width:\s*90\.079365%/);
  assert.match(style, /--film-window-height:\s*74\.332172%/);
  assert.match(style, /--film-poster-bleed:\s*2px/);
});

test('filmstrip keeps horizontal scrolling and snapping without showing a scrollbar', async () => {
  const css = await readFile(new URL('../styles/stats.css', import.meta.url), 'utf8');
  const scroller = css.match(/\.globe-filmstrip__scroller\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(scroller, /overflow-x:\s*auto/);
  assert.match(scroller, /scroll-snap-type:\s*x proximity/);
  assert.match(scroller, /scrollbar-width:\s*none/);
  assert.match(css, /\.globe-filmstrip__scroller::-webkit-scrollbar\s*\{[^}]*display:\s*none/);
});

test('filmstrip CSS uses the aperture variables and never slices the sprite per frame', async () => {
  const css = await readFile(new URL('../styles/stats.css', import.meta.url), 'utf8');
  const explorer = await readFile(new URL('../src/globe-explorer.js', import.meta.url), 'utf8');
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(css, /\.globe-filmstrip__poster[^\n]*top:\s*calc\(var\(--film-window-top\) - var\(--film-poster-bleed\)\)/);
  assert.match(css, /\.globe-filmstrip__poster[^\n]*width:\s*calc\(var\(--film-window-width\) \+ var\(--film-poster-bleed\) \* 2\)/);
  assert.match(css, /\.globe-filmstrip__artboard \{[^}]*position:\s*absolute/);
  assert.match(css, /\.globe-filmstrip__artboard \{[^}]*width:\s*100%/);
  assert.match(css, /\.globe-filmstrip__frame, \.globe-filmstrip__caption \{[^}]*width:\s*clamp\(128px, 33vw, 220px\)/);
  assert.match(css, /\.globe-filmstrip__artboard \{[^}]*height:\s*100%/);
  assert.doesNotMatch(css, /globe-filmstrip__skin|background-position-x/);
  assert.doesNotMatch(css, /#2a211e/i, 'the film color must stay in the generated path, not a backing fill');
  assert.doesNotMatch(css, /14\.63%|70\.15%|90\.08%|4\.96%/);
  assert.match(explorer, /filmstripArtworkMarkup/);
  assert.match(explorer, /filmstripPosterStyle\(\)/);
  assert.match(sw, /filmstrip-artwork\.js\?v=/);
  await assert.rejects(access(new URL('../assets/globe-filmstrip-frame.svg', import.meta.url)));
});
