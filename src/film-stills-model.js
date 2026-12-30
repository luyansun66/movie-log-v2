export const MAX_STILLS = 20;
// Local record IDs have no authentication or security role.
export function createStillId() {
  return globalThis.crypto?.randomUUID?.() || 'still-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}
const raster = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export function normalizeStill(input, index = 0) {
  if (!input || !String(input.id || '').trim() || !String(input.filmId || '').trim()
    || !Number.isInteger(input.width) || !Number.isInteger(input.height) || input.width < 1 || input.height < 1
    || input.width > 2400 || input.height > 2400 || input.width * input.height > 4_000_000
    || !raster.test(input.dataUrl) || !raster.test(input.thumbnail)
    || input.dataUrl.length > 24_000_000 || input.thumbnail.length > 4_000_000) throw new Error('影片截图数据无效');
  return { id: String(input.id), filmId: String(input.filmId), width: input.width, height: input.height,
    dataUrl: input.dataUrl, thumbnail: input.thumbnail, hash: String(input.hash || ''),
    createdAt: String(input.createdAt || ''), sortOrder: Number.isInteger(input.sortOrder) && input.sortOrder >= 0 ? input.sortOrder : index };
}
export function validateStillCollection(items) {
  const ids = new Set();
  const counts = new Map();
  for (const item of items) {
    if (ids.has(item.id)) throw new Error('截图编号重复');
    ids.add(item.id);
    const count = (counts.get(item.filmId) || 0) + 1;
    if (count > MAX_STILLS) throw new Error('每部影片最多保存 20 张截图');
    counts.set(item.filmId, count);
  }
}
export function stillOutputSize(width, height, longest = 2400) {
  const scale = Math.min(1, longest / Math.max(width, height), Math.sqrt(4_000_000 / (width * height)));
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}
