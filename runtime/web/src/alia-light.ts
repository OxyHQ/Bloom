// `.aliaLight(corner, paused)` on the DOM: Alia's light, the spectrum that travels round the edge of a pill. One broad band
// of colour (violet, rose, amber, green, teal, blue) orbits the view's outline in 4.4 s, easing from 0.68 to 1.32 times
// its mean speed, and diffuses through the face of the view and out into the air round it. It is what the "Ask Alia"
// button of Gemies draws, and the composer's card.
//
// The tables are Gemies' `alia-spectrum-geometry.ts`, and the Kotlin runtime's `AliaLight.kt` holds the same numbers
// (`alia_light_tables_match`, a cargo test, reads both). The look is Gemies' web light: a conic gradient of the spectrum,
// stretched to the outline's aspect and turned towards the point of the outline the light has reached, seen through a
// mask of the outline's signed distance (one radial gradient on each corner, one linear on each side, joined in luminance
// so there is no seam or double-bright pixel at any zoom).
//
// The light is part of the surface it lights, not a layer beside it: the view's own `::after` (`nodes.css`,
// `.bl-alia-lit`), the layer a glass surface draws its rim with, so a lit glass's rim is Alia's light. It is drawn on the
// surface's own shape: the box its material shows (a button under a finger keeps its authored height inside a 44 px
// target: the light follows the material, not the target) and its own corner radius, read from the view as it is drawn
// unless the call names one. It sits over the surface's body and under what the surface holds (its label, its field), and
// takes no layout and no touch. What it needs is on the view as custom properties (`--bl-alia-*`: the material's size, the
// reach past its edge, the mask as an SVG image, the spectrum's turn), so it follows the view's size, its press and its
// theme with no node of its own. A view that clips before it is lit (`.corner(.xl).aliaLight(.xl)`) has its clip moved
// out by the light's reach (`overflow: clip` with an `overflow-clip-margin`, which a browser without it ignores: the light
// shows inside the edge only). A view lit first and clipped after (`.aliaLight(.xl).corner(.xl)`) clips the light too.
//
// It moves only when there is a reason to: as it comes into view and when the person comes to it (a pointer over it, a press,
// the focus), for one lap (`GLASS_AWAKE_MS`, `glass.ts`'s `wakeOnInteraction`), then it keeps its place, the look it had
// while moving, and no frame is drawn for it. The turn is one Web Animations track of the `::after`'s `--bl-alia-turn` (a
// registered angle): a repaint of that one layer a frame while it travels, no layout. It rests at its frame when the person
// asks for reduced motion, keeps its place when `paused` says so and while the view is out of the viewport; the browser
// stops a page that is not visible by itself.

import { bind } from './core';
import { wakeOnInteraction } from './glass';
import { onCleanup, type Value } from './reactive';
import * as tokens from './tokens.generated';

/** One lap of the light, in milliseconds, and the 50 ms frames the spectrum is told in. */
export const SPECTRUM_ORBIT_MS = 4400;
export const SPECTRUM_FRAME_MS = 50;
/** The frame the light rests at when it does not move. */
export const SPECTRUM_REST_FRAME = 82;
const TAU = 2 * Math.PI;

/** One broad travelling field: where each wavelength sits round the outline (a signed fraction of the perimeter). */
export const SPECTRUM_LIGHT = [
  { offset: -0.3, dark: '#a38ac8', light: '#8872a7', opacity: 0 },
  { offset: -0.22, dark: '#a38ac8', light: '#8872a7', opacity: 0.32 },
  { offset: -0.157, dark: '#d77d99', light: '#bd5e7f', opacity: 0.65 },
  { offset: -0.1, dark: '#e4ac50', light: '#bc872b', opacity: 0.89 },
  { offset: -0.048, dark: '#70c490', light: '#378e63', opacity: 1 },
  { offset: 0, dark: '#45c0cb', light: '#1398a8', opacity: 1 },
  { offset: 0.073, dark: '#569fec', light: '#367ec6', opacity: 0.94 },
  { offset: 0.167, dark: '#829be1', light: '#687fbc', opacity: 0.5 },
  { offset: 0.26, dark: '#829be1', light: '#687fbc', opacity: 0 },
] as const;

