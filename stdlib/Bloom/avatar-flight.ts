// `AvatarFlight.bloom` on the web (the DOM renderer), the old kit's `useAvatarFlights` and `AvatarFlightLayer` (`src/avatar-flight`, the
// React kit) in the page's own means. An anchor is its content's own element (a wrapper would take it out of its parent's layout),
// registered under its key; `launch` measures each source and copies its element as it is (the picture it left as), so the source may
// go right after. The layer is a manual popover, in the page's top layer: no scroller or clipped panel cuts a flight, and no z-index
// places it. Each flight waits where it left until its target is on screen (looked for each frame, 60 at most), then flies with the
// Web Animations API on the old kit's curve: an arc bowing above the straight line, sampled into keyframes, and a merge fading over its
// last stretch. An anchor a flight leaves or lands on is hidden while it is in the air (`data-avatar-flying`, `visibility: hidden`).

/** A view as the DOM runtime hands it: its node, or a function that builds it. */
type Content = unknown;

const doc = (): Document | undefined => (globalThis as { document?: Document }).document;

const contentNode = (content: Content): Node => {
  const built = typeof content === 'function' ? (content as () => unknown)() : content;
  return (built ?? doc()?.createTextNode('')) as Node;
};

/** A box in the window's coordinates. */
export interface AvatarRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One flight as `AvatarFlightSpec.fields` writes it. */
export interface AvatarFlightSpec {
  key: string;
  from: string;
  to: string;
  arc: boolean;
  easeOut: boolean;
  duration: number;
  delay: number;
  merge: boolean;
  landingSize: number | null;
}

interface Flight {
  spec: AvatarFlightSpec;
  from: AvatarRect;
  figure: HTMLElement;
  arrived: boolean;
}

/** What the page keeps of one `AvatarFlights`. */
export interface AvatarFlightsSession {
  anchors: Map<string, HTMLElement[]>;
  flights: Flight[];
  generation: number;
  layer?: HTMLElement;
}

/** The last stretch of a merging flight, over which the avatar fades out. */
const MERGE_FADE_FROM = 0.78;
/** Frames the target may take to be on screen before its flight is given up. */
const SETTLE_FRAMES = 60;
/** Keyframes an arc is sampled into. */
const SAMPLES = 24;
const FLYING = 'data-avatar-flying';

export function avatarFlightsSession(): AvatarFlightsSession {
  return { anchors: new Map(), flights: [], generation: 0 };
}

/** The nine strings of each flight, read back. */
export function parseFlights(fields: readonly string[]): AvatarFlightSpec[] {
  const specs: AvatarFlightSpec[] = [];
  for (let i = 0; i + 8 < fields.length; i += 9) {
    const at = (n: number): string => fields[i + n] ?? '';
    const landing = at(8) ? Number(at(8)) : Number.NaN;
    specs.push({
      key: at(0),
      from: at(1),
      to: at(2),
      arc: at(3) !== 'straight',
      easeOut: at(4) === 'out',
      duration: Number(at(5)) || 0,
      delay: Number(at(6)) || 0,
      merge: at(7) === '1',
      landingSize: Number.isFinite(landing) ? landing : null,
    });
  }
  return specs;
}

/** `cubic-bezier(0.22, 1, 0.36, 1)` at `x`: the old kit's ease out. */
export function easeOut(x: number): number {
  const [x1, y1, x2, y2] = [0.22, 1, 0.36, 1];
  const at = (a: number, b: number, t: number) =>
    3 * a * (1 - t) ** 2 * t + 3 * b * (1 - t) * t * t + t ** 3;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (at(x1, x2, mid) < x) lo = mid;
    else hi = mid;
  }
  return at(y1, y2, (lo + hi) / 2);
}

