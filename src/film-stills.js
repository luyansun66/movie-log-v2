import { escapeHTML, icon } from './dom.js?v=20261231-163';
import { MAX_STILLS } from './film-stills-model.js?v=20261231-163';
import { importStill } from './film-stills-images.js?v=20261231-163';
import { openStillViewer } from './film-stills-viewer.js?v=20261231-163';
import { attachStillSorting } from './film-stills-sort.js?v=20261231-163';

const button = (action, text, attributes = '') => '<button type="button" data-' + action + ' ' + attributes + '>' + text + '</button>';

export function mountFilmStills(container, { store, filmId, draft }) {
  let items = [], expanded = false, alive = true, loading = true, busy = false, sorting = false;
  let viewer = null, pending = null, replacementId = null, sortOriginal = null, feedbackTimer;
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  container.classList.add('film-stills', draft ? 'form-card' : 'detail-film-card');
  container.setAttribute('aria-label', '影片画面');
  container.innerHTML = (draft?.heading || '<header class="detail-card-masthead"><h2>影片画面</h2></header>') +
    '<div class="stills-grid" role="list" aria-label="影片截图"></div>' +
    button('stills-empty', '＋ 添加喜欢的影片画面', 'hidden') +
    button('stills-expand', '', 'aria-expanded="false" hidden') +
    '<p class="stills-status" data-stills-feedback role="status" aria-live="polite" hidden></p>' +
    button('stills-retry', '重新读取', 'hidden') +
    '<input data-stills-files type="file" accept="image/jpeg,image/png,image/webp" multiple hidden>' +
    '<input data-stills-replace type="file" accept="image/jpeg,image/png,image/webp" hidden>';
  const heading = container.firstElementChild;
  heading.classList.add('stills-heading');
  heading.querySelector('h2').insertAdjacentHTML('beforeend', ' <span data-stills-count></span>');
  heading.insertAdjacentHTML('beforeend', button('stills-add', icon('plus'), 'aria-label="添加影片截图"'));
  const grid = container.querySelector('.stills-grid');
  const add = container.querySelector('[data-stills-add]');
  const empty = container.querySelector('[data-stills-empty]');
  const expand = container.querySelector('[data-stills-expand]');
  const feedback = container.querySelector('[data-stills-feedback]');
  const retry = container.querySelector('[data-stills-retry]');
  const filesInput = container.querySelector('[data-stills-files]');
  const replacementInput = container.querySelector('[data-stills-replace]');
  const orderMessage = draft ? '顺序已调整' : '顺序已自动保存';

  function setFeedback(message = '', kind = 'progress') {
    if (!alive) return;
    clearTimeout(feedbackTimer);
    feedback.textContent = message;
    feedback.hidden = !message;
    feedback.classList.toggle('is-error', kind === 'error');
    feedback.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    if (kind === 'success') feedbackTimer = setTimeout(() => { feedback.hidden = true; }, 3000);
  }
  function controls() {
    if (!alive) return;
    const locked = loading || busy || sorting;
    draft?.onBusy(locked);
    container.setAttribute('aria-busy', String(locked));
    add.disabled = empty.disabled = locked || items.length >= MAX_STILLS;
    add.setAttribute('aria-label', items.length >= MAX_STILLS ? '已达 20 张截图上限' : '添加影片截图');
    expand.disabled = locked;
    for (const node of grid.querySelectorAll('[data-still-more], [data-still-replace], [data-still-delete]')) node.disabled = locked;
  }
  function closeMenus(restore = false) {
    for (const menu of grid.querySelectorAll('.stills-item-menu:not([hidden])')) {
      menu.hidden = true;
      const trigger = menu.parentElement.querySelector('[data-still-more]');
      trigger.setAttribute('aria-expanded', 'false');
      if (restore) trigger.focus({ preventScroll: true });
    }
  }
  function labelItems() {
    for (const [index, row] of [...grid.children].entries()) {
      row.querySelector('[data-still-open]').setAttribute('aria-label', '查看第 ' + (index + 1) + ' 张截图');
      row.querySelector('[data-still-more]').setAttribute('aria-label', '第 ' + (index + 1) + ' 张图片操作');
    }
  }
  function draw() {
    if (!alive) return;
    const focused = grid.contains(document.activeElement) ? document.activeElement : null;
    const focusedId = focused?.closest('[data-still-item]')?.dataset.stillItem;
    const focusMore = focused?.matches('[data-still-more]');
    const shown = expanded ? items : items.slice(0, 4);
    grid.innerHTML = shown.map(item => '<div class="stills-item" role="listitem" data-still-item="' + escapeHTML(item.id) + '">' +
      '<button type="button" data-still-open="' + escapeHTML(item.id) + '" title="点击查看，长按拖动排序" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown">' +
      '<img src="' + item.thumbnail + '" alt="影片截图" loading="lazy" decoding="async" draggable="false"></button>' +
      button('still-more', '<span aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg></span>', 'aria-expanded="false"') +
      '<div class="stills-item-menu" role="group" aria-label="图片操作" hidden>' + button('still-replace', '替换图片') + button('still-delete', '删除图片') + '</div></div>').join('');
    grid.classList.toggle('stills-grid--single', items.length === 1);
    if (items.length === 1) grid.style.setProperty('--still-ratio', items[0].width + '/' + items[0].height);
    labelItems();
    container.querySelector('[data-stills-count]').textContent = items.length ? items.length + ' 张' : '';
    empty.hidden = loading || !!items.length;
    expand.hidden = items.length <= 4;
    expand.textContent = expanded ? '收起' : '查看全部 ' + items.length + ' 张';
    expand.setAttribute('aria-expanded', String(expanded));
    for (const image of grid.querySelectorAll('img')) image.onerror = () => {
      image.hidden = true;
      const text = document.createElement('span'); text.className = 'stills-broken';
      text.textContent = '图片无法读取，可在右上角替换'; image.after(text);
    };
    controls();
    if (focusedId) {
      const row = [...grid.children].find(node => node.dataset.stillItem === focusedId);
      (row?.querySelector(focusMore ? '[data-still-more]' : '[data-still-open]') || add).focus({ preventScroll: true });
    }
  }
  function perform(operation) {
    if (busy || loading || sorting) return;
    busy = true; closeMenus(); controls();
    pending = Promise.resolve().then(operation).catch(error => {
      setFeedback(error.name === 'QuotaExceededError' ? '存储空间不足，本次调整未保存，原有图片和顺序保持不变' : (error.message || '保存失败，请重试'), 'error');
      return false;
    }).finally(() => { busy = false; pending = null; controls(); });
    return pending;
  }
  async function commit(next, previous, message) {
    if (draft) {
      items = next;
      draft.onChange(items);
      draw(); setFeedback(message, 'success');
      return true;
    }
    setFeedback('正在保存…');
    try {
      const saved = await store.saveScreenshots(filmId, next);
      items = saved; draw(); setFeedback(message, 'success');
      return true;
    } catch (error) { items = previous; draw(); throw error; }
  }
  function receive(files, replacing = null) {
    if (!files.length || busy || loading || sorting) return;
    if (!replacing && items.length + files.length > MAX_STILLS) {
      setFeedback('还可添加 ' + (MAX_STILLS - items.length) + ' 张，请重新选择图片', 'error'); return;
    }
    return perform(async () => {
      const next = [...items], errors = [];
      let imported = 0;
      for (let index = 0; index < files.length; index++) {
        if (!alive) return false;
        const file = files[index];
        setFeedback('正在处理 ' + (index + 1) + ' / ' + files.length + ' 张图片…');
        try {
          const item = await importStill(file, filmId);
          if (next.some(existing => existing.id !== replacing && ((item.hash && existing.hash === item.hash) || existing.dataUrl === item.dataUrl))) throw new Error('这张图片已存在');
          if (replacing) {
            const at = next.findIndex(existing => existing.id === replacing);
            if (at < 0) throw new Error('找不到需要替换的图片');
            item.id = replacing; next[at] = item;
          } else next.push(item);
          imported++;
        } catch (error) { errors.push(file.name + ' · ' + (error.message || '图片处理失败')); }
      }
      if (!alive) return false;
      const replaced = draft ? '图片已替换' : '图片已替换并自动保存';
      if (imported) await commit(next, items, replacing ? replaced : '已添加 ' + imported + ' 张图片');
      const partial = (draft ? '已添加 ' : '已保存 ') + imported + ' 张，其余未添加。\n';
      if (errors.length) setFeedback((imported ? partial : '') + errors.join('\n'), 'error');
      return imported > 0;
    });
  }
  function reorder(fromId, toId) {
    const from = items.findIndex(item => item.id === fromId), to = items.findIndex(item => item.id === toId);
    if (from < 0 || to < 0 || from === to) return;
    const next = [...items], [item] = next.splice(from, 1); next.splice(to, 0, item); items = next;
    const moving = [...grid.children].find(row => row.dataset.stillItem === fromId);
    const target = [...grid.children].find(row => row.dataset.stillItem === toId);
    if (from < to) target.after(moving); else target.before(moving);
    labelItems();
  }
  const sorter = attachStillSorting(grid, {
    disabled: () => busy || loading || sorting,
    onStart() { closeMenus(); sortOriginal = [...items]; sorting = true; controls(); setFeedback(draft ? '拖动到新的位置' : '拖动到新的位置，松手自动保存'); },
    onMove: reorder,
    onEnd(cancelled) {
      const previous = sortOriginal; sortOriginal = null; sorting = false;
      if (cancelled) { items = previous; draw(); setFeedback(); return; }
      if (items.every((item, index) => item.id === previous[index].id)) { controls(); setFeedback(); return; }
      const next = [...items];
      perform(() => commit(next, previous, orderMessage));
    },
    onKeyMove(id, delta) {
      const from = items.findIndex(item => item.id === id), to = from + delta;
      const count = expanded ? items.length : Math.min(4, items.length);
      if (from < 0 || to < 0 || to >= count) return;
      const next = [...items], [item] = next.splice(from, 1); next.splice(to, 0, item);
      perform(async () => {
        await commit(next, items, orderMessage);
        [...grid.querySelectorAll('[data-still-open]')].find(node => node.dataset.stillOpen === id)?.focus({ preventScroll: true });
      });
    }
  });
  async function load() {
    loading = true; retry.hidden = true; controls(); setFeedback('正在读取影片画面…');
    try { items = await store.listScreenshots(filmId); loading = false; draw(); setFeedback(); }
    catch { loading = false; controls(); empty.hidden = true; add.disabled = true; retry.hidden = false; setFeedback('影片画面读取失败，请重试', 'error'); }
  }
  container.addEventListener('click', event => {
    const trigger = event.target.closest('button');
    if (!trigger || trigger.disabled) return;
    if (trigger.matches('[data-stills-retry]')) { load(); return; }
    if (trigger.matches('[data-stills-add], [data-stills-empty]')) { filesInput.value = ''; filesInput.click(); return; }
    if (trigger.matches('[data-stills-expand]')) {
      expanded = !expanded; draw();
      if (!expanded) container.scrollIntoView({ block: 'nearest' });
      expand.focus({ preventScroll: true }); return;
    }
    const row = trigger.closest('[data-still-item]');
    if (!row) return;
    const id = row.dataset.stillItem;
    if (trigger.matches('[data-still-open]')) {
      if (sorter.suppressesClick() || sorting) { event.preventDefault(); return; }
      closeMenus(); viewer = openStillViewer(container.closest('.detail-overlay') || document.body, items, items.findIndex(item => item.id === id), trigger); return;
    }
    if (trigger.matches('[data-still-more]')) {
      const menu = row.querySelector('.stills-item-menu'), wasOpen = !menu.hidden;
      closeMenus(); menu.hidden = wasOpen; trigger.setAttribute('aria-expanded', String(!wasOpen)); return;
    }
    if (trigger.matches('[data-still-replace]')) { replacementId = id; replacementInput.value = ''; replacementInput.click(); closeMenus(); return; }
    if (trigger.matches('[data-still-delete]')) {
      closeMenus(true);
      if (confirm('删除这张影片截图？此操作无法撤销。')) perform(() => commit(items.filter(item => item.id !== id), items, '图片已删除'));
    }
  }, options);
  filesInput.addEventListener('change', () => receive([...filesInput.files]), options);
  replacementInput.addEventListener('change', () => receive([...replacementInput.files], replacementId), options);
  document.addEventListener('pointerdown', event => { if (!event.target.closest('.stills-item-menu, [data-still-more]')) closeMenus(); }, options);
  container.addEventListener('keydown', event => {
    if (event.key === 'Escape' && grid.querySelector('.stills-item-menu:not([hidden])')) { event.preventDefault(); event.stopPropagation(); closeMenus(true); }
  }, options);
  if (draft?.initialItems) {
    items = [...draft.initialItems]; loading = false; draw();
  } else load();
  return {
    whenIdle() { sorter.cancel(); return pending || Promise.resolve(true); },
    destroy() { alive = false; sorter.destroy(); lifetime.abort(); clearTimeout(feedbackTimer); viewer?.close(); }
  };
}
