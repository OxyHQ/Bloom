// An anchored surface on the DOM (ADR 0004): Bloom's web `FloatingPanel`
// (`floating/FloatingPanel.tsx`) without React, the panel a select's list (`listbox.ts`) and a menu
// (`menu.ts`) open in.
//
// - **The panel** is the floating material in the menu palette's fill (`menu-palette.ts`), a 16px
//   corner, 6px of padding, at least its anchor's width and never under the family's floor, 4px
//   under its anchor (`DEFAULT_SIDE_OFFSET`). It flips above when it does not fit below and is
//   clamped 8px inside the viewport (`overlay/dropdown-placement`).
// - **Stacking.** Inside an open modal the panel is part of the modal's layer (outside it, the page
//   under a modal is inert), above the modal's own parts. Outside one it is a surface of its own: a
//   rank in Bloom's overlay registry, in Bloom's portal root in a React app, so it paints above
//   every surface open now.
// - **Dismissal**: the panel is a modal surface (`FloatingPanel`'s default): a transparent layer
//   over the page catches the press outside it, which closes the panel and goes no further (the
//   press that closes a menu activates nothing behind it, its trigger included). Escape closes this
//   panel alone (a menu inside a dialog keeps the dialog), never during an IME composition; Tab
//   closes it and hands focus back to its trigger. Focus inside the panel goes back to the trigger
//   when it closes.
// - **Motion**: 150ms `ease-out` between the resting panel and `opacity 0, scale .95, blur 2px`,
//   from the side it opens on; closing, it takes no presses.

import { doc, el } from './core';
import { acquireRank, containingLayer, mountSurface, rankZ, releaseRank } from './overlay';

/** What opening a panel needs. */
export interface FloatingOptions {
  /** What the panel is placed against. */
  readonly anchor: HTMLElement;
  /** Where focus goes back to (Tab, a close with focus inside): the trigger's control. */
  readonly trigger: HTMLElement;
  /** The panel, built by its family: `bl-floating` and its own class. */
  readonly panel: HTMLElement;
  /** The family's width floor (`MENU_WIDTH`). */
  readonly minWidth: number;
  /** Asks the owner to close the panel (it calls `close` on what this returns). */
  readonly dismiss: () => void;
  /** Controlled menus also release their presentation when the surrounding modal goes away. */
  readonly closeWithOwner?: (dismissed: boolean) => void;
}

/** An open panel. */
export interface Floating {
  /** Places it again against its anchor (its content changed size). */
  place(): void;
  /** Closes it (its exit, then removed); focus inside it goes back to the trigger. */
  close(): void;
}

/** `DEFAULT_SIDE_OFFSET`: the gap between the anchor and its panel. */
const OFFSET = 4;
/** `VIEWPORT_GUTTER`: how close to the viewport's edge a surface may sit. */
const GUTTER = 8;
/** `MENU_MOTION_DURATION`. */
const EXIT_MS = 150;

const SVG_NS = 'http://www.w3.org/2000/svg';
/** `RiCheckLine` (`icons/remix`): a select's and a menu's check. */
const CHECK =
  'M9.9997 15.1709L19.1921 5.97852L20.6063 7.39273L9.9997 17.9993L3.63574 11.6354L5.04996 10.2212L9.9997 15.1709Z';

/** Bloom's check at `ROW_ICON_SIZE` (16px), in the ink around it. */
export function checkMark(): SVGSVGElement {
  const s = doc().createElementNS(SVG_NS, 'svg');
  s.setAttribute('width', '16');
  s.setAttribute('height', '16');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = doc().createElementNS(SVG_NS, 'path');
  p.setAttribute('d', CHECK);
  p.setAttribute('fill', 'currentColor');
  s.appendChild(p);
  return s;
}

/** The open panels, innermost last: only it takes Escape and Tab (`escape-stack.ts`). */
const open: HTMLElement[] = [];

/** A panel's exit, pending: a panel opened again before it ends stays. */
const exits = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

