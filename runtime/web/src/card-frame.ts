// The frame of a pinned panel (Card.pinned's and Gemies' pane): ONE mechanism for every shell. A panel in the document flows with the page and its
// frame stays put behind its content: the frame is the panel's `::before` (nodes.css: a sticky layer as high as the window, in the panel's body, `--bl-panel-body`),
// and over the content goes the veil, this first child: the same rounded rectangle as a hole in a veil of the page's colour, so what scrolls past the
// frame never shows in the gap or at the rounded corners. The panel's own box clips the veil (`overflow: clip`), so a row of panels does not veil
// one another. Nothing is measured and nothing listens to the scroll: sticky does it.

import { el } from './core';

/** Pins (or unpins) the frame of `panel`: the class that draws the frame, and the veil over its content. */
export function pinFrame(panel: HTMLElement, on: boolean): void {
  panel.classList.toggle('bl-card-pinned', on);
  panel.querySelectorAll(':scope > .bl-card-veil').forEach((veil) => veil.remove());
  if (!on) return;
  const veil = el('span', 'bl-card-veil');
  veil.setAttribute('aria-hidden', 'true');
  panel.prepend(veil);
}
