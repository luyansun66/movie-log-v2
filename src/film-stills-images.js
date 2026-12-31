import { createStillId, stillOutputSize } from './film-stills-model.js?v=20261230-154';

function encode(image, longest, quality) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, stillOutputSize(image.naturalWidth, image.naturalHeight, longest));
  try {
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { width: canvas.width, height: canvas.height, url: canvas.toDataURL('image/jpeg', quality) };
  } finally { canvas.width = canvas.height = 0; }
}

export function isAnimatedStill(bytes, type) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const png = type === 'image/png';
  if (!png && type !== 'image/webp') return false;
  let offset = png ? 8 : 12;
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset + (png ? 0 : 4), !png);
    const codeAt = offset + (png ? 4 : 0);
    const code = String.fromCharCode(...bytes.subarray(codeAt, codeAt + 4));
    if ((png && code === 'acTL') || (!png && (code === 'ANIM' || code === 'ANMF'))) return true;
    offset += length + (png ? 12 : 8 + (length % 2));
  }
  return false;
}

export async function importStill(file, filmId) {
  if (file.size > 20 * 1024 * 1024) throw new Error('文件超过 20MB，请选择较小的图片');
  if (!/image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('请选择 JPEG、PNG 或 WebP 图片');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (isAnimatedStill(bytes, file.type)) throw new Error('暂不支持动图，请先保存为静态图片');
  let hash = '';
  if (globalThis.crypto?.subtle?.digest) {
    try {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      hash = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
    } catch { /* Duplicate detection also compares the encoded image below. */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try { await image.decode(); } catch { throw new Error('图片无法读取，请重新导出后再试'); }
    const full = encode(image, 2400, .88);
    const thumbnail = encode(image, 640, .82);
    return { id: createStillId(), filmId, hash, width: full.width, height: full.height,
      dataUrl: full.url, thumbnail: thumbnail.url, createdAt: new Date().toISOString(),
      lowResolution: Math.min(image.naturalWidth, image.naturalHeight) < 400 };
  } finally { URL.revokeObjectURL(url); }
}
