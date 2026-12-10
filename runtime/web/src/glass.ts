// Bloom's glass on the web (ADR 0014, `docs/glass-material.md`): the one API every glass thing is made with, `glass(e, options)`.
//
// The glass that bends what is behind it (`refraction`: a glass button, a group's island, the bottom bar's capsule, `.glass()`, `.blur()`)
// is Liquid Glass UI's glass (MIT, © 2026 Bilal Abdullah Gürşen, https://github.com/bilalgursen/liquid-glass, NOTICE), drawn by its
// renderer (`glass-engine.ts`: one shared WebGL2 context, their shader unchanged) with their button's numbers, copied from their
// `glass-layer.tsx` (`GlassLayer`, `material="clear"` or `"tinted"`, at rest):
// - clear glass: their tint over the page, 0.6 of white on a light page and of black on a dark one (`--glass-tint` names another);
//   the bevel 0.42 of the 120-unit design height; the bend at the rim 44 units, its colours split by 0.12; the page blurred 0.35 mip
//   levels in the middle and 2.2 at the rim; what the rim mirrors of the page around it.
// - tinted glass (`glassProminent`): the button's own fill as the glass's colour, thinning 0.2 towards the rim, with the same light.
// The glass is a canvas inside the island, under its content; until its first frame is drawn (and wherever it is not drawn) the island
// keeps its CSS look (`.bl-glass` in `nodes.css`).
//
// What lies behind clear glass is a picture of the page their snapshot paints (`glass-snapshot.ts`: WebGL cannot read the page), taken
// as theirs is taken: once, and again when the glass is moved, resized or the page under it changes, never on a frame of its own. Bloom's
// floating chrome stands still over a page that scrolls under it, so each picture is taken with room above and below the glass (`SLACK`)
// and, while the page scrolls, read shifted by how far the scroll has carried the page (what is pinned to the window, a picture of its
// own, stays put): no picture is taken during a scroll unless the scroll has carried the page past that room, and one is taken once the
// scroll has ended, for what it brought in. Glass that rides with the page reads the picture it has: nothing is drawn.
//
// Bloom's owner decided against their shadow (glass casts none), the light of a press and the cursor's light (a press only scales a
// button a little, `nodes.css`), their hover swell and pull, and any sweep: nothing on the glass moves by itself, so the renderer has no
// spring to step and draws only when something changed. At rest it asks for no frame.
//
// Where it is not drawn the island keeps its CSS look: a browser without WebGL2 shows the solid body and a hairline; a reader who asks
// for less transparency or more contrast, or forced colours, the same; a modest device (few cores, little memory) the frosted look.
// Panels (a menu, a popover, a sheet, a dialog: `glass(e)` without `refraction`) frost what is behind them under Kyant's rim (`rimFor`).

import { drawAround, drawDom } from './glass-snapshot';
import {
  DESIGN_HEIGHT,
  type GlassLens,
  type GlassView,
  getGlassEngine,
  mixRgb,
  type Rgb,
  rgbCss,
  surfaceColorOf,
} from './glass-engine';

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
  if (options === false) {
    e.classList.remove('bl-glass');
    e.removeAttribute('data-bl-refract');
    sizes?.unobserve?.(e);
    unmount(e);
    for (const name of ['--bl-rim', '--bl-rim-slice', '--bl-rim-width'])
      e.style.removeProperty(name);
    return;
  }
  // Glass is the view's material: a flat one it had (a button's) gives way.
  e.classList.remove('bl-material');
  e.classList.add('bl-glass');
  e.toggleAttribute('data-bl-refract', !!options.refraction);
  if (!options.refraction) unmount(e);
  observe(e);
  if (options.refraction) mount(e);
}

/** How long a light that woke up moves before it rests: one lap of Alia's light. */
export const GLASS_AWAKE_MS = 4400;

type Win = Window & typeof globalThis;
const win = (): Win | undefined => (typeof window === 'undefined' ? undefined : window);
const media = (query: string) => win()?.matchMedia?.(query).matches ?? false;

