// The arc is a circular segment, 320 units wide with a rise of 30.
const radius = (160 ** 2 + 30 ** 2) / 60;
const halfAngle = Math.asin(160 / radius);
const rotation = fraction => 'rotate(' + ((2 * fraction - 1) * halfAngle * 180 / Math.PI) + ' 180 ' + (40 + radius) + ')';
const clamp = value => Math.min(1, Math.max(0, value));
const divisions = 90;
// Include the needle's full travel and its enlarged handle at both ends.
const arcWidth = 352;

export function mountHistoryScrubber(root, history, { stop, seek, settle }) {
  const last = history.length - 1;
  const marks = Array.from({ length: divisions + 1 }, (_, i) =>
    '<line x1="180" y1="40" x2="180" transform="' + rotation(i / divisions) + '"/>'
  ).join('');
  root.innerHTML = '<div class="history-arc" role="slider" aria-label="观影进度" aria-valuemin="1" aria-valuemax="' + history.length + '" tabindex="0">' +
    '<svg aria-hidden="true" viewBox="4 0 ' + arcWidth + ' 76" fill="none" stroke-linecap="round">' +
    '<g class="history-ticks">' + marks + '</g>' +
    '<g class="history-needle"><path d="M180 40V8"/><circle cx="180" cy="8" r="2.7"/></g></svg></div>' +
    '<div class="history-position" aria-hidden="true"><strong></strong> / ' + history.length + '</div>';
  const arc = root.querySelector('.history-arc');
  const ticks = root.querySelectorAll('line');
  const needle = root.querySelector('.history-needle');
  const count = root.querySelector('strong');
  let fraction = 1, previous = -1, drag = null;

  function update(position) {
    fraction = last ? clamp(position / last) : 1;
    const peak = fraction * divisions;
    needle.setAttribute('transform', rotation(fraction));
    for (let i = 0; i <= divisions; i++) {
      const distance = Math.abs(i - peak);
      if (previous >= 0 && distance > 18 && Math.abs(i - previous) > 18) continue;
      const weight = Math.exp(-0.5 * (distance / 5.2) ** 2);
      const height = (i % 5 === 0 ? 10 : 6) + 14 * weight;
      ticks[i].setAttribute('y2', 40 - height);
      ticks[i].setAttribute('opacity', (i % 5 === 0 ? .66 : .49) + .34 * weight);
    }
    previous = peak;
    const index = Math.round(position);
    if (count.textContent === String(index + 1)) return;
    count.textContent = index + 1;
    arc.setAttribute('aria-valuenow', index + 1);
    arc.setAttribute('aria-valuetext', '第 ' + (index + 1) + ' 部，共 ' + history.length + ' 部，' + history[index].title);
  }
  if (!last) {
    arc.setAttribute('aria-disabled', 'true');
    arc.tabIndex = -1;
    return update;
  }

  // Invert the arc's x coordinate. Vertical finger drift must not change the selection.
  const at = x => (Math.asin(Math.max(-160, Math.min(160, x)) / radius) / halfAngle + 1) / 2;
  const localX = event => ((event.clientX - drag.rect.left) / drag.rect.width - .5) * arcWidth;
  // Keep the grab point stable at first, then let a longer sweep reach either end.
  const dragX = x => x - drag.offset * Math.max(0, 1 - Math.abs(x - drag.origin) / 48);
  arc.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || drag) return;
    stop();
    arc.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, rect: arc.getBoundingClientRect(), start: event.clientX, moved: false, samples: [] };
    const x = localX(event);
    drag.origin = x;
    const base = radius * Math.sin((2 * fraction - 1) * halfAngle);
    drag.offset = Math.abs(x - base) <= 13 ? x - base : 0;
    drag.samples.push({ x, time: event.timeStamp });
    arc.classList.add('is-held');
  });
  arc.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    if (!drag.moved && Math.abs(event.clientX - drag.start) < 3) return;
    drag.moved = true;
    const x = localX(event);
    const samples = drag.samples;
    samples.push({ x, time: event.timeStamp });
    while (samples.length > 1 && event.timeStamp - samples[0].time > 90) samples.shift();
    seek(at(dragX(x)) * last);
  });
  function release(event) {
    if (event.pointerId !== drag?.id) return;
    const { moved, samples } = drag;
    const x = localX(event);
    const end = moved ? dragX(x) : x;
    drag = null;
    arc.classList.remove('is-held');
    if (event.type !== 'pointerup') { settle(fraction * last); return; }
    const elapsed = event.timeStamp - samples[0].time;
    const velocity = moved && elapsed > 0 && elapsed < 140 ? (x - samples[0].x) / elapsed : 0;
    const coast = Math.abs(velocity) > .42 && !matchMedia('(prefers-reduced-motion: reduce)').matches
      ? Math.sign(velocity) * Math.min(85, (Math.abs(velocity) - .42) * 85) : 0;
    settle(at(end + coast) * last);
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) arc.addEventListener(type, release);
  return update;
}
