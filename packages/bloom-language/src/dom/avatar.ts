// An avatar on the DOM (ADR 0004): Bloom's `Avatar` (`avatar/Avatar.tsx`) without React. What it
// draws, in order:
//
// - **The photo**, in its shape: `source` (a URL; a bare file id has no resolver on the DOM yet and
//   draws what stands in for it), else the account's `avatar`. A circle is react-native-web's image,
//   a box clipped round with the picture as its background and a hidden `<img>` that names it and
//   hears its failure; any other shape is the outline's SVG clipping the picture, as Bloom's
//   `Shapes.Image` draws it. Until the picture arrives the shape shows the theme's tertiary fill.
// - **When it fails**, the `fallbackSource`, then what stands in for the person. A primary that
//   failed transiently (a `HEAD` says so: the browser hides the status) is asked for again 2 s and
//   then 8 s later (`AVATAR_PHOTO_RETRY_DELAYS_MS`); a missing one never is.
// - **What stands in**: the initials (`initials`, else the first letter of the name or the account's
//   name) on a disc of the tint (`.tint`, else the name's own, else neutral) or of the app's
//   `placeholderColor` (with a white letter unless a tint is named), else Bloom's default picture.
//
// Sizes are a rung (`xs` 20 … `xl` 40) or points (an app token); with none, 40. A bot account's
// character face is not drawn on the DOM yet: it draws its photo or initials (a known difference).

import { doc, el } from './core';
import { AVATAR_SIZES, AVATAR_TYPE, DEFAULT_AVATAR, SHAPES } from './avatar.generated';
import type { BloomElement } from './nodes';
import { $signal, $v, effect, onCleanup, type Value } from './reactive';
import { corner } from './tokens.generated';

/** An image a person is drawn with: a URL, or `{ uri }`. */
export type AvatarSource = string | { readonly uri: string } | null | undefined;

/** The account an avatar stands for (Bloom's `AvatarAccount`). */
export interface AvatarAccount {
  readonly kind?: string;
  readonly avatar?: string | null;
  readonly character?: unknown;
  readonly color?: string | null;
  readonly username?: string | null;
  readonly name?:
    | string
    | { displayName?: string; full?: string; first?: string; last?: string }
    | null;
}

/** `Avatar(source, options)`'s options (the language's `AvatarOptions`). */
export interface AvatarOptions {
  /** The rendition a bare file id asks for (a URL ignores it). */
  readonly variant?: string;
  readonly account?: AvatarAccount;
  readonly name?: string;
  readonly initials?: string;
  readonly fallbackSource?: AvatarSource;
  readonly character?: unknown;
  /** The app's colour behind the initials or the default picture. */
  readonly placeholderColor?: string;
}

/** The wait before each new request of a primary photo that failed transiently. */
export const AVATAR_PHOTO_RETRY_DELAYS_MS = [2_000, 8_000] as const;

const SVG_NS = 'http://www.w3.org/2000/svg';
const NAME_TINTS = ['blue', 'lime', 'pink', 'neutral'] as const;
const TINTS: readonly string[] = NAME_TINTS;

/** The same name always lands on the same tint (`avatarTintForName`). */
function tintForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return NAME_TINTS[Math.abs(hash) % NAME_TINTS.length] ?? 'neutral';
}

/** The first code point of a name, upper-cased (`getInitial`). */
function initialOf(name: string): string {
  const first = [...name.trim()][0];
  return first ? first.toUpperCase() : '?';
}

/** The text that names an account: its display name, else its handle (`accountName`). */
function accountName(account: AvatarAccount | undefined): string | undefined {
  const name = account?.name;
  const text =
    typeof name === 'string'
      ? name
      : name?.displayName?.trim() ||
        name?.full?.trim() ||
        [name?.first, name?.last].filter(Boolean).join(' ');
  return text?.trim() || account?.username?.trim() || undefined;
}

