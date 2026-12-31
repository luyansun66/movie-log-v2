import { createArchiveStore } from './store.js?v=20261231-156';
import { orderedFilms } from './model.js?v=20261231-156';
import { createNavigation, createNavigationState } from './navigation.js?v=20261231-156';
import { renderPosterWall } from './poster-wall.js?v=20261231-156';
import { homeScreenMarkup } from './home-screen.js?v=20261231-156';

function lazyModule(loader) {
  let promise;
  return () => {
    if (!promise) promise = loader().catch(error => { promise = null; throw error; });
    return promise;
  };
}

const loadViewingCards = lazyModule(() => import('./viewing-cards.js?v=20261231-156'));
const loadFilmDetail = lazyModule(() => import('./detail.js?v=20261231-156'));
const loadAddMovies = lazyModule(() => import('./add-movies.js?v=20261231-156'));
const loadLibrarySearch = lazyModule(() => import('./library-search.js?v=20261231-156'));
const loadWallSnapshot = lazyModule(() => import('./wall-snapshot.js?v=20261231-156'));

const store = createArchiveStore();
const appShell = document.querySelector('#app');
const viewRoot = document.querySelector('#view-root');
const overlayRoot = document.querySelector('#overlay-root');
const toast = document.querySelector('#toast');
let route = 'home';
let selectedHistoryId = null;
let historyView = null;
let detailHandle = null;
let detailOpening = false;
let toastTimer;
const navigationState = createNavigationState();
const librarySearchTrigger = document.querySelector('#library-search-trigger');
let librarySearch = null;
let librarySearchOpening = false;
let statsPage = null;
let statsPageOpening = false;
let posterWall = null;
let snapshotDialog = null;
let disposeAdd = null;

function showToast(message) {
  delete toast.dataset.wallHint;
  toast.textContent = message; toast.classList.add('visible'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2300);
}

async function loadLibraryData() {
  const [films, viewings] = await Promise.all([store.listFilms(), store.listViewings()]);
  return { films: orderedFilms(films), viewings };
}

async function openLibrarySearch() {
  if (librarySearch?.isOpen() || librarySearchOpening) return;
  librarySearchOpening = true;
  try {
    const [{ openLibrarySearchPanel }, { films, viewings }] = await Promise.all([loadLibrarySearch(), loadLibraryData()]);
    if (librarySearch?.isOpen()) return;
    librarySearch = openLibrarySearchPanel({
      root: overlayRoot,
      trigger: librarySearchTrigger,
      films, viewings,
      onOpenFilm: (film, sourceElement) => {
        if (detailHandle) return;
        librarySearch?.setInert(true);
        showDetail(film, sourceElement).catch(error => {
          console.error(error);
          if (librarySearch?.isOpen()) librarySearch.setInert(false);
          showToast('打开详情失败，请重试');
        });
      },
      onClose: () => { librarySearch = null; }
    });
  } catch (error) {
    console.error(error);
    showToast('搜索暂时不可用，请重试');
  } finally {
    librarySearchOpening = false;
  }
}

async function refreshLibrarySearch(focusFilmId = '') {
  const search = librarySearch;
  if (!search?.isOpen()) return;
  try {
    const { films, viewings } = await loadLibraryData();
    if (librarySearch !== search || !search.isOpen()) return;
    search.update(films, viewings);
    if (focusFilmId) search.focusResult(focusFilmId);
  } catch (error) { console.error(error); }
}

function closeLibrarySearch(options) {
  librarySearch?.close(options);
}

async function exportArchive() {
  try {
    const backup = await store.exportBackup();
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const link = document.createElement('a');
    link.download = '幕间-' + backup.exportedAt.slice(0, 19).replaceAll(':', '-') + '.json';
    link.href = URL.createObjectURL(blob);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  } catch (error) {
    console.error(error);
    showToast('导出失败，请重试');
  }
}

async function importArchive(file, hasFilms) {
  const page = statsPage;
  try {
    const backup = JSON.parse(await file.text());
    if (!page?.isOpen()) return;
    if (hasFilms && !window.confirm('将备份合并到当前片库？相同 ID 的记录会按备份更新，其他记录保留。')) return;
    await store.importBackup(backup);
  } catch (error) {
    showToast(error.name === 'QuotaExceededError' ? '存储空间不足，未导入数据' : '导入失败，请选择有效的幕间备份文件');
    return;
  }
  showToast('数据已导入');
  await refreshStatsPage();
  if (route === 'history') await showHistory();
}

async function openStatsPage() {
  if (statsPage?.isOpen() || statsPageOpening || detailHandle) return;
  statsPageOpening = true;
  try {
    const [{ openStatsPagePanel }, { films, viewings }] = await Promise.all([
      import('./stats-page.js?v=20261231-156'),
      loadLibraryData()
    ]);
    if (statsPage?.isOpen()) return;
    statsPage = openStatsPagePanel({
      root: overlayRoot,
      trigger: document.querySelector('#history-stats-trigger'),
      films, viewings,
      onImport: importArchive,
      onExport: exportArchive,
      onOpenFilm: (film, sourceElement) => {
        if (detailHandle) return;
        statsPage?.setInert(true);
        showDetail(film, sourceElement).catch(error => {
          console.error(error);
          if (statsPage?.isOpen()) statsPage.setInert(false);
          showToast('打开详情失败，请重试');
        });
      },
      onClose: () => { statsPage = null; }
    });
  } catch (error) {
    console.error(error);
    showToast('统计页暂时无法打开，请重试');
  } finally {
    statsPageOpening = false;
  }
}

