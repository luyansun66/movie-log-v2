import { normalizeFocalPoint, posterObjectPosition } from './poster.js?v=20261226-100';

const clampUnit = value => Math.min(1, Math.max(0, value));
const rounded = value => Math.round(value * 1000) / 1000;

// Returns the chosen focal point, or null when the user cancels.
export function openPosterCrop({ src, width, height, focalPoint, returnFocus }) {
  return new Promise(resolve => {
    let focal = normalizeFocalPoint(focalPoint) || { x: .5, y: .5 };
    const overlay = document.createElement('section');
    overlay.className = 'poster-crop';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '调整海报位置');
    overlay.innerHTML =
      '<div class="poster-crop__sheet">' +
        '<h2 class="poster-crop__title">调整海报位置</h2>' +
        '<p class="poster-crop__hint">拖动图片，把最想留下的部分放进 2:3 的框里。</p>' +
        '<div class="poster-crop__frame" data-crop-frame tabindex="0" role="group" aria-label="海报裁剪预览：拖动图片，或按方向键微调位置">' +
          '<img class="poster-crop__image" data-crop-image alt="海报裁剪预览" draggable="false">' +
        '</div>' +
        '<div class="poster-crop__tools">' +
          '<span class="poster-crop__note">2:3 竖版 · 上传后按此构图显示</span>' +
          '<button type="button" class="poster-crop__center" data-crop-center>居中</button>' +
        '</div>' +
        '<div class="poster-crop__actions">' +
          '<button type="button" class="secondary-button" data-crop-cancel>取消</button>' +
          '<button type="button" class="primary-button" data-crop-confirm>完成</button>' +
        '</div>' +
      '</div>';
    document.body.append(overlay);

    const app = document.querySelector('#app');
    const tabBar = document.querySelector('#tab-dock') || document.querySelector('#tab-bar');
    const previousInert = [app, tabBar].map(element => element ? element.inert : null);
    if (app) app.inert = true;
    if (tabBar) tabBar.inert = true;

    const frame = overlay.querySelector('[data-crop-frame]');
    const image = overlay.querySelector('[data-crop-image]');
    image.src = src;
    const applyFocal = () => { image.style.objectPosition = posterObjectPosition(focal); };
    applyFocal();

    let closed = false;
    const finish = value => {
      if (closed) return;
      closed = true;
      overlay.remove();
      if (app) app.inert = previousInert[0];
      if (tabBar) tabBar.inert = previousInert[1];
      returnFocus?.focus?.({ preventScroll: true });
      resolve(value);
    };

    let drag = null;
    frame.addEventListener('pointerdown', event => {
      if (event.button !== 0 || drag) return;
      drag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, focal: { ...focal }, rect: frame.getBoundingClientRect() };
      frame.setPointerCapture?.(event.pointerId);
      frame.classList.add('is-dragging');
    });
    frame.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const scale = Math.max(drag.rect.width / width, drag.rect.height / height);
      const slackX = width * scale - drag.rect.width;
      const slackY = height * scale - drag.rect.height;
      if (slackX > .5) focal = { ...focal, x: clampUnit(drag.focal.x - (event.clientX - drag.startX) / slackX) };
      if (slackY > .5) focal = { ...focal, y: clampUnit(drag.focal.y - (event.clientY - drag.startY) / slackY) };
      applyFocal();
    });
    const stopDrag = event => {
      if (!drag || (event?.pointerId !== undefined && event.pointerId !== drag.pointerId)) return;
      drag = null;
      frame.classList.remove('is-dragging');
    };
    frame.addEventListener('pointerup', stopDrag);
    frame.addEventListener('pointercancel', stopDrag);
    frame.addEventListener('lostpointercapture', stopDrag);
    frame.addEventListener('keydown', event => {
      const step = event.shiftKey ? .1 : .02;
      let dx = 0;
      let dy = 0;
      if (event.key === 'ArrowLeft') dx = step;
      else if (event.key === 'ArrowRight') dx = -step;
      else if (event.key === 'ArrowUp') dy = step;
      else if (event.key === 'ArrowDown') dy = -step;
      else return;
      event.preventDefault();
      focal = { x: clampUnit(focal.x + dx), y: clampUnit(focal.y + dy) };
      applyFocal();
    });
    const center = () => { focal = { x: .5, y: .5 }; applyFocal(); };
    frame.addEventListener('dblclick', center);
    overlay.querySelector('[data-crop-center]').addEventListener('click', center);
    overlay.querySelector('[data-crop-cancel]').addEventListener('click', () => finish(null));
    overlay.querySelector('[data-crop-confirm]').addEventListener('click', () => finish({ x: rounded(focal.x), y: rounded(focal.y) }));
    overlay.addEventListener('click', event => { if (event.target === overlay) finish(null); });
    overlay.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); finish(null); } });
    frame.focus({ preventScroll: true });
  });
}