/**
 * Whether the glass keeps its plain look: the reader asks for less transparency or more contrast (the material is then solid), colours are
 * forced, or the device is modest (few cores or little memory: the renderer is work it is spared).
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

// ---- the glass that bends: Liquid Glass UI's GlassLayer, at rest ---------------------------------------------------------------------

/** Clear glass: how much of the tint covers what is behind it (their `tint` default). */
const TINT = 0.6;
/**
 * The room the page's picture keeps above and below the glass (CSS px): a scroll that carries the page less than this is read from the
 * picture the glass has, shifted. (Their `slack`, which their accordion's tiles take 256 of, given to a glass that the page scrolls under.)
 */
const SLACK = 384;
/** A picture is taken once things have rested this long (ms): their SETTLE.after. */
const SETTLE_MS = 120;
/** No two pictures are taken closer than this, page-wide (ms): their SETTLE.apart, so one frame takes at most one. */
const APART_MS = 12;

type View = GlassView & {
  host: HTMLElement;
  stop: () => void;
  /** The picture it reads (`Band`), and where it last read it from. */
  band?: Band;
  read?: string;
};
const views = new Map<HTMLElement, View>();
/** When the last scroll came, and when the last picture of the page was taken, page-wide. */
let scrolledAt = Number.NEGATIVE_INFINITY;
let tookAt = Number.NEGATIVE_INFINITY;
const now = () => performance.now();

/** A box of the window, in CSS px. */
type Box = { left: number; top: number; right: number; bottom: number };
const meets = (a: Box, b: Box) =>
  a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
const within = (a: Box, b: Box) =>
  a.left >= b.left - 0.05 &&
  a.top >= b.top - 0.05 &&
  a.right <= b.right + 0.05 &&
  a.bottom <= b.bottom + 0.05;

/** A scroller whose scroll carries what lies behind the glass, and where it was when the picture was taken (`null`: the window). */
type Carrier = { el: Element | null; x: number; y: number };
const scrollOf = (el: Element | null) =>
  el ? { x: el.scrollLeft, y: el.scrollTop } : { x: win()?.scrollX ?? 0, y: win()?.scrollY ?? 0 };

/**
 * The scrollers that carry what lies behind the glass: those around the first thing under its middle that is neither the glass, nor
 * around it, nor pinned to the window. A scroll of any of them moves that thing on the screen by as much.
 */
function carriersOf(host: HTMLElement, x: number, y: number): Carrier[] {
  const doc = host.ownerDocument;
  const found: Carrier[] = [];
  const under = doc.elementsFromPoint?.(x, y) ?? [];
  const pinned = (el: Element) => {
    for (let a: Element | null = el; a && a !== doc.body; a = a.parentElement) {
      const position = getComputedStyle(a).position;
      if (position === 'fixed' || position === 'sticky') return true;
    }
    return false;
  };
  const behind = under.find((el) => !host.contains(el) && !el.contains(host) && !pinned(el));
  for (let a = behind?.parentElement ?? null; a && a !== doc.body; a = a.parentElement) {
    const style = getComputedStyle(a);
    const scrolls = (overflow: string) => /auto|scroll|overlay/.test(overflow);
    if (
      (scrolls(style.overflowY) && a.scrollHeight > a.clientHeight + 1) ||
      (scrolls(style.overflowX) && a.scrollWidth > a.clientWidth + 1)
    )
      found.push({ el: a, ...scrollOf(a) });
  }
  found.push({ el: null, ...scrollOf(null) });
  return found;
}