/** Opens `o.panel` under `o.anchor`. */
export function openFloating(o: FloatingOptions): Floating {
  const { anchor, panel } = o;
  const exit = exits.get(panel);
  if (exit !== undefined) clearTimeout(exit);
  exits.delete(panel);
  panel.classList.remove('bl-floating-out');
  panel.style.pointerEvents = '';
  const owner = containingLayer(anchor);
  const modal = owner?.root;
  const closeWithOwner = o.closeWithOwner ?? o.dismiss;
  owner?.children.add(closeWithOwner);
  const rank = modal ? undefined : acquireRank();
  const z = String(rank === undefined ? 2 : rankZ(rank));
  const backdrop = el('div', 'bl-floating-backdrop');
  const scope = anchor.closest<HTMLElement>('[data-bloom-dom-palette]');
  let paletteChanges: MutationObserver | undefined;
  backdrop.setAttribute('aria-hidden', 'true');
  backdrop.style.zIndex = z;
  panel.style.zIndex = z;
  backdrop.addEventListener('click', () => o.dismiss());
  if (modal) modal.append(backdrop, panel);
  else {
    const sync = () => {
      const palette = scope?.dataset.bloomDomPalette;
      for (const layer of [backdrop, panel]) {
        if (palette) layer.dataset.bloomDomPalette = palette;
        else delete layer.dataset.bloomDomPalette;
      }
    };
    sync();
    if (scope) {
      paletteChanges = new MutationObserver(sync);
      paletteChanges.observe(scope, {
        attributes: true,
        attributeFilter: ['data-bloom-dom-palette'],
      });
    }
    mountSurface(backdrop);
    mountSurface(panel);
  }

  const place = () => {
    const a = anchor.getBoundingClientRect();
    const vw = doc().documentElement.clientWidth;
    const vh = doc().documentElement.clientHeight;
    panel.style.minWidth = `${Math.max(o.minWidth, a.width)}px`;
    panel.style.maxHeight = `${Math.max(0, vh - GUTTER * 2)}px`;
    const w = panel.offsetWidth;
    const h = panel.offsetHeight;
    const below = a.bottom + OFFSET;
    const above = a.top - OFFSET - h;
    // Below when it fits; above when only that fits; else the side with more room, clamped.
    let top = below;
    let side = 'bottom';
    if (below + h > vh - GUTTER) {
      if (above >= GUTTER || a.top > vh - a.bottom) {
        top = above;
        side = 'top';
      }
    }
    top = Math.min(Math.max(top, GUTTER), Math.max(GUTTER, vh - GUTTER - h));
    const left = Math.min(Math.max(a.left, GUTTER), Math.max(GUTTER, vw - GUTTER - w));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.style.transformOrigin = side === 'bottom' ? 'top left' : 'bottom left';
  };
  place();
  panel.classList.add('bl-floating-in');

  // Escape and Tab close this panel alone, wherever focus is (in the panel, or still on the trigger
  // after a press opened it): on the document, before the window's listeners that would dismiss a
  // dialog under it or move focus inside it, which a prevented key leaves alone. Tab leaves focus
  // on the trigger.
  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || open[open.length - 1] !== panel) return;
    if (event.key === 'Tab') {
      event.preventDefault();
      o.dismiss();
      o.trigger.focus({ preventScroll: true });
      return;
    }
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    o.dismiss();
  };
  open.push(panel);
  doc().addEventListener('keydown', onKey);

  const onLayout = () => place();
  globalThis.addEventListener('resize', onLayout);
  globalThis.addEventListener('scroll', onLayout, true);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    owner?.children.delete(closeWithOwner);
    paletteChanges?.disconnect();
    if (rank !== undefined) releaseRank(rank);
    doc().removeEventListener('keydown', onKey);
    open.splice(open.indexOf(panel), 1);
    backdrop.remove();
    globalThis.removeEventListener('resize', onLayout);
    globalThis.removeEventListener('scroll', onLayout, true);
    if (panel.contains(doc().activeElement)) o.trigger.focus({ preventScroll: true });
    panel.classList.remove('bl-floating-in');
    panel.classList.add('bl-floating-out');
    panel.style.pointerEvents = 'none';
    exits.set(
      panel,
      setTimeout(() => {
        exits.delete(panel);
        panel.remove();
      }, EXIT_MS),
    );
  };
  return { place, close };
}
