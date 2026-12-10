// Bloom's glass on the web (ADR 0014, `docs/glass-material.md`): the one API every glass thing is made with, `glass(e, options)`. The look is
// the stylesheet's (`.bl-glass` in `nodes.css`, its tokens `--glass-*` from the theme, `paint.ts`); this module measures each glass once and
// gives it the two pictures its shape needs, and nothing here runs at rest.
//
// What it draws is the references' glass, clear glass that bends what is behind it, not a frosted pane:
// - The lens (`refraction`, Chromium): Kyant's AndroidLiquidGlass lens (Apache-2.0, © 2025 Kyant), ported from its AGSL
//   (`RoundedRectRefractionShaderString`) to an SVG displacement map: inside a band along the rim, each pixel shows what lies further in along
//   the rim's normal, by `circleMap(1 - depth / band) · amount` with `circleMap(x) = 1 - √(1 - x²)`. The amount is twice the band (Kyant's
//   12/24 dp button, 16/32 dp bar), so at the very rim the glass shows what lies past the band, folded: the edge magnifies and mirrors the
//   content, as Liquid Glass does. The colours are read apart a little along the bend (red further, blue nearer: Kyant's dispersion, Liquid
//   Glass UI's `bent()`). Before it, the backdrop is made vivid and barely blurred (`--glass-lens-filter`: Kyant's vibrancy ⇒ blur order).
//   The map is baked once per island size and kept (`lensFor`).
// - The rim (every glass, every browser): Kyant's highlight, a line two device pixels wide inside the shape, lit by
//   `|dot(normal, light)|` with the light at 45° (full at the top-leading and bottom-trailing corners, 0.7 along the sides, none at the other
//   two corners), added light. Its normal is the rounded rect's gradient with the corner widened to 1.5× (Kyant's `gradSdRoundedRect`). The
//   picture is a nine-slice per corner radius (`rimFor`), so one picture serves every island with those corners.
// - Cheaper while scrolling: while the page moves the glass does not bend (`data-bl-scrolling`): re-running the lens under every frame of a
//   scroll cost the Pixel 10 Pro a p95 of 33 ms against 25 without it. At rest it bends again.
//
// Where the lens is not drawn (Safari and Firefox, which draw no SVG filter in `backdrop-filter`; a modest device; less transparency or more
// contrast asked) the glass frosts (`--glass-filter`) under the same rim. Nothing moves on the glass by itself: a press is the button's own
// scale. Alia's light (`alia-light.ts`) moves on appear and on interaction, then rests (`wakeOnInteraction`).

/** What a glass is given: it bends what is behind it (`refraction`, the clear lens), or only frosts it (a menu, a sheet: their content first). */
export interface GlassOptions {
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
    sizes?.unobserve?.(e);
    lensed.delete(e);
    release(e);
    for (const name of ['--bl-lens', '--bl-rim', '--bl-rim-slice', '--bl-rim-width'])
      e.style.removeProperty(name);
    e.removeAttribute('data-bl-lens');
    return;
  }
  // Glass is the view's material: a flat one it had (a button's) gives way.
  e.classList.remove('bl-material');
  e.classList.add('bl-glass');
  if (options.refraction) lensed.add(e);
  else lensed.delete(e);
  observe(e);
}

/** How long a light that woke up moves before it rests: one lap of Alia's light. */
export const GLASS_AWAKE_MS = 4400;
/** The page is still once no scroll has come for this long. */
const SCROLL_REST_MS = 160;

// ---- the references' numbers -----------------------------------------------------------------------------------------------------------

/**
 * The lens, Kyant's recipe (`lens(height, amount)` in his catalog and tutorials): a control's band 12 px bending 24, a bar's (its shorter
 * side 56 or more) 16 bending 32, never deeper than its corner. Android's lens takes the same numbers (`GlassRenderer.kt`).
 */
const LENS_CONTROL = 12;
const LENS_BAR = 16;
const LENS_BAR_FROM = 56;
/** How far the rim reaches in, × the band (Kyant: 24 / 12 and 32 / 16). */
const LENS_AMOUNT = 2;
/** The colours read apart along the bend: red this much further, blue this much nearer. */
const DISPERSION = 0.1;
/** The light comes from 45° (Kyant's highlight angle): it lights the rim where the normal is along it, either way. */
const LIGHT_ANGLE = (45 * Math.PI) / 180;
/** The rim is half a point wide on each side of the outline, clipped to the inside (Kyant: `ceil(0.5 dp) · 2` device px stroked, its half in). */
const RIM_POINTS = 0.5;
/** The largest island that is lensed (a bar, a group, a search plate); a larger glass is a panel and frosts. */
const LENS_MAX = { w: 1024, h: 240 };