/** Makes `host` glass that bends: a canvas inside it, drawn by the shared engine. */
function mount(host: HTMLElement): void {
  if (views.has(host)) return;
  const w0 = win();
  if (!w0 || typeof IntersectionObserver !== 'function') return;
  if (glassIsLite()) return;
  const engine = getGlassEngine();
  if (!engine) {
    // No WebGL2: the solid body and a hairline (`nodes.css`).
    w0.document.documentElement.setAttribute('data-bl-glass-solid', '');
    return;
  }
  installPage();
  const canvas = w0.document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.className = 'bl-glass-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'absolute',
    zIndex: '-1',
    maxWidth: 'none',
    pointerEvents: 'none',
    width: '0px',
    height: '0px',
  });

  let w = 0;
  let h = 0;
  /** The host's own corner radius in px; null = a pill. */
  let corner: number | null = null;
  let corners: [number, number, number, number] | null = null;
  let surface: Rgb = [1, 1, 1];
  let color: Rgb = [1, 1, 1];
  let clear = true;
  let cover = TINT;
  let unpaintable = false;
  let ready = false;
  const dirty = () => {
    view.dirty = true;
    engine.wake();
  };
  const skip = (el: Element) => el === host || el.hasAttribute('data-bl-glass-skip');

  const view: View = {
    host,
    canvas,
    ctx,
    dirty: true,
    visible: false,
    stop: () => {},
    lens: (refresh) => {
      // A button in a group draws nothing of its own: the group's island is the glass.
      if (host.parentElement?.classList.contains('bl-button-group')) {
        canvas.remove();
        return null;
      }
      if (canvas.parentElement !== host) host.append(canvas);
      if (refresh) {
        w = host.offsetWidth;
        h = host.offsetHeight;
        // The glass takes the host's corners; round enough is a pill.
        const style = getComputedStyle(host);
        const pxOf = (rounding: string) =>
          rounding.endsWith('%')
            ? (Math.min(w, h) * Number.parseFloat(rounding)) / 100
            : Number.parseFloat(rounding) || 0;
        const px = pxOf(style.borderTopLeftRadius);
        corner = px >= Math.min(w, h) / 2 - 0.5 ? null : px;
        const four: [number, number, number, number] = [
          px,
          pxOf(style.borderTopRightRadius),
          pxOf(style.borderBottomRightRadius),
          pxOf(style.borderBottomLeftRadius),
        ];
        corners = corner !== null && four.some((r) => Math.abs(r - px) > 0.01) ? four : null;
        const s = engine.resolveColor(surfaceColorOf(host.parentElement));
        surface = [s[0], s[1], s[2]];
        clear = !host.classList.contains('bl-button-glassProminent');
        if (clear) {
          const luminance = 0.2126 * surface[0] + 0.7152 * surface[1] + 0.0722 * surface[2];
          const custom = style.getPropertyValue('--glass-tint').trim();
          const t = custom ? engine.resolveColor(custom) : null;
          color = t ? [t[0], t[1], t[2]] : luminance > 0.5 ? [1, 1, 1] : [0, 0, 0];
          // How much of the tint covers what is behind it: theirs, 0.6, unless `--glass-cover` names another (0 clear, 1 solid).
          const named = Number.parseFloat(style.getPropertyValue('--glass-cover'));
          cover = Number.isFinite(named) ? Math.min(1, Math.max(0, named)) : TINT;
          unpaintable = false;
        } else {
          // Tinted glass: the host's own fill, read with the glass briefly lifted.
          const had = host.hasAttribute('data-bl-glass-ready');
          const transition = host.style.transition;
          host.style.transition = 'none';
          if (had) host.removeAttribute('data-bl-glass-ready');
          const fill = engine.resolveColor(getComputedStyle(host).backgroundColor);
          if (had) {
            host.setAttribute('data-bl-glass-ready', '');
            void getComputedStyle(host).backgroundColor;
          }
          host.style.transition = transition;
          color = mixRgb(surface, [fill[0], fill[1], fill[2]], fill[3]);
          unpaintable = fill[3] < 0.02;
        }
        // The picture clear glass reads: its toolbar's, or its own. Tinted glass reads none.
        const key = clear ? pinnedHolder(host) || view : undefined;
        if (!key) leaveBand(view);
        else if (!view.band || bands.get(key) !== view.band) {
          leaveBand(view);
          view.band = joinBand(view, key);
        } else view.band.stale = true;
      }
      if (w < 2 || h < 2 || unpaintable) {
        if (ready) {
          ready = false;
          host.removeAttribute('data-bl-glass-ready');
        }
        return null;
      }
      // Their canvas keeps 8 px beside the glass and 10 above it; with no shadow, as much below.
      const padX = 8;
      const padY = 10;
      const unit = h / DESIGN_HEIGHT;
      const bevel = DESIGN_HEIGHT * 0.42;
      const radius = corner === null ? 999 : corner;
      const rect = host.getBoundingClientRect();
      const lens: GlassLens = {
        left: -padX - host.clientLeft,
        top: -padY - host.clientTop,
        width: w + 2 * padX,
        height: h + 2 * padY,
        unit,
        cx: padX + w / 2,
        cy: padY + h / 2,
        hx: w / 2,
        hy: h / 2,
        radius,
        corners: corners ?? undefined,
        // Shading bands deeper than a square corner would meet in diagonal seams: the bevel stays within the corner, and the bend keeps
        // the depth it has on a pill.
        bevel: corner === null ? bevel : Math.min(bevel, (radius / unit) * 1.2),
        band: corner === null ? undefined : bevel * 0.35,
        strength: 1,
        color,
        surface,
        edgeClear: 0.2,
        reflection: !clear
          ? undefined
          : {
              height: h,
              paint: (around, reach) => {
                const r = host.getBoundingClientRect();
                const box = {
                  left: r.left + (r.width - w) / 2 - padX,
                  top: r.top + (r.height - h) / 2 - padY,
                  width: w + 2 * padX,
                  height: h + 2 * padY,
                };
                drawAround(around, host.ownerDocument.body, box, reach, {
                  skip,
                  onStale: dirty,
                });
              },
            },
        refraction: !clear
          ? undefined
          : {
              paint: (back) => {
                const lx = rect.left + (rect.width - w) / 2;
                const ly = rect.top + (rect.height - h) / 2;
                const box: Box = {
                  left: lx - padX,
                  top: ly - padY,
                  right: lx + w + padX,
                  bottom: ly + h + padY,
                };
                return paintBehind(view, back, box, rgbCss(surface));
              },
              refract: 44,
              magnify: 0,
              dispersion: 0.12,
              blurCenter: 0.35,
              blurEdge: 2.2,
              frost: cover,
              blur: 0,
            },
      };
      return lens;
    },
    busy: () => now() - scrolledAt < SETTLE_MS,
    drawn: () => {
      if (ready) return;
      ready = true;
      host.setAttribute('data-bl-glass-ready', '');
    },
    lost: () => {
      ready = false;
      host.removeAttribute('data-bl-glass-ready');
    },
  };

  const io = new IntersectionObserver(([entry]) => {
    view.visible = !!entry?.isIntersecting;
    dirty();
  });
  io.observe(host);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(dirty) : undefined;
  ro?.observe(host);
  // A change of its look (a style, a tone, a state) re-reads its colours; content that is replaced may take its canvas with it.
  const mo = new MutationObserver(dirty);
  mo.observe(host, {
    childList: true,
    attributes: true,
    attributeFilter: [
      'class',
      'disabled',
      'aria-pressed',
      'aria-checked',
      'aria-selected',
      'data-state',
    ],
  });
  view.stop = () => {
    io.disconnect();
    ro?.disconnect();
    mo.disconnect();
    leaveBand(view);
    engine.remove(view);
    canvas.remove();
    host.removeAttribute('data-bl-glass-ready');
  };
  views.set(host, view);
  host.append(canvas);
  engine.add(view);
}

