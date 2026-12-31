// A horizontal ScrollArea keeps native touch, wheel and drag. Its existing size observer tells the buttons when either edge is reachable.
import { nameWithWord } from './bloom-words';
import { el, element, type Node } from './core';
import { $reduceMotion, ownCall } from './environment';
import { GlyphMetaChevronleftpano, GlyphMetaChevronrightpano } from './glyphs';
import { m$iconOnly, m$overlay, m$shape, m$style } from './modifiers';
import { Button, Icon, type BloomElement } from './nodes';
import { onCleanup } from './reactive';

export function m$scrollButtons(node: Node): BloomElement {
  const view = element(node);
  const area = view.$control ?? view;
  const fine = globalThis.matchMedia?.('(pointer: fine)');
  const buttons = el('div', 'bl-scroll-buttons');
  const outer = m$overlay(view, buttons);
  outer.classList.add('bl-steppable');
  const rtl = () => getComputedStyle(area).direction === 'rtl';
  const page = (direction: number) => {
    // Align the next item with the first item's resting inset. A single wide image still pans a page at a time.
    const first = area.firstElementChild;
    const row = area.childElementCount === 1 && first?.classList.contains('bl-h') ? first : area;
    const reverse = rtl();
    const start = (item: Element) => {
      const box = item.getBoundingClientRect();
      return reverse ? -box.right : box.left;
    };
    const origin = row.firstElementChild
      ? start(row.firstElementChild) + Math.abs(area.scrollLeft)
      : 0;
    let step = Infinity;
    for (const item of Array.from(row.children)) {
      const distance = (start(item) - origin) * direction;
      if (distance > 1 && distance < step) step = distance;
      if (direction > 0 && step < Infinity) break;
    }
    const width = area.clientWidth;
    const by = step <= width ? step : width * 0.8;
    area.scrollBy({
      left: direction * (reverse ? -by : by),
      behavior: $reduceMotion()() ? 'instant' : 'smooth',
    });
  };
  const arrow = (next: boolean) => {
    const icon = Icon(next ? GlyphMetaChevronrightpano : GlyphMetaChevronleftpano);
    const button = m$iconOnly(m$shape(m$style(Button(icon), 'glass'), 'circle'));
    nameWithWord(button, next ? 'nextItem' : 'previousItem');
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      if (button.getAttribute('aria-disabled') !== 'true') page(next ? 1 : -1);
    });
    buttons.append(button);
    return button;
  };
  const previous = arrow(false);
  const next = arrow(true);
  buttons.addEventListener('keydown', (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || event.defaultPrevented)
      return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    page((event.key === 'ArrowLeft') === rtl() ? 1 : -1);
  });

  let end = 0;
  // Keep keyboard focus on an arrow that reaches the end, so the opposite arrow key still works.
  const edge = (button: HTMLElement, disabled: boolean) => {
    if (button.getAttribute('aria-disabled') === String(disabled)) return;
    button.setAttribute('aria-disabled', String(disabled));
    button.tabIndex = disabled ? -1 : 0;
  };
  const update = () => {
    const offset = Math.abs(area.scrollLeft);
    edge(previous, offset < 1);
    edge(next, end - offset < 1);
  };
  const sync = () => {
    buttons.hidden = !fine?.matches || end <= 0;
    if (buttons.hidden) area.removeEventListener('scroll', update);
    else {
      area.addEventListener('scroll', update, { passive: true });
      update();
    }
  };
  ownCall(area, 'scrollButtons', [
    (extent: number) => {
      end = extent;
      sync();
    },
  ]);
  sync();
  fine?.addEventListener?.('change', sync);
  onCleanup(() => {
    fine?.removeEventListener?.('change', sync);
    area.removeEventListener('scroll', update);
  });
  return outer;
}