type Win = Window & typeof globalThis;
const win = (): Win | undefined => (typeof window === 'undefined' ? undefined : window);
const media = (query: string) => win()?.matchMedia?.(query).matches ?? false;

/**
 * Whether the glass keeps its plain look: the reader asks for less transparency or more contrast (the material is then solid), colours are
 * forced, or the device is modest (few cores or little memory: the lens is work it is spared).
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

/** Chromium draws an SVG filter in `backdrop-filter`; Safari and Firefox do not (they frost). */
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

// ---- the shape -------------------------------------------------------------------------------------------------------------------------

/** Corner radii, top-left, top-right, bottom-right, bottom-left (Kyant's order). */
type Radii = readonly [number, number, number, number];

const radiusAt = (x: number, y: number, r: Radii) =>
  x >= 0 ? (y <= 0 ? r[1] : r[2]) : y <= 0 ? r[0] : r[3];

/** Kyant's `sdRoundedRect`: the signed distance to a rounded rect of half size (hx, hy) and corner `radius`, about its centre. */
function sdRoundedRect(x: number, y: number, hx: number, hy: number, radius: number): number {
  const cx = Math.abs(x) - (hx - radius);
  const cy = Math.abs(y) - (hy - radius);
  const outside = Math.hypot(Math.max(cx, 0), Math.max(cy, 0)) - radius;
  const inside = Math.min(Math.max(cx, cy), 0);
  return outside + inside;
}

/** Kyant's `gradSdRoundedRect`: the outward normal, the corner taken as `radius` (1.5× the real one, so the light turns smoothly), written
 * to `normal` (no allocation: it runs for every pixel of a map). */
const normal = { x: 0, y: 0 };
function gradSdRoundedRect(x: number, y: number, hx: number, hy: number, radius: number): void {
  const cx = Math.abs(x) - (hx - radius);
  const cy = Math.abs(y) - (hy - radius);
  const sx = x < 0 ? -1 : 1;
  const sy = y < 0 ? -1 : 1;
  if (cx >= 0 || cy >= 0) {
    const mx = Math.max(cx, 0);
    const my = Math.max(cy, 0);
    const len = Math.hypot(mx, my) || 1;
    normal.x = (sx * mx) / len;
    normal.y = (sy * my) / len;
  } else if (cx >= cy) {
    normal.x = sx;
    normal.y = 0;
  } else {
    normal.x = 0;
    normal.y = sy;
  }
}

/**
 * A picture made once per key and kept: in memory, and in the page's storage so the next visit draws its glass whole from its first frame
 * without baking it again (a few kB each, a few dozen at most). Storage may be refused (a private window): then only memory.
 */
const STORE = 'bl-glass:1:';
const STORE_MAX = 48;
function stored(key: string, make: () => string | undefined): string | undefined {
  let store: Storage | undefined;
  try {
    store = win()?.localStorage;
    const kept = store?.getItem(STORE + key);
    if (kept) return kept;
  } catch {
    store = undefined;
  }
  const made = make();
  if (!made || !store) return made;
  try {
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k?.startsWith(STORE)) keys.push(k);
    }
    // The oldest go first once there are enough (keys come back in no set order; they are dropped from the front of what is listed).
    for (const k of keys.slice(0, Math.max(0, keys.length - STORE_MAX + 1))) store.removeItem(k);
    store.setItem(STORE + key, made);
  } catch {
    // Full or refused: memory only.
  }
  return made;
}

// ---- the lens ---------------------------------------------------------------------------------------------------------------------------

const SVG = 'http://www.w3.org/2000/svg';
let defs: SVGSVGElement | undefined;
type Lens = { value: string; filter: SVGFilterElement; users: Set<HTMLElement> };
const lenses = new Map<string, Lens>();
const lensOf = new WeakMap<HTMLElement, Lens>();
/** Sizes kept once nothing uses them, before the oldest unused one goes. */
const LENS_KEEP = 24;

/**
 * The displacement map of a rounded rect `w` by `h` with corners `radii`: R and G hold, around 0.5, the offset (÷ `amount`) at which each
 * pixel reads the backdrop, Kyant's lens: `-circleMap(1 - depth / band) · amount` along the normal, inside the band.
 */