function unmount(host: HTMLElement): void {
  const view = views.get(host);
  if (!view) return;
  views.delete(host);
  view.stop();
}

/**
 * The picture of the page behind glass, shared by the glass that stands together (the buttons of one toolbar: all the glass inside one
 * element pinned to the window), so one walk of the page serves them all. Glass that stands alone (in the page, riding with it) has a
 * picture of its own. Each picture keeps room above and below (`SLACK`) and a second picture of what is pinned to the window.
 */
type Band = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  pins: HTMLCanvasElement;
  pinsCtx: CanvasRenderingContext2D | null;
  /** What the picture covers of the window when it was taken (CSS px), and the band itself then (the glass's canvases, no room). */
  box: Box;
  at: Box;
  /** The glass that reads it: each one's canvas when the picture was taken, and the last time it was drawn. */
  views: Set<View>;
  hosts: Set<Element>;
  atOf: Map<View, Box>;
  boxes: Map<View, Box>;
  pinned: boolean;
  carriers: Carrier[];
  scale: number;
  stale: boolean;
  taken: number;
  timer: ReturnType<typeof setTimeout> | 0;
  retry: ReturnType<typeof setTimeout> | 0;
};
const bands = new Map<object, Band>();

/** The element pinned to the window that holds `host` (a toolbar, the bar's shell), or none. */
function pinnedHolder(host: HTMLElement): Element | null {
  for (let a = host.parentElement; a && a !== host.ownerDocument.body; a = a.parentElement) {
    const position = getComputedStyle(a).position;
    if (position === 'fixed' || position === 'sticky') return a;
  }
  return null;
}

