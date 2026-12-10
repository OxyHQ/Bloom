// Bloom's glass on the web (ADR 0014, `docs/glass-material.md`): the one API every glass thing is made with, `glass(e, options)`, and what
// moves on it. The look is the stylesheet's (`.bl-glass` in `nodes.css`, its tokens `--glass-*` from the theme, `paint.ts`); this module
// marks a view as glass and gives it what its options ask, and nothing here runs at rest.
//
// - `refraction`: on Chromium the island's body bends what is behind its rim (Kyant's quarter-circle bevel along the rounded rect's normal),
//   an SVG displacement map baked once per island size (`--bl-lens`, added to the body's backdrop filter). Elsewhere, or where the reader
//   asks for less transparency or more contrast, or on a modest device, the frost alone.
// - `interactive`: a press lights the island under the finger (only while pressed) and sweeps a strip of light across it once; a glass island
//   that appears in a toolbar is swept too (`sweepIfGlass`).
// - Cheaper while scrolling: while the page moves every glass frosts with the moving filter (half the blur, no lens) (`data-bl-scrolling`);
//   at rest it is the glass as it always is.
// - Alia's light (`alia-light.ts`) and the sweep share one rule for when they move: on appear and on interaction, then they rest
//   (`wakeOnInteraction`).
//
// Every motion is one Web Animations track on a layer's transform or opacity (the compositor plays it, no script per frame), finite, and gone
// when it ends. Reduced motion: no light, no sweep. Nothing is set up per surface but the lens's one shared ResizeObserver.

/** What a glass is given: a press lights and sweeps it (`interactive`), its rim bends what is behind it (`refraction`). */
export interface GlassOptions {
  readonly interactive?: boolean;
  readonly refraction?: boolean;
}

/**
 * Makes `e` glass (`.bl-glass`), or no glass again with `false`. Every glass of the runtime is made here: a glass button, a group's island,
 * the bottom bar's capsule, `.glass()`, `.blur()`, a menu, a popover, a sheet, a dialog, a search's plate. Whether it is also a step of the
 * paint ladder (`.bl-surface`, what its content is painted on) is the caller's.
 */
export function glass(e: HTMLElement, options: GlassOptions | false = {}): void {
  install();
  if (options === false) {
    e.classList.remove('bl-glass');
    e.removeAttribute('data-glass-interactive');
    sizes?.unobserve(e);
    e.style.removeProperty('--bl-lens');
    return;
  }
  // Glass is the view's material: a flat one it had (a button's) gives way.
  e.classList.remove('bl-material');
  e.classList.add('bl-glass');
  e.toggleAttribute('data-glass-interactive', !!options.interactive);
  if (options.refraction) lens(e);
}

/** How long a light that woke up moves before it rests: one lap of Alia's light. */
export const GLASS_AWAKE_MS = 4400;
/** The sweep: one pass across the island. */
export const SWEEP_MS = 650;
const SWEEP_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
/** The light under the finger fades in and out. */
const PRESS_IN_MS = 120;
const PRESS_OUT_MS = 260;
/** The page is still once no scroll has come for this long. */
const SCROLL_REST_MS = 160;
/** The lens: its bevel (at most the corner) and how far it bends at the rim, in px. Kyant's control: 12 and 24 dp; Bloom's is softer. */
const LENS_HEIGHT = 12;
const LENS_AMOUNT = 10;

/** The glass a press lights: a group's island (never a button inside it), a glass button, the bottom bar's capsule. */
const PRESSABLE = '.bl-glass[data-glass-interactive]';

type Win = Window & typeof globalThis;
const win = (): Win | undefined => (typeof window === 'undefined' ? undefined : window);
const media = (query: string) => win()?.matchMedia?.(query).matches ?? false;
const reducedMotion = () => media('(prefers-reduced-motion: reduce)');

/**
 * Whether the glass keeps its plain look: the reader asks for less transparency or more contrast (the material is then solid), colours are
 * forced, or the device is modest (few cores or little memory: the lens and the moving filter are work it is spared).
 */