/** The box at `progress` (0…1) of a flight; `arc` bows it above the straight line (the old kit's `avatarFlightPoint`). */
export function avatarFlightPoint(
  from: AvatarRect,
  to: AvatarRect,
  progress: number,
  arc: boolean,
): AvatarRect {
  const t = arc ? progress * progress * (3 - 2 * progress) : progress;
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const control = {
    x: from.x + (to.x - from.x) * 0.3,
    y: Math.min(from.y, to.y) - Math.min(110, distance * 0.22),
  };
  return {
    x: arc
      ? (1 - t) ** 2 * from.x + 2 * (1 - t) * t * control.x + t * t * to.x
      : from.x + (to.x - from.x) * t,
    y: arc
      ? (1 - t) ** 2 * from.y + 2 * (1 - t) * t * control.y + t * t * to.y
      : from.y + (to.y - from.y) * t,
    width: from.width + (to.width - from.width) * t,
    height: from.height + (to.height - from.height) * t,
  };
}

/** A merging flight's opacity at `progress`: whole until the last stretch, then fading out. */
export function mergeOpacity(progress: number): number {
  const t = progress * progress * (3 - 2 * progress);
  return t >= MERGE_FADE_FROM ? Math.max(0, (1 - t) / (1 - MERGE_FADE_FROM)) : 1;
}

/** The box a flight lands in: the target's, or a square of `size` at its centre. */
export function landingBox(target: AvatarRect, size: number | null): AvatarRect {
  if (size === null) return target;
  return {
    x: target.x + (target.width - size) / 2,
    y: target.y + (target.height - size) / 2,
    width: size,
    height: size,
  };
}

/** The keyframes of a flight from `from` to `to`, its figure drawn at `from`'s size with its top left at the window's origin. */
export function flightKeyframes(
  from: AvatarRect,
  to: AvatarRect,
  spec: AvatarFlightSpec,
): Keyframe[] {
  const frames: Keyframe[] = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const time = i / SAMPLES;
    const progress = spec.easeOut ? easeOut(time) : time;
    const p = avatarFlightPoint(from, to, progress, spec.arc);
    frames.push({
      offset: time,
      transform: `translate(${p.x}px, ${p.y}px) scale(${p.width / from.width}, ${p.height / from.height})`,
      opacity: spec.merge ? mergeOpacity(progress) : 1,
    });
  }
  return frames;
}

const measure = (element: HTMLElement | undefined): AvatarRect | null => {
  if (!element?.isConnected) return null;
  const r = element.getBoundingClientRect();
  return [r.left, r.top, r.width, r.height].every(Number.isFinite) && r.width > 0 && r.height > 0
    ? { x: r.left, y: r.top, width: r.width, height: r.height }
    : null;
};

/** The element on screen now under `key`: the last of its anchors still in the page. */
function anchorOf(session: AvatarFlightsSession, key: string): HTMLElement | undefined {
  const list = (session.anchors.get(key) ?? []).filter((e) => e.isConnected);
  session.anchors.set(key, list);
  return list[list.length - 1];
}

/** Whether a flight still in the air leaves or lands on `key`. */
export function isFlying(session: AvatarFlightsSession, key: string): boolean {
  return session.flights.some((f) => !f.arrived && (f.spec.from === key || f.spec.to === key));
}

function paintAnchors(session: AvatarFlightsSession) {
  for (const [key, list] of session.anchors) {
    const flying = isFlying(session, key);
    for (const element of list) element.toggleAttribute(FLYING, flying);
  }
}

export function avatarAnchorSurface(
  session: AvatarFlightsSession,
  key: string,
  content: Content,
): Node {
  let node = contentNode(content);
  if (!(node instanceof HTMLElement)) {
    const box = doc()?.createElement('div');
    if (!box) return node;
    box.append(node);
    node = box;
  }
  const element = node as HTMLElement;
  element.setAttribute('data-avatar-anchor', key);
  const list = session.anchors.get(key) ?? [];
  list.push(element);
  session.anchors.set(key, list);
  element.toggleAttribute(FLYING, isFlying(session, key));
  return element;
}

const LAYER_STYLE =
  'position:fixed;inset:0;width:auto;height:auto;margin:0;padding:0;border:0;background:transparent;overflow:visible;pointer-events:none;';

export function avatarFlightSurface(session: AvatarFlightsSession): Node {
  const d = doc();
  if (!d) return contentNode(null);
  const layer = d.createElement('div');
  layer.className = 'bl-avatar-flights';
  layer.setAttribute('popover', 'manual');
  layer.setAttribute('aria-hidden', 'true');
  layer.setAttribute('style', LAYER_STYLE);
  session.layer = layer;
  return layer;
}