function joinBand(view: View, key: object): Band {
  let band = bands.get(key);
  if (!band) {
    const doc = view.host.ownerDocument;
    band = {
      canvas: doc.createElement('canvas'),
      ctx: null,
      pins: doc.createElement('canvas'),
      pinsCtx: null,
      box: { left: 0, top: 0, right: 0, bottom: 0 },
      at: { left: 0, top: 0, right: 0, bottom: 0 },
      views: new Set(),
      hosts: new Set(),
      atOf: new Map(),
      boxes: new Map(),
      pinned: false,
      carriers: [],
      scale: 0,
      stale: true,
      taken: Number.NEGATIVE_INFINITY,
      timer: 0,
      retry: 0,
    };
    bands.set(key, band);
  }
  band.views.add(view);
  band.hosts.add(view.host);
  band.stale = true;
  return band;
}

function leaveBand(view: View): void {
  const band = view.band;
  if (!band) return;
  view.band = undefined;
  band.views.delete(view);
  band.hosts.delete(view.host);
  band.atOf.delete(view);
  band.boxes.delete(view);
  if (band.views.size) return;
  if (band.timer) clearTimeout(band.timer);
  if (band.retry) clearTimeout(band.retry);
  band.canvas.width = band.canvas.height = 0;
  band.pins.width = band.pins.height = 0;
  for (const [key, b] of bands) if (b === band) bands.delete(key);
}

/** Asks every glass of a band to draw again (`remirror`: its surroundings too). */
function redraw(band: Band, remirror = false): void {
  for (const v of band.views) {
    v.repaint = true;
    if (remirror) v.remirror = true;
  }
  getGlassEngine()?.wake();
}

/** How far the scrollers that carry a band's page have carried it on the screen since its picture was taken. */
function carried(band: Band): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const c of band.carriers) {
    const s = scrollOf(c.el);
    x -= s.x - c.x;
    y -= s.y - c.y;
  }
  return { x, y };
}

/** Takes a band's picture: the union of its glass's canvases (the window's CSS px), `scale` device px a CSS px, with room above and below. */
function takeBand(band: Band, scale: number, first: View): void {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const b of band.boxes.values()) {
    left = Math.min(left, b.left);
    top = Math.min(top, b.top);
    right = Math.max(right, b.right);
    bottom = Math.max(bottom, b.bottom);
  }
  if (!(right > left && bottom > top)) return;
  const box: Box = { left, top, right, bottom };
  const devW = Math.ceil((right - left) * scale);
  const devH = Math.ceil((bottom - top) * scale);
  const room = Math.round(SLACK * scale);
  band.ctx ??= band.canvas.getContext('2d');
  band.pinsCtx ??= band.pins.getContext('2d');
  const pc = band.ctx;
  const pp = band.pinsCtx;
  if (!pc || !pp) return;
  if (band.canvas.width !== devW || band.canvas.height !== devH + 2 * room) {
    band.canvas.width = devW;
    band.canvas.height = devH + 2 * room;
  }
  if (band.pins.width !== devW || band.pins.height !== devH) {
    band.pins.width = devW;
    band.pins.height = devH;
  }
  const onStale = () => {
    band.stale = true;
    redraw(band);
  };
  const skip = (el: Element) => band.hosts.has(el) || el.hasAttribute('data-bl-glass-skip');
  pc.setTransform(1, 0, 0, 1, 0, 0);
  pc.clearRect(0, 0, band.canvas.width, band.canvas.height);
  pc.setTransform(scale, 0, 0, scale, 0, room);
  const found = {
    pinned: [] as Element[],
    touched: false,
    loose: false,
    deferred: [] as { element: Element; opacity: number }[],
  };
  const root = first.host.ownerDocument.body;
  drawDom(pc, root, {
    origin: box,
    region: { left, top: top - SLACK, right, bottom: bottom + SLACK },
    skip,
    onStale,
    found,
    pinned: 'skip',
  });
  pp.setTransform(1, 0, 0, 1, 0, 0);
  pp.clearRect(0, 0, devW, devH);
  band.pinned = found.deferred.some((d) => meets(d.element.getBoundingClientRect(), box));
  if (band.pinned) {
    pp.setTransform(scale, 0, 0, scale, 0, 0);
    drawDom(pp, root, {
      origin: box,
      region: box,
      pinnedIn: box,
      skip,
      onStale,
      only: found.deferred,
    });
  }
  band.box = { left, top: top - room / scale, right, bottom: bottom + room / scale };
  band.at = box;
  band.atOf = new Map(band.boxes);
  band.scale = scale;
  band.carriers = carriersOf(first.host, (left + right) / 2, (top + bottom) / 2);
  band.stale = false;
  band.taken = tookAt = now();
}