/** The signed distance to the rim in control heights (negative inside), and the light there. */
export const SPECTRUM_FALLOFF = [
  [-0.5, 0],
  [-0.36, 0.012],
  [-0.25, 0.055],
  [-0.18, 0.105],
  [-0.1, 0.21],
  [-0.055, 0.32],
  [-0.028, 0.44],
  [-0.012, 0.61],
  [0, 0.94],
  [0.018, 0.81],
  [0.055, 0.63],
  [0.11, 0.46],
  [0.19, 0.29],
  [0.29, 0.15],
  [0.41, 0.057],
  [0.57, 0],
] as const;

/** The falloff is measured in the height of a control, never more than this: a card taller than a button keeps a button's halo. */
const UNIT_CAP = 44;
/** The reach of the light past the edge, in units (the last distance of the falloff, with room for anti-aliasing). */
const REACH = 0.58;

/** How far round the outline the light is, as a fraction of a lap, `frame` 50 ms frames into the orbit. */
export function spectrumPhase(frame: number): number {
  const t =
    (((frame * SPECTRUM_FRAME_MS) % SPECTRUM_ORBIT_MS) + SPECTRUM_ORBIT_MS) % SPECTRUM_ORBIT_MS;
  const turn = t / SPECTRUM_ORBIT_MS;
  return turn - (0.32 / TAU) * Math.sin(TAU * turn);
}

export interface Outline {
  width: number;
  height: number;
  /** The radius of the four corners, at most half the shorter side. */
  radius: number;
}

/** The outline of a view of [corner] radius: a corner that is more than half the shorter side is a pill. */
export function outlineOf(width: number, height: number, corner: number): Outline {
  return { width, height, radius: Math.max(0, Math.min(corner, Math.min(width, height) / 2)) };
}

/** The point of the outline `phase` of a lap from where it starts (the top edge, tangent to the upper-left corner), clockwise. */
export function edgePoint(
  phase: number,
  { width, height, radius: r }: Outline,
): { x: number; y: number } {
  const top = width - 2 * r;
  const side = height - 2 * r;
  const quarter = (Math.PI * r) / 2;
  let arc = (phase - Math.floor(phase)) * (2 * (top + side) + 4 * quarter);
  if (arc < top) return { x: r + arc, y: 0 };
  arc -= top;
  if (r > 0 && arc < quarter) {
    const theta = arc / r;
    return { x: width - r + Math.sin(theta) * r, y: r - Math.cos(theta) * r };
  }
  arc -= quarter;
  if (arc < side) return { x: width, y: r + arc };
  arc -= side;
  if (r > 0 && arc < quarter) {
    const theta = arc / r;
    return { x: width - r + Math.cos(theta) * r, y: height - r + Math.sin(theta) * r };
  }
  arc -= quarter;
  if (arc < top) return { x: width - r - arc, y: height };
  arc -= top;
  if (r > 0 && arc < quarter) {
    const theta = arc / r;
    return { x: r - Math.sin(theta) * r, y: height - r + Math.cos(theta) * r };
  }
  arc -= quarter;
  if (arc < side) return { x: 0, y: height - r - arc };
  arc -= side;
  if (r <= 0) return { x: 0, y: 0 };
  const theta = arc / r;
  return { x: r - Math.cos(theta) * r, y: r - Math.sin(theta) * r };
}

/** The angle, in degrees, the spectrum is turned to when the light is at `phase`: towards that point, by each half axis. */
export function rotationAt(phase: number, outline: Outline): number {
  const { x, y } = edgePoint(phase, outline);
  return (Math.atan2((2 * x) / outline.width - 1, 1 - (2 * y) / outline.height) * 180) / Math.PI;
}

const SAMPLES = 120;
let orbitPhases: number[] | undefined;
/** The orbit as one track of keyframes of the spectrum's turn (`--bl-alia-turn`), baked when the outline changes. */
export function orbitKeyframes(outline: Outline): Keyframe[] {
  orbitPhases ??= Array.from({ length: SAMPLES + 1 }, (_, i) =>
    spectrumPhase(((i / SAMPLES) * SPECTRUM_ORBIT_MS) / SPECTRUM_FRAME_MS),
  );
  const frames: Keyframe[] = [];
  let previous = 0;
  let turns = 0;
  for (let i = 0; i <= SAMPLES; i++) {
    const angle = rotationAt(orbitPhases[i] ?? 0, outline);
    if (i && angle < previous - 180) turns++;
    frames.push({ offset: i / SAMPLES, [TURN]: `${angle + turns * 360}deg` });
    previous = angle;
  }
  return frames;
}

