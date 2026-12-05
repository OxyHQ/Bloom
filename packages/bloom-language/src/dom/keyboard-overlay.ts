import { bind, doc, el, insert, type Child } from './core';
import { followPortalPalette, mountSurface } from './overlay';
import { context, onCleanup, type Value } from './reactive';

/** A transient accessory above the active editor. Keep its input connection alive on touch. */
export function KeyboardOverlay(
  presented: readonly [Value<boolean>, (open: boolean) => void],
  ...children: Child[]
) {
  const anchor = el('template');
  const layer = el('div', 'bl-keyboard-overlay');
  const palette = context()?.palette;
  if (palette)
    bind(palette, (name) => {
      layer.dataset.bloomDomPalette = name;
    });
  const controls = el('div', 'bl-keyboard-controls');
  controls.setAttribute('role', 'group');
  insert(controls, children);
  layer.append(controls);
  const close = () => presented[1](false);
  const viewport = window.visualViewport;
  let origin: HTMLElement | null = null;
  let open = false;
  let releasePalette: (() => void) | undefined;
  const frame = () => {
    const covered = viewport
      ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      : 0;
    layer.style.setProperty('--bl-keyboard-inset', covered + 'px');
  };
  function key(event: KeyboardEvent) {
    if (event.isComposing || !open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    const slider = controls.querySelector<HTMLInputElement>('input[type="range"]');
    if (event.key === 'Tab' && slider) {
      event.preventDefault();
      slider.focus({ preventScroll: true });
    }
  }
  // A pointer on the accessory must not blur the editor or collapse a real mobile keyboard.
  layer.addEventListener('mousedown', (event) => event.preventDefault());
  layer.addEventListener('click', (event) => {
    if (event.target === layer) close();
  });
  function release() {
    releasePalette?.();
    releasePalette = undefined;
    doc().removeEventListener('keydown', key, true);
    viewport?.removeEventListener('resize', frame);
    viewport?.removeEventListener('scroll', frame);
    layer.remove();
    if (origin?.isConnected && doc().activeElement !== origin)
      origin.focus({ preventScroll: true });
    origin = null;
    open = false;
  }
  bind(presented[0], (value) => {
    if (open === value) return;
    if (!value) {
      release();
      return;
    }
    origin =
      doc().activeElement instanceof HTMLElement ? (doc().activeElement as HTMLElement) : null;
    open = true;
    frame();
    mountSurface(layer);
    if (!palette) {
      const inherit = () => {
        if (open && !releasePalette) releasePalette = followPortalPalette(anchor, layer);
      };
      if (anchor.isConnected) inherit();
      else queueMicrotask(inherit);
    }
    doc().addEventListener('keydown', key, true);
    viewport?.addEventListener('resize', frame);
    viewport?.addEventListener('scroll', frame);
  });
  onCleanup(() => {
    if (open) release();
  });
  return anchor;
}