/**
 * Paints into `back` what lies behind a glass whose canvas is at `box`: its band's picture, read shifted by how far the page has been
 * carried since it was taken, and what is pinned to the window where it is. Returns false when that is exactly what it painted last.
 */
function paintBehind(view: View, back: CanvasRenderingContext2D, box: Box, fill: string): boolean {
  const band = view.band;
  if (!band) return false;
  const scale = back.getTransform().a;
  const devW = back.canvas.width;
  const devH = back.canvas.height;
  band.boxes.set(view, box);
  const t = now();
  const move = carried(band);
  const shown: Box = {
    left: band.box.left + move.x,
    top: band.box.top + move.y,
    right: band.box.right + move.x,
    bottom: band.box.bottom + move.y,
  };
  const covered =
    band.scale === scale &&
    band.atOf.has(view) &&
    within(box, shown) &&
    (!band.pinned || within(box, band.at));
  const scrolling = t - scrolledAt < SETTLE_MS;
  if (band.stale || !covered) {
    // No picture is taken during a scroll (their rule: a picture is the most a frame of glass can cost, 5 to 30 ms on the Pixel 10 Pro):
    // the one there is is read shifted, and past its room the glass shows the page's colour until the scroll has ended. At rest, one
    // picture a frame, page-wide.
    if (t - tookAt >= APART_MS && (!scrolling || band.scale === 0)) takeBand(band, scale, view);
    else if (!band.retry) {
      band.retry = setTimeout(
        () => {
          band.retry = 0;
          redraw(band);
        },
        scrolling ? SETTLE_MS : APART_MS,
      );
    }
  }
  const after = carried(band);
  const ox = Math.round((band.box.left + after.x - box.left) * scale);
  const oy = Math.round((band.box.top + after.y - box.top) * scale);
  const px = Math.round((band.at.left - box.left) * scale);
  const py = Math.round((band.at.top - box.top) * scale);
  // A picture carried wholly past the glass shows nothing of itself: the glass is its fill, wherever the picture is.
  const off =
    ox >= devW || oy >= devH || ox + band.canvas.width <= 0 || oy + band.canvas.height <= 0;
  const read = `${devW}:${devH}:${off ? '-' : `${ox}:${oy}`}:${px}:${py}:${band.taken}:${fill}`;
  // The picture glass that rides with the page has, read from the same place: the engine keeps its texture.
  if (read === view.read) return false;
  view.read = read;
  back.save();
  back.setTransform(1, 0, 0, 1, 0, 0);
  back.fillStyle = fill;
  back.fillRect(0, 0, devW, devH);
  // Whole device pixels: the picture is not resampled on the way.
  if (!off) back.drawImage(band.canvas, ox, oy);
  if (band.pinned) back.drawImage(band.pins, px, py);
  back.restore();
  // Read from somewhere other than where it was taken: once things rest, a picture of where the glass is now.
  const at = band.atOf.get(view);
  const exact =
    !!at &&
    Math.abs(after.x - (box.left - at.left)) < 0.05 &&
    Math.abs(after.y - (box.top - at.top)) < 0.05;
  if (!exact) {
    if (band.timer) clearTimeout(band.timer);
    band.timer = setTimeout(() => {
      band.timer = 0;
      band.stale = true;
      redraw(band, true);
    }, SETTLE_MS);
  }
  return true;
}