/** A URL a browser loads as it is (`isImageUrl`). */
function isImageUrl(value: string): boolean {
  return /^(https?:|data:|blob:|file:|\/)/.test(value);
}

/** An image source's URL: a URL string, or `{ uri }`; a bare file id is none here. */
function uriOf(source: AvatarSource | number): string | undefined {
  if (typeof source === 'string') return isImageUrl(source) ? source : undefined;
  if (source && typeof source === 'object' && typeof source.uri === 'string') return source.uri;
  return undefined;
}

/** The initials' type at a disc (`avatarInitialsType`): [size, leading, weight, tracking]. */
function initialsType(size: number): readonly [number, number, string, number] {
  for (const [side, font, leading, weight, tracking] of AVATAR_TYPE) {
    if (size <= side) return [font, leading, weight, tracking];
  }
  return [Math.round(size * 0.45), Math.round(size * 0.6), '600', 0];
}

/** A failure the browser hid, asked again with a `HEAD` (`probeImageFailure`). */
async function transient(uri: string, signal: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch(uri, { method: 'HEAD', cache: 'no-store', signal });
    const s = response.status;
    return response.ok || s === 408 || s === 425 || s === 429 || (s >= 500 && s <= 599);
  } catch {
    return false;
  }
}

let clipIds = 0;

/** An SVG of `size` over an outline's viewBox, named by `alt` or hidden. */
function shapeSvg(size: number, viewBox: number, alt?: string): SVGSVGElement {
  const s = doc().createElementNS(SVG_NS, 'svg');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('viewBox', `0 0 ${viewBox} ${viewBox}`);
  if (alt) {
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', alt);
  } else {
    s.setAttribute('aria-hidden', 'true');
  }
  return s;
}

function svgPath(d: string, fill?: string): SVGPathElement {
  const p = doc().createElementNS(SVG_NS, 'path');
  p.setAttribute('d', d);
  if (fill) p.style.fill = fill;
  return p;
}

/**
 * A picture in a shape (`Shapes.Image`): a circle is react-native-web's image (a round box, the
 * picture its background, a hidden `<img>` naming it); an outline, the picture clipped by it.
 * `failed` hears the picture fail.
 */
function picture(
  uri: string,
  size: number,
  outline: readonly [string, number] | undefined,
  alt: string | undefined,
  loading: string | undefined,
  failed?: () => void,
): readonly Element[] {
  const img = el('img', 'bl-avatar-a11y');
  img.alt = alt ?? '';
  img.draggable = false;
  img.decoding = 'async';
  if (failed) img.addEventListener('error', failed, { once: true });
  img.src = uri;
  if (!outline) {
    const box = el('div', 'bl-avatar-photo');
    box.style.width = box.style.height = `${size}px`;
    box.style.borderRadius = `${size / 2}px`;
    if (loading) box.style.backgroundColor = loading;
    if (alt) box.setAttribute('aria-label', alt);
    const layer = el('div', 'bl-avatar-image');
    layer.style.backgroundImage = `url(${JSON.stringify(uri)})`;
    box.append(layer, img);
    return [box];
  }
  const [d, viewBox] = outline;
  const id = `bl-avatar-clip-${++clipIds}`;
  const s = shapeSvg(size, viewBox, alt);
  const defs = doc().createElementNS(SVG_NS, 'defs');
  const clip = doc().createElementNS(SVG_NS, 'clipPath');
  clip.id = id;
  clip.appendChild(svgPath(d));
  defs.appendChild(clip);
  s.appendChild(defs);
  if (loading) s.appendChild(svgPath(d, loading));
  const image = doc().createElementNS(SVG_NS, 'image');
  image.setAttribute('href', uri);
  image.setAttribute('width', String(viewBox));
  image.setAttribute('height', String(viewBox));
  image.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  image.setAttribute('clip-path', `url(#${id})`);
  s.appendChild(image);
  // SVG has no portable error: the hidden image hears it, as Bloom's detector does.
  if (!failed) return [s];
  img.className = 'bl-avatar-detector';
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  return [img, s];
}

