// Single source of truth for the filmstrip artwork.
//
// The film base is ONE even-odd SVG path spanning every frame. Per-frame CSS
// background slicing used a fractional tile width on high-DPR WebKit and left
// a hairline seam at each tile boundary. Do not reintroduce sliced backgrounds,
// and do not put an opaque color behind the film: that hides the perforations.
//
// The poster is deliberately larger than its aperture (bleed), because the film
// base paints above it and defines the visible opening. This keeps fractional
// pixel rounding from exposing a hairline of page background at the bottom or
// sides. Never shrink the poster box to the aperture.

export const FILMSTRIP_TILE_WIDTH = 504;
export const FILMSTRIP_TILE_HEIGHT = 861;

const windowHeight = 640;
export const FILMSTRIP_WINDOW = Object.freeze({
  x: 25,
  y: (FILMSTRIP_TILE_HEIGHT - windowHeight) / 2,
  width: 454,
  height: windowHeight,
  radius: 10
});

export const FILMSTRIP_POSTER_BLEED = 2;

// Scale the original holes and their corner radii together. Mirror the two
// rows around the film centre so both sides leave the same clear space.
const holeScale = 0.75;
const holeWidth = 52.5 * holeScale;
const holeHeight = 72.5 * holeScale;
const edgeInset = 38;
const holePitch = 96;
export const FILMSTRIP_PERFORATIONS = Object.freeze(
  [edgeInset, FILMSTRIP_TILE_HEIGHT - edgeInset - holeHeight].flatMap(y =>
    Array.from({ length: 5 }, (_, index) => ({
      x: (FILMSTRIP_TILE_WIDTH - holeWidth) / 2 + (index - 2) * holePitch,
      y,
      width: holeWidth,
      height: holeHeight
    }))
  )
);

// The original marks use the four-frame artwork's coordinates (top at y=147).
// Centre each mark in its outer margin without moving it along the strip.
function edgeMark(x, y, bottom = false) {
  const targetY = 147 + (bottom ? FILMSTRIP_TILE_HEIGHT - edgeInset / 2 : edgeInset / 2);
  return 'translate(' + x + ',' + targetY + ') scale(0.8) translate(' + -x + ',' + -y + ')';
}

const ORNAMENTS = [
  `<g transform="translate(-19.5,0) ${edgeMark(243, 982, true)}"> <g fill="#e3a83b"> <g id="bottom-2a"> <path transform="translate(270.63,994.00) scale(0.01925,-0.01748)" d="M71 0V195Q126 316 227.5 431.0Q329 546 483 671Q631 791 690.5 869.0Q750 947 750 1022Q750 1206 565 1206Q475 1206 427.5 1157.5Q380 1109 366 1012L83 1028Q107 1224 229.5 1327.0Q352 1430 563 1430Q791 1430 913.0 1326.0Q1035 1222 1035 1034Q1035 935 996.0 855.0Q957 775 896.0 707.5Q835 640 760.5 581.0Q686 522 616.0 466.0Q546 410 488.5 353.0Q431 296 403 231H1057V0Z" /> <path transform="translate(292.56,994.00) scale(0.01925,-0.01748)" d="M1133 0 1008 360H471L346 0H51L565 1409H913L1425 0ZM739 1192 733 1170Q723 1134 709.0 1088.0Q695 1042 537 582H942L803 987L760 1123Z" /> </g> </g> <path id="marker-2a" fill="none" stroke="#e3a83b" stroke-width="3.4" stroke-linejoin="round" d="M186,972.5 L248,982 L186,991.5 Z" /> </g>`,
  `<g transform="translate(-19,0)"> <g fill="#e3a83b"> <g id="top-3" transform="${edgeMark(800, 168)}"> <path transform="translate(783.66,184.48) scale(0.02849,-0.02271)" d="M1065 391Q1065 193 935.0 85.0Q805 -23 565 -23Q338 -23 204.0 81.5Q70 186 47 383L333 408Q360 205 564 205Q665 205 721.0 255.0Q777 305 777 408Q777 502 709.0 552.0Q641 602 507 602H409V829H501Q622 829 683.0 878.5Q744 928 744 1020Q744 1107 695.5 1156.5Q647 1206 554 1206Q467 1206 413.5 1158.0Q360 1110 352 1022L71 1042Q93 1224 222.0 1327.0Q351 1430 559 1430Q780 1430 904.5 1330.5Q1029 1231 1029 1055Q1029 923 951.5 838.0Q874 753 728 725V721Q890 702 977.5 614.5Q1065 527 1065 391Z" /> </g> <g id="bottom-3" transform="${edgeMark(800, 981, true)}"> <path transform="translate(781.38,999.41) scale(0.03438,-0.02546)" d="M1065 391Q1065 193 935.0 85.0Q805 -23 565 -23Q338 -23 204.0 81.5Q70 186 47 383L333 408Q360 205 564 205Q665 205 721.0 255.0Q777 305 777 408Q777 502 709.0 552.0Q641 602 507 602H409V829H501Q622 829 683.0 878.5Q744 928 744 1020Q744 1107 695.5 1156.5Q647 1206 554 1206Q467 1206 413.5 1158.0Q360 1110 352 1022L71 1042Q93 1224 222.0 1327.0Q351 1430 559 1430Q780 1430 904.5 1330.5Q1029 1231 1029 1055Q1029 923 951.5 838.0Q874 753 728 725V721Q890 702 977.5 614.5Q1065 527 1065 391Z" /> </g> </g> </g>`,
  `<g transform="translate(-20.5,0) ${edgeMark(1188, 983, true)}"> <g fill="#e3a83b"> <g id="bottom-3a"> <path transform="translate(1225.07,994.60) scale(0.01986,-0.01721)" d="M1065 391Q1065 193 935.0 85.0Q805 -23 565 -23Q338 -23 204.0 81.5Q70 186 47 383L333 408Q360 205 564 205Q665 205 721.0 255.0Q777 305 777 408Q777 502 709.0 552.0Q641 602 507 602H409V829H501Q622 829 683.0 878.5Q744 928 744 1020Q744 1107 695.5 1156.5Q647 1206 554 1206Q467 1206 413.5 1158.0Q360 1110 352 1022L71 1042Q93 1224 222.0 1327.0Q351 1430 559 1430Q780 1430 904.5 1330.5Q1029 1231 1029 1055Q1029 923 951.5 838.0Q874 753 728 725V721Q890 702 977.5 614.5Q1065 527 1065 391Z" /> <path transform="translate(1247.69,994.60) scale(0.01986,-0.01721)" d="M1133 0 1008 360H471L346 0H51L565 1409H913L1425 0ZM739 1192 733 1170Q723 1134 709.0 1088.0Q695 1042 537 582H942L803 987L760 1123Z" /> </g> </g> <path id="marker-3a" fill="none" stroke="#e3a83b" stroke-width="3.4" stroke-linejoin="round" d="M1140,975 L1205,984.5 L1140,994 Z" /> </g>`,
  `<g transform="translate(-17.5,0)"> <g fill="#e3a83b"> <g id="top-4" transform="${edgeMark(1741, 169)}"> <path transform="translate(1724.07,186.00) scale(0.03008,-0.02342)" d="M940 287V0H672V287H31V498L626 1409H940V496H1128V287ZM672 957Q672 1011 675.5 1074.0Q679 1137 681 1155Q655 1099 587 993L260 496H672Z" /> </g> <g id="bottom-4" transform="${edgeMark(1741, 983.5, true)}"> <path transform="translate(1720.93,1002.00) scale(0.03464,-0.02626)" d="M940 287V0H672V287H31V498L626 1409H940V496H1128V287ZM672 957Q672 1011 675.5 1074.0Q679 1137 681 1155Q655 1099 587 993L260 496H672Z" /> </g> </g> </g>`
];