/** The custom property the lit view's `::after` turns its spectrum by (registered as an `<angle>` in `nodes.css`). */
export const TURN = '--bl-alia-turn';

/** The spectrum as a conic gradient in the colour scheme of the page (`light-dark()`), each stop with its strength as its alpha, turned by `from`. */
export function spectrumConic(from: string): string {
  return `conic-gradient(from ${from}, ${SPECTRUM_LIGHT.map(
    (stop) =>
      `color-mix(in srgb, light-dark(${stop.light}, ${stop.dark}) ${Math.round(stop.opacity * 100)}%, transparent) ${((stop.offset + 0.5) * 360).toFixed(1)}deg`,
  ).join(', ')})`;
}
/** The spectrum at its start (the morph's rotor turns it itself). */
export const spectrumField = spectrumConic('-180deg');

const SVG = 'http://www.w3.org/2000/svg';
const grayscale = (alpha: number) => {
  const channel = Math.round(255 * alpha);
  return `rgb(${channel},${channel},${channel})`;
};
const INNER = -SPECTRUM_FALLOFF[0][0];
const OUTER = Math.max(...SPECTRUM_FALLOFF.map(([distance]) => distance));
const PROFILE = SPECTRUM_FALLOFF.map(([distance, alpha]) => ({
  distance,
  color: grayscale(alpha),
  offset: (distance + INNER) / (INNER + OUTER),
}));
const CORNERS = ['tl', 'tr', 'bl', 'br'] as const;
const RAILS = ['top', 'bottom', 'left', 'right'] as const;

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

interface Mask {
  root: SVGSVGElement;
  mask: SVGMaskElement;
  curves: SVGRadialGradientElement[];
  tiles: SVGRectElement[];
}

/** The mask of the light: the gradient tiles overlap in opaque grayscale and a luminance matrix joins them once. */
function buildMask(id: string): Mask {
  const root = svg('svg', { width: 0, height: 0, 'aria-hidden': 'true' });
  root.style.cssText = 'position:absolute;pointer-events:none';
  const defs = svg('defs');
  const mask = svg('mask', {
    id,
    x: 0,
    y: 0,
    maskUnits: 'userSpaceOnUse',
    maskContentUnits: 'userSpaceOnUse',
  });
  mask.style.setProperty('mask-type', 'alpha');
  const inner = svg('defs');
  const rail = svg('linearGradient', {
    id: `${id}-profile`,
    x1: '0%',
    x2: '0%',
    y1: '0%',
    y2: '100%',
  });
  for (const { offset, color } of PROFILE)
    rail.append(svg('stop', { offset, 'stop-color': color }));
  inner.append(rail);
  const curves = CORNERS.map((corner) => {
    const curve = svg('radialGradient', {
      id: `${id}-${corner}`,
      href: `#${id}-profile`,
      cx: 0,
      cy: 0,
      fx: 0,
      fy: 0,
      gradientUnits: 'userSpaceOnUse',
    });
    inner.append(curve);
    return curve;
  });
  const group = svg('g', { filter: `url(#${id}-coverage)` });
  const tiles = [
    ...CORNERS.map(() => svg('rect')),
    ...RAILS.map(() => svg('rect', { fill: `url(#${id}-profile)` })),
  ];
  group.append(...tiles);
  mask.append(inner, group);
  // WebKit consumes the alpha channel of an SVG mask on an HTML layer: the assembled grayscale field is converted once.
  const coverage = svg('filter', {
    id: `${id}-coverage`,
    x: '0%',
    y: '0%',
    width: '100%',
    height: '100%',
    'color-interpolation-filters': 'sRGB',
  });
  coverage.append(
    svg('feColorMatrix', {
      type: 'matrix',
      values: '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  .2126 .7152 .0722 0 0',
    }),
  );
  defs.append(mask, coverage);
  root.append(defs);
  return { root, mask, curves, tiles };
}