export function glassIsLite(): boolean {
  const root = win()?.document.documentElement;
  if (root?.getAttribute('data-bloom-transparency') === 'reduced') return true;
  if (root?.getAttribute('data-bloom-contrast') === 'more') return true;
  if (
    media('(prefers-reduced-transparency: reduce)') ||
    media('(prefers-contrast: more)') ||
    media('(forced-colors: active)')
  )
    return true;
  const nav = win()?.navigator as (Navigator & { deviceMemory?: number }) | undefined;
  if (nav && (nav.hardwareConcurrency ?? 8) <= 4) return true;
  if (nav?.deviceMemory !== undefined && nav.deviceMemory <= 2) return true;
  return false;
}

/** Chromium draws an SVG filter in `backdrop-filter`; Safari and Firefox do not (they keep the frost). */
function lensSupported(): boolean {
  const nav = win()?.navigator as
    | (Navigator & { userAgentData?: { brands?: { brand: string }[] } })
    | undefined;
  return !!nav?.userAgentData?.brands?.some((b) => b.brand === 'Chromium');
}

// ---- once per page -------------------------------------------------------------------------------------------------------------------

let installed = false;
function install(): void {
  const w = win();
  if (installed || !w) return;
  installed = true;
  const doc = w.document;
  const root = doc.documentElement;
  // Cheaper while scrolling: one passive listener for every scroller (a scroll does not bubble; the capture sees it).
  let still: ReturnType<typeof setTimeout> | undefined;
  doc.addEventListener(
    'scroll',
    () => {
      if (still === undefined) {
        if (glassIsLite()) return;
        root.setAttribute('data-bl-scrolling', '');
      } else clearTimeout(still);
      still = setTimeout(() => {
        still = undefined;
        root.removeAttribute('data-bl-scrolling');
      }, SCROLL_REST_MS);
    },
    { capture: true, passive: true },
  );
  // The light under the finger and the sweep: one listener, a press on any glass.
  doc.addEventListener('pointerdown', (event) => press(event), { capture: true, passive: true });
}

// ---- the light under the finger, the sweep --------------------------------------------------------------------------------------------

/** The island's light layer (made on its first press or appearance): between the frost and the rim, clipped to the island. */
function lightLayer(host: HTMLElement): HTMLElement {
  let layer = host.querySelector<HTMLElement>(':scope > .bl-glass-light');
  if (!layer) {
    layer = host.ownerDocument.createElement('span');
    layer.className = 'bl-glass-light';
    layer.setAttribute('aria-hidden', 'true');
    host.prepend(layer);
  }
  return layer;
}
/** A layer goes once nothing plays on it. */
const tidy = (layer: HTMLElement) => {
  if (!layer.firstChild) layer.remove();
};

function press(event: PointerEvent): void {
  const target = event.target as Element | null;
  if (!target?.closest || reducedMotion() || glassIsLite()) return;
  const host = target.closest<HTMLElement>(PRESSABLE);
  if (!host || typeof host.animate !== 'function') return;
  const group = host.parentElement?.closest<HTMLElement>('.bl-button-group');
  const island = group ?? host;
  sweep(island);
  const layer = lightLayer(island);
  const glow = island.ownerDocument.createElement('span');
  glow.className = 'bl-glass-glow';
  layer.append(glow);
  const box = island.getBoundingClientRect();
  const side = Math.min(180, Math.max(36, 0.9 * Math.max(box.width, box.height)));
  glow.style.width = glow.style.height = `${side}px`;
  const at = (e: PointerEvent) => {
    glow.style.transform = `translate(${e.clientX - box.left - side / 2}px, ${e.clientY - box.top - side / 2}px)`;
  };
  at(event);
  glow.animate([{ opacity: 0 }, { opacity: 1 }], { duration: PRESS_IN_MS, fill: 'forwards' });
  const doc = island.ownerDocument;
  const lift = () => {
    doc.removeEventListener('pointermove', at, true);
    doc.removeEventListener('pointerup', lift, true);
    doc.removeEventListener('pointercancel', lift, true);
    glow
      .animate([{ opacity: 1 }, { opacity: 0 }], { duration: PRESS_OUT_MS, fill: 'forwards' })
      .finished.then(
        () => {
          glow.remove();
          tidy(layer);
        },
        () => {},
      );
  };
  // Only while the finger is down: the move listener lives for the press.
  doc.addEventListener('pointermove', at, true);
  doc.addEventListener('pointerup', lift, true);
  doc.addEventListener('pointercancel', lift, true);
}

