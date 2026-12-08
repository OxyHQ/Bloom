// Bloom's spinner on the DOM, the one every node draws (`Loading`, `SpinnerIcon`, a busy `Button`, a
// loading toast): a solid shape that turns into the next shape of its loop while the whole of it
// slowly turns. The outline is a fixed number of points per frame (`shape-morph/frames.ts`), so each
// animation frame only blends two frames into the path's `d`; nothing re-renders while it spins.
//
// One `requestAnimationFrame` loop serves every spinner on the page. Each spinner keeps its own clock
// from its first frame on the page (a new one starts at the loop's first shape, upright), and a spinner
// that left the page, or whose view was disposed, leaves the loop.

import { STEPS_PER_SEGMENT, VIEWBOX } from './shape-morph/constants';
import { FRAME_COUNT, spinnerPathD } from './shape-morph/frames';
import { doc } from './core';
import { onCleanup } from './reactive';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** One shape turns into the next in 650 ms. */
export const MORPH_MS = 650;
/** The whole of it turns once every 5 s. */
export const ROTATION_MS = 5000;
/** The side a spinner glyph draws at when nothing says (`SpinnerIcon`). */
export const SPINNER_ICON_SIZE = 26;

interface Spin {
  readonly svg: SVGSVGElement;
  readonly path: SVGPathElement;
  rotation: number;
  phase: number;
  connected: boolean;
  /** Its clock starts at its own first frame (a step of 0): its timestamp can precede an earlier `performance.now()`. */
  last: number | undefined;
}

const spins = new Set<Spin>();
let handle = 0;

function frame(now: number): void {
  handle = 0;
  for (const s of spins) {
    if (!s.svg.isConnected) {
      // Built and not yet placed, it waits; placed and then taken away, it is done.
      if (s.connected) spins.delete(s);
      continue;
    }
    s.connected = true;
    // A negative step would index before frame 0.
    const dt = s.last === undefined ? 0 : Math.max(0, now - s.last);
    s.last = now;
    s.rotation = (s.rotation + (dt * 360) / ROTATION_MS) % 360;
    s.phase = (s.phase + (dt * STEPS_PER_SEGMENT) / MORPH_MS) % FRAME_COUNT;
    s.path.setAttribute('d', spinnerPathD(s.phase));
    s.svg.style.transform = `rotate(${s.rotation}deg)`;
  }
  if (spins.size > 0) handle = globalThis.requestAnimationFrame(frame);
}

/** How many spinners the loop is drawing (for a test and for the page's own diagnostics). */
export function animatingSpinners(): number {
  return spins.size;
}

/**
 * The spinner's glyph: `size` px square, filled with `color` (the text's colour by default). The
 * shapes spin, so its outline may pass the box's corners: the `<svg>` lets it (`overflow: visible`)
 * instead of growing past its box. Its first shape is in the markup, so the first paint shows it.
 */
export function spinnerGlyph(size: number, color = 'currentColor'): SVGSVGElement {
  const d = doc();
  const svg = d.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'bl-spinner');
  svg.setAttribute('viewBox', `0 0 ${VIEWBOX} ${VIEWBOX}`);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = d.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', spinnerPathD(0));
  path.setAttribute('fill', color);
  svg.appendChild(path);
  const spin: Spin = { svg, path, rotation: 0, phase: 0, connected: false, last: undefined };
  spins.add(spin);
  onCleanup(() => spins.delete(spin));
  if (!handle && typeof globalThis.requestAnimationFrame === 'function')
    handle = globalThis.requestAnimationFrame(frame);
  return svg;
}

/** Resizes a glyph `spinnerGlyph` drew. */
export function sizeSpinnerGlyph(svg: SVGSVGElement, size: number): void {
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
}