function set(node: Element, name: string, value: string | number) {
  const text = String(value);
  if (node.getAttribute(name) !== text) node.setAttribute(name, text);
}

/** If a corner radius is smaller than the inward diffusion, the centre of its gradient falls partway up the profile: clip it there. */
function curveGradient(node: SVGRadialGradientElement, radius: number, unit: number) {
  const extent = radius + OUTER * unit;
  set(node, 'r', extent);
  set(node, 'fr', Math.max(0, radius - INNER * unit));
  if (radius >= INNER * unit) {
    if (node.childElementCount) node.replaceChildren();
    return;
  }
  const center = -radius / unit;
  const next = SPECTRUM_FALLOFF.findIndex(([distance]) => distance > center);
  const before = SPECTRUM_FALLOFF[next - 1];
  const after = SPECTRUM_FALLOFF[next];
  if (!before || !after) return;
  const [x0, a0] = before;
  const [x1, a1] = after;
  const centerColor = grayscale(a0 + ((a1 - a0) * (center - x0)) / (x1 - x0));
  for (const [i, stop] of PROFILE.entries()) {
    let target = node.children[i];
    if (!target) {
      target = svg('stop');
      node.append(target);
    }
    set(target, 'offset', Math.max(0, (radius + unit * stop.distance) / extent));
    set(target, 'stop-color', stop.distance <= center ? centerColor : stop.color);
  }
}

/** Lays the mask's tiles out for an outline, in a box padded by `pad` on every side. */
function layoutMask(mask: Mask, { width, height, radius }: Outline, unit: number, pad: number) {
  layoutMaskCorners(mask, width, height, [radius, radius, radius, radius], unit, pad);
}

/**
 * The same mask for an outline whose corners differ (`[topLeft, topRight, bottomLeft, bottomRight]`): a sheet unfolding
 * from a pill, its bottom corners going square while its top ones keep the panel's radius.
 */
function layoutMaskCorners(
  { mask, curves, tiles }: Mask,
  width: number,
  height: number,
  radii: readonly [number, number, number, number],
  unit: number,
  pad: number,
) {
  const [tl, tr, bl, br] = radii;
  set(mask, 'width', width + 2 * pad);
  set(mask, 'height', height + 2 * pad);
  for (const [i, curve] of curves.entries()) curveGradient(curve, radii[i] ?? 0, unit);
  for (const [i, tile] of tiles.slice(0, 4).entries()) {
    const radius = radii[i] ?? 0;
    const onLeft = i % 2 === 0;
    const onTop = i < 2;
    const cx = onLeft ? radius : width - radius;
    const cy = onTop ? radius : height - radius;
    const extent = radius + unit * OUTER;
    set(tile, 'x', -extent);
    set(tile, 'y', -extent);
    set(tile, 'width', extent + 1);
    set(tile, 'height', extent + 1);
    set(
      tile,
      'transform',
      `matrix(${onLeft ? 1 : -1} 0 0 ${onTop ? 1 : -1} ${pad + cx} ${pad + cy})`,
    );
    set(tile, 'fill', `url(#${curves[i]?.id})`);
  }
  const band = INNER * unit;
  const span = (INNER + OUTER) * unit;
  // Rails overlap their neighbouring gradients by a CSS pixel, including when fractional layout or page zoom places the
  // tangent between device pixels.
  const straight = [
    [width - tl - tr, `1 0 0 -1 ${pad + tl - 1} ${pad + band}`],
    [width - bl - br, `1 0 0 1 ${pad + bl - 1} ${pad + height - band}`],
    [height - tl - bl, `0 1 -1 0 ${pad + band} ${pad + tl - 1}`],
    [height - tr - br, `0 1 1 0 ${pad + width - band} ${pad + tr - 1}`],
  ] as const;
  // Where a corner is tighter than the band, the nearest interior edge is the brightest.
  const blend = Math.min(tl, tr, bl, br) < band ? 'lighten' : '';
  for (const [i, [length, matrix]] of straight.entries()) {
    const tile = tiles[4 + i];
    if (!tile) continue;
    set(tile, 'width', Math.max(0, length) + 2);
    set(tile, 'height', span);
    set(tile, 'transform', `matrix(${matrix})`);
    if (tile.style.mixBlendMode !== blend) tile.style.mixBlendMode = blend;
  }
}