function showLayer(layer: HTMLElement) {
  const popover = layer as HTMLElement & { showPopover?: () => void };
  try {
    if (!layer.matches?.(':popover-open')) popover.showPopover?.();
  } catch {
    // A layer not in the page yet, or a browser with no popovers: it draws in place.
  }
}

function hideLayer(layer: HTMLElement) {
  const popover = layer as HTMLElement & { hidePopover?: () => void };
  try {
    if (layer.matches?.(':popover-open')) popover.hidePopover?.();
  } catch {
    // Nothing shown.
  }
}

function finish(session: AvatarFlightsSession) {
  for (const flight of session.flights) flight.figure.remove();
  session.flights = [];
  if (session.layer) hideLayer(session.layer);
  paintAnchors(session);
}

function arrive(session: AvatarFlightsSession, flight: Flight, generation: number) {
  if (generation !== session.generation) return;
  flight.arrived = true;
  flight.figure.remove();
  if (session.flights.every((f) => f.arrived)) finish(session);
  else paintAnchors(session);
}

const nextFrame = () =>
  new Promise<void>((resolve) => {
    const raf = (globalThis as { requestAnimationFrame?: (f: () => void) => number })
      .requestAnimationFrame;
    if (raf) raf(() => resolve());
    else setTimeout(resolve, 16);
  });

/** Flies `flight` once its target is on screen; gives it up after `SETTLE_FRAMES` frames without one. */
async function fly(session: AvatarFlightsSession, flight: Flight, generation: number) {
  for (let frame = 0; frame < SETTLE_FRAMES; frame++) {
    if (generation !== session.generation) return;
    const target = measure(anchorOf(session, flight.spec.to));
    if (target) {
      const to = landingBox(target, flight.spec.landingSize);
      const animation = flight.figure.animate?.(flightKeyframes(flight.from, to, flight.spec), {
        duration: flight.spec.duration,
        delay: flight.spec.delay,
        easing: 'linear',
        fill: 'both',
      });
      if (animation) {
        await animation.finished.catch(() => undefined);
      }
      arrive(session, flight, generation);
      return;
    }
    await nextFrame();
  }
  arrive(session, flight, generation);
}

function reducedMotion(): boolean {
  return (
    (globalThis as { matchMedia?: (q: string) => MediaQueryList }).matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches === true
  );
}

export async function avatarFlightsLaunch(
  session: AvatarFlightsSession,
  fields: readonly string[],
): Promise<boolean> {
  const generation = ++session.generation;
  finish(session);
  const specs = parseFlights(fields);
  if (reducedMotion() || specs.length === 0 || !session.layer) return false;
  const flights: Flight[] = [];
  for (const spec of specs) {
    const source = anchorOf(session, spec.from);
    const from = measure(source);
    if (!source || !from) continue;
    const figure = source.cloneNode(true) as HTMLElement;
    figure.removeAttribute(FLYING);
    figure.removeAttribute('data-avatar-anchor');
    figure.setAttribute(
      'style',
      `${figure.getAttribute('style') ?? ''};position:absolute;left:0;top:0;margin:0;width:${from.width}px;height:${from.height}px;` +
        `transform-origin:0 0;transform:translate(${from.x}px, ${from.y}px);pointer-events:none;`,
    );
    flights.push({ spec, from, figure, arrived: false });
  }
  if (generation !== session.generation || flights.length === 0) return false;
  session.flights = flights;
  showLayer(session.layer);
  for (const flight of flights) session.layer.append(flight.figure);
  paintAnchors(session);
  for (const flight of flights) void fly(session, flight, generation);
  return true;
}

export function avatarFlightsCancel(session: AvatarFlightsSession): void {
  session.generation++;
  finish(session);
}

// The anchor a flight leaves or lands on keeps its room and is not drawn.
const STYLE_ID = 'bl-avatar-flight-style';
const d = doc();
if (d && !d.getElementById(STYLE_ID)) {
  const style = d.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `[${FLYING}] { visibility: hidden; }`;
  d.head?.append(style);
}