function lensMap(
  w: number,
  h: number,
  radii: Radii,
  band: number,
  amount: number,
): string | undefined {
  const canvas = defs?.ownerDocument.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined;
  canvas.width = w;
  canvas.height = h;
  const img = g.createImageData(w, h);
  // Every pixel starts unbent: R and G at the middle of their range, B unused, opaque.
  new Uint32Array(img.data.buffer).fill(0xff808080);
  const hx = w / 2;
  const hy = h / 2;
  const half = Math.min(hx, hy);
  // A row deeper than the band from the top and bottom edges bends only near its ends: within a corner and a band of the sides.
  const ends = Math.ceil(Math.max(...radii) + band + 1);
  for (let y = 0; y < h; y++) {
    const py = y + 0.5 - hy;
    const deep = hy - Math.abs(py) > band + 1;
    for (let x = 0; x < w; x++) {
      if (deep && x === ends && w - ends > ends) x = w - ends;
      const px = x + 0.5 - hx;
      const radius = radiusAt(px, py, radii);
      const sd = Math.min(sdRoundedRect(px, py, hx, hy, radius), 0);
      if (-sd >= band) continue;
      const t = 1 + sd / band;
      const d = (1 - Math.sqrt(Math.max(0, 1 - t * t))) * amount;
      gradSdRoundedRect(px, py, hx, hy, Math.min(radius * 1.5, half));
      const i = (y * w + x) * 4;
      img.data[i] = Math.round((0.5 - (normal.x * d) / (2 * amount)) * 255);
      img.data[i + 1] = Math.round((0.5 - (normal.y * d) / (2 * amount)) * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

function svg<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = (defs as SVGSVGElement).ownerDocument.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/** One channel of the bend: the backdrop displaced by `scale` (the map's full range), the other two channels dropped. */
function channel(map: string, scale: number, keep: 0 | 1 | 2, result: string): SVGElement[] {
  const rows = [0, 1, 2].map((c) =>
    c === keep ? [0, 0, 0, 0, 0].map((_, k) => (k === c ? 1 : 0)) : [0, 0, 0, 0, 0],
  );
  return [
    svg('feDisplacementMap', {
      in: 'SourceGraphic',
      in2: map,
      scale,
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result: `${result}-d`,
    }),
    svg('feColorMatrix', {
      in: `${result}-d`,
      type: 'matrix',
      values: [...rows.flat(), 0, 0, 0, 1, 0].join(' '),
      result,
    }),
  ];
}

/** The filter of an island of this size and corners, made the first time one is that size. */
function lensFor(w: number, h: number, radii: Radii): Lens | undefined {
  const key = `${w}x${h}r${radii.join('-')}`;
  const known = lenses.get(key);
  if (known) {
    // Taken again: the newest.
    lenses.delete(key);
    lenses.set(key, known);
    return known;
  }
  if (!defs) return undefined;
  const band = Math.min(
    Math.min(w, h) >= LENS_BAR_FROM ? LENS_BAR : LENS_CONTROL,
    Math.max(...radii, 1),
  );
  const amount = LENS_AMOUNT * band;
  if (band < 2) return undefined;
  const href = stored(`lens:${key}:${band}:${amount}`, () => lensMap(w, h, radii, band, amount));
  if (!href) return undefined;
  const region = {
    x: 0,
    y: 0,
    width: w,
    height: h,
    filterUnits: 'userSpaceOnUse',
    primitiveUnits: 'userSpaceOnUse',
    'color-interpolation-filters': 'sRGB',
  };
  const image = () =>
    svg('feImage', {
      href,
      x: 0,
      y: 0,
      width: w,
      height: h,
      preserveAspectRatio: 'none',
      result: 'map',
    });
  const id = `bl-lens-${key}`;
  const full = svg('filter', { id, ...region });
  full.append(
    image(),
    ...channel('map', 2 * amount * (1 + DISPERSION), 0, 'r'),
    ...channel('map', 2 * amount, 1, 'g'),
    ...channel('map', 2 * amount * (1 - DISPERSION), 2, 'b'),
    svg('feComposite', { in: 'r', in2: 'g', operator: 'arithmetic', k2: 1, k3: 1, result: 'rg' }),
    svg('feComposite', { in: 'rg', in2: 'b', operator: 'arithmetic', k2: 1, k3: 1 }),
  );
  defs.append(full);
  const lens: Lens = { value: `url(#${id})`, filter: full, users: new Set() };
  lenses.set(key, lens);
  // The oldest sizes nothing uses go once more than a few are kept.
  let unused = 0;
  for (const l of lenses.values()) if (l.users.size === 0) unused++;
  for (const [k, l] of lenses) {
    if (unused <= LENS_KEEP) break;
    if (l.users.size > 0 || l === lens) continue;
    l.filter.remove();
    lenses.delete(k);
    unused--;
  }
  return lens;
}

function release(e: HTMLElement): void {
  lensOf.get(e)?.users.delete(e);
  lensOf.delete(e);
}

// ---- the rim ----------------------------------------------------------------------------------------------------------------------------

type Rim = { url: string; slice: string; width: string };
const rims = new Map<string, Rim>();

/** The rim's picture: Kyant's highlight drawn into a `vw` by `vh` rounded rect at the device's pixels, as a data URL. */
function rimPicture(
  vw: number,
  vh: number,
  radii: Radii,
  turn: number[],
  dpr: number,
): string | undefined {
  const doc = win()?.document;
  const canvas = doc?.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined;
  const pw = Math.max(1, Math.round(vw * dpr));
  const ph = Math.max(1, Math.round(vh * dpr));
  canvas.width = pw;
  canvas.height = ph;
  const img = g.createImageData(pw, ph);
  const lx = Math.cos(LIGHT_ANGLE);
  const ly = Math.sin(LIGHT_ANGLE);
  // In device pixels: the line Kyant strokes (`ceil(0.5 dp)` inside the outline) and the half pixel its blur softens it by.
  const line = Math.max(1, Math.ceil(RIM_POINTS * dpr));
  const hx = vw / 2;
  const hy = vh / 2;
  // A row away from the top and bottom edges has its line only near its ends: within a corner of the sides.
  const ends = Math.ceil((Math.max(...radii) + 2) * dpr);
  for (let y = 0; y < ph; y++) {
    const py = (y + 0.5) / dpr - hy;
    const deep = (hy - Math.abs(py)) * dpr > line + 2;
    for (let x = 0; x < pw; x++) {
      if (deep && x === ends && pw - ends > ends) x = pw - ends;
      const px = (x + 0.5) / dpr - hx;
      const corner = px >= 0 ? (py <= 0 ? 1 : 2) : py <= 0 ? 0 : 3;
      const depth = -sdRoundedRect(px, py, hx, hy, radii[corner] as number) * dpr;
      if (depth < -0.5 || depth > line + 1) continue;
      const inside = Math.min(1, depth + 0.5) * Math.min(1, Math.max(0, line + 0.5 - depth));
      if (inside <= 0) continue;
      gradSdRoundedRect(px, py, hx, hy, turn[corner] as number);
      const light = Math.abs(normal.x * lx + normal.y * ly);
      const a = Math.round(Math.min(1, inside * light) * 255);
      const o = (y * pw + x) * 4;
      img.data[o] = 255;
      img.data[o + 1] = 255;
      img.data[o + 2] = 255;
      img.data[o + 3] = a;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

/**
 * The rim of a rounded rect with corners `radii`, as a nine-slice: its corners as drawn, its sides one pixel that stretches (along a side the
 * normal, so the light, does not change). Drawn at the device's pixels. `w` and `h` are the island's, which bound how far a corner's light
 * turns (Kyant's `min(radius · 1.5, half the shorter side)`) and how large the picture need be.
 */
function rimFor(w: number, h: number, radii: Radii, dpr: number): Rim | undefined {
  const half = Math.min(w, h) / 2;
  const turn = radii.map((r) => Math.min(r * 1.5, half));
  // How far each corner's picture reaches along each side: past its arc and past where its light turns, a pixel to spare.
  const reach = radii.map((r, i) => Math.ceil(Math.max(r, turn[i] as number)) + 1);
  const [tl, tr, br, bl] = reach as [number, number, number, number];
  const sides = {
    top: Math.max(tl, tr),
    right: Math.max(tr, br),
    bottom: Math.max(br, bl),
    left: Math.max(tl, bl),
  };
  // The picture: the island itself when its corners meet, else its corners with one stretching pixel between them.
  const vw = Math.min(w, sides.left + sides.right + 1);
  const vh = Math.min(h, sides.top + sides.bottom + 1);
  // Drawn whole along an axis (its corners meet): one slice takes all of it, so no seam crosses it.
  if (vw === w) {
    sides.left = w;
    sides.right = 0;
  }
  if (vh === h) {
    sides.top = h;
    sides.bottom = 0;
  }
  const key = `${vw}x${vh}r${radii.join('-')}t${turn.join('-')}@${dpr}`;
  const known = rims.get(key);
  if (known) return known;
  const url = stored(`rim:${key}`, () => rimPicture(vw, vh, radii, turn, dpr));
  if (!url) return undefined;
  const pw = Math.max(1, Math.round(vw * dpr));
  const ph = Math.max(1, Math.round(vh * dpr));
  // In the picture's pixels.
  const top = vh === h ? ph : Math.round(sides.top * dpr);
  const left = vw === w ? pw : Math.round(sides.left * dpr);
  const bottom = vh === h ? 0 : Math.round(sides.bottom * dpr);
  const right = vw === w ? 0 : Math.round(sides.right * dpr);
  const rim: Rim = {
    url: `url(${url})`,
    slice: [top, right, bottom, left].join(' '),
    width: `${sides.top}px ${sides.right}px ${sides.bottom}px ${sides.left}px`,
  };
  rims.set(key, rim);
  return rim;
}

// ---- measuring ----------------------------------------------------------------------------------------------------------------------------

let sizes: ResizeObserver | undefined;
/** The glass that bends (`refraction`). */
const lensed = new WeakSet<HTMLElement>();
/** What each glass was last drawn for, so a change that alters nothing does no work. */
const drawnFor = new WeakMap<HTMLElement, string>();
const pending = new Set<HTMLElement>();
let settle: ReturnType<typeof setTimeout> | undefined;
/** A size settles once it has not changed for this long: an island that grows (a launcher's phrase) is drawn again once, at its new size. */
const SETTLE_MS = 120;

/** Gives `e` its rim and, if it bends, its lens, for the size and corners it has now. */
function draw(e: HTMLElement): void {
  // A view that left the page is let go; a button in a group draws nothing of its own (the group's island does).
  if (
    !e.isConnected ||
    !e.classList.contains('bl-glass') ||
    e.parentElement?.classList.contains('bl-button-group')
  ) {
    sizes?.unobserve?.(e);
    release(e);
    return;
  }
  const w = e.offsetWidth;
  const h = e.offsetHeight;
  if (w <= 0 || h <= 0) return;
  const style = getComputedStyle(e);
  const cap = Math.min(w, h) / 2;
  const radii = (
    [
      'borderTopLeftRadius',
      'borderTopRightRadius',
      'borderBottomRightRadius',
      'borderBottomLeftRadius',
    ] as const
  ).map((k) => Math.round(Math.min(Number.parseFloat(style[k]) || 0, cap))) as unknown as Radii;
  const dpr = Math.min(win()?.devicePixelRatio ?? 1, 3);
  const bends =
    lensed.has(e) && lensSupported() && !glassIsLite() && w <= LENS_MAX.w && h <= LENS_MAX.h;
  const key = `${w}x${h}r${radii.join('-')}@${dpr}${bends ? 'L' : ''}`;
  if (drawnFor.get(e) === key) return;
  drawnFor.set(e, key);
  const rim = rimFor(w, h, radii, dpr);
  if (rim) {
    e.style.setProperty('--bl-rim', rim.url);
    e.style.setProperty('--bl-rim-slice', rim.slice);
    e.style.setProperty('--bl-rim-width', rim.width);
  }
  const lens = bends ? lensFor(w, h, radii) : undefined;
  if (lensOf.get(e) !== lens) {
    release(e);
    if (lens) {
      lens.users.add(e);
      lensOf.set(e, lens);
    }
  }
  if (lens) {
    e.style.setProperty('--bl-lens', lens.value);
    e.setAttribute('data-bl-lens', '');
  } else {
    e.style.removeProperty('--bl-lens');
    e.removeAttribute('data-bl-lens');
  }
}

function measure(): void {
  settle = undefined;
  for (const e of pending) {
    pending.delete(e);
    draw(e);
  }
}

/**
 * Follows a glass's size with one shared ResizeObserver. Its first size is drawn at once (the observer reports it before that frame is
 * painted, so the glass is whole from its first frame); a later change once it has settled, never every frame of a resize.
 */
function observe(e: HTMLElement): void {
  const w = win();
  if (!w || typeof ResizeObserver !== 'function') return;
  if (!defs && lensSupported()) {
    defs = w.document.createElementNS(SVG, 'svg');
    defs.setAttribute('width', '0');
    defs.setAttribute('height', '0');
    defs.setAttribute('aria-hidden', 'true');
    defs.style.position = 'absolute';
    w.document.body?.append(defs);
  }
  sizes ??= new ResizeObserver((entries) => {
    let later = false;
    for (const entry of entries) {
      const target = entry.target as HTMLElement;
      if (!drawnFor.has(target)) draw(target);
      else {
        pending.add(target);
        later = true;
      }
    }
    if (!later) return;
    if (settle !== undefined) clearTimeout(settle);
    settle = setTimeout(measure, SETTLE_MS);
  });
  // Options changed on a glass already drawn (it bends now, or no more): drawn again.
  drawnFor.delete(e);
  sizes.observe(e);
}