/** The corners of an outline that unfolds: each its own radius, as CSS resolves a rounded rectangle's overlap. */
export interface MorphOutline {
  width: number;
  height: number;
  topLeft: number;
  topRight: number;
  bottomLeft: number;
  bottomRight: number;
}

/** The point `phase` of a lap round an outline whose corners differ, from the top edge tangent to the upper-left corner. */
export function morphEdgePoint(phase: number, g: MorphOutline): { x: number; y: number } {
  const { width, height, topLeft: tl, topRight: tr, bottomLeft: bl, bottomRight: br } = g;
  const top = width - tl - tr;
  const right = height - tr - br;
  const bottom = width - bl - br;
  const left = height - tl - bl;
  const quarter = Math.PI / 2;
  const perimeter = top + right + bottom + left + ((tl + tr + bl + br) * Math.PI) / 2;
  let arc = (phase - Math.floor(phase)) * perimeter;
  if (arc < top) return { x: tl + arc, y: 0 };
  arc -= top;
  if (arc < tr * quarter) {
    const theta = arc / tr;
    return { x: width - tr + Math.sin(theta) * tr, y: tr - Math.cos(theta) * tr };
  }
  arc -= tr * quarter;
  if (arc < right) return { x: width, y: tr + arc };
  arc -= right;
  if (arc < br * quarter) {
    const theta = arc / br;
    return { x: width - br + Math.cos(theta) * br, y: height - br + Math.sin(theta) * br };
  }
  arc -= br * quarter;
  if (arc < bottom) return { x: width - br - arc, y: height };
  arc -= bottom;
  if (arc < bl * quarter) {
    const theta = arc / bl;
    return { x: bl - Math.sin(theta) * bl, y: height - bl + Math.cos(theta) * bl };
  }
  arc -= bl * quarter;
  if (arc < left) return { x: 0, y: height - bl - arc };
  if (!tl) return { x: 0, y: 0 };
  const theta = (arc - left) / tl;
  return { x: tl - Math.cos(theta) * tl, y: tl - Math.sin(theta) * tl };
}

/**
 * Alia's light on an outline that unfolds (Gemies' `AliaMorphLight`): the spectrum held at the phase it had when its
 * view was pressed (`frame`, its 50 ms frames), drawn round each outline `update` is given, its reach that of the view
 * it came from (`originHeight`). `host` is a layer the size of the outline; the light reaches past it.
 */
export function mountMorphLight(
  host: HTMLElement,
  frame: number,
  originHeight: number,
): { update: (outline: MorphOutline) => void; remove: () => void } {
  const id = `bl-alia-light-${++counter}`;
  const pad = Math.ceil(originHeight * REACH);
  const mask = buildMask(id);
  const light = document.createElement('span');
  light.className = 'bl-alia-light';
  light.setAttribute('aria-hidden', 'true');
  light.style.maskImage = `url(#${id})`;
  light.style.inset = `${-pad}px`;
  const rotor = document.createElement('span');
  rotor.className = 'bl-alia-light-rotor';
  rotor.style.backgroundImage = spectrumField;
  rotor.style.left = '50%';
  rotor.style.top = '50%';
  light.append(rotor);
  host.append(mask.root, light);
  const phase = spectrumPhase(frame);
  return {
    update(g) {
      const { width, height } = g;
      if (width <= 0 || height <= 0) return;
      layoutMaskCorners(
        mask,
        width,
        height,
        [g.topLeft, g.topRight, g.bottomLeft, g.bottomRight],
        originHeight,
        pad,
      );
      const aspect = width / height;
      const point = morphEdgePoint(phase, g);
      const angle =
        (Math.atan2((point.x - width / 2) / (width / 2), (height / 2 - point.y) / (height / 2)) *
          180) /
        Math.PI;
      const diameter =
        Math.ceil(Math.SQRT2 * Math.max(height + 2 * pad, (width + 2 * pad) / aspect)) + 2;
      rotor.style.width = `${diameter}px`;
      rotor.style.height = `${diameter}px`;
      rotor.style.transform = `translate(-50%, -50%) scaleX(${aspect}) rotate(${angle}deg)`;
    },
    remove() {
      mask.root.remove();
      light.remove();
    },
  };
}

