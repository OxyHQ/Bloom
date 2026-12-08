// A namespace belongs to one authored view instance. Never match unrelated controls by DOM ID.
import { aliaLightFrame, holdAliaLight, mountMorphLight, type MorphOutline } from './alia-light';
import { $v, effect, onCleanup, type Value } from './reactive';

export interface GlassIdentity {
  id: Value<string>;
  namespace: Value<object>;
}

const namespaces = new WeakMap<object, Map<string, Set<HTMLElement>>>();

export function registerGlassSource(source: HTMLElement, identity: GlassIdentity): void {
  effect(() => {
    const namespace = $v(identity.namespace);
    const id = $v(identity.id);
    let members = namespaces.get(namespace);
    if (!members) {
      members = new Map();
      namespaces.set(namespace, members);
    }
    let controls = members.get(id);
    if (!controls) {
      controls = new Set();
      members.set(id, controls);
    }
    controls.add(source);
    onCleanup(() => {
      controls.delete(source);
      if (!controls.size) members.delete(id);
    });
  });
}

function findSource(identity?: GlassIdentity): HTMLElement | undefined {
  if (!identity) return;
  const matches = namespaces.get($v(identity.namespace))?.get($v(identity.id));
  return (
    matches &&
    Array.from(matches)
      .reverse()
      .find((node) => node.isConnected)
  );
}

// Two layers may have been presented from the same live control. The last one restores it.
const presentations = new WeakMap<HTMLElement, number>();

// ---- the matched morph: Bloom's `OriginSheetCard` and `origin-sheet-transform.ts`, on the DOM -----------------------------
//
// `BottomSheet().glassID(id, in: scope).glassTransition(.matchedGeometry)`: the control unfolds into the sheet and the sheet
// folds back into it, as Bloom's React sheet drew the outlined presentation the Ask Alia launcher used. One progress `p`
// (0 the control, 1 the sheet) runs over 280 ms opening and 220 ms closing, on `cubic-bezier(0.2, 0, 0, 1)`, and every
// layer reads it: the panel travels from the control's centre to its own, its material is a rounded rectangle whose edges
// and corners follow `p` from the control's capsule to the panel's corners, the content scales inside it and fades in late,
// the control's fill hands over to the material, and above it the control's own face (its label, as it was when pressed)
// fades in the first 5.5 % while its light (Alia's, held at the frame it showed) runs along the growing outline and fades
// as the sheet settles. The backdrop follows `p`.

