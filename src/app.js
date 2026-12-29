import { createArchiveStore } from './store.js?v=20261229-142';
import { orderedFilms } from './model.js?v=20261229-142';
import { createNavigation, createNavigationState } from './navigation.js?v=20261229-142';
import { renderPosterWall } from './poster-wall.js?v=20261229-142';
import { homeScreenMarkup } from './home-screen.js?v=20261229-142';

function lazyModule(loader) {
  let promise;
  return () => {
    if (!promise) promise = loader().catch(error => { promise = null; throw error; });
    return promise;
  };
}

const loadViewingCards = lazyModule(() => import('./viewing-cards.js?v=20261229-142'));
const loadFilmDetail = lazyModule(() => import('./detail.js?v=20261229-142'));
const loadAddMovies = lazyModule(() => import('./add-movies.js?v=20261229-142'));
const loadLibrarySearch = lazyModule(() => import('./library-search.js?v=20261229-142'));

const store = createArchiveStore();
const appShell = document.querySelector('#app');
const viewRoot = document.querySelector('#view-root');
const overlayRoot = document.querySelector('#overlay-root');
const toast = document.querySelector('#toast');
let route = 'home';
let selectedHistoryId = null;
let detailHandle = null;
let detailOpening = false;
let toastTimer;
const navigationState = createNavigationState();
const librarySearchTrigger = document.querySelector('#library-search-trigger');
let librarySearch = null;
let librarySearchOpening = false;
let statsPage = null;
let statsPageOpening = false;

function showToast(message) {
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
      import('./stats-page.js?v=20261229-142'),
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

async function showHome() {
  const requestId = navigationState.begin('home');
  route = navigationState.active; nav.setActive(route);
  const films = orderedFilms(await store.listFilms());
  if (!navigationState.isCurrent(requestId)) return;
  appShell.dataset.route = 'home';
  viewRoot.innerHTML = homeScreenMarkup();
  if (!films.length) return;
  renderPosterWall(viewRoot.querySelector('[data-wall]'), films, {
    onOpen: openDetailFromPage,
    onOrder: ids => store.saveArchiveOrder(ids),
  });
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
    renderViewingCards(viewRoot, films, viewings, preferredId, {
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
      film, viewings, sourceElement, root: overlayRoot,
      onClose: () => {
        detailHandle = null;
        if (refreshHistory && route === 'history') showHistory(film.id);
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
    renderAddMovies(viewRoot, films, {
      onCancel: () => navigate(returnRoute),
      onFirstViewing: async (film, viewing) => {
        const existing = await store.listFilms();
        film.sortOrder = existing.reduce((max, item) => Math.max(max, Number(item.sortOrder) || 0), -1) + 1;
        await store.saveFilmAndFirstViewing(film, viewing);
        await showHome();
      },
      onRewatch: async (filmId, viewing) => {
        await store.saveViewing({ ...viewing, filmId });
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
  if (target === 'history') return showHistory();
  if (target === 'add') return showAdd();
  return showHome();
}

const nav = createNavigation({ root: document.querySelector('#tab-bar'), onNavigate: navigate });
librarySearchTrigger?.addEventListener('click', () => { openLibrarySearch(); });
window.addEventListener('keydown', event => {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'k') return;
  if (detailHandle || statsPage?.isOpen()) return;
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
  navigator.serviceWorker.register('./sw.js?v=20261229-142', { scope: './' })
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
