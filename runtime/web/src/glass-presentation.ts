// A namespace belongs to one authored view instance. Never match unrelated controls by DOM ID.
import { aliaLightFrame, holdAliaLight, mountMorphLight, type MorphOutline } from './alia-light';
import { backdropOpacity, cubicBezier } from './backdrop';
import { $v, effect, onCleanup, type Value } from './reactive';

export { cubicBezier };

export interface GlassIdentity {
  id: Value<string>;
  namespace: Value<object>;
}

const namespaces = new WeakMap<object, Map<string, Set<HTMLElement>>>();

// A menu selection offers its surface to its own sheet until the first paint.
// Other choices close normally without cloning any of the menu's rows.
const registered = new WeakSet<HTMLElement>();
const chosen = new WeakMap<HTMLElement, HTMLElement>();

export function offerMenuOrigin(trigger: HTMLElement, panel: HTMLElement): void {
  let source: HTMLElement | null = trigger;
  while (source && !registered.has(source)) source = source.parentElement;
  const win = panel.ownerDocument.defaultView;
  if (!source || !win || win.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const owner = source;
  chosen.set(owner, panel);
  win.requestAnimationFrame(() =>
    win.requestAnimationFrame(() => {
      if (chosen.get(owner) === panel) chosen.delete(owner);
    }),
  );
}

function menuFace(menu: HTMLElement, bounds: DOMRect, style: CSSStyleDeclaration): HTMLElement {
  // Only inert ink passes to the sheet, with no floating transform or controls.
  const face = menu.ownerDocument.createElement('div');
  face.className = 'bl-menu';
  face.classList.toggle('bl-menu-prominent', menu.classList.contains('bl-menu-prominent'));
  face.inert = true;
  face.setAttribute('aria-hidden', 'true');
  for (const list of menu.querySelectorAll<HTMLElement>(':scope > .bl-menu-list')) {
    if (list.hidden) continue;
    const copy = list.cloneNode(true) as HTMLElement;
    for (const child of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) {
      child.removeAttribute('id');
      child.removeAttribute('role');
      child.removeAttribute('aria-label');
      child.removeAttribute('tabindex');
    }
    face.append(copy);
    copy.scrollTop = list.scrollTop;
  }
  // The floating panel's inset includes its transparent border. Read both
  // this custom property and the actual fill from its painted glass.
  face.style.boxSizing = 'border-box';
  // A real 1px border can occupy a fraction of a CSS pixel at a noninteger
  // device scale. Include it so a label that just fits never rewraps.
  face.style.border = '1px solid transparent';
  face.style.padding = `calc(${style.getPropertyValue('--bl-shape-inset') || '1px'} - 1px)`;
  face.style.color = style.color;
  face.style.width = `${bounds.width}px`;
  face.style.height = `${bounds.height}px`;
  menu.style.visibility = 'hidden';
  return face;
}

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
    registered.add(source);
    onCleanup(() => {
      controls.delete(source);
      registered.delete(source);
      chosen.delete(source);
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

// ---- matched geometry: the view that unfolds --------------------------------------------------------------------------
//
// `.matchedGeometry(id, in: scope)` marks a view as the one of its id that a matched sheet unfolds: in the control (the ring's
// picture in a tray tile) it is where the morph leaves from, and in a clear sheet (`.presentationBackground(.transparent)`) it
// is what grows, alone, from there to its own place (a story's card), the sheet's other views fading in around it. A sheet
// unfolds the view inside it that shares its `glassID`'s id: the two ends need not share a namespace across the presentation.

const geometries = new Map<string, Set<HTMLElement>>();

export function registerMatchedGeometry(view: HTMLElement, identity: GlassIdentity): void {
  effect(() => {
    $v(identity.namespace);
    const id = $v(identity.id);
    let views = geometries.get(id);
    if (!views) {
      views = new Set();
      geometries.set(id, views);
    }
    views.add(view);
    onCleanup(() => {
      views.delete(view);
      if (!views.size) geometries.delete(id);
    });
  });
}

/** The view of `id` marked inside `within`, the last connected one. */
function matchedIn(within: HTMLElement, id: string | undefined): HTMLElement | undefined {
  if (id === undefined) return;
  const views = geometries.get(id);
  return (
    views &&
    Array.from(views)
      .reverse()
      .find((view) => view.isConnected && view !== within && within.contains(view))
  );
}

/** A box's corner in px, a circle's half its side. */
function cornerOf(view: HTMLElement, rect: Rect): number {
  const half = Math.min(rect.width, rect.height) / 2;
  // A ring's own box may be square while its disc (a view inside it, as large as most of it) is round: the roundest of them.
  let best = 0;
  const nodes = [view, ...Array.from(view.querySelectorAll<HTMLElement>('*')).slice(0, 24)];
  for (const node of nodes) {
    const box = node === view ? rect : node.getBoundingClientRect();
    if (box.width < rect.width * 0.7) continue;
    const value = getComputedStyle(node).borderTopLeftRadius;
    const radius = value.endsWith('%')
      ? (Number.parseFloat(value) / 100) * Math.min(box.width, box.height)
      : Number.parseFloat(value) || 0;
    best = Math.max(best, Math.min(radius, half));
  }
  return best;
}

/**
 * The card at `p` of its morph (0 on the control, 1 at its own place): moved and scaled about its middle to cover the
 * control, clipped to the control's box at its corner, the clip opening and the corner easing to the card's own as `p` grows.
 */
export function matchedCardFrame(
  origin: Rect,
  card: Rect,
  originCorner: number,
  cardCorner: number,
  p: number,
) {
  const t = clamp01(p);
  const cover = Math.max(origin.width / card.width, origin.height / card.height);
  const scale = cover + (1 - cover) * t;
  const dx = (origin.x + origin.width / 2 - (card.x + card.width / 2)) * (1 - t);
  const dy = (origin.y + origin.height / 2 - (card.y + card.height / 2)) * (1 - t);
  const insetX = Math.max(0, (card.width - origin.width / cover) / 2) * (1 - t);
  const insetY = Math.max(0, (card.height - origin.height / cover) / 2) * (1 - t);
  const shown = Math.min(card.width - insetX * 2, card.height - insetY * 2);
  const radius = Math.min(
    (originCorner + (cardCorner - originCorner) * t) / Math.max(scale, 1e-3),
    shown / 2,
  );
  // `+ 0`: no negative zero at rest.
  return { dx: dx + 0, dy: dy + 0, scale, insetX: insetX + 0, insetY: insetY + 0, radius };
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
// as the sheet settles. The backdrop is every overlay's and fades on its own timing over the whole window (`backdrop.ts`), never
// with `p`: only the sheet unfolds from the control.

const ENTER_MS = 280;
// Match the native contour's smoothstep when the origin is already an open
// surface. A button's fast initial expansion skips the overlap with the rows.
const MENU_ENTER_MS = 320;
const MENU_CURVE = [1 / 3, 0, 2 / 3, 1] as const;
const EXIT_MS = 220;
const CURVE = [0.2, 0, 0, 1] as const;
/** A matched card's run, the media viewer's (`OPEN_DURATION`, `CLOSE_DURATION`, a cubic ease out and in). */
const CARD_OPEN_MS = 300;
const CARD_CLOSE_MS = 280;
const CARD_OPEN_CURVE = [0.33, 1, 0.68, 1] as const;
const CARD_CLOSE_CURVE = [0.32, 0, 0.67, 0] as const;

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
  originRadius = Math.min(origin.width, origin.height) / 2,
): MorphOutline {
  const p = clamp01(progress);
  const { width, height } = outlinedSheetFrame(origin, card, p);
  // By the time the destination material appears its own corners coincide with the physical edge.
  const cornerMix = smoothStep(p / 0.42);
  const start = originRadius;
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
  for (const part of face.querySelectorAll(':scope > svg, :scope > .bl-button-decoration'))
    part.remove();
  // Its lights are its own layer (`::after`): the copy carries neither.
  face.classList.remove('bl-sheet-glass-origin', 'bl-glass', 'bl-alia-lit', 'bl-alia-voiced');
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

interface CardMorph {
  card: HTMLElement;
  panel: HTMLElement;
  root: HTMLElement | null;
  backdrop: HTMLElement | null;
  origin: Rect;
  rect: Rect;
  originCorner: number;
  cardCorner: number;
  /** The sheet's views around the card, which fade in as it grows. */
  around: HTMLElement[];
  /** The control's view the card leaves from, hidden while the card stands in for it. */
  from: HTMLElement;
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
  menuRadius?: number;
  light?: ReturnType<typeof mountMorphLight>;
  decoration?: HTMLElement;
  lit: boolean;
}

export function sheetGlassMotion() {
  let source: HTMLElement | undefined;
  let matched: HTMLElement | null | undefined;
  let morph: Morph | undefined;
  let cardMorph: CardMorph | undefined;
  let clock: Animation | undefined;
  let frame = 0;
  let started: number | undefined;
  /** Where the morph is (0 the control, 1 the sheet), and the run that moves it. */
  let progress = 0;
  let run:
    | {
        from: number;
        to: number;
        duration: number;
        curve: readonly [number, number, number, number];
      }
    | undefined;
  /** The backdrop's opacity, and the fade that moves it (in or out, `backdropOpacity`), apart from the morph. */
  let backdrop = 0;
  let fade = { from: 0, to: 0 };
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
    const c = cardMorph;
    cardMorph = undefined;
    if (c) {
      for (const name of ['transform', 'transform-origin', 'clip-path', 'will-change'])
        c.card.style.removeProperty(name);
      for (const view of c.around) view.style.removeProperty('opacity');
      c.from.style.removeProperty('visibility');
      c.backdrop?.style.removeProperty('opacity');
    }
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
    m.panel.classList.remove('bl-sheet-morph', 'bl-sheet-menu-glass');
    for (const name of [
      'transform',
      '--bl-morph-inset',
      '--bl-morph-radii',
      '--bl-morph-scale',
      '--bl-morph-content',
      '--bl-morph-tint',
      '--bl-morph-tint-color',
      '--glass-presence',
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
  function begin(control: HTMLElement, panel: HTMLElement, opening: boolean): Morph | undefined {
    const root = panel.parentElement;
    root?.classList.add('bl-sheet-glass-matched');
    matched = root;
    const offered = opening ? chosen.get(control) : undefined;
    const menu = offered?.isConnected ? offered : undefined;
    chosen.delete(control);
    const from = (menu ?? control).getBoundingClientRect();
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
    const style = getComputedStyle(menu ?? control, '::before');
    const fill = style.backgroundColor;
    const filter = menu && style.backdropFilter;
    const lit = control.classList.contains('bl-alia-lit');
    const face = menu ? menuFace(menu, from, style) : faceOf(control, origin.width, origin.height);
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
    if (filter && filter !== 'none') panel.classList.add('bl-sheet-menu-glass');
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
      menuRadius: menu ? Number.parseFloat(style.borderTopLeftRadius) || 0 : undefined,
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

  /**
   * A clear sheet's card morph: the view inside `panel` that shares the sheet's id grows alone from the control's view of that
   * id (or the control) to its own place; none when the sheet has no such view.
   */
  function beginCard(
    control: HTMLElement,
    panel: HTMLElement,
    id: string | undefined,
  ): CardMorph | undefined {
    const root = panel.parentElement;
    if (!root?.classList.contains('bl-sheet-clear')) return;
    const card = matchedIn(panel, id);
    if (!card) return;
    const from = matchedIn(control, id) ?? control;
    // Matched before it is measured: the sheet's own way in (rising from the bottom) is off, so the card is where it rests.
    root.classList.add('bl-sheet-glass-matched');
    matched = root;
    const a = from.getBoundingClientRect();
    const b = card.getBoundingClientRect();
    if (!a.width || !a.height || !b.width || !b.height) return;
    const origin = { x: a.left, y: a.top, width: a.width, height: a.height };
    const rect = { x: b.left, y: b.top, width: b.width, height: b.height };
    // Every view of the sheet beside the card's line of ancestors fades in around it.
    const around: HTMLElement[] = [];
    for (let view: HTMLElement | null = card; view && view !== panel; view = view.parentElement) {
      const parent: HTMLElement | null = view.parentElement;
      if (!parent) break;
      for (const sibling of Array.from(parent.children) as HTMLElement[])
        if (sibling !== view && !sibling.classList.contains('bl-sheet-toolbar'))
          around.push(sibling);
    }
    card.style.transformOrigin = '50% 50%';
    card.style.willChange = 'transform, clip-path';
    from.style.visibility = 'hidden';
    return {
      card,
      panel,
      root,
      backdrop: root.querySelector<HTMLElement>(':scope > .bl-dialog-backdrop'),
      origin,
      rect,
      originCorner: cornerOf(from, origin),
      cardCorner: cornerOf(card, rect),
      around,
      from,
    };
  }

  function drawCard(c: CardMorph, p: number) {
    const f = matchedCardFrame(c.origin, c.rect, c.originCorner, c.cardCorner, p);
    const px = (n: number) => `${Math.round(n * 100) / 100}px`;
    c.card.style.transform = `translate(${px(f.dx)}, ${px(f.dy)}) scale(${f.scale})`;
    c.card.style.clipPath =
      p >= 1 ? '' : `inset(${px(f.insetY)} ${px(f.insetX)} round ${px(f.radius)})`;
    // The views around the card come in over the second half of the run, and leave over the first half of the way back.
    const around = String(smoothStep((p - 0.5) / 0.5));
    for (const view of c.around) view.style.opacity = around;
  }

  function draw(m: Morph, p: number) {
    const f = outlinedSheetFrame(m.origin, m.card, p);
    const g = originSheetOutline(m.origin, m.card, p, m.corners, m.menuRadius);
    const x = (m.card.width - g.width) / 2;
    const y = (m.card.height - g.height) / 2;
    const sx = g.width / m.card.width;
    const sy = g.height / m.card.height;
    // A photograph covers the outline at each frame. Regular content fits inside.
    const scale = m.root?.classList.contains('bl-sheet-bleed')
      ? Math.max(sx, sy)
      : Math.min(1, sx, sy);
    const exposure = outlinedSheetExposure(p);
    const panel = m.panel.style;
    panel.setProperty('transform', `translate(${f.translateX}px, ${f.translateY}px)`);
    panel.setProperty('--bl-morph-inset', `${y}px ${x}px`);
    panel.setProperty(
      '--bl-morph-radii',
      `${g.topLeft}px ${g.topRight}px ${g.bottomRight}px ${g.bottomLeft}px`,
    );
    panel.setProperty('--bl-morph-scale', String(scale));
    const menu = m.menuRadius !== undefined;
    panel.setProperty('--bl-morph-content', String(menu ? smoothStep(p / 0.65) : exposure.content));
    panel.setProperty('--bl-morph-tint', String(menu ? 1 - smoothStep(p / 0.72) : exposure.tint));
    panel.setProperty('--glass-presence', String(exposure.material));
    // Above the sheet: the outline's own layer, in the window, where the live outline is.
    const left = m.card.x + f.translateX + x;
    const top = m.card.y + f.translateY + y;
    const layer = m.outline.style;
    layer.left = `${left}px`;
    layer.top = `${top}px`;
    layer.width = `${g.width}px`;
    layer.height = `${g.height}px`;
    layer.opacity = menu ? '1' : String(smoothStep((1 - p) / 0.55));
    if (menu) {
      layer.overflow = 'hidden';
      layer.borderRadius = `${g.topLeft}px ${g.topRight}px ${g.bottomRight}px ${g.bottomLeft}px`;
      m.face.style.transform = `translate(${(m.origin.width - g.width) / 2}px, ${(m.origin.height - g.height) / 2}px)`;
    }
    m.face.style.opacity = String(
      menu ? 1 - smoothStep((p - 0.2) / 0.65) : Math.max(0, 1 - p / 0.055),
    );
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
    const c = cardMorph;
    const r = run;
    if ((!m && !c) || !r || !clock) return;
    // The run's time is the page's own clock from the first frame drawn: the document timeline's time is the frame's
    // start, which a long task before the frame (the sheet's mount or teardown) leaves behind, so a run timed by it had
    // spent that task before its first frame (measured on the Pixel: a 220 ms close showed 135 ms).
    const now = performance.now();
    started ??= now;
    const elapsed = now - started;
    const t = r.duration > 0 ? clamp01(elapsed / r.duration) : 1;
    const [x1, y1, x2, y2] = r.curve;
    progress = r.from + (r.to - r.from) * cubicBezier(x1, y1, x2, y2, t);
    if (m) draw(m, progress);
    if (c) drawCard(c, progress);
    backdrop = backdropOpacity(fade.from, fade.to, elapsed);
    (m ?? c)?.backdrop?.style.setProperty('opacity', String(backdrop));
    if (t < 1) {
      clock.currentTime = elapsed;
      frame = requestAnimationFrame(tick);
    } else clock.finish();
  }

  /** Runs the morph from where it is to `to` (1 open, 0 closed), over the opening's or the closing's length. */
  function go(to: number): Animation | undefined {
    const m = morph;
    const c = cardMorph;
    if (!m && !c) return;
    if (frame) cancelAnimationFrame(frame);
    clock?.cancel();
    // A card grows as the media viewer's picture does (`gallery.ts`: 300 ms out on a cubic ease-out, 280 ms back on a cubic
    // ease-in), so a story and a post's picture open and close alike; a sheet unfolds on the outlined presentation's timing.
    const menu = m?.menuRadius !== undefined;
    const enter = menu ? MENU_ENTER_MS : ENTER_MS;
    const duration = c ? (to === 1 ? CARD_OPEN_MS : CARD_CLOSE_MS) : to === 1 ? enter : EXIT_MS;
    const curve = c ? (to === 1 ? CARD_OPEN_CURVE : CARD_CLOSE_CURVE) : menu ? MENU_CURVE : CURVE;
    run = { from: progress, to, duration, curve };
    fade = { from: backdrop, to };
    // The run's clock, held and moved by `tick` (its `finished` is what the dialog waits for before it unmounts). It
    // starts on the first frame drawn after this call, as the original's timing started on the UI thread's next frame.
    started = undefined;
    const effect = new KeyframeEffect(null, null, { duration, fill: 'forwards' });
    const panel = (m ?? c)?.panel as HTMLElement;
    const current = new Animation(effect, panel.ownerDocument.timeline);
    clock = current;
    current.pause();
    if (m) draw(m, progress);
    if (c) drawCard(c, progress);
    (m ?? c)?.backdrop?.style.setProperty('opacity', String(backdrop));
    frame = requestAnimationFrame(tick);
    void current.finished.then(
      () => {
        if (clock !== current) return;
        progress = to;
        if (m) draw(m, to);
        if (c) drawCard(c, to);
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
    if ((morph ?? cardMorph)?.panel !== target) {
      teardown();
      // A closing sheet folds back into the control where it is now (it may have moved or resized).
      progress = show ? 0 : 1;
      backdrop = progress;
      // A clear sheet with a view of the sheet's id unfolds that view alone; any other unfolds the sheet.
      cardMorph = beginCard(control, target, identity ? $v(identity.id) : undefined);
      if (!cardMorph) morph = begin(control, target, show);
      if (!morph && !cardMorph) {
        release();
        return;
      }
    }
    // The control gives its place to the sheet; a card morph hides only the view it leaves from.
    if (!cardMorph) control.classList.add('bl-sheet-glass-origin');
    return go(show ? 1 : 0);
  }

  return { play, release };
}