async function refreshStatsPage() {
  const page = statsPage;
  if (!page?.isOpen()) return;
  try {
    const { films, viewings } = await loadLibraryData();
    if (statsPage !== page || !page.isOpen()) return;
    page.update(films, viewings);
  } catch (error) { console.error(error); }
}

function closeStatsPage(options) {
  statsPage?.close(options);
}

function openDetailFromPage(film, sourceElement) {
  if (detailHandle || detailOpening) return;
  showDetail(film, sourceElement).catch(error => {
    console.error(error);
    showToast('打开详情失败，请重试');
  });
}

async function captureWall() {
  if (snapshotDialog || detailHandle || detailOpening || librarySearchOpening || librarySearch?.isOpen()) return;
  if (!posterWall) return showToast('添加电影后即可截取海报墙');
  if (posterWall.editing) return showToast('请先完成或取消排序');
  const frame = posterWall.readFrame();
  if (!frame.tiles.some(tile => tile.image)) return showToast('当前屏幕没有可截取的海报');
  const dialog = document.createElement('dialog');
  dialog.className = 'wall-snapshot';
  dialog.setAttribute('aria-label', '海报墙快照');
  dialog.innerHTML = '<button class="snapshot-pending" type="button">正在生成快照 · 取消</button>';
  dialog.firstElementChild.onclick = () => dialog.close();
  overlayRoot.append(dialog);
  snapshotDialog = dialog;
  dialog.addEventListener('close', () => { dialog.remove(); snapshotDialog = null; }, { once: true });
  try {
    dialog.showModal();
    toast.classList.remove('visible');
    // Match the recorded flash at 0, 17, 33, 67, 117, 167 and 260 ms.
    const flash = matchMedia('(prefers-reduced-motion: reduce)').matches ? null :
      viewRoot.animate({ opacity: [0, .43, .63, .85, .94, .985, 1], offset: [0, .065, .127, .258, .45, .642, 1] }, 260);
    const { previewSnapshot } = await loadWallSnapshot();
    if (dialog.open) await previewSnapshot(dialog, frame, flash?.finished);
  } catch (error) {
    if (snapshotDialog !== dialog) return;
    if (!dialog.open) { dialog.remove(); snapshotDialog = null; return; }
    dialog.close();
    console.error('海报墙快照生成失败', error);
    showToast('快照生成失败，请检查海报是否加载完成后重试');
  }
}

async function showHome() {
  const requestId = navigationState.begin('home');
  route = navigationState.active; nav.setActive(route);
  let films;
  try { films = orderedFilms(await store.listFilms()); }
  catch (error) {
    if (error.name !== 'BlockedError') throw error;
    showToast(error.message);
    const loading = viewRoot.querySelector('.boot-loading p');
    if (loading) loading.textContent = error.message;
    return;
  }
  if (!navigationState.isCurrent(requestId)) return;
  appShell.dataset.route = 'home';
  historyView?.destroy(); historyView = null;
  disposeAdd?.(); disposeAdd = null;
  viewRoot.innerHTML = homeScreenMarkup();
  posterWall = null;
  if (!films.length) return;
  posterWall = renderPosterWall(viewRoot.querySelector('[data-wall]'), films, {
    onOpen: openDetailFromPage,
    onOrder: ids => store.saveArchiveOrder(ids),
  });
  try {
    if (!localStorage.getItem('mujian-wall-snapshot-hint') && films.some(film => film.posterDataUrl || film.posterUrl)) {
      showToast('再点一次「片库」，截取当前海报墙');
      toast.dataset.wallHint = 'true';
      localStorage.setItem('mujian-wall-snapshot-hint', '1');
    }
  } catch { /* The hint is optional if storage is unavailable. */ }
}

async function showHistory(preferredId = selectedHistoryId) {
  const requestId = navigationState.begin('history');
  route = navigationState.active; nav.setActive(route);
  try {
    const [films, viewings, { renderViewingCards }] = await Promise.all([
      store.listFilms(), store.listViewings(), loadViewingCards()
    ]);
    if (!navigationState.isCurrent(requestId)) return;
    appShell.dataset.route = 'history';
    if (toast.dataset.wallHint) toast.classList.remove('visible');
    disposeAdd?.(); disposeAdd = null;
    posterWall = null;
    historyView?.destroy();
    historyView = renderViewingCards(viewRoot, films, viewings, preferredId, {
      onSelect: id => { selectedHistoryId = id || null; },
      onAdd: () => showAdd(),
      onOpen: openDetailFromPage,
      onStats: () => openStatsPage()
    });
  } catch (error) {
    console.error('观影记录页加载失败', error);
    if (navigationState.isCurrent(requestId)) showToast('观影记录加载失败，请重试');
  }
}