const percent = (value, total) => (value / total * 100).toFixed(6) + '%';

export function filmstripPosterStyle() {
  return [
    '--film-window-left: ' + percent(FILMSTRIP_WINDOW.x, FILMSTRIP_TILE_WIDTH),
    '--film-window-top: ' + percent(FILMSTRIP_WINDOW.y, FILMSTRIP_TILE_HEIGHT),
    '--film-window-width: ' + percent(FILMSTRIP_WINDOW.width, FILMSTRIP_TILE_WIDTH),
    '--film-window-height: ' + percent(FILMSTRIP_WINDOW.height, FILMSTRIP_TILE_HEIGHT),
    '--film-poster-bleed: ' + FILMSTRIP_POSTER_BLEED + 'px'
  ].join('; ') + ';';
}

function roundedSubpath(x, y, width, height, rx, ry) {
  return 'M' + (x + rx) + ' ' + y
    + 'H' + (x + width - rx)
    + 'Q' + (x + width) + ' ' + y + ' ' + (x + width) + ' ' + (y + ry)
    + 'V' + (y + height - ry)
    + 'Q' + (x + width) + ' ' + (y + height) + ' ' + (x + width - rx) + ' ' + (y + height)
    + 'H' + (x + rx)
    + 'Q' + x + ' ' + (y + height) + ' ' + x + ' ' + (y + height - ry)
    + 'V' + (y + ry)
    + 'Q' + x + ' ' + y + ' ' + (x + rx) + ' ' + y
    + 'Z';
}

export function filmstripFilmPath(frameCount) {
  const width = FILMSTRIP_TILE_WIDTH * frameCount;
  const parts = ['M0 0H' + width + 'V' + FILMSTRIP_TILE_HEIGHT + 'H0Z'];
  for (let frame = 0; frame < frameCount; frame++) {
    const offset = frame * FILMSTRIP_TILE_WIDTH;
    const window = FILMSTRIP_WINDOW;
    parts.push(roundedSubpath(offset + window.x, window.y, window.width, window.height, window.radius, window.radius));
    for (const hole of FILMSTRIP_PERFORATIONS) {
      parts.push(roundedSubpath(offset + hole.x, hole.y, hole.width, hole.height, 12.5 * holeScale, 13 * holeScale));
    }
  }
  return parts.join('');
}

export function filmstripArtworkMarkup(frameCount) {
  const width = FILMSTRIP_TILE_WIDTH * frameCount;
  const ornaments = Array.from({ length: frameCount }, (_, index) => {
    const variant = index % ORNAMENTS.length;
    return '<use href="#filmstrip-ornament-' + variant + '" x="' + (index * FILMSTRIP_TILE_WIDTH - variant * FILMSTRIP_TILE_WIDTH) + '" y="-147"></use>';
  }).join('');
  const defs = ORNAMENTS.map((ornament, index) =>
    '<g id="filmstrip-ornament-' + index + '">' + ornament + '</g>'
  ).join('');
  return '<svg class="globe-filmstrip__artboard" viewBox="0 0 ' + width + ' ' + FILMSTRIP_TILE_HEIGHT + '" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
    '<defs>' + defs + '</defs>' +
    '<path class="globe-filmstrip__film" fill="#2a211e" fill-rule="evenodd" d="' + filmstripFilmPath(frameCount) + '"></path>' +
    '<g class="globe-filmstrip__ornaments" aria-hidden="true">' + ornaments + '</g>' +
  '</svg>';
}
