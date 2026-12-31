import { icon } from './dom.js?v=20261231-157';

export function openStillViewer(parent, items, initialIndex, trigger) {
  const dialog = document.createElement('dialog');
  dialog.className = 'stills-viewer';
  dialog.setAttribute('aria-label', '查看影片画面');
  dialog.innerHTML = '<header><button type="button" data-viewer-close aria-label="关闭图片">' + icon('close') + '</button><span data-still-counter aria-live="polite"></span></header>' +
    '<div class="stills-stage"><img draggable="false" alt="影片截图"><p class="stills-viewer-error" hidden>图片无法读取，请关闭后替换这张截图</p></div>' +
    '<footer><button type="button" data-viewer-prev aria-label="上一张">‹</button><button type="button" data-viewer-zoom>放大</button><button type="button" data-viewer-next aria-label="下一张">›</button></footer>';
  parent.append(dialog);
  const image = dialog.querySelector('img');
  const stage = dialog.querySelector('.stills-stage');
  let index = initialIndex;
  let scale = 1, x = 0, y = 0;
  const pointers = new Map();
  let gesture = null;
  let pinchActive = false;
  let lastTap = 0;
  let ignoreDoubleClickUntil = 0;
  let dragged = false;
  let renderedWidth = 0, renderedHeight = 0;
  function transform() {
    const box = stage.getBoundingClientRect();
    const maxX = Math.max(0, (renderedWidth * scale - box.width) / 2);
    const maxY = Math.max(0, (renderedHeight * scale - box.height) / 2);
    x = Math.max(-maxX, Math.min(maxX, x)); y = Math.max(-maxY, Math.min(maxY, y));
    image.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
    dialog.querySelector('[data-viewer-zoom]').textContent = scale > 1 ? '适应屏幕' : '放大';
  }
  function measure() {
    if (!image.naturalWidth) return;
    const box = stage.getBoundingClientRect();
    const fit = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
    renderedWidth = image.naturalWidth * fit; renderedHeight = image.naturalHeight * fit;
    image.style.width = renderedWidth + 'px'; image.style.height = renderedHeight + 'px';
    transform();
  }
  function show(next) {
    index = Math.max(0, Math.min(items.length - 1, next));
    scale = 1; x = y = 0; transform();
    image.src = items[index].dataUrl;
    image.alt = '影片截图，第 ' + (index + 1) + ' 张，共 ' + items.length + ' 张';
    image.hidden = false; dialog.querySelector('.stills-viewer-error').hidden = true;
    dialog.querySelector('[data-still-counter]').textContent = (index + 1) + ' / ' + items.length;
    dialog.querySelector('[data-viewer-prev]').disabled = index === 0;
    dialog.querySelector('[data-viewer-next]').disabled = index === items.length - 1;
  }
  image.onload = measure;
  image.onerror = () => { image.hidden = true; dialog.querySelector('.stills-viewer-error').hidden = false; };
  dialog.querySelector('[data-viewer-close]').onclick = () => dialog.close();
  dialog.querySelector('[data-viewer-prev]').onclick = () => show(index - 1);
  dialog.querySelector('[data-viewer-next]').onclick = () => show(index + 1);
  const zoom = () => { scale = scale > 1 ? 1 : 2.5; x = y = 0; transform(); };
  dialog.querySelector('[data-viewer-zoom]').onclick = zoom;
  stage.ondblclick = event => { event.preventDefault(); if (performance.now() > ignoreDoubleClickUntil) zoom(); };
  stage.addEventListener('pointerdown', event => {
    if (event.button > 0) return;
    stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    dragged = false;
    if (pointers.size === 2) {
      const [a,b] = [...pointers.values()];
      gesture = { distance: Math.hypot(a.x-b.x,a.y-b.y), scale, x, y, midX: (a.x+b.x)/2, midY: (a.y+b.y)/2 };
      pinchActive = true;
    } else gesture = { x, y, startX: event.clientX, startY: event.clientY };
  });
  stage.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId) || !gesture) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2 && gesture.distance) {
      const [a,b] = [...pointers.values()];
      scale = Math.max(1, Math.min(5, gesture.scale * Math.hypot(a.x-b.x,a.y-b.y) / gesture.distance));
      x = gesture.x + (a.x+b.x)/2 - gesture.midX; y = gesture.y + (a.y+b.y)/2 - gesture.midY;
      dragged = true;
    } else if (!pinchActive && scale > 1) {
      x = gesture.x + event.clientX - gesture.startX; y = gesture.y + event.clientY - gesture.startY;
      dragged ||= Math.hypot(event.clientX-gesture.startX,event.clientY-gesture.startY)>8;
    } else if (!pinchActive) dragged ||= Math.hypot(event.clientX-gesture.startX,event.clientY-gesture.startY)>8;
    transform();
  });
  function end(event) {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    if (!pointers.size) {
      if (!pinchActive && gesture && event.type === 'pointerup') {
        const dx = event.clientX - gesture.startX, dy = event.clientY - gesture.startY;
        if (scale === 1 && Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy)*1.3) show(index + (dx<0?1:-1));
        else if (!dragged && event.pointerType === 'touch') {
          const now = performance.now();
          if (now-lastTap<300) { zoom(); lastTap=0; ignoreDoubleClickUntil=now+600; } else { lastTap=now; dialog.classList.toggle('stills-viewer--quiet'); }
        }
      }
      gesture = null; pinchActive = false;
    }
  }
  stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  stage.addEventListener('wheel', event => { event.preventDefault(); scale=Math.max(1,Math.min(5,scale*Math.exp(-event.deltaY*.002)));transform(); }, {passive:false});
  stage.addEventListener('click', event => { if (event.detail===1 && event.pointerType!=='touch' && !dragged) dialog.classList.toggle('stills-viewer--quiet'); });
  dialog.addEventListener('keydown', event => {
    dialog.classList.remove('stills-viewer--quiet');
    if (event.key==='ArrowLeft') {event.preventDefault();show(index-1);}
    if (event.key==='ArrowRight') {event.preventDefault();show(index+1);}
  });
  const resize = new ResizeObserver(measure);resize.observe(stage);
  dialog.addEventListener('close', () => { resize.disconnect(); dialog.remove(); trigger?.focus({preventScroll:true}); },{once:true});
  dialog.showModal();show(index);
  return dialog;
}
