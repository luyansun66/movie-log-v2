import { icon } from './dom.js?v=20261230-146';
import { posterCropRect } from './poster.js?v=20261230-146';

export function snapshotSize(width, height, pixelRatio) {
  const scale = Math.min(pixelRatio, Math.sqrt(12_000_000 / (width * height)));
  return { width: Math.floor(width * scale), height: Math.floor(height * scale) };
}

export function drawPoster(context, { image, focal, x, y, width, height }) {
  if (!image) {
    const fill = context.createLinearGradient(x, y, x + width, y + height);
    fill.addColorStop(0, '#fff');
    fill.addColorStop(.72, '#d9dde5');
    context.fillStyle = fill;
    context.fillRect(x, y, width, height);
    return;
  }
  const { sx, sy, sw, sh } = posterCropRect(image.naturalWidth, image.naturalHeight, focal);
  context.drawImage(image, sx, sy, sw, sh, x, y, width, height);
}

async function prepareImage(tile) {
  const image = tile.image;
  if (!image) return;
  // Legacy URLs need CORS permission even when an <img> already displays them.
  const url = new URL(image.currentSrc || image.src);
  if (url.protocol !== 'data:' && url.origin !== location.origin) {
    tile.image = new Image();
    tile.image.crossOrigin = 'anonymous';
    tile.image.src = url.href;
  }
  await tile.image.decode();
}

async function renderImage(frame) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, snapshotSize(frame.width, frame.height, devicePixelRatio));
  try {
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--page-bg').trim();
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.scale(canvas.width / frame.width, canvas.height / frame.height);
    context.imageSmoothingQuality = 'high';
    for (const tile of frame.tiles) drawPoster(context, tile);
    return await new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('无法生成 PNG')), 'image/png');
    });
  } finally {
    canvas.width = canvas.height = 0;
  }
}

function snapshotName(date) {
  const parts = [date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()]
    .map(value => String(value).padStart(2, '0'));
  return '幕间海报墙-' + date.getFullYear() + parts.slice(0, 2).join('') + '-' + parts.slice(2).join('') + '.png';
}

export async function previewSnapshot(dialog, frame, flashFinished) {
  const name = snapshotName(new Date());
  // Delay canvas work until the shutter has faded, even on slower phones.
  await Promise.all([flashFinished, ...frame.tiles.map(prepareImage)]);
  if (!dialog.open) return;
  const blob = await renderImage(frame);
  if (!dialog.open) return;
  const url = URL.createObjectURL(blob);
  dialog.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
  const photo = new Image();
  photo.src = url;
  photo.alt = '当前屏幕的海报墙快照';
  await photo.decode();
  if (!dialog.open) return;
  dialog.innerHTML =
    '<button class="snapshot-close" type="button" aria-label="关闭快照">' + icon('close') + '</button>' +
    '<div class="snapshot-photo"></div>' +
    '<div class="snapshot-actions"><a class="snapshot-save">' + icon('import') + '保存图片</a>' +
    '<button class="snapshot-share" type="button" aria-label="分享快照" hidden>' + icon('export') + '</button></div>' +
    '<div class="snapshot-message" role="status"></div>';
  dialog.querySelector('.snapshot-photo').append(photo);
  const save = dialog.querySelector('.snapshot-save');
  save.href = url;
  save.download = name;
  const share = dialog.querySelector('.snapshot-share');
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    share.hidden = false;
    share.onclick = async () => {
      try {
        await navigator.share({ files: [file] });
      } catch (error) {
        if (error.name !== 'AbortError') dialog.querySelector('.snapshot-message').textContent = '分享失败，可先保存图片';
      }
    };
  }
  const close = dialog.querySelector('.snapshot-close');
  close.onclick = () => dialog.close();
  dialog.style.setProperty('--snapshot-image', 'url(' + url + ')');
  dialog.classList.add('is-ready');
  if (!matchMedia('(pointer: coarse)').matches) close.focus({ preventScroll: true });
  let start;
  dialog.addEventListener('touchstart', event => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  dialog.addEventListener('touchend', event => {
    const end = event.changedTouches[0];
    if (start && end.clientY - start.clientY > 80 && Math.abs(end.clientX - start.clientX) < 55) dialog.close();
    start = null;
  });
}