/** A ring over an avatar's edge: its width and colour (Bloom's `ring`, one colour). */
export interface AvatarRingStyle {
  readonly width: number;
  readonly color: string;
}

/**
 * The ring (`AvatarRing`, `Shapes.Border`): a circle is a round border; an outline, its stroke
 * clipped by it, twice the width so the inner half shows.
 */
function ringOf(
  size: number,
  outline: readonly [string, number] | undefined,
  { width, color }: AvatarRingStyle,
): Element {
  const thickness = Math.min(Math.max(0, width), size / 2);
  if (!outline) {
    const r = el('div', 'bl-avatar-ring');
    r.style.borderWidth = `${thickness}px`;
    r.style.borderColor = color;
    r.style.borderRadius = `${size / 2}px`;
    return r;
  }
  const [d, span] = outline;
  const id = `bl-avatar-clip-${++clipIds}`;
  const s = shapeSvg(size, span);
  s.setAttribute('class', 'bl-avatar-ring');
  const defs = doc().createElementNS(SVG_NS, 'defs');
  const clip = doc().createElementNS(SVG_NS, 'clipPath');
  clip.id = id;
  clip.appendChild(svgPath(d));
  defs.appendChild(clip);
  const stroke = svgPath(d);
  stroke.setAttribute('fill', 'none');
  stroke.style.stroke = color;
  stroke.setAttribute('stroke-width', String((2 * thickness * span) / size));
  stroke.setAttribute('clip-path', `url(#${id})`);
  s.append(defs, stroke);
  return s;
}

type Stage = 'primary' | 'fallback' | 'placeholder';

let characterWarned = false;

/**
 * `Avatar(source, options)`: a person's photo in its shape, else what stands in for them. Its own
 * modifiers: `.size` (a rung or points), `.tint`, `.shape`, `.label` (the photo's name),
 * `.cornerRadius`.
 */
