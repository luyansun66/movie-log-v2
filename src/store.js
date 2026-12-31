import { normalizeFilm, normalizeViewing } from './model.js?v=20261231-158';

import { normalizeStill, validateStillCollection } from './film-stills-model.js?v=20261231-158';

export const MODERN_DB_NAME = 'mujian-modern-archive-v1';
export const MODERN_FALLBACK_KEY = 'mujian-modern-archive-fallback-v1';
const DB_VERSION = 2;
const BACKUP_FORMAT = 'mujian-modern-archive';

function emptyArchive() { return { films: [], viewings: [], screenshots: [], settings: {} }; }

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('数据库请求失败'));
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('数据库事务失败'));
    transaction.onabort = () => reject(transaction.error || new Error('数据库事务已取消'));
  });
}

export function createArchiveStore({ indexedDB = globalThis.indexedDB, localStorage = globalThis.localStorage } = {}) {
  let databasePromise;
  let useFallback = !indexedDB;

  function readFallback() {
    try {
      const data = JSON.parse(localStorage?.getItem(MODERN_FALLBACK_KEY) || 'null');
      return data && Array.isArray(data.films) && Array.isArray(data.viewings) ? { ...emptyArchive(), ...data } : emptyArchive();
    } catch { return emptyArchive(); }
  }

  function writeFallback(data) {
    if (!localStorage) throw new Error('本机存储不可用');
    localStorage.setItem(MODERN_FALLBACK_KEY, JSON.stringify(data));
  }

  async function database() {
    if (useFallback) return null;
    if (!databasePromise) databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(MODERN_DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('films')) db.createObjectStore('films', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('viewings')) {
          const viewings = db.createObjectStore('viewings', { keyPath: 'id' });
          viewings.createIndex('filmId', 'filmId');
        }
        if (!db.objectStoreNames.contains('screenshots')) {
          db.createObjectStore('screenshots', { keyPath: 'id' }).createIndex('filmId', 'filmId');
        }
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error || new Error('无法打开电影档案数据库'));
      request.onblocked = () => {
        const error = new Error('请关闭其他幕间页面后刷新，以完成图片存储升级');
        error.name = 'BlockedError';
        request.onsuccess = () => request.result.close();
        reject(error);
      };
    }).catch(error => {
      if (error.name === 'BlockedError' || error.name === 'VersionError') { databasePromise = null; throw error; }
      useFallback = true;
      return null;
    });
    return databasePromise;
  }

  async function list(storeName) {
    const db = await database();
    if (!db) return readFallback()[storeName];
    const tx = db.transaction(storeName, 'readonly');
    const done = transactionDone(tx);
    const values = await requestResult(tx.objectStore(storeName).getAll());
    await done;
    return values;
  }

  async function put(storeName, value) {
    const db = await database();
    if (!db) {
      const data = readFallback();
      if (storeName === 'settings') {
        data.settings[value.key] = value.value;
      } else {
        const index = data[storeName].findIndex(item => item.id === value.id);
        if (index < 0) data[storeName].push(value); else data[storeName][index] = value;
      }
      writeFallback(data);
      return value;
    }
    const tx = db.transaction(storeName, 'readwrite');
    const done = transactionDone(tx);
    const result = requestResult(tx.objectStore(storeName).put(value));
    await Promise.all([done, result]);
    return value;
  }

  function filmOrder(a, b) { return (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0); }

  function assignMissingNumbers(data) {
    const films = data.films;
    let highWater = Math.max(0, Number(data.settings.archiveNumberCounter) || 0, ...films.map(film => Number(film.archiveNumber) || 0));
    for (const film of [...films].sort(filmOrder)) {
      if (Number.isInteger(film.archiveNumber) && film.archiveNumber > 0) continue;
      film.archiveNumber = ++highWater;
    }
    data.settings.archiveNumberCounter = highWater;
    return highWater;
  }

  async function saveNumberedFilm(film, viewing = null, stills = []) {
    const db = await database();
    if (!db) {
      const data = readFallback();
      assignMissingNumbers(data);
      const index = data.films.findIndex(item => item.id === film.id);
      const current = index < 0 ? null : data.films[index];
      const saved = { ...film, archiveNumber: film.archiveNumber || current?.archiveNumber || ++data.settings.archiveNumberCounter };
      if (index < 0) data.films.push(saved); else data.films[index] = saved;
      data.settings.archiveNumberCounter = Math.max(data.settings.archiveNumberCounter, saved.archiveNumber);
      if (viewing) {
        const viewingIndex = data.viewings.findIndex(item => item.id === viewing.id);
        if (viewingIndex < 0) data.viewings.push(viewing); else data.viewings[viewingIndex] = viewing;
      }
      if (stills.length) {
        data.screenshots.push(...stills);
        validateStillCollection(data.screenshots);
      }
      writeFallback(data);
      return saved;
    }
    const names = viewing ? ['films', 'viewings', 'settings'] : ['films', 'settings'];
    if (stills.length) names.push('screenshots');
    const tx = db.transaction(names, 'readwrite');
    const done = transactionDone(tx);
    try {
      const filmsStore = tx.objectStore('films');
      const settingsStore = tx.objectStore('settings');
      const allFilms = requestResult(filmsStore.getAll());
      const counter = requestResult(settingsStore.get('archiveNumberCounter'));
      const [existingFilms, setting] = await Promise.all([allFilms, counter]);
      let highWater = Math.max(0, Number(setting?.value) || 0, ...existingFilms.map(item => Number(item.archiveNumber) || 0));
      for (const item of [...existingFilms].sort(filmOrder)) {
        if (Number.isInteger(item.archiveNumber) && item.archiveNumber > 0) continue;
        item.archiveNumber = ++highWater;
        filmsStore.put(item);
      }
      const current = existingFilms.find(item => item.id === film.id);
      const saved = { ...film, archiveNumber: film.archiveNumber || current?.archiveNumber || ++highWater };
      highWater = Math.max(highWater, saved.archiveNumber);
      filmsStore.put(saved);
      settingsStore.put({ key: 'archiveNumberCounter', value: highWater });
      if (viewing) tx.objectStore('viewings').put(viewing);
      for (const item of stills) tx.objectStore('screenshots').add(item);
      await done;
      return saved;
    } catch (error) {
      try { tx.abort(); } catch { /* Already aborted. */ }
      await done.catch(() => {});
      throw error;
    }
  }

  async function migrateFilmNumbers() {
    const db = await database();
    if (!db) {
      const data = readFallback();
      const before = JSON.stringify(data.films);
      assignMissingNumbers(data);
      if (before !== JSON.stringify(data.films)) writeFallback(data);
      else if (!Number.isFinite(Number(data.settings.archiveNumberCounter))) writeFallback(data);
      return data.films;
    }
    const tx = db.transaction(['films', 'settings'], 'readwrite');
    const done = transactionDone(tx);
    const filmsStore = tx.objectStore('films');
    const settingsStore = tx.objectStore('settings');
    const [films, setting] = await Promise.all([requestResult(filmsStore.getAll()), requestResult(settingsStore.get('archiveNumberCounter'))]);
    let highWater = Math.max(0, Number(setting?.value) || 0, ...films.map(film => Number(film.archiveNumber) || 0));
    for (const film of [...films].sort(filmOrder)) {
      if (Number.isInteger(film.archiveNumber) && film.archiveNumber > 0) continue;
      film.archiveNumber = ++highWater;
      filmsStore.put(film);
    }
    if (!setting || setting.value !== highWater) settingsStore.put({ key: 'archiveNumberCounter', value: highWater });
    await done;
    return films;
  }

  function mergeFilms(existing, incoming, counter, settings) {
    const byId = new Map(existing.map(film => [film.id, film]));
    for (const film of incoming) {
      const previous = byId.get(film.id);
      if (!film.archiveNumber && previous) film.archiveNumber = previous.archiveNumber;
      byId.set(film.id, film);
    }
    const films = [...byId.values()];
    settings.archiveNumberCounter = Math.max(Number(counter) || 0, Number(settings.archiveNumberCounter) || 0);
    assignMissingNumbers({ films, settings });
    return films;
  }

  function removeFilmStills(store, filmId) {
    const request = store.index('filmId').openCursor(filmId);
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) { cursor.delete(); cursor.continue(); }
    };
  }

  function orderedStills(filmId, input) {
    if (!Array.isArray(input)) throw new Error('截图列表无效');
    const items = input.map((item, index) => normalizeStill({ ...item, sortOrder: index }));
    validateStillCollection(items);
    if (items.some(item => item.filmId !== filmId)) throw new Error('截图必须属于当前影片');
    return items;
  }

  async function writeScreenshots(filmId, input, viewing = null) {
    const items = orderedStills(filmId, input);
    const db = await database();
    if (!db) {
      const data = readFallback();
      if (!data.films.some(item => item.id === filmId)) throw new Error('找不到对应电影');
      const others = data.screenshots.filter(item => item.filmId !== filmId);
      validateStillCollection([...others, ...items]);
      if (viewing) data.viewings = [...data.viewings.filter(item => item.id !== viewing.id), viewing];
      writeFallback({ ...data, screenshots: [...others, ...items] });
      return items;
    }
    const names = ['films', 'screenshots'];
    if (viewing) names.push('viewings');
    const tx = db.transaction(names, 'readwrite');
    const done = transactionDone(tx);
    try {
      const shots = tx.objectStore('screenshots');
      const [film, existing] = await Promise.all([
        requestResult(tx.objectStore('films').get(filmId)),
        requestResult(shots.index('filmId').getAll(filmId))
      ]);
      if (!film) throw new Error('找不到对应电影');
      const collisions = await Promise.all(items.map(item => requestResult(shots.get(item.id))));
      if (collisions.some(item => item && item.filmId !== filmId)) throw new Error('截图编号已被其他影片使用');
      if (viewing) tx.objectStore('viewings').put(viewing);
      for (const item of existing) if (item.filmId === filmId) shots.delete(item.id);
      for (const item of items) shots.put(item);
      await done;
      return items;
    } catch (error) {
      try { tx.abort(); } catch { /* Already completed. */ }
      await done.catch(() => {});
      throw error;
    }
  }

  return {
    async listScreenshots(filmId) {
      const db = await database();
      if (!db) return readFallback().screenshots.filter(item => item.filmId === filmId).sort((a,b) => a.sortOrder - b.sortOrder);
      const tx = db.transaction('screenshots', 'readonly');
      const done = transactionDone(tx);
      const items = await requestResult(tx.objectStore('screenshots').index('filmId').getAll(filmId));
      await done;
      return items.sort((a,b) => a.sortOrder - b.sortOrder);
    },
    saveScreenshots: (filmId, input) => writeScreenshots(filmId, input),
    async listFilms() { return migrateFilmNumbers(); },
    async listViewings() { return list('viewings'); },
    async saveFilm(input) { return saveNumberedFilm(normalizeFilm(input)); },
    async saveFilmAndFirstViewing(filmInput, viewingInput, screenshots = []) {
      const film = normalizeFilm(filmInput);
      const viewing = normalizeViewing(viewingInput);
      if (film.id !== viewing.filmId) throw new Error('电影和首次观影记录必须对应');
      return saveNumberedFilm(film, viewing, orderedStills(film.id, screenshots));
    },
    async saveViewing(input, screenshots) {
      const viewing = normalizeViewing(input);
      if (screenshots !== undefined) {
        await writeScreenshots(viewing.filmId, screenshots, viewing);
        return viewing;
      }
      const films = await list('films');
      if (!films.some(film => film.id === viewing.filmId)) throw new Error('找不到对应电影');
      return put('viewings', viewing);
    },
    async deleteViewing(viewingId) {
      const db = await database();
      if (!db) {
        const data = readFallback();
        data.viewings = data.viewings.filter(viewing => viewing.id !== viewingId);
        writeFallback(data);
        return;
      }
      const tx = db.transaction('viewings', 'readwrite');
      const done = transactionDone(tx);
      tx.objectStore('viewings').delete(viewingId);
      await done;
    },
    async deleteViewingAndPruneFilm(viewingId) {
      const db = await database();
      if (!db) {
        const data = readFallback();
        const viewing = data.viewings.find(item => item.id === viewingId);
        if (!viewing) return { filmDeleted: false, filmId: null };
        data.viewings = data.viewings.filter(item => item.id !== viewingId);
        const filmDeleted = !data.viewings.some(item => item.filmId === viewing.filmId)
          && data.films.some(film => film.id === viewing.filmId);
        if (filmDeleted) {
          data.films = data.films.filter(film => film.id !== viewing.filmId);
          data.screenshots = data.screenshots.filter(item => item.filmId !== viewing.filmId);
        }
        writeFallback(data);
        return { filmDeleted, filmId: viewing.filmId };
      }
      // Delete the viewing and check its remaining siblings in one transaction.
      const tx = db.transaction(['films', 'viewings', 'screenshots'], 'readwrite');
      const done = transactionDone(tx);
      try {
        const viewings = tx.objectStore('viewings');
        const films = tx.objectStore('films');
        const viewing = await requestResult(viewings.get(viewingId));
        if (!viewing) {
          await done;
          return { filmDeleted: false, filmId: null };
        }
        viewings.delete(viewingId);
        const remaining = await requestResult(viewings.index('filmId').getAll(viewing.filmId));
        let filmDeleted = false;
        if (!remaining.some(item => item.id !== viewingId)) {
          const film = await requestResult(films.get(viewing.filmId));
          if (film) {
            films.delete(viewing.filmId);
            removeFilmStills(tx.objectStore('screenshots'), viewing.filmId);
            filmDeleted = true;
          }
        }
        await done;
        return { filmDeleted, filmId: viewing.filmId };
      } catch (error) {
        try { tx.abort(); } catch { /* Already aborted by IndexedDB. */ }
        await done.catch(() => {});
        throw error;
      }
    },
    async pruneOrphanFilms() {
      const db = await database();
      if (!db) {
        const data = readFallback();
        const viewedFilmIds = new Set(data.viewings.map(viewing => viewing.filmId));
        const orphaned = data.films.filter(film => !viewedFilmIds.has(film.id));
        if (orphaned.length) {
          data.films = data.films.filter(film => viewedFilmIds.has(film.id));
          data.screenshots = data.screenshots.filter(item => viewedFilmIds.has(item.filmId));
          writeFallback(data);
        }
        return orphaned.map(({ id, title }) => ({ id, title }));
      }
      const tx = db.transaction(['films', 'viewings', 'screenshots'], 'readwrite');
      const done = transactionDone(tx);
      try {
        const films = tx.objectStore('films');
        const viewings = tx.objectStore('viewings');
        const [allFilms, allViewings] = await Promise.all([
          requestResult(films.getAll()),
          requestResult(viewings.getAll())
        ]);
        const viewedFilmIds = new Set(allViewings.map(viewing => viewing.filmId));
        const orphaned = allFilms.filter(film => !viewedFilmIds.has(film.id));
        for (const film of orphaned) { films.delete(film.id); removeFilmStills(tx.objectStore('screenshots'), film.id); }
        await done;
        return orphaned.map(({ id, title }) => ({ id, title }));
      } catch (error) {
        try { tx.abort(); } catch { /* Already aborted by IndexedDB. */ }
        await done.catch(() => {});
        throw error;
      }
    },
    async deleteFilm(filmId) {
      const db = await database();
      if (!db) {
        const data = readFallback();
        data.films = data.films.filter(film => film.id !== filmId);
        data.screenshots = data.screenshots.filter(item => item.filmId !== filmId);
        data.viewings = data.viewings.filter(viewing => viewing.filmId !== filmId);
        writeFallback(data);
        return;
      }
      const tx = db.transaction(['films', 'viewings', 'screenshots'], 'readwrite');
      const done = transactionDone(tx);
      const films = tx.objectStore('films');
      const viewings = tx.objectStore('viewings');
      films.delete(filmId);
      removeFilmStills(tx.objectStore('screenshots'), filmId);
      const request = viewings.getAll();
      request.onsuccess = () => request.result.filter(viewing => viewing.filmId === filmId).forEach(viewing => viewings.delete(viewing.id));
      await done;
    },
    async saveArchiveOrder(ids) {
      const positions = new Map(ids.map((id, index) => [id, index]));
      const db = await database();
      if (!db) {
        const data = readFallback();
        data.films = data.films.map(film => positions.has(film.id) ? { ...film, sortOrder: positions.get(film.id) } : film);
        writeFallback(data);
        return data.films;
      }
      const tx = db.transaction('films', 'readwrite');
      const done = transactionDone(tx);
      const films = tx.objectStore('films');
      const request = films.getAll();
      request.onsuccess = () => request.result.forEach(film => { if (positions.has(film.id)) films.put({ ...film, sortOrder: positions.get(film.id) }); });
      await done;
      return this.listFilms();
    },
    async getSetting(key) {
      const db = await database();
      if (!db) return readFallback().settings[key];
      const tx = db.transaction('settings', 'readonly');
      const done = transactionDone(tx);
      const result = await requestResult(tx.objectStore('settings').get(key));
      await done;
      return result?.value;
    },
    async setSetting(key, value) { return put('settings', { key, value }); },
    async exportBackup() {
      await this.listFilms();
      const db = await database();
      if (!db) return { format: BACKUP_FORMAT, version: 2, exportedAt: new Date().toISOString(), ...readFallback() };
      const tx = db.transaction(['films', 'viewings', 'screenshots', 'settings'], 'readonly');
      const done = transactionDone(tx);
      const [films, viewings, screenshots, values] = await Promise.all(
        ['films', 'viewings', 'screenshots', 'settings'].map(name => requestResult(tx.objectStore(name).getAll()))
      );
      await done;
      const settings = Object.fromEntries(values.map(({ key, value }) => [key, value]));
      return { format: BACKUP_FORMAT, version: 2, exportedAt: new Date().toISOString(), films, viewings, screenshots, settings };
    },
    async importBackup(payload, { mode = 'merge' } = {}) {
      if (!payload || payload.format !== BACKUP_FORMAT || ![1, 2].includes(payload.version) || !Array.isArray(payload.films) || !Array.isArray(payload.viewings) || !payload.settings || typeof payload.settings !== 'object') {
        throw new Error('备份格式不受支持');
      }
      if (mode !== 'merge' && mode !== 'replace') throw new Error('导入方式无效');
      const films = payload.films.map(normalizeFilm);
      const viewings = payload.viewings.map(viewing => normalizeViewing(viewing));
      const filmIds = new Set(films.map(film => film.id));
      if (viewings.some(viewing => !filmIds.has(viewing.filmId))) throw new Error('备份中存在无对应电影的观影记录');
      if (payload.version === 2 && !Array.isArray(payload.screenshots)) throw new Error('备份缺少影片截图');
      const screenshots = payload.version === 2 ? payload.screenshots.map(normalizeStill) : [];
      validateStillCollection(screenshots);
      if (screenshots.some(item => !filmIds.has(item.filmId))) throw new Error('截图没有对应影片');
      const settings = { ...payload.settings };
      const db = await database();
      if (!db) {
        const data = mode === 'replace' ? emptyArchive() : readFallback();
        const byId = new Map(data.viewings.map(viewing => [viewing.id, viewing]));
        for (const viewing of viewings) byId.set(viewing.id, viewing);
        data.films = mergeFilms(data.films, films, data.settings.archiveNumberCounter, settings);
        const shotIds = new Map(data.screenshots.map(item => [item.id, item]));
        for (const item of screenshots) shotIds.set(item.id, item);
        validateStillCollection([...shotIds.values()]);
        writeFallback({ films: data.films, viewings: [...byId.values()], screenshots: [...shotIds.values()], settings: { ...data.settings, ...settings } });
        return;
      }

      // Keep archive rows and images in one transaction, including replacement clears.
      const names = ['films', 'viewings', 'settings', 'screenshots'];
      const tx = db.transaction(names, 'readwrite');
      const done = transactionDone(tx);
      try {
        const filmStore = tx.objectStore('films');
        const settingsStore = tx.objectStore('settings');
        if (mode === 'replace') for (const name of names) tx.objectStore(name).clear();
        const [existing, counter] = await Promise.all([
          requestResult(filmStore.getAll()), requestResult(settingsStore.get('archiveNumberCounter'))
        ]);
        for (const film of existing) if (!film.archiveNumber) filmIds.add(film.id);
        const merged = mergeFilms(existing, films, counter?.value, settings);
        for (const film of merged) if (filmIds.has(film.id)) filmStore.put(film);
        const shots = tx.objectStore('screenshots');
        const existingShots = await requestResult(shots.getAll());
        const shotIds = new Map(existingShots.map(item => [item.id, item]));
        for (const item of screenshots) shotIds.set(item.id, item);
        validateStillCollection([...shotIds.values()]);
        for (const item of screenshots) shots.put(item);
        for (const viewing of viewings) tx.objectStore('viewings').put(viewing);
        for (const [key, value] of Object.entries(settings)) settingsStore.put({ key, value });
      } catch (error) {
        try { tx.abort(); } catch { /* Already aborted by IndexedDB. */ }
        await done.catch(() => {});
        throw error;
      }
      await done;
    }
  };
}