/** The turn of each lit view, while one runs: a sheet unfolding from it reads and holds its frame. */
const orbits = new WeakMap<Element, Animation>();

/** The frame Alia's light round `host` shows now (its orbit's time in 50 ms frames), or its resting frame. */
export function aliaLightFrame(host: Element): number {
  const time = orbits.get(host)?.currentTime;
  return typeof time === 'number' ? time / SPECTRUM_FRAME_MS : SPECTRUM_REST_FRAME;
}

/** Holds Alia's light round `host` where it is (a sheet unfolded from it carries that frame), and lets it travel again. */
export function holdAliaLight(host: Element, held: boolean): void {
  const orbit = orbits.get(host);
  if (!orbit) return;
  if (held) orbit.pause();
  else orbit.play();
}

let counter = 0;

/** A corner of a token (`xl`), a number of points, or `full`/`infinite` (a pill), in pixels. */
function cornerPx(value: string | number): number {
  if (typeof value === 'number') return value;
  if (value === 'infinite') return Infinity;
  const token = tokens.corner[value];
  return typeof token === 'number' ? token : Number.parseFloat(value) || 0;
}

/** A length the browser resolved (`36px`), or none when it is not one (`auto`, an unrendered pseudo-element). */
function px(value: string | undefined): number | undefined {
  if (!value?.endsWith('px')) return undefined;
  const n = Number.parseFloat(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * The box the surface shows: a button's material (`::before`, which keeps the button's authored height inside a 44 px
 * target under a finger, `nodes.css`), else the view itself.
 */
export function materialBox(host: HTMLElement): { width: number; height: number } {
  if (host.classList.contains('bl-button')) {
    const material = getComputedStyle(host, '::before');
    const width = px(material.width);
    const height = px(material.height);
    if (width !== undefined && height !== undefined) return { width, height };
  }
  return { width: host.offsetWidth, height: host.offsetHeight };
}

/** The corner the view draws itself with (`border-radius`), the light's own outline when the call names none. */
function ownCorner(host: HTMLElement): number {
  const drawn = getComputedStyle(host);
  return px(drawn.borderTopLeftRadius) ?? px(drawn.borderRadius?.split(' ')[0]) ?? 0;
}

/** The mask of the light for an outline, as an SVG image: the same tiles as the morph's mask, joined once in luminance. */
export function lightMask(outline: Outline, unit: number, pad: number): string {
  const built = buildMask(`bl-alia-light-${++counter}`);
  layoutMask(built, outline, unit, pad);
  const width = outline.width + 2 * pad;
  const height = outline.height + 2 * pad;
  const image = svg('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    preserveAspectRatio: 'none',
  });
  const coverage = built.root.querySelector('filter');
  const defs = svg('defs');
  if (coverage) defs.append(coverage);
  image.append(defs, ...Array.from(built.mask.childNodes));
  const markup = new XMLSerializer().serializeToString(image);
  return `url("data:image/svg+xml,${encodeURIComponent(markup)}")`;
}

/** The properties the light puts on its view. */
const PROPERTIES = [
  TURN,
  '--bl-alia-w',
  '--bl-alia-h',
  '--bl-alia-r',
  '--bl-alia-pad',
  '--bl-alia-aspect',
  '--bl-alia-mask',
];

/**
 * Lights `host` with Alia's light: its own `::after` (`nodes.css`). `corner` is the radius of its outline (`own`: the
 * radius the view draws itself with; none: no light, so `lit ? .xl : none` turns it on and off) and `paused` rests the
 * light (a getter in either is followed). Everything it sets goes with the computation around the call.
 */