/**
 * Once per page: a scroll that carries what lies behind a glass asks it to draw again (the picture read shifted); a scroll elsewhere under
 * it asks for a picture; a change of the page under a glass (rows added, text changed) asks for one once the page has rested.
 */
let pageInstalled = false;
function installPage(): void {
  const w = win();
  if (pageInstalled || !w) return;
  pageInstalled = true;
  const doc = w.document;
  doc.addEventListener(
    'scroll',
    (event) => {
      scrolledAt = now();
      const target = event.target instanceof Element ? event.target : null;
      const scroller = target === doc.documentElement || target === doc.body ? null : target;
      let box: DOMRect | undefined;
      for (const view of views.values()) {
        const band = view.band;
        if (!view.visible || !band) continue;
        if (scroller && view.host.contains(scroller)) continue;
        if (!band.carriers.some((c) => c.el === scroller)) {
          // A scroller the picture did not know of: what it holds under the glass has moved.
          box ??= scroller?.getBoundingClientRect();
          if (!box || !meets(box, view.canvas.getBoundingClientRect())) continue;
          band.stale = true;
        }
        view.repaint = true;
      }
      getGlassEngine()?.wake();
    },
    { capture: true, passive: true },
  );
  // The page under a glass changed: once it has rested, the glass whose picture holds what changed takes another.
  const changed = new Set<Element>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    timer = undefined;
    if (now() - scrolledAt < SETTLE_MS) {
      timer = setTimeout(look, SETTLE_MS);
      return;
    }
    const boxes = [...changed].filter((e) => e.isConnected).map((e) => e.getBoundingClientRect());
    changed.clear();
    let any = false;
    for (const band of bands.values()) {
      if (!boxes.some((b) => b.width > 0 && b.height > 0 && meets(b, band.box))) continue;
      band.stale = true;
      redraw(band);
      any = true;
    }
    if (any) getGlassEngine()?.wake();
  };
  // The glass's own canvases, and the engine's colour probe, are no change of the page.
  const ours = (n: Node) =>
    (n instanceof HTMLCanvasElement && n.classList.contains('bl-glass-canvas')) ||
    (n instanceof HTMLElement && n.hasAttribute('data-bl-glass-probe'));
  new MutationObserver((records) => {
    for (const r of records) {
      if ([...r.addedNodes, ...r.removedNodes].every(ours) && r.type === 'childList') continue;
      const e = r.target instanceof Element ? r.target : r.target.parentElement;
      // What changes inside a glass (its label, a field typed in) is its own content, never in its own picture.
      if (e && !e.closest('[data-bl-refract]')) changed.add(e);
    }
    if (changed.size && timer === undefined) timer = setTimeout(look, SETTLE_MS);
  }).observe(doc.body, { childList: true, subtree: true, characterData: true });
}

// ---- the panels' rim --------------------------------------------------------------------------------------------------------------------
// A panel (a menu, a popover, a sheet, a dialog) frosts what is behind it under Kyant's highlight (AndroidLiquidGlass, Apache-2.0,
// © 2025 Kyant): a line two device pixels wide inside the shape, lit by `|dot(normal, light)|` with the light at 45°, added light. Its
// picture is a nine-slice per corner radius (`rimFor`), so one picture serves every panel with those corners. Glass that bends wears it
// too until its first frame is drawn.

/** The light comes from 45° (Kyant's highlight angle): it lights the rim where the normal is along it, either way. */
const LIGHT_ANGLE = (45 * Math.PI) / 180;
/** The rim is half a point wide on each side of the outline, clipped to the inside (Kyant: `ceil(0.5 dp) · 2` device px stroked, its half in). */
const RIM_POINTS = 0.5;

/** Corner radii, top-left, top-right, bottom-right, bottom-left (Kyant's order). */
type Radii = readonly [number, number, number, number];

