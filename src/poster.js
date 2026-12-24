export const POSTER_WIDTH = 1200;
export const POSTER_HEIGHT = 1800;

const clampUnit = value => Math.min(1, Math.max(0, value));
const percent = value => Math.round(value * 10000) / 100 + '%';

export function normalizeFocalPoint(point) {
  if (!point || typeof point !== 'object') return null;
  const x = Number(point.x);
  const y = Number(point.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: clampUnit(x), y: clampUnit(y) };
}

// CSS object-position percentages use the same 0–1 focal coordinates as the upload crop.
export function posterObjectPosition(point) {
  const focal = normalizeFocalPoint(point);
  if (!focal) return '';
  return percent(focal.x) + ' ' + percent(focal.y);
}

// Source-pixel rectangle that turns any image into a 2:3 poster around the focal point.
export function posterCropRect(width, height, point) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) throw new Error('海报尺寸无效');
  const focal = normalizeFocalPoint(point) || { x: .5, y: .5 };
  const ratio = POSTER_WIDTH / POSTER_HEIGHT;
  const sw = Math.min(w, h * ratio);
  const sh = Math.min(h, w / ratio);
  return { sx: (w - sw) * focal.x, sy: (h - sh) * focal.y, sw, sh };
}

// Keep the 2:3 ratio exactly; never upscale a smaller source crop.
export function posterOutputSize(cropWidth) {
  const available = Number(cropWidth);
  if (!Number.isFinite(available) || available <= 0) throw new Error('海报尺寸无效');
  const width = Math.max(2, 2 * Math.floor(Math.min(POSTER_WIDTH, available) / 2));
  return { width, height: width * POSTER_HEIGHT / POSTER_WIDTH };
}