export function mountAliaLight(
  host: HTMLElement,
  corner: Value<string | number | undefined>,
  paused: Value<boolean>,
): void {
  // `.corner` clips with `overflow: hidden`: the light reaches past that clip, so the clip is moved out to reach it.
  const clipped = host.style.overflow === 'hidden';
  let on = false;

  let radius: number | undefined;
  let stopped = false;
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let reduced = Boolean(motion?.matches);
  let visible = true;
  // Awake: it appeared or the person came to it in the last lap (`wakeOnInteraction`).
  let awake = false;
  let outline: Outline | undefined;
  let running: Animation | undefined;
  let mask = '';

  const rest = () =>
    `${rotationAt(spectrumPhase(SPECTRUM_REST_FRAME), outline ?? outlineOf(1, 1, 0))}deg`;
  const stop = () => {
    running?.cancel();
    running = undefined;
    orbits.delete(host);
  };
  // What the light does now: rests at its frame (reduced motion, or no animation to run), keeps its place (paused, or
  // out of the viewport), or travels.
  const settle = () => {
    if (!on || !outline) return;
    host.style.setProperty(TURN, rest());
    if (reduced || typeof host.animate !== 'function') {
      stop();
      return;
    }
    if (!running) {
      if (stopped) return;
      running = host.animate(orbitKeyframes(outline), {
        duration: SPECTRUM_ORBIT_MS,
        iterations: Number.POSITIVE_INFINITY,
        easing: 'linear',
        pseudoElement: '::after',
      });
      // It starts at the resting frame, where the native light starts.
      running.currentTime = SPECTRUM_REST_FRAME * SPECTRUM_FRAME_MS;
      orbits.set(host, running);
    }
    if (stopped || !visible || !awake) running.pause();
    else running.play();
  };
  const place = () => {
    if (!on) return;
    const { width, height } = materialBox(host);
    if (width <= 0 || height <= 0) return;
    const next = outlineOf(width, height, radius ?? ownCorner(host));
    const unit = Math.min(height, UNIT_CAP);
    const pad = Math.ceil(unit * REACH);
    const same =
      outline &&
      outline.width === next.width &&
      outline.height === next.height &&
      outline.radius === next.radius;
    outline = next;
    if (clipped) host.style.overflowClipMargin = `${pad}px`;
    host.style.setProperty('--bl-alia-w', `${width}px`);
    host.style.setProperty('--bl-alia-h', `${height}px`);
    host.style.setProperty('--bl-alia-pad', `${pad}px`);
    host.style.setProperty('--bl-alia-aspect', String(width / height));
    host.style.setProperty('--bl-alia-r', `${next.radius}px`);
    if (!same || !mask) {
      mask = lightMask(next, unit, pad);
      host.style.setProperty('--bl-alia-mask', mask);
    }
    // The same orbit keeps its timeline when the outline changes; only its path does.
    if (running && !same) (running.effect as KeyframeEffect).setKeyframes(orbitKeyframes(next));
    settle();
  };

  bind(paused, (value) => {
    stopped = Boolean(value);
    settle();
  });

  // Off: the view as it was, with no light and nothing of it left on the view.
  const off = () => {
    if (!on) return;
    on = false;
    stop();
    outline = undefined;
    mask = '';
    host.classList.remove('bl-alia-lit');
    for (const name of PROPERTIES) host.style.removeProperty(name);
    if (clipped) {
      host.style.overflow = 'hidden';
      host.style.overflowClipMargin = '';
    }
  };
  bind(corner, (value) => {
    if (value === undefined || value === null) {
      off();
      return;
    }
    radius = value === 'own' ? undefined : cornerPx(value);
    if (!on) {
      on = true;
      host.classList.add('bl-alia-lit');
      if (clipped) host.style.overflow = 'clip';
    }
    place();
  });
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : undefined;
  resize?.observe(host);
  const wake = () => {
    awake = true;
    settle();
  };
  const sleep = () => {
    awake = false;
    settle();
  };
  // Coming into view wakes it as a pointer does: the same lap, then rest.
  const { wake: appear, stop: unwake } = wakeOnInteraction(host, wake, sleep);
  const view =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(([entry]) => {
          const was = visible;
          visible = entry?.isIntersecting ?? true;
          if (visible && !was) appear();
          else settle();
        })
      : undefined;
  visible = !view;
  view?.observe(host);
  if (!view) appear();
  const follow = () => {
    reduced = Boolean(motion?.matches);
    settle();
  };
  motion?.addEventListener?.('change', follow);
  onCleanup(() => {
    unwake();
    resize?.disconnect();
    view?.disconnect();
    motion?.removeEventListener?.('change', follow);
    off();
  });
}
