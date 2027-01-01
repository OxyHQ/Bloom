type Point = Readonly<{ x: number; y: number }>;
type Cursor = { point: Point | null; readers: number; dispose: () => void };

const cursors = new WeakMap<HTMLElement, Cursor>();

/** A group inside a card shares the card's pointer; a standalone character owns its own hit area. */
export function observeVectorPointer(avatar: HTMLElement) {
  const host =
    avatar.closest<HTMLElement>(
      '[data-bloom-avatar-pointer-region],button,a[href],[role="button"],[role="link"]',
    ) ??
    avatar.closest<HTMLElement>('[data-bloom-avatar-pointer-group]') ??
    avatar;
  let cursor = cursors.get(host);
  if (!cursor) {
    const shared: Cursor = { point: null, readers: 0, dispose: () => {} };
    const move = (event: PointerEvent) => {
      shared.point = event.pointerType === 'mouse' ? { x: event.clientX, y: event.clientY } : null;
    };
    const clear = () => {
      shared.point = null;
    };
    const win = host.ownerDocument.defaultView;
    host.addEventListener('pointerenter', move, { passive: true });
    host.addEventListener('pointermove', move, { capture: true, passive: true });
    host.addEventListener('pointerleave', clear);
    host.addEventListener('pointercancel', clear);
    win?.addEventListener('blur', clear);
    shared.dispose = () => {
      host.removeEventListener('pointerenter', move);
      host.removeEventListener('pointermove', move, true);
      host.removeEventListener('pointerleave', clear);
      host.removeEventListener('pointercancel', clear);
      win?.removeEventListener('blur', clear);
      cursors.delete(host);
    };
    cursors.set(host, shared);
    cursor = shared;
  }
  const shared = cursor;
  shared.readers++;
  return {
    get point() {
      return shared.point;
    },
    release() {
      if (--shared.readers === 0) shared.dispose();
    },
  };
}

/** The farther the cursor, the closer the face gets to its maximum turn in that direction. */
export function vectorPointerGaze(point: Point, box: DOMRect, maxYaw: number) {
  const dx = point.x - (box.left + box.width / 2);
  const dy = point.y - (box.top + box.height / 2);
  const distance = Math.hypot(dx, dy, Math.max(box.width, box.height, 48));
  return { yaw: (dx / distance) * maxYaw, pitch: (dy / distance) * 0.45 };
}