const ENTER_MS = 280;
const EXIT_MS = 220;
const CURVE = [0.2, 0, 0, 1] as const;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
type Corners = readonly [number, number, number, number];

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function smoothStep(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

/** CSS's `cubic-bezier(x1, y1, x2, y2)` at `t` (the browser's solver: Newton's steps, then bisection). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number, t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const x = (u: number) => ((ax * u + bx) * u + cx) * u;
  const dx = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  let u = t;
  for (let i = 0; i < 8; i++) {
    const error = x(u) - t;
    if (Math.abs(error) < 1e-7) return ((ay * u + by) * u + cy) * u;
    const slope = dx(u);
    if (Math.abs(slope) < 1e-6) break;
    u -= error / slope;
  }
  let lo = 0;
  let hi = 1;
  u = t;
  while (lo < hi) {
    const value = x(u);
    if (Math.abs(value - t) < 1e-7) break;
    if (t > value) lo = u;
    else hi = u;
    u = (lo + hi) / 2;
    if (hi - lo < 1e-7) break;
  }
  return ((ay * u + by) * u + cy) * u;
}

/** Every edge follows the same progress between the two rectangles; the content scales uniformly inside them. */
export function outlinedSheetFrame(origin: Rect, card: Rect, progress: number) {
  const p = clamp01(progress);
  const initialScale = Math.min(origin.width / card.width, origin.height / card.height, 1);
  return {
    width: origin.width + (card.width - origin.width) * p,
    height: origin.height + (card.height - origin.height) * p,
    translateX: (origin.x + origin.width / 2 - card.x - card.width / 2) * (1 - p),
    translateY: (origin.y + origin.height / 2 - card.y - card.height / 2) * (1 - p),
    scale: initialScale + (1 - initialScale) * p,
  };
}

/** The live outline: the frame's size, its corners from the control's capsule to the panel's (`[tl, tr, bl, br]`). */
export function originSheetOutline(
  origin: Rect,
  card: Rect,
  progress: number,
  corners: Corners,
): MorphOutline {
  const p = clamp01(progress);
  const { width, height } = outlinedSheetFrame(origin, card, p);
  // By the time the destination material appears its own corners coincide with the physical edge.
  const cornerMix = smoothStep(p / 0.42);
  const start = Math.min(origin.width, origin.height) / 2;
  const [tl, tr, bl, br] = corners.map((target) =>
    Math.max(0, start + (target - start) * cornerMix),
  );
  const fit = Math.min(
    1,
    width / ((tl ?? 0) + (tr ?? 0)),
    width / ((bl ?? 0) + (br ?? 0)),
    height / ((tl ?? 0) + (bl ?? 0)),
    height / ((tr ?? 0) + (br ?? 0)),
  );
  return {
    width,
    height,
    topLeft: (tl ?? 0) * fit,
    topRight: (tr ?? 0) * fit,
    bottomLeft: (bl ?? 0) * fit,
    bottomRight: (br ?? 0) * fit,
  };
}

/** The destination is laid under the source before its tint lifts; the text shows once the panel can carry it. */
export function outlinedSheetExposure(progress: number) {
  return {
    material: smoothStep((progress - 0.42) / 0.19),
    tint: 1 - smoothStep((progress - 0.61) / 0.23),
    content: smoothStep((progress - 0.37) / 0.49),
  };
}

/** A copy of the control's face for the morph: its label as it shows now (moving ink included), with no fill or light. */
function faceOf(control: HTMLElement, width: number, height: number): HTMLElement {
  const face = control.cloneNode(true) as HTMLElement;
  // The ink as it is drawn this frame, a running transition's included, so the face starts where the control was.
  const from = [control, ...Array.from(control.querySelectorAll<HTMLElement>('*'))];
  const to = [face, ...Array.from(face.querySelectorAll<HTMLElement>('*'))];
  const view = control.ownerDocument.defaultView;
  for (const [i, node] of from.entries()) {
    const copy = to[i];
    if (!copy || !view) continue;
    const shown = view.getComputedStyle(node);
    copy.style.translate = shown.translate;
    copy.style.opacity = shown.opacity;
    copy.style.transition = 'none';
    if (shown.maskPosition) copy.style.maskPosition = shown.maskPosition;
  }
  for (const part of face.querySelectorAll(
    ':scope > .bl-alia-light, :scope > svg, :scope > .bl-button-decoration',
  ))
    part.remove();
  face.classList.remove('bl-sheet-glass-origin', 'bl-material', 'bl-alia-lit');
  face.removeAttribute('id');
  face.removeAttribute('tabindex');
  face.setAttribute('aria-hidden', 'true');
  face.inert = true;
  face.style.width = `${width}px`;
  face.style.height = `${height}px`;
  face.style.flex = 'none';
  face.style.background = 'transparent';
  face.style.boxShadow = 'none';
  face.style.borderColor = 'transparent';
  face.style.opacity = '1';
  return face;
}

interface Morph {
  control: HTMLElement;
  panel: HTMLElement;
  root: HTMLElement | null;
  backdrop: HTMLElement | null;
  origin: Rect;
  card: Rect;
  corners: Corners;
  tint: HTMLElement;
  outline: HTMLElement;
  face: HTMLElement;
  light?: ReturnType<typeof mountMorphLight>;
  decoration?: HTMLElement;
  lit: boolean;
}

export function sheetGlassMotion() {
  let source: HTMLElement | undefined;
  let matched: HTMLElement | null | undefined;
  let morph: Morph | undefined;
  let clock: Animation | undefined;
  let frame = 0;
  let started: number | undefined;
  /** Where the morph is (0 the control, 1 the sheet), and the run that moves it. */
  let progress = 0;
  let run: { from: number; to: number; duration: number } | undefined;
  let preference: MediaQueryList | undefined;
  const onPreference = () => {
    if (preference?.matches) release();
  };

  function teardown() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    clock?.cancel();
    clock = undefined;
    run = undefined;
    const m = morph;
    morph = undefined;
    if (!m) return;
    m.light?.remove();
    m.outline.remove();
    m.tint.remove();
    if (m.decoration) {
      if (m.decoration.isConnected) m.decoration.hidePopover?.();
      m.decoration.removeAttribute('popover');
      for (const name of ['--bl-handoff-width', '--bl-handoff-height', 'transform', 'opacity'])
        m.decoration.style.removeProperty(name);
    }
    m.panel.classList.remove('bl-sheet-morph');
    for (const name of [
      'transform',
      '--bl-morph-inset',
      '--bl-morph-radii',
      '--bl-morph-scale',
      '--bl-morph-content',
      '--bl-morph-tint',
      '--bl-morph-tint-color',
      '--bloom-surface-presence',
    ])
      m.panel.style.removeProperty(name);
    for (const child of Array.from(m.panel.children) as HTMLElement[])
      child.style.removeProperty('transform-origin');
    m.backdrop?.style.removeProperty('opacity');
  }

  function release() {
    teardown();
    preference?.removeEventListener?.('change', onPreference);
    preference = undefined;
    if (source) {
      const left = (presentations.get(source) ?? 1) - 1;
      if (left) presentations.set(source, left);
      else {
        presentations.delete(source);
        source.classList.remove('bl-sheet-glass-origin');
        holdAliaLight(source, false);
      }
    }
    source = undefined;
    matched?.classList.remove('bl-sheet-glass-matched');
    matched = undefined;
  }

  /** The layers of a morph between `control` and `panel`, measured where both rest now. */
  function begin(control: HTMLElement, panel: HTMLElement): Morph | undefined {
    const root = panel.parentElement;
    root?.classList.add('bl-sheet-glass-matched');
    matched = root;
    const from = control.getBoundingClientRect();
    const to = panel.getBoundingClientRect();
    if (!from.width || !from.height || !to.width || !to.height) return;
    const shown = getComputedStyle(panel);
    const corner = (value: string) => Number.parseFloat(value) || 0;
    const corners: Corners = [
      corner(shown.borderTopLeftRadius),
      corner(shown.borderTopRightRadius),
      corner(shown.borderBottomLeftRadius),
      corner(shown.borderBottomRightRadius),
    ];
    const origin = { x: from.left, y: from.top, width: from.width, height: from.height };
    const card = { x: to.left, y: to.top, width: to.width, height: to.height };
    // The control's fill, which the material takes over (the glass's own body, `::before`).
    const fill = getComputedStyle(control, '::before').backgroundColor;
    const lit = control.classList.contains('bl-alia-lit');
    const face = faceOf(control, origin.width, origin.height);
    const tint = panel.ownerDocument.createElement('span');
    tint.className = 'bl-sheet-morph-tint';
    tint.setAttribute('aria-hidden', 'true');
    panel.prepend(tint);
    const outline = panel.ownerDocument.createElement('span');
    outline.className = 'bl-sheet-morph-outline';
    outline.setAttribute('aria-hidden', 'true');
    outline.append(face);
    (root ?? panel).append(outline);
    panel.classList.add('bl-sheet-morph');
    panel.style.setProperty('--bl-morph-tint-color', fill || 'transparent');
    // Each piece of the content scales about the panel's centre.
    for (const child of Array.from(panel.children) as HTMLElement[]) {
      if (child === tint) continue;
      child.style.transformOrigin = `${card.width / 2 - child.offsetLeft}px ${card.height / 2 - child.offsetTop}px`;
    }
    const m: Morph = {
      control,
      panel,
      root,
      backdrop: root?.querySelector<HTMLElement>(':scope > .bl-dialog-backdrop') ?? null,
      origin,
      card,
      corners,
      tint,
      outline,
      face,
      lit,
    };
    if (lit) {
      m.light = mountMorphLight(outline, aliaLightFrame(control), origin.height);
      holdAliaLight(control, true);
    }
    // The control's own decoration (a voice light) keeps its inherited theme and animations: lifted into the top layer,
    // it paints past the hidden control and the sheet's clip, at its own size on the outline's trailing edge.
    const decoration = control.querySelector<HTMLElement>(':scope > .bl-button-decoration');
    if (decoration && typeof decoration.showPopover === 'function') {
      decoration.style.setProperty('--bl-handoff-width', `${origin.width}px`);
      decoration.style.setProperty('--bl-handoff-height', `${origin.height}px`);
      decoration.setAttribute('popover', 'manual');
      decoration.showPopover();
      m.decoration = decoration;
    }
    return m;
  }

  function draw(m: Morph, p: number) {
    const f = outlinedSheetFrame(m.origin, m.card, p);
    const g = originSheetOutline(m.origin, m.card, p, m.corners);
    const x = (m.card.width - g.width) / 2;
    const y = (m.card.height - g.height) / 2;
    const scale = Math.min(1, g.width / m.card.width, g.height / m.card.height);
    const exposure = outlinedSheetExposure(p);
    const panel = m.panel.style;
    panel.setProperty('transform', `translate(${f.translateX}px, ${f.translateY}px)`);
    panel.setProperty('--bl-morph-inset', `${y}px ${x}px`);
    panel.setProperty(
      '--bl-morph-radii',
      `${g.topLeft}px ${g.topRight}px ${g.bottomRight}px ${g.bottomLeft}px`,
    );
    panel.setProperty('--bl-morph-scale', String(scale));
    panel.setProperty('--bl-morph-content', String(exposure.content));
    panel.setProperty('--bl-morph-tint', String(exposure.tint));
    panel.setProperty('--bloom-surface-presence', String(exposure.material));
    m.backdrop?.style.setProperty('opacity', String(p));
    // Above the sheet: the outline's own layer, in the window, where the live outline is.
    const left = m.card.x + f.translateX + x;
    const top = m.card.y + f.translateY + y;
    const layer = m.outline.style;
    layer.left = `${left}px`;
    layer.top = `${top}px`;
    layer.width = `${g.width}px`;
    layer.height = `${g.height}px`;
    layer.opacity = String(smoothStep((1 - p) / 0.55));
    m.face.style.opacity = String(Math.max(0, 1 - p / 0.055));
    m.light?.update(g);
    if (m.decoration) {
      // The voice face at its own size on the growing trailing edge, crossfading as the outline takes the light.
      const dx = left + g.width - m.origin.width;
      const dy = top + (g.height - m.origin.height) / 2;
      m.decoration.style.transform = `translate(${dx}px, ${dy}px)`;
      m.decoration.style.opacity = String(Math.max(0, 1 - p / 0.14));
    }
  }

  function tick() {
    frame = 0;
    const m = morph;
    const r = run;
    if (!m || !r || !clock) return;
    // The run's time is the page's own clock from the first frame drawn: the document timeline's time is the frame's
    // start, which a long task before the frame (the sheet's mount or teardown) leaves behind, so a run timed by it had
    // spent that task before its first frame (measured on the Pixel: a 220 ms close showed 135 ms).
    const now = performance.now();
    started ??= now;
    const elapsed = now - started;
    const t = r.duration > 0 ? clamp01(elapsed / r.duration) : 1;
    progress = r.from + (r.to - r.from) * cubicBezier(...CURVE, t);
    draw(m, progress);
    if (t < 1) {
      clock.currentTime = elapsed;
      frame = requestAnimationFrame(tick);
    } else clock.finish();
  }

  /** Runs the morph from where it is to `to` (1 open, 0 closed), over the opening's or the closing's length. */
  function go(to: number): Animation | undefined {
    const m = morph;
    if (!m) return;
    if (frame) cancelAnimationFrame(frame);
    clock?.cancel();
    const duration = to === 1 ? ENTER_MS : EXIT_MS;
    run = { from: progress, to, duration };
    // The run's clock, held and moved by `tick` (its `finished` is what the dialog waits for before it unmounts). It
    // starts on the first frame drawn after this call, as the original's timing started on the UI thread's next frame.
    started = undefined;
    const effect = new KeyframeEffect(null, null, { duration, fill: 'forwards' });
    const current = new Animation(effect, m.panel.ownerDocument.timeline);
    clock = current;
    current.pause();
    draw(m, progress);
    frame = requestAnimationFrame(tick);
    void current.finished.then(
      () => {
        if (clock !== current) return;
        progress = to;
        draw(m, to);
        // Open: the panel is the ordinary sheet again (its own paint, focus and children). Closed: the dialog unmounts and
        // `release` gives the control back.
        if (to === 1) teardown();
      },
      () => {},
    );
    return current;
  }

  function play(
    target: HTMLElement,
    identity: GlassIdentity | undefined,
    transition: string | undefined,
    show: boolean,
  ) {
    const control = findSource(identity);
    const win = target.ownerDocument.defaultView;
    const reduce = win?.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (
      !control ||
      !win ||
      transition === 'materialize' ||
      reduce?.matches ||
      typeof win.Animation !== 'function' ||
      typeof win.KeyframeEffect !== 'function'
    ) {
      release();
      return;
    }
    if (source && source !== control) release();
    if (!source) {
      source = control;
      presentations.set(control, (presentations.get(control) ?? 0) + 1);
      preference = reduce;
      preference?.addEventListener?.('change', onPreference);
    }
    if (!morph || morph.panel !== target) {
      teardown();
      // A closing sheet folds back into the control where it is now (it may have moved or resized).
      progress = show ? 0 : 1;
      morph = begin(control, target);
      if (!morph) {
        release();
        return;
      }
    }
    control.classList.add('bl-sheet-glass-origin');
    return go(show ? 1 : 0);
  }

  return { play, release };
}
