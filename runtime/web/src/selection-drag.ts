// One recognizer per list. A row contributes a stable key only. In particular,
// a held row can be recycled by a virtual list without cancelling the gesture.
import { bind, element, type Node } from './core';
import type { BloomElement } from './nodes';
import { $v, onCleanup, type Value } from './reactive';

const item = '[data-selection-item]';
const host = '[data-selection-host]';
const holdMs = 440;
const slop = 10;
type Change = (key: string, phase: 'began' | 'changed' | 'ended' | 'cancelled' | 'extend') => void;

export function m$selectionItem(node: Node, key: Value<string>): BloomElement {
  const row = element(node);
  bind(key, (id) => {
    if (id) row.dataset.selectionItem = id;
    else delete row.dataset.selectionItem;
  });
  return row;
}

// A primary hold belongs to the selection gesture. A secondary press and
// keyboard menu command still belong to the item's own context menu.
export const selectionStarts = new WeakSet<PointerEvent>();

function parentScroll(row: HTMLElement): HTMLElement | null {
  const win = row.ownerDocument.defaultView;
  if (!win) return null;
  for (let p = row.parentElement; p; p = p.parentElement) {
    if (
      p.scrollHeight > p.clientHeight &&
      /^(auto|scroll)$/.test(win.getComputedStyle(p).overflowY)
    )
      return p;
  }
  return row.ownerDocument.scrollingElement as HTMLElement | null;
}

