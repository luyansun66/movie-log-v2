import { createArchiveStore } from './store.js?v=20261223-82';
import { orderedFilms } from './model.js?v=20261223-82';
import { createNavigation, createNavigationState } from './navigation.js?v=20261223-82';
import { renderPosterWall } from './poster-wall.js?v=20261223-82';
import { renderViewingCards } from './viewing-cards.js?v=20261223-82';
import { openFilmDetail } from './detail.js?v=20261223-82';
import { renderAddMovies } from './add-movies.js?v=20261223-82';
import { homeScreenMarkup } from './home-screen.js?v=20261223-82';

const store = createArchiveStore();
const appShell = document.querySelector('#app');
const viewRoot = document.querySelector('#view-root');
const overlayRoot = document.querySelector('#overlay-root');
const toast = document.querySelector('#toast');
let route = 'home';
let selectedHistoryId = null;
let detailHandle = null;
let toastTimer;
const navigationState = createNavigationState();

function showToast(message) {
  toast.textContent = message; toast.classList.add('visible'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2300);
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
    onOpen: (film, sourceElement) => showDetail(film, sourceElement),
    onOrder: ids => store.saveArchiveOrder(ids),
  });
}

async function showHistory(preferredId = selectedHistoryId) {
  const requestId = navigationState.begin('history');
  route = navigationState.active; nav.setActive(route);
  const [films, viewings] = await Promise.all([store.listFilms(), store.listViewings()]);
  if (!navigationState.isCurrent(requestId)) return;
  appShell.dataset.route = 'history';
  renderViewingCards(viewRoot, films, viewings, preferredId, {
    onSelect: id => { selectedHistoryId = id || null; },
    onAdd: () => showAdd(),
    onOpen: (film, sourceElement) => showDetail(film, sourceElement)
  });
}

async function showDetail(film, sourceElement) {
  const viewings = (await store.listViewings()).filter(viewing => viewing.filmId === film.id);
  let refreshHistory = false;
  detailHandle = await openFilmDetail({
    film, viewings, sourceElement, root: overlayRoot,
    onClose: () => {
      detailHandle = null;
      if (refreshHistory && route === 'history') showHistory(film.id);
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
    onDeleteViewing: async (viewingId, deleteFilm) => {
      await detailHandle?.close();
      if (deleteFilm) await store.deleteFilm(film.id); else await store.deleteViewing(viewingId);
      if (deleteFilm) await showHome();
      else { await showHistory(film.id); showToast('观影记录已删除'); }
    }
  });
}

async function showAdd(rewatchFilmId = null) {
  const returnRoute = route === 'add' ? 'home' : route;
  const requestId = navigationState.begin('add');
  route = navigationState.active; nav.setActive(route);
  const films = orderedFilms(await store.listFilms());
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
}

function navigate(target) {
  if (target === 'history') return showHistory();
  if (target === 'add') return showAdd();
  return showHome();
}

const nav = createNavigation({ root: document.querySelector('#tab-bar'), onNavigate: navigate });
await showHome();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  if (navigator.serviceWorker.controller) {
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
  }
  navigator.serviceWorker.register('./sw.js?v=20261223-82', { scope: './' }).catch(() => {});
}