async function showDetail(film, sourceElement) {
  if (detailHandle || detailOpening) return;
  detailOpening = true;
  try {
    const [{ openFilmDetail }, allViewings] = await Promise.all([loadFilmDetail(), store.listViewings()]);
    const viewings = allViewings.filter(viewing => viewing.filmId === film.id);
    let refreshHistory = false;
    detailHandle = await openFilmDetail({
      film, viewings, sourceElement, root: overlayRoot, screenshotStore: store,
      onClose: () => {
        detailHandle = null;
        if (refreshHistory && route === 'history') showHistory(selectedHistoryId);
        if (librarySearch?.isOpen()) {
          librarySearch.setInert(false);
          if (refreshHistory) refreshLibrarySearch(film.id);
        }
        if (statsPage?.isOpen()) {
          statsPage.setInert(false);
          if (refreshHistory) refreshStatsPage();
        }
      },
      onRewatch: selected => { const closing = detailHandle?.close(); Promise.resolve(closing).then(() => showAdd(selected.id)); },
      onSaveFilm: async updated => {
        await store.saveFilm(updated);
        for (const key of Object.keys(film)) if (!(key in updated)) delete film[key];
        Object.assign(film, updated);
        posterWall?.updateFilm(film);
        refreshHistory = true;
        showToast('电影档案已保存');
      },
      onEditViewing: async viewing => {
        await store.saveViewing(viewing);
        refreshHistory = true;
        showToast('观影记录已保存');
      },
      onAddViewing: async viewing => {
        await store.saveViewing(viewing);
        refreshHistory = true;
        showToast('观影记录已添加');
      },
      onDeleteViewing: async viewingId => {
        await detailHandle?.close();
        closeLibrarySearch({ restoreFocus: false });
        closeStatsPage({ restoreFocus: false });
        // Let the store check the remaining records so the film and poster cannot be orphaned.
        const { filmDeleted } = await store.deleteViewingAndPruneFilm(viewingId);
        if (filmDeleted) { await showHome(); showToast('观影记录和电影已删除'); }
        else { await showHistory(film.id); showToast('观影记录已删除'); }
      }
    });
  } finally {
    detailOpening = false;
  }
}

async function showAdd(rewatchFilmId = null) {
  const returnRoute = route === 'add' ? 'home' : route;
  const requestId = navigationState.begin('add');
  route = navigationState.active; nav.setActive(route);
  try {
    const [{ renderAddMovies }, films] = await Promise.all([loadAddMovies(), store.listFilms()]);
    if (!navigationState.isCurrent(requestId)) return;
    appShell.dataset.route = 'add';
    historyView?.destroy(); historyView = null;
    posterWall = null;
    disposeAdd?.();
    disposeAdd = renderAddMovies(viewRoot, films, {
      screenshotStore: store,
      onCancel: () => navigate(returnRoute),
      onFirstViewing: async (film, viewing, screenshots) => {
        const existing = await store.listFilms();
        film.sortOrder = existing.reduce((max, item) => Math.max(max, Number(item.sortOrder) || 0), -1) + 1;
        await store.saveFilmAndFirstViewing(film, viewing, screenshots);
        await showHome();
      },
      onRewatch: async (filmId, viewing, screenshots) => {
        await store.saveViewing({ ...viewing, filmId }, screenshots);
        await showHistory(filmId); showToast('观影记录已更新');
      },
      rewatchFilmId
    });
  } catch (error) {
    console.error('添加页加载失败', error);
    if (navigationState.isCurrent(requestId)) showToast('添加页加载失败，请重试');
  }
}

function navigate(target) {
  if (target === 'history') {
    if (route === 'history' && historyView) return historyView.goToLatest();
    return showHistory(null);
  }
  if (target === 'add') return showAdd();
  return showHome();
}

const nav = createNavigation({ root: document.querySelector('#tab-bar'), onNavigate: target => {
  if (target === 'home' && route === 'home' && appShell.dataset.route === 'home') return captureWall();
  return navigate(target);
} });
librarySearchTrigger?.addEventListener('click', () => { openLibrarySearch(); });
window.addEventListener('keydown', event => {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'k') return;
  if (snapshotDialog || detailHandle || statsPage?.isOpen()) return;
  event.preventDefault();
  if (librarySearch?.isOpen()) librarySearch.focus();
  else openLibrarySearch();
});
function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  if (navigator.serviceWorker.controller) {
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
  }
  navigator.serviceWorker.register('./sw.js?v=20261231-156', { scope: './' })
    .then(registration => registration.update())
    .catch(() => {});
}

async function pruneLegacyOrphanFilms() {
  try {
    return await store.pruneOrphanFilms();
  } catch (error) {
    console.error('清理旧版本遗留的无观影记录电影失败', error);
    return [];
  }
}

registerServiceWorker();
const orphanedFilms = await pruneLegacyOrphanFilms();
await showHome();
if (orphanedFilms.length) showToast('已清理旧版本遗留的失效海报');
