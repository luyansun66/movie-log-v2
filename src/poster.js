export const POSTER_WIDTH = 1200;
export const POSTER_HEIGHT = 1800;
export const MAX_POSTER_ZOOM = 4;

const clampUnit = value => Math.min(1, Math.max(0, value));
const percent = value => Math.round(value * 10000) / 100 + '%';

export function normalizeFocalPoint(point) {
  if (!point || typeof point !== 'object') return null;
  const x = Number(point.x);
  const y = Number(point.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const zoom = Number(point.zoom);
  const focal = { x: clampUnit(x), y: clampUnit(y) };
  if (Number.isFinite(zoom) && zoom > 1) focal.zoom = Math.min(MAX_POSTER_ZOOM, zoom);
  return focal;
}

// CSS object-position percentages use the same 0–1 focal coordinates as the upload crop.
export function posterObjectPosition(point) {
  const focal = normalizeFocalPoint(point);
  if (!focal) return '';
  return percent(focal.x) + ' ' + percent(focal.y);
}

// Scaling around the same percentage as object-position keeps all four edges reachable.
export function posterStyle(point) {
  const focal = normalizeFocalPoint(point);
  if (!focal) return '';
  const position = posterObjectPosition(focal);
  return 'object-position:' + position + (focal.zoom ? ';transform-origin:' + position + ';transform:scale(' + focal.zoom + ')' : '');
}

// Source-pixel rectangle that turns any image into a 2:3 poster around the focal point.
export function posterCropRect(width, height, point) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) throw new Error('海报尺寸无效');
  const focal = normalizeFocalPoint(point) || { x: .5, y: .5 };
  const ratio = POSTER_WIDTH / POSTER_HEIGHT;
  const sw = Math.min(w, h * ratio) / (focal.zoom || 1);
  const sh = Math.min(h, w / ratio) / (focal.zoom || 1);
  return { sx: (w - sw) * focal.x, sy: (h - sh) * focal.y, sw, sh };
}

// Anchor coordinates are fractions of the frame. Keep the source pixel under the gesture.
export function movePosterCrop(width, height, point, zoom, from, to) {
  const before = posterCropRect(width, height, point);
  const next = normalizeFocalPoint({ x: .5, y: .5, zoom });
  const after = posterCropRect(width, height, next);
  if (width > after.sw) next.x = clampUnit((before.sx + from.x * before.sw - to.x * after.sw) / (width - after.sw));
  if (height > after.sh) next.y = clampUnit((before.sy + from.y * before.sh - to.y * after.sh) / (height - after.sh));
  return next;
}

// Store one compressed, uncropped source so later edits can restore the full composition.
export function posterSourceDataUrl(image) {
  const { naturalWidth: w, naturalHeight: h } = image;
  const scale = Math.min(1, POSTER_HEIGHT / Math.max(w, h), Math.sqrt(POSTER_WIDTH * POSTER_HEIGHT / (w * h)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', .84);
}

// Keep the 2:3 ratio exactly; never upscale a smaller source crop.
export function posterOutputSize(cropWidth) {
  const available = Number(cropWidth);
  if (!Number.isFinite(available) || available <= 0) throw new Error('海报尺寸无效');
  const width = Math.max(2, 2 * Math.floor(Math.min(POSTER_WIDTH, available) / 2));
  return { width, height: width * POSTER_HEIGHT / POSTER_WIDTH };
}