/** Kyant's `sdRoundedRect`: the signed distance to a rounded rect of half size (hx, hy) and corner `radius`, about its centre. */
function sdRoundedRect(x: number, y: number, hx: number, hy: number, radius: number): number {
  const cx = Math.abs(x) - (hx - radius);
  const cy = Math.abs(y) - (hy - radius);
  const outside = Math.hypot(Math.max(cx, 0), Math.max(cy, 0)) - radius;
  const inside = Math.min(Math.max(cx, cy), 0);
  return outside + inside;
}

/** Kyant's `gradSdRoundedRect`: the outward normal, the corner taken as `radius` (1.5× the real one, so the light turns smoothly), written
 * to `normal` (no allocation: it runs for every pixel of a picture). */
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
 * A picture made once per key and kept: in memory, and in the page's storage so the next visit draws its rim whole from its first frame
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
    for (const k of keys.slice(0, Math.max(0, keys.length - STORE_MAX + 1))) store.removeItem(k);
    store.setItem(STORE + key, made);
  } catch {
    // Full or refused: memory only.
  }
  return made;
}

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
  const line = Math.max(1, Math.ceil(RIM_POINTS * dpr));
  const hx = vw / 2;
  const hy = vh / 2;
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
 * The rim of a rounded rect with corners `radii`, as a nine-slice: its corners as drawn, its sides one pixel that stretches. Drawn at the
 * device's pixels. `w` and `h` are the panel's, which bound how far a corner's light turns and how large the picture need be.
 */
function rimFor(w: number, h: number, radii: Radii, dpr: number): Rim | undefined {
  const half = Math.min(w, h) / 2;
  const turn = radii.map((r) => Math.min(r * 1.5, half));
  const reach = radii.map((r, i) => Math.ceil(Math.max(r, turn[i] as number)) + 1);
  const [tl, tr, br, bl] = reach as [number, number, number, number];
  const sides = {
    top: Math.max(tl, tr),
    right: Math.max(tr, br),
    bottom: Math.max(br, bl),
    left: Math.max(tl, bl),
  };
  const vw = Math.min(w, sides.left + sides.right + 1);
  const vh = Math.min(h, sides.top + sides.bottom + 1);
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

let sizes: ResizeObserver | undefined;
/** What each glass's rim was last drawn for, so a change that alters nothing does no work. */
const drawnFor = new WeakMap<HTMLElement, string>();
const pending = new Set<HTMLElement>();
let settleRims: ReturnType<typeof setTimeout> | undefined;

/** Gives `e` its rim for the size and corners it has now. */
function drawRim(e: HTMLElement): void {
  // A view that left the page is let go; a button in a group draws nothing of its own (the group's island does).
  if (
    !e.isConnected ||
    !e.classList.contains('bl-glass') ||
    e.parentElement?.classList.contains('bl-button-group')
  ) {
    sizes?.unobserve?.(e);
    if (e.parentElement?.classList.contains('bl-button-group')) unmount(e);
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
  const key = `${w}x${h}r${radii.join('-')}@${dpr}`;
  if (drawnFor.get(e) === key) return;
  drawnFor.set(e, key);
  const rim = rimFor(w, h, radii, dpr);
  if (rim) {
    e.style.setProperty('--bl-rim', rim.url);
    e.style.setProperty('--bl-rim-slice', rim.slice);
    e.style.setProperty('--bl-rim-width', rim.width);
  }
}

function measure(): void {
  settleRims = undefined;
  for (const e of pending) {
    pending.delete(e);
    drawRim(e);
  }
}

/**
 * Follows a glass's size with one shared ResizeObserver, for its rim. Its first size is drawn at once (the observer reports it before that
 * frame is painted); a later change once it has settled, never every frame of a resize.
 */
function observe(e: HTMLElement): void {
  const w = win();
  if (!w || typeof ResizeObserver !== 'function') return;
  sizes ??= new ResizeObserver((entries) => {
    let later = false;
    for (const entry of entries) {
      const target = entry.target as HTMLElement;
      if (!drawnFor.has(target)) drawRim(target);
      else {
        pending.add(target);
        later = true;
      }
    }
    if (!later) return;
    if (settleRims !== undefined) clearTimeout(settleRims);
    settleRims = setTimeout(measure, SETTLE_MS);
  });
  drawnFor.delete(e);
  sizes.observe(e);
}