export function Avatar(
  source: Value<AvatarSource>,
  options?: Value<AvatarOptions | null | undefined>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-avatar');
  const [size, setSize] = $signal(40);
  const [tint, setTint] = $signal<string | undefined>(undefined);
  const [shape, setShape] = $signal('circle');
  const [alt, setAlt] = $signal<string | undefined>(undefined);
  // A ring over the edge (an avatar group's shaped member: Bloom's `ring`).
  const [ring, setRing] = $signal<AvatarRingStyle | undefined>(undefined);
  // A stage change (a failure, a retry) draws again; the stages restart when the sources change.
  const [tick, setTick] = $signal(0);
  let key = '';
  let stage: Stage = 'placeholder';
  let attempt = 0;
  let retry: AbortController | undefined;
  const stop = () => {
    retry?.abort();
    retry = undefined;
  };
  onCleanup(stop);
  const advance = (next: Stage) => {
    stage = next;
    setTick(tick() + 1);
  };
  // Drawn in the flush after the chain: its own modifiers (`.size`, `.shape`) are in by then.
  const [ready, setReady] = $signal(false);
  effect(() => {
    if (!ready()) return;
    tick();
    const o = $v(options) ?? {};
    const side = size();
    const outline = SHAPES[shape()];
    const label = alt();
    const given = $v(source);
    const primary = uriOf(given ?? (o.account?.avatar as AvatarSource));
    const fallback = uriOf(o.fallbackSource);
    const sources = JSON.stringify([primary ?? null, fallback ?? null]);
    if (sources !== key) {
      key = sources;
      stop();
      attempt = 0;
      stage = primary ? 'primary' : fallback ? 'fallback' : 'placeholder';
    }
    if (
      !characterWarned &&
      (o.character ||
        (o.character === undefined && o.account?.kind === 'bot' && o.account.character))
    ) {
      characterWarned = true;
      globalThis.console?.warn(
        "Bloom DOM: an avatar's character face is not drawn yet; it draws the photo or initials",
      );
    }
    e.style.width = e.style.height = `${side}px`;
    const edge = ring();
    const draw = (...nodes: Element[]) =>
      e.replaceChildren(...nodes, ...(edge ? [ringOf(side, outline, edge)] : []));
    const uri = stage === 'primary' ? primary : stage === 'fallback' ? fallback : undefined;
    if (uri) {
      const at = stage;
      const failed = () => {
        if (stage !== at || key !== sources) return;
        if (at !== 'primary') return advance('placeholder');
        // A primary that failed shows the next stage now, and is asked for again if transient.
        const delay = AVATAR_PHOTO_RETRY_DELAYS_MS[attempt];
        if (delay !== undefined && primary && /^https?:\/\//i.test(primary)) {
          const controller = new AbortController();
          retry = controller;
          void transient(primary, controller.signal).then((again) => {
            if (!again || controller.signal.aborted) return;
            const timer = setTimeout(() => {
              if (controller.signal.aborted) return;
              attempt += 1;
              advance('primary');
            }, delay);
            controller.signal.addEventListener('abort', () => clearTimeout(timer));
          });
        }
        advance(fallback ? 'fallback' : 'placeholder');
      };
      draw(...picture(uri, side, outline, label, 'var(--bl-avatar-loading)', failed));
      return;
    }
    // What stands in: the initials on the disc, else Bloom's default picture.
    const name = o.name ?? accountName(o.account);
    const hasName = typeof name === 'string' && name.trim().length > 0;
    const initials = typeof o.initials === 'string' ? o.initials.trim() : '';
    const text = initials || (hasName ? initialOf(name) : undefined);
    const named = tint();
    const chosen = named ?? (hasName && !initials ? tintForName(name) : 'neutral');
    const t = TINTS.includes(chosen) ? chosen : 'neutral';
    const fill = o.placeholderColor || `var(--bl-avatar-${t})`;
    const ink = o.placeholderColor && !named ? '#FFFFFF' : `var(--bl-avatar-${t}-fg)`;
    let disc: Element;
    if (outline) {
      disc = shapeSvg(side, outline[1]);
      disc.appendChild(svgPath(outline[0], fill));
      disc.setAttribute('class', 'bl-avatar-disc');
    } else {
      disc = el('div', 'bl-avatar-disc');
      (disc as HTMLElement).style.backgroundColor = fill;
      (disc as HTMLElement).style.borderRadius = `${side / 2}px`;
    }
    let front: readonly Element[];
    if (text) {
      const [font, leading, weight, tracking] = initialsType(side);
      const span = el('span', 'bl-avatar-initials');
      span.textContent = text;
      span.style.fontSize = `${font}px`;
      span.style.lineHeight = `${leading}px`;
      span.style.fontWeight = weight;
      span.style.letterSpacing = `${tracking}px`;
      span.style.color = ink;
      front = [span];
    } else {
      front = picture(DEFAULT_AVATAR, side, outline, label, undefined);
    }
    draw(disc, ...front);
  });
  setReady(true);
  const radius = (v: string | number) => {
    const r = typeof v === 'number' ? v : corner[v];
    e.style.borderRadius = r === undefined ? '' : `${r}px`;
  };
  e.$own = {
    size: (v: Value<string | number>) =>
      effect(() => {
        const s = $v(v);
        setSize(typeof s === 'number' ? s : (AVATAR_SIZES[s] ?? (Number(s) || 40)));
      }),
    tint: (v: Value<string | null | undefined>) => effect(() => setTint($v(v) ?? undefined)),
    shape: (v: Value<string | null | undefined>) => effect(() => setShape($v(v) ?? 'circle')),
    label: (v: Value<string | null | undefined>) => effect(() => setAlt($v(v) ?? undefined)),
    cornerRadius: (v: Value<string | number>) => effect(() => radius($v(v))),
    ring: (v: AvatarRingStyle | undefined) => setRing(v),
  };
  return e;
}
