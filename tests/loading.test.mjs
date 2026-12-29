import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('home boot only statically imports first-screen modules', async () => {
  const app = await read('src/app.js');
  const staticImports = [...app.matchAll(/^import .*? from '([^']+)';/gm)]
    .map(match => match[1].split('?')[0].split('/').pop())
    .sort();
  assert.deepEqual(staticImports, ['home-screen.js', 'model.js', 'navigation.js', 'poster-wall.js', 'store.js']);
  for (const module of ['viewing-cards.js', 'detail.js', 'add-movies.js', 'library-search.js', 'stats-page.js']) {
    assert.match(app, new RegExp("import\\('\\./" + module.replace('.', '\\.') + "\\?v="), module + ' should load on demand');
  }
  assert.doesNotMatch(app, /^import .*liquid-glass/m);
});

test('the navigation highlight engine loads asynchronously after the boot graph', async () => {
  const navigation = await read('src/navigation.js');
  assert.doesNotMatch(navigation, /^import .*liquid-glass-lens/m);
  assert.match(navigation, /import\('\.\/liquid-glass-lens\.js\?v=/);
  assert.match(navigation, /requestIdleCallback/);
});

test('the service worker serves cached shell assets before the network', async () => {
  const sw = await read('sw.js');
  assert.match(sw, /const INDEX_URL = new URL\('\.\/index\.html', self\.registration\.scope\)\.href/);
  assert.match(sw, /event\.request\.mode === 'navigate'/);
  assert.match(sw, /async function navigationResponse\(request\)/);
  assert.match(sw, /async function cacheFirst\(request\)/);
  assert.match(sw, /const cached = await cache\.match\(request\);\s*if \(cached\) return cached;/);
  assert.match(sw, /cache\.match\(INDEX_URL\);\s*if \(cached\) return cached;/);
  assert.match(sw, /cache: 'reload'/);
  assert.doesNotMatch(sw, /cache: 'no-store'|\.catch\(\(\) => caches\.open/);
});

test('a visible loading state and an update check cover cold starts and deployed changes', async () => {
  const html = await read('index.html');
  const css = await read('styles/app.css');
  const app = await read('src/app.js');
  assert.match(html, /class="boot-loading" role="status"/);
  assert.match(html, /正在整理片库…/);
  assert.match(css, /\.boot-loading \{/);
  assert.match(app, /registerServiceWorker\(\);\s*const orphanedFilms = await pruneLegacyOrphanFilms\(\);\s*await showHome\(\);/);
  assert.match(app, /registration\.update\(\)/);
});

test('legacy orphan films are cleaned before the poster wall is rendered', async () => {
  const app = await read('src/app.js');
  assert.match(app, /const orphanedFilms = await pruneLegacyOrphanFilms\(\);\s*await showHome\(\);\s*if \(orphanedFilms\.length\) showToast/);
  assert.match(app, /store\.pruneOrphanFilms\(\)/);
});
