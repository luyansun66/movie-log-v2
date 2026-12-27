import { localDateString, normalizeViewing } from './model.js?v=20261226-103';
import { mountGlassButton } from './liquid-glass-button.js?v=20261226-103';

export function newViewingFormMarkup() {
  const date = localDateString();
  const stars = [1, 2, 3, 4, 5].map(star =>
    '<button class="rating-star" type="button" data-rating-star="' + star + '" aria-label="' + star + ' 星" aria-pressed="false">★</button>'
  ).join('');
  return '<form class="detail-new-viewing" novalidate>' +
    '<header class="viewing-sheet-header">' +
      '<button type="button" data-cancel-viewing>取消</button>' +
      '<h2 id="new-viewing-heading">添加观影记录</h2>' +
      '<button class="glass-button" type="submit" data-save-viewing><span>保存</span></button>' +
    '</header>' +
    '<div class="viewing-sheet-fields">' +
      '<label class="archive-row"><span class="archive-row__label">观看时间</span><input class="archive-row__value" name="watchedOn" type="date" max="' + date + '" value="' + date + '" required></label>' +
      '<div class="archive-row"><span class="archive-row__label">评分</span><div class="rating-control" data-rating-controller>' +
        '<div class="rating-stars" role="group" aria-label="评分">' + stars + '</div>' +
        '<output class="rating-output" data-rating-output>未评分</output><input type="hidden" name="rating" value="">' +
      '</div></div>' +
      '<label class="archive-row"><span class="archive-row__label">观看地点</span><input class="archive-row__value" name="place" placeholder="选填"></label>' +
      '<label class="archive-row"><span class="archive-row__label">同行人</span><input class="archive-row__value" name="companions" placeholder="选填"></label>' +
      '<label class="field detail-record-reflection"><span class="archive-row__label">观影感悟</span><textarea name="reflection" rows="3" placeholder="记下此刻最想留下的一点感受"></textarea></label>' +
      '<p class="form-error" role="alert"></p>' +
    '</div>' +
  '</form>';
}

export function openNewViewingSheet(parent, film, { onSave, onSaved }) {
  const sheet = document.createElement('dialog');
  sheet.className = 'viewing-sheet';
  sheet.autofocus = true;
  sheet.setAttribute('aria-labelledby', 'new-viewing-heading');
  sheet.innerHTML = newViewingFormMarkup();
  parent.append(sheet);
  const form = sheet.querySelector('form');
  const save = form.querySelector('[data-save-viewing]');
  const cancel = form.querySelector('[data-cancel-viewing]');
  const fields = form.querySelector('.viewing-sheet-fields');
  const error = form.querySelector('[role="alert"]');
  const id = 'viewing-' + (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36));
  const hiddenRating = form.querySelector('[name="rating"]');
  form.querySelector('[data-rating-controller]').addEventListener('click', event => {
    const star = event.target.closest('[data-rating-star]');
    if (!star) return;
    const rating = Number(star.dataset.ratingStar) === Number(hiddenRating.value) ? '' : star.dataset.ratingStar;
    hiddenRating.value = rating;
    form.querySelectorAll('[data-rating-star]').forEach(button => {
      const on = rating && Number(button.dataset.ratingStar) <= Number(rating);
      button.classList.toggle('is-on', !!on);
      button.setAttribute('aria-pressed', String(!!on));
    });
    form.querySelector('[data-rating-output]').textContent = rating ? rating + ' 星' : '未评分';
  });

  // The software keyboard can shrink the visual viewport without resizing the layout viewport.
  const viewport = window.visualViewport;
  function revealField() {
    const field = document.activeElement;
    if (!fields.contains(field)) return;
    const bounds = fields.getBoundingClientRect();
    const input = field.getBoundingClientRect();
    if (input.bottom > bounds.bottom) fields.scrollTop += input.bottom - bounds.bottom + 12;
    else if (input.top < bounds.top) fields.scrollTop -= bounds.top - input.top + 12;
  }
  fields.addEventListener('focusin', revealField);
  const resize = new ResizeObserver(revealField);
  resize.observe(fields);
  function fitViewport() {
    if (!viewport || viewport.scale !== 1) return;
    sheet.style.setProperty('--visible-height', viewport.height + 'px');
    sheet.style.bottom = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px';
  }
  sheet.addEventListener('close', () => {
    resize.disconnect();
    viewport?.removeEventListener('resize', fitViewport);
    viewport?.removeEventListener('scroll', fitViewport);
    sheet.remove();
  });
  sheet.addEventListener('cancel', event => { if (save.disabled) event.preventDefault(); });
  cancel.addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', event => {
    if (event.target === sheet && !save.disabled) sheet.close();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (save.disabled) return;
    error.textContent = '';
    let viewing;
    try {
      viewing = normalizeViewing({ ...Object.fromEntries(new FormData(form)), id, filmId: film.id });
      save.disabled = cancel.disabled = fields.inert = true;
      await onSave(viewing);
    } catch (cause) {
      save.disabled = cancel.disabled = fields.inert = false;
      error.textContent = cause.message || '保存失败，请重试';
      error.scrollIntoView({ block: 'nearest' });
      return;
    }
    sheet.close();
    onSaved(viewing);
  });
  sheet.showModal();
  mountGlassButton(save);
  fitViewport();
  viewport?.addEventListener('resize', fitViewport);
  viewport?.addEventListener('scroll', fitViewport);
}