/** A strip of light crosses `host`'s island once (a press, an appearance); nothing under reduced motion or a lite glass. */
export function sweep(host: Element): void {
  const island = host as HTMLElement;
  if (typeof island.animate !== 'function' || reducedMotion() || glassIsLite()) return;
  if (island.querySelector(':scope > .bl-glass-light > .bl-glass-sweep')) return;
  const layer = lightLayer(island);
  const strip = island.ownerDocument.createElement('span');
  strip.className = 'bl-glass-sweep';
  layer.append(strip);
  strip
    .animate([{ transform: 'translateX(-100%)' }, { transform: 'translateX(320%)' }], {
      duration: SWEEP_MS,
      easing: SWEEP_EASING,
    })
    .finished.then(
      () => {
        strip.remove();
        tidy(layer);
      },
      () => {},
    );
}

// ---- moving on interaction, resting otherwise -----------------------------------------------------------------------------------------

/**
 * The one rule for a light that moves (Alia's light): it wakes when it appears (`wake()`) and when the person comes to it (a pointer over
 * it, a press, the focus), moves for `ms`, then rests. `onWake` and `onRest` are called on those turns; `stop` stops listening.
 */
export function wakeOnInteraction(
  host: HTMLElement,
  onWake: () => void,
  onRest: () => void,
  ms: number = GLASS_AWAKE_MS,
): { wake: () => void; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wake = () => {
    if (timer !== undefined) clearTimeout(timer);
    onWake();
    timer = setTimeout(() => {
      timer = undefined;
      onRest();
    }, ms);
  };
  const events = ['pointerenter', 'pointerdown', 'focusin'] as const;
  for (const name of events) host.addEventListener(name, wake, { passive: true });
  return {
    wake,
    stop: () => {
      if (timer !== undefined) clearTimeout(timer);
      for (const name of events) host.removeEventListener(name, wake);
    },
  };
}

// ---- the edge lens -------------------------------------------------------------------------------------------------------------------

const SVG = 'http://www.w3.org/2000/svg';
const lenses = new Map<string, string>();
let defs: SVGSVGElement | undefined;
let sizes: ResizeObserver | undefined;
const pending = new Set<HTMLElement>();
let settle: ReturnType<typeof setTimeout> | undefined;
/** A size settles once it has not changed for this long: an island that grows (a launcher's phrase) is measured once, at its new size. */
const LENS_SETTLE_MS = 120;
/** Sizes are taken up to a 4 px step, so islands of near sizes share a filter and an island that changes width makes few. */
const LENS_STEP = 4;

/**
 * The displacement map of a rounded rect `w` by `h` with corners `r`: each pixel inside the bevel (within `LENS_HEIGHT` of the rim) samples
 * from further in along the rim's normal, by Kyant's quarter circle `(1 - √(1 - t²)) · amount`; R and G hold the offset around 0.5.
 */
