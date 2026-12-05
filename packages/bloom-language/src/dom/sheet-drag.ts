// The body keeps its native scrolling. A downward gesture at its top moves the sheet.
export function installSheetDrag(
  panel: HTMLElement,
  grip: HTMLElement,
  disabled: () => boolean,
  dismiss: () => void,
) {
  const win = panel.ownerDocument.defaultView!;
  const events = new win.AbortController();
  const signal = events.signal;
  let gesture:
    | { x: number; y: number; lastY: number; lastTime: number; velocity: number; claimed: boolean }
    | undefined;
  let offset = 0;
  let suppressClick = false;

  function begin(target: EventTarget | null, x: number, y: number, time: number) {
    gesture = undefined;
    suppressClick = false;
    if (disabled() || !(target instanceof win.Element)) return;
    if (target.closest('input, textarea, select, [contenteditable="true"], [role="slider"]'))
      return;
    for (let el: Element | null = target; el && el !== panel; el = el.parentElement) {
      if (el.scrollTop > 1 && !grip.contains(target)) return;
    }
    gesture = { x, y, lastY: y, lastTime: time, velocity: 0, claimed: false };
  }

  function move(x: number, y: number, time: number) {
    if (!gesture) return false;
    const dy = y - gesture.y;
    if (!gesture.claimed) {
      if (Math.max(Math.abs(x - gesture.x), Math.abs(dy)) < 6) return false;
      if (dy <= Math.abs(x - gesture.x)) {
        gesture = undefined;
        return false;
      }
      gesture.claimed = true;
      panel.dataset.dragging = '';
    }
    const dt = time - gesture.lastTime;
    if (dt > 0) gesture.velocity = ((y - gesture.lastY) * 1000) / dt;
    gesture.lastY = y;
    gesture.lastTime = time;
    offset = Math.max(0, dy);
    panel.style.translate = `0 ${offset}px`;
    return true;
  }

  function end(cancelled: boolean, time: number) {
    const pan = gesture;
    gesture = undefined;
    if (!pan?.claimed) return;
    const velocity = time - pan.lastTime < 100 ? pan.velocity : 0;
    const close =
      !cancelled &&
      (velocity > 900 || (velocity > -300 && offset > Math.min(140, panel.offsetHeight * 0.25)));
    suppressClick = true;
    delete panel.dataset.dragging;
    panel.style.removeProperty('translate');
    offset = 0;
    if (close && !disabled()) dismiss();
  }

  panel.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'touch' && e.button === 0 && e.isPrimary)
        begin(e.target, e.clientX, e.clientY, e.timeStamp);
    },
    { signal },
  );
  win.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'touch' && e.isPrimary && move(e.clientX, e.clientY, e.timeStamp)) {
        if (!panel.hasPointerCapture(e.pointerId)) panel.setPointerCapture(e.pointerId);
        e.preventDefault();
      }
    },
    { signal },
  );
  win.addEventListener(
    'pointerup',
    (e) => {
      if (e.pointerType !== 'touch' && e.isPrimary) end(false, e.timeStamp);
    },
    { signal },
  );
  win.addEventListener(
    'pointercancel',
    (e) => {
      if (e.pointerType !== 'touch') end(true, e.timeStamp);
    },
    { signal },
  );
  panel.addEventListener(
    'touchstart',
    (e) => {
      const touch = e.touches[0];
      if (e.touches.length === 1 && touch)
        begin(e.target, touch.clientX, touch.clientY, e.timeStamp);
      else end(true, e.timeStamp);
    },
    { signal, passive: true },
  );
  panel.addEventListener(
    'touchmove',
    (e) => {
      const touch = e.touches[0];
      if (touch && e.cancelable && move(touch.clientX, touch.clientY, e.timeStamp))
        e.preventDefault();
    },
    { signal, passive: false },
  );
  panel.addEventListener('touchend', (e) => end(false, e.timeStamp), { signal });
  panel.addEventListener('touchcancel', (e) => end(true, e.timeStamp), { signal });
  panel.addEventListener(
    'click',
    (e) => {
      if (!suppressClick || e.detail === 0) return;
      suppressClick = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true, signal },
  );
  return () => events.abort();
}
