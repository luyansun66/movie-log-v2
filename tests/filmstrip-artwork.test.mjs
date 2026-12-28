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

test('poster boxes overscan their apertures without reaching sprocket holes', () => {
  assert.ok(FILMSTRIP_POSTER_BLEED >= 1);
  const aperture = {
    left: FILMSTRIP_WINDOW.x - FILMSTRIP_POSTER_BLEED,
    top: FILMSTRIP_WINDOW.y - FILMSTRIP_POSTER_BLEED,
    right: FILMSTRIP_WINDOW.x + FILMSTRIP_WINDOW.width + FILMSTRIP_POSTER_BLEED,
    bottom: FILMSTRIP_WINDOW.y + FILMSTRIP_WINDOW.height + FILMSTRIP_POSTER_BLEED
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
  assert.match(style, /--film-window-top:\s*14\.634146%/);
  assert.match(style, /--film-window-width:\s*90\.079365%/);
  assert.match(style, /--film-window-height:\s*70\.150987%/);
  assert.match(style, /--film-poster-bleed:\s*2px/);
});

test('filmstrip CSS uses the aperture variables and never slices the sprite per frame', async () => {
  const css = await readFile(new URL('../styles/stats.css', import.meta.url), 'utf8');
  const explorer = await readFile(new URL('../src/globe-explorer.js', import.meta.url), 'utf8');
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(css, /\.globe-filmstrip__poster[^\n]*top:\s*calc\(var\(--film-window-top\) - var\(--film-poster-bleed\)\)/);
  assert.match(css, /\.globe-filmstrip__poster[^\n]*width:\s*calc\(var\(--film-window-width\) \+ var\(--film-poster-bleed\) \* 2\)/);
  assert.match(css, /\.globe-filmstrip__artboard \{[^}]*position:\s*absolute/);
  assert.match(css, /\.globe-filmstrip__artboard \{[^}]*height:\s*100%/);
  assert.doesNotMatch(css, /globe-filmstrip__skin|background-position-x/);
  assert.doesNotMatch(css, /#2a211e/i, 'the film color must stay in the generated path, not a backing fill');
  assert.doesNotMatch(css, /14\.63%|70\.15%|90\.08%|4\.96%/);
  assert.match(explorer, /filmstripArtworkMarkup/);
  assert.match(explorer, /filmstripPosterStyle\(\)/);
  assert.match(sw, /filmstrip-artwork\.js\?v=/);
  await assert.rejects(access(new URL('../assets/globe-filmstrip-frame.svg', import.meta.url)));
});