export function m$onSelectionDrag(node: Node, action: Value<Change>): BloomElement {
  const root = element(node);
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  if (!win) return root;
  root.dataset.selectionHost = '';
  let cancel: (() => void) | undefined;
  let suppressClick = false;
  const find = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return null;
    const row = target.closest<HTMLElement>(item);
    return row?.closest(host) === root ? row : null;
  };
  const begin = (start: PointerEvent) => {
    if (!start.isPrimary || start.button !== 0 || start.defaultPrevented) return;
    cancel?.();
    suppressClick = false;
    const target = start.target;
    if (!(target instanceof Element)) return;
    const anchor = find(target);
    const id = anchor?.dataset.selectionItem;
    if (
      !anchor ||
      !id ||
      target.closest(
        'input,textarea,select,a[href],[contenteditable=true],[aria-haspopup=menu],[aria-disabled=true]',
      )
    )
      return;
    if (start.shiftKey && start.pointerType === 'mouse') {
      start.preventDefault();
      suppressClick = true;
      $v(action)(id, 'extend');
      return;
    }
    selectionStarts.add(start);
    const controller = new AbortController();
    const listen = { signal: controller.signal, capture: true };
    const pid = start.pointerId;
    let x = start.clientX,
      y = start.clientY;
    let last = id;
    let held = false;
    let dragging = false;
    let lastX = x;
    let frame = 0;
    let previous = 0;
    let scroll: HTMLElement | null = null;
    let top = 0,
      bottom = 0,
      left = 0,
      right = 0;
    const stop = (cancelled: boolean) => {
      if (controller.signal.aborted) return;
      controller.abort();
      clearTimeout(timer);
      if (frame) win.cancelAnimationFrame(frame);
      cancel = undefined;
      if (!held) return;
      if (root.hasPointerCapture?.(pid)) root.releasePointerCapture(pid);
      delete root.dataset.selectingRange;
      if (root.isConnected) $v(action)(last, cancelled ? 'cancelled' : 'ended');
    };
    const abort = () => stop(true);
    // A hold alone needs no scroller or toolbar geometry. Read those bounds
    // once, on the first real drag, after the selection toolbar has appeared.
    const measureRange = () => {
      const row = anchor.isConnected ? anchor : (root.querySelector<HTMLElement>(item) ?? root);
      scroll = parentScroll(row);
      const viewport = scroll && scroll !== doc.scrollingElement ? scroll : root;
      const [bounds, bar, dock] = [
        viewport,
        row.closest('.bl-top-toolbar-screen')?.querySelector(':scope > .bl-top-toolbar'),
        row
          .closest('.bl-bottom-toolbar-screen')
          ?.querySelector(':scope > .bl-screen-bottom-toolbar'),
      ].map((node) => node?.getBoundingClientRect());
      if (!bounds) return;
      top = Math.max(0, bounds.top, bar?.bottom ?? 0) + 1;
      bottom = Math.min(win.innerHeight, bounds.bottom, dock?.top ?? Infinity) - 1;
      left = bounds.left + 1;
      right = bounds.right - 1;
    };
    const hit = () => {
      // Read the visible item at the pointer, never a list of item bounds.
      const px = Math.max(left, Math.min(x, right));
      const py = Math.max(top, Math.min(y, bottom));
      let row = find(doc.elementFromPoint(px, py));
      // A centred reading column is narrower than its scroll viewport.
      // Continue vertically in the last column if the pointer drifts outside.
      if (row) lastX = px;
      else if (px !== lastX) row = find(doc.elementFromPoint(lastX, py));
      const key = row?.dataset.selectionItem;
      if (key && key !== last) {
        last = key;
        $v(action)(last, 'changed');
      }
    };
    const speed = () => {
      if (!scroll) return 0;
      const zone = Math.min(56, (bottom - top) / 5);
      if (zone <= 0) return 0;
      const edge =
        Math.min(1, Math.max(0, 1 - (bottom - y) / zone)) -
        Math.min(1, Math.max(0, 1 - (y - top) / zone));
      return 840 * edge * Math.abs(edge);
    };
    const tick = (now: number) => {
      frame = 0;
      const v = speed();
      if (!held || !scroll || !v) return;
      const before = scroll.scrollTop;
      const dy = (v * Math.min(32, previous ? now - previous : 16)) / 1000;
      previous = now;
      scroll.scrollTop = before + Math.sign(dy) * Math.max(1, Math.abs(dy));
      if (scroll.scrollTop !== before) {
        hit();
        frame = win.requestAnimationFrame(tick);
      }
    };
    const timer = win.setTimeout(() => {
      if (!anchor.isConnected || anchor.dataset.selectionItem !== id || !root.isConnected) {
        abort();
        return;
      }
      const box = anchor.getBoundingClientRect();
      if (box.height && (y < box.top || y >= box.bottom)) {
        // Momentum or a wheel moved the row away before the hold resolved.
        suppressClick = true;
        abort();
        return;
      }
      held = true;
      suppressClick = true;
      if (root.setPointerCapture && root.hasPointerCapture && !root.hasPointerCapture(pid)) {
        try {
          root.setPointerCapture(pid);
        } catch {
          /* A detached target can no longer be captured. */
        }
      }
      root.dataset.selectingRange = '';
      win.getSelection()?.removeAllRanges();
      $v(action)(id, 'began');
    }, holdMs);
    cancel = abort;
    doc.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerId !== pid) return;
        x = event.clientX;
        y = event.clientY;
        if (held && event.cancelable) event.preventDefault();
        if (!dragging) {
          // A resting finger close to a toolbar must not start auto-scroll.
          if (Math.hypot(x - start.clientX, y - start.clientY) <= slop) return;
          if (!held) {
            // A mouse can drag and release over the same row. Its synthetic
            // click would otherwise open the item or toggle the selection.
            suppressClick = true;
            abort();
            return;
          }
          dragging = true;
          measureRange();
        }
        hit();
        if (!frame && speed()) {
          previous = 0;
          frame = win.requestAnimationFrame(tick);
        }
      },
      listen,
    );
    doc.addEventListener(
      'pointerup',
      (event) => {
        if (event.pointerId === pid) stop(false);
      },
      listen,
    );
    doc.addEventListener(
      'pointercancel',
      (event) => {
        if (event.pointerId === pid) abort();
      },
      listen,
    );
    doc.addEventListener(
      'pointerdown',
      (event) => {
        if (event.pointerId !== pid) abort();
      },
      listen,
    );
    // Escape cancels this range before a document shortcut can clear the
    // selection which preceded it. A second Escape reaches the toolbar.
    win.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape' && held) {
          event.preventDefault();
          event.stopPropagation();
          abort();
        }
      },
      listen,
    );
    // A row transferring focus to the selection bar is not a window blur.
    win.addEventListener('blur', abort, { signal: controller.signal });
    // Pointer capture moves pointer events to the list, but Touch Events
    // still follow the original node, even if selection replaced that node.
    // Keep native scrolling until the hold wins, then guard this touch only.
    target.addEventListener(
      'touchmove',
      (event) => {
        if (held && event.cancelable) event.preventDefault();
      },
      { ...listen, passive: false },
    );
  };
  root.addEventListener('pointerdown', begin, true);
  root.addEventListener(
    'contextmenu',
    (event) => {
      if (
        find(event.target) &&
        ((event as PointerEvent).pointerType === 'touch' ||
          root.hasAttribute('data-selecting-range'))
      )
        event.preventDefault();
    },
    true,
  );
  root.addEventListener(
    'click',
    (event) => {
      if (suppressClick && event.detail !== 0) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
  onCleanup(() => cancel?.());
  return root;
}