function lensMap(w: number, h: number, r: number): string | undefined {
  const canvas = defs?.ownerDocument.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined;
  canvas.width = w;
  canvas.height = h;
  const img = g.createImageData(w, h);
  const hx = w / 2;
  const hy = h / 2;
  const bevel = Math.min(LENS_HEIGHT, r, hx, hy);
  const amount = Math.min(LENS_AMOUNT, bevel);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hx;
      const py = y + 0.5 - hy;
      const qx = Math.abs(px) - (hx - r);
      const qy = Math.abs(py) - (hy - r);
      let depth: number;
      let nx = 0;
      let ny = 0;
      if (qx > 0 && qy > 0) {
        const len = Math.hypot(qx, qy);
        depth = r - len;
        nx = (qx / (len || 1)) * Math.sign(px);
        ny = (qy / (len || 1)) * Math.sign(py);
      } else if (qx > qy) {
        depth = hx - Math.abs(px);
        nx = Math.sign(px);
      } else {
        depth = hy - Math.abs(py);
        ny = Math.sign(py);
      }
      let ox = 0;
      let oy = 0;
      if (depth >= 0 && depth < bevel) {
        const t = 1 - depth / bevel;
        const d = (1 - Math.sqrt(1 - t * t)) * amount;
        ox = -nx * d;
        oy = -ny * d;
      }
      const i = (y * w + x) * 4;
      img.data[i] = Math.round((0.5 + ox / (2 * LENS_AMOUNT)) * 255);
      img.data[i + 1] = Math.round((0.5 + oy / (2 * LENS_AMOUNT)) * 255);
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

/** The filter of an island of this size, made the first time one is that size. */
function lensFor(w: number, h: number, r: number): string | undefined {
  const key = `${w}x${h}r${r}`;
  const known = lenses.get(key);
  if (known) return known;
  if (!defs) return undefined;
  const map = lensMap(w, h, r);
  if (!map) return undefined;
  const id = `bl-lens-${key}`;
  const filter = defs.ownerDocument.createElementNS(SVG, 'filter');
  filter.id = id;
  for (const [k, v] of Object.entries({
    x: '0',
    y: '0',
    width: String(w),
    height: String(h),
    filterUnits: 'userSpaceOnUse',
    primitiveUnits: 'userSpaceOnUse',
    'color-interpolation-filters': 'sRGB',
  }))
    filter.setAttribute(k, v);
  const image = defs.ownerDocument.createElementNS(SVG, 'feImage');
  image.setAttribute('href', map);
  for (const [k, v] of Object.entries({
    x: '0',
    y: '0',
    width: String(w),
    height: String(h),
    result: 'map',
  }))
    image.setAttribute(k, v);
  image.setAttribute('preserveAspectRatio', 'none');
  const bend = defs.ownerDocument.createElementNS(SVG, 'feDisplacementMap');
  for (const [k, v] of Object.entries({
    in: 'SourceGraphic',
    in2: 'map',
    scale: String(2 * LENS_AMOUNT),
    xChannelSelector: 'R',
    yChannelSelector: 'G',
  }))
    bend.setAttribute(k, v);
  filter.append(image, bend);
  defs.append(filter);
  const value = `url(#${id})`;
  lenses.set(key, value);
  return value;
}

function measure(): void {
  settle = undefined;
  for (const e of pending) {
    pending.delete(e);
    // A view that left the page is let go; a button in a group bends nothing of its own (the group's island does).
    if (!e.isConnected || e.parentElement?.classList.contains('bl-button-group')) {
      sizes?.unobserve(e);
      continue;
    }
    // Up to the step: the filter's region covers the whole island, its bevel at most a step past the far edge.
    const w = Math.ceil(e.offsetWidth / LENS_STEP) * LENS_STEP;
    const h = Math.ceil(e.offsetHeight / LENS_STEP) * LENS_STEP;
    if (w <= 0 || h <= 0 || w > 640 || h > 160) {
      e.style.removeProperty('--bl-lens');
      continue;
    }
    const radius = Number.parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0;
    const r = Math.round(Math.min(radius, w / 2, h / 2));
    const lens = lensFor(w, h, r);
    if (!lens) continue;
    e.style.setProperty('--bl-lens', lens);
  }
}

/**
 * Gives a glass island its edge lens (a glass button, a group, the bottom bar's capsule): its size is followed by one shared ResizeObserver,
 * and its filter written once its size has settled (never inside the observer's callback, never every frame of a resize). Nothing on a browser without the lens or a lite glass.
 */
function lens(e: HTMLElement): void {
  const w = win();
  if (!w) return;
  if (!lensSupported() || typeof ResizeObserver !== 'function' || glassIsLite()) return;
  if (!defs) {
    defs = w.document.createElementNS(SVG, 'svg');
    defs.setAttribute('width', '0');
    defs.setAttribute('height', '0');
    defs.setAttribute('aria-hidden', 'true');
    defs.style.position = 'absolute';
    w.document.body?.append(defs);
  }
  sizes ??= new ResizeObserver((entries) => {
    for (const entry of entries) pending.add(entry.target as HTMLElement);
    if (settle !== undefined) clearTimeout(settle);
    settle = setTimeout(measure, LENS_SETTLE_MS);
  });
  sizes.observe(e);
}

/** A glass island that appears in a toolbar (or holds one that does) is swept once. */
export function sweepIfGlass(node: Element): void {
  const island = node.matches?.(PRESSABLE) ? node : node.querySelector?.(PRESSABLE);
  if (island) sweep(island);
}
