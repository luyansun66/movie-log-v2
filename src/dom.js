import { posterObjectPosition } from './poster.js?v=20261229-135';

export function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

export function filmPoster(film, className = '') {
  const src = film.posterDataUrl || film.posterUrl;
  if (src) {
    const position = posterObjectPosition(film.posterFocalPoint);
    return '<img class="' + className + '" src="' + escapeHTML(src) + '" alt="' + escapeHTML(film.title) + ' 海报" draggable="false"' + (position ? ' style="object-position:' + position + '"' : '') + '>';
  }
  return '<div class="poster-placeholder ' + className + '" role="img" aria-label="' + escapeHTML(film.title) + ' 海报"></div>';
}

export function icon(name) {
  const paths = {
    home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    history: '<path d="M3 12a9 9 0 1 0 2.8-6.5L3 8"/><path d="M3 3v5h5m4-1v5l3 2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    import: '<path d="M12 3v12m-4.5-4.5L12 15l4.5-4.5M3 14v4.5A2.5 2.5 0 0 0 5.5 21h13a2.5 2.5 0 0 0 2.5-2.5V14"/>',
    export: '<path d="M12 15V3m-4.5 4.5L12 3l4.5 4.5M3 14v4.5A2.5 2.5 0 0 0 5.5 21h13a2.5 2.5 0 0 0 2.5-2.5V14"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    poster: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 3v18m10-18v18M3 8h4m-4 8h4m10-8h4m-4 8h4"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4m8-4v4M3 10h18"/>',
    back: '<path d="m15 18-6-6 6-6M9 12h12"/>'
  };
  return '<svg class="tab-icon" viewBox="0 0 24 24" aria-hidden="true">' + (paths[name] || '') + '</svg>';
}

// Bottom navigation glyphs: Material Symbols Rounded, Apache License 2.0.
const navPaths = {
  library: 'M180-80q-24.75 0-42.37-17.63Q120-115.25 120-140v-483q-17-6-28.5-21.39T80-680v-140q0-24.75 17.63-42.38Q115.25-880 140-880h680q24.75 0 42.38 17.62Q880-844.75 880-820v140q0 20.22-11.5 35.61T840-623v483q0 24.75-17.62 42.37Q804.75-80 780-80H180Zm-40-600h680v-140H140v140Zm250 260h180q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H390q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Z',
  viewings: 'm140-800 58 119q8 15 22 24t31 9q32 0 49-27.5t3-56.5l-33-68h89l58 119q8 15 22 24t31 9q32 0 49-27.5t3-56.5l-33-68h89l58 119q8 15 22 24t31 9q32 0 49-27.5t3-56.5l-33-68h112q24 0 42 18t18 42v520q0 24-18 42t-42 18H140q-24 0-42-18t-18-42v-520q0-24 18-42t42-18Z',
  add: 'M450-450H230q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h220v-220q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v220h220q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H510v220q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-220Z'
};

export function navIcon(name) {
  return '<svg class="nav-icon" viewBox="0 -960 960 960" aria-hidden="true"><path d="' + (navPaths[name] || '') + '"/></svg>';
}
