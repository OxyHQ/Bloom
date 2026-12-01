// An avatar group on the DOM (ADR 0004): Bloom's `AvatarGroup` (`avatar-group/AvatarGroupBase.tsx`)
// without React, its members drawn by the DOM's `Avatar`. Its layouts:
//
// - `stack` (the default): a row of rings, each member over the next (the first on top), pulled
//   left by a third of the size plus both rings; `row`: the same members apart, by `.spacing` or a
//   third of the size, with no ring.
// - `cluster`: up to 20 bubbles packed round the first (`computeClusterLayout`); `conversation`:
//   up to 4 in a DM thread's grid (`computeConversationLayout`), the overflow left out by default.
//
// Past `.max` (5; a cluster's 20) the rest is a `+N` disc, unless `.overflow(.truncate)`; `.total`
// is the count it says. `.initials()` gives a member with no photo its initial. `.ringColor` paints
// the rings (else the page's background); `.shape` draws each member in an outline with its ring
// over the edge. `.label` names the group (an image). A member is drawn as a person: a bot's
// character face draws its photo or initials (as the DOM's `Avatar`).

import { el } from './core';
import { Avatar, type AvatarRingStyle } from './avatar';
import type { BloomElement } from './nodes';
import { $signal, $v, effect, untrack, type Value } from './reactive';
import { AVATAR_SIZES } from './avatar.generated';
import { colors, space } from './tokens.generated';

/** A member (Bloom's `AvatarGroupItem`). */
export interface AvatarGroupItem {
  readonly id?: string;
  readonly uri?: string | null;
  readonly name?: string;
  readonly displayName?: string;
  readonly username?: string;
  readonly initials?: string;
  readonly kind?: string;
  readonly character?: unknown;
}

/** A bubble of a cluster: its centre and diameter, in parts of the group's size. */
interface Bubble {
  readonly cx: number;
  readonly cy: number;
  readonly d: number;
}

const DEFAULT_MAX = 5;
const CLUSTER_DEFAULT_MAX = 20;
const CLUSTER_RING_RATIO = 0.02;

// ---- `cluster-layout.ts`, ported (the same arithmetic, so the same bubbles) -------------------

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const LAYOUT_GAP = 0.12;
const EPSILON = 1e-6;

function relativeRadius(index: number, count: number): number {
  if (index === 0) return 1;
  if (count <= 2) return 0.9;
  return 0.9 + (0.8 - 0.9) * ((index - 1) / (count - 2));
}

function separate(xs: number[], ys: number[], radii: number[], count: number): void {
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      let dx = (xs[j] ?? 0) - (xs[i] ?? 0);
      let dy = (ys[j] ?? 0) - (ys[i] ?? 0);
      let dist = Math.hypot(dx, dy);
      const minDist = (radii[i] ?? 0) + (radii[j] ?? 0) + LAYOUT_GAP;
      if (dist >= minDist) continue;
      if (dist < EPSILON) {
        const a = (i + 1) * GOLDEN_ANGLE + j;
        dx = Math.cos(a);
        dy = Math.sin(a);
        dist = 1;
      }
      const overlap = minDist - dist;
      const nx = dx / dist;
      const ny = dy / dist;
      if (i === 0) {
        xs[j] = (xs[j] ?? 0) + nx * overlap;
        ys[j] = (ys[j] ?? 0) + ny * overlap;
      } else {
        xs[i] = (xs[i] ?? 0) - (nx * overlap) / 2;
        ys[i] = (ys[i] ?? 0) - (ny * overlap) / 2;
        xs[j] = (xs[j] ?? 0) + (nx * overlap) / 2;
        ys[j] = (ys[j] ?? 0) + (ny * overlap) / 2;
      }
    }
  }
}

function packCluster(count: number): Bubble[] {
  const radii: number[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < count; i++) {
    radii[i] = relativeRadius(i, count);
    const seed = 1.7 * Math.sqrt(i);
    xs[i] = i === 0 ? 0 : seed * Math.cos(i * GOLDEN_ANGLE);
    ys[i] = i === 0 ? 0 : seed * Math.sin(i * GOLDEN_ANGLE);
  }
  for (let iter = 0; iter < 500; iter++) {
    for (let i = 1; i < count; i++) {
      xs[i] = (xs[i] ?? 0) * (1 - 0.05);
      ys[i] = (ys[i] ?? 0) * (1 - 0.05);
    }
    separate(xs, ys, radii, count);
    xs[0] = 0;
    ys[0] = 0;
  }
  for (let iter = 0; iter < 80; iter++) {
    separate(xs, ys, radii, count);
    xs[0] = 0;
    ys[0] = 0;
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = xs[i] ?? 0;
    const y = ys[i] ?? 0;
    const r = radii[i] ?? 0;
    if (x - r < minX) minX = x - r;
    if (x + r > maxX) maxX = x + r;
    if (y - r < minY) minY = y - r;
    if (y + r > maxY) maxY = y + r;
  }
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  let bound = 0;
  for (let i = 0; i < count; i++) {
    const reach = Math.hypot((xs[i] ?? 0) - centerX, (ys[i] ?? 0) - centerY) + (radii[i] ?? 0);
    if (reach > bound) bound = reach;
  }
  const scale = bound > EPSILON ? 0.5 / bound : 0.5;
  const bubbles: Bubble[] = [];
  for (let i = 0; i < count; i++) {
    bubbles[i] = {
      cx: 0.5 + ((xs[i] ?? 0) - centerX) * scale,
      cy: 0.5 + ((ys[i] ?? 0) - centerY) * scale,
      d: 2 * (radii[i] ?? 0) * scale,
    };
  }
  return bubbles;
}

/** `computeClusterLayout`: the first in front, the rest packed round it in the round box. */
export function clusterLayout(count: number): Bubble[] {
  if (count <= 0) return [];
  if (count === 1) return [{ cx: 0.5, cy: 0.5, d: 1 }];
  if (count === 2)
    return [
      { cx: 0.35, cy: 0.65, d: 0.64 },
      { cx: 0.65, cy: 0.35, d: 0.64 },
    ];
  if (count === 3)
    return [
      { cx: 0.5, cy: 0.69, d: 0.54 },
      { cx: 0.285, cy: 0.24, d: 0.4 },
      { cx: 0.715, cy: 0.24, d: 0.4 },
    ];
  if (count === 4) {
    const spacingFactor = 1 + LAYOUT_GAP / 2;
    const d = 0.5 / ((spacingFactor * Math.SQRT2) / 2 + 0.5);
    const half = (d * spacingFactor) / 2;
    return [
      { cx: 0.5 - half, cy: 0.5 - half, d },
      { cx: 0.5 + half, cy: 0.5 - half, d },
      { cx: 0.5 - half, cy: 0.5 + half, d },
      { cx: 0.5 + half, cy: 0.5 + half, d },
    ];
  }
  return packCluster(count);
}

/** `computeConversationLayout`: a DM thread's grid of up to four, whole pixels apart. */
export function conversationLayout(count: number, size: number, ring: number): Bubble[] {
  if (count <= 0) return [];
  if (count === 1) return [{ cx: 0.5, cy: 0.5, d: 1 }];
  const positions =
    count === 2
      ? [
          [0, 0],
          [1, 1],
        ]
      : count === 3
        ? [
            [0.5, 0],
            [0, 1],
            [1, 1],
          ]
        : [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
          ];
  const ratio = count === 2 ? 0.62 : count === 3 ? 0.55 : 0.48;
  const diameter = Math.min(size, Math.round(size * ratio) + ring * 2);
  const free = Math.max(0, size - diameter);
  return positions.map(([x = 0, y = 0]) => ({
    cx: (Math.round(free * x) + diameter / 2) / size,
    cy: (Math.round(free * y) + diameter / 2) / size,
    d: diameter / size,
  }));
}

// ---- the node ---------------------------------------------------------------------------------

function firstNonBlank(...values: (string | null | undefined)[]): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

/** A bot member with a character (`hasCharacter`, as far as the DOM can tell without drawing it). */
const hasCharacter = (item: AvatarGroupItem) => item.kind === 'bot' && !!item.character;

const px = (n: number) => `${n}px`;

/** A box with these styles (a react-native-web view's, as Bloom's group writes them). */
function box(cls: string, css: Record<string, string>): HTMLElement {
  const e = el('div', cls);
  for (const [k, v] of Object.entries(css)) e.style.setProperty(k, v);
  return e;
}

interface Options {
  layout: string;
  size: number;
  shape: string;
  max: number | undefined;
  total: number | undefined;
  overflow: string | undefined;
  spacing: number | undefined;
  initials: boolean;
  ring: string;
}

/** A member: its wrapper (placed and stacked) holding the cell (ringed) holding its avatar. */
function member(
  item: AvatarGroupItem,
  inner: number,
  o: Options,
  cell: Record<string, string>,
  wrapper: Record<string, string>,
  ringWidth: number,
): HTMLElement {
  // A member in an outline (or a bot's silhouette) draws its ring over its own edge, not a border.
  const expressive = hasCharacter(item) || o.shape !== 'circle';
  const shapeRing: AvatarRingStyle | undefined =
    expressive && !hasCharacter(item) && ringWidth > 0
      ? { width: ringWidth, color: o.ring }
      : undefined;
  const face = Avatar(item.uri ?? undefined, {
    account: { kind: item.kind, character: item.character },
    name: o.initials ? firstNonBlank(item.displayName, item.name, item.username) : undefined,
    initials: item.initials,
  });
  const own = face.$own as Record<string, (v: unknown) => void>;
  own.size?.(inner + (shapeRing?.width ?? 0) * 2);
  own.shape?.(o.shape);
  if (shapeRing) own.ring?.(shapeRing);
  const c = box(
    'bl-v bl-avatar-group-cell',
    expressive ? { ...cell, 'border-width': '0', 'border-radius': '0', overflow: 'visible' } : cell,
  );
  c.appendChild(face);
  const w = box('bl-v bl-avatar-group-member', wrapper);
  w.appendChild(c);
  return w;
}

/** The `+N` disc: the muted foreground with a white count (plain, beside a character). */
function overflowDisc(
  count: number,
  cell: Record<string, string>,
  wrapper: Record<string, string>,
  font: number,
  plain: boolean,
): HTMLElement {
  const c = box(
    'bl-v bl-avatar-group-cell',
    plain
      ? { ...cell, 'border-width': '0' }
      : { ...cell, 'background-color': 'var(--muted-foreground)' },
  );
  const t = el('span', 'bl-raw bl-avatar-group-count');
  // Two runs, as React's `+{count}` is.
  t.append('+', String(count));
  t.style.fontSize = px(font);
  t.style.fontWeight = plain ? '700' : '600';
  t.style.color = plain ? 'var(--muted-foreground)' : '#FFFFFF';
  c.appendChild(t);
  const w = box('bl-v bl-avatar-group-member', wrapper);
  w.appendChild(c);
  return w;
}

/** A row of people: stacked (each over the next, ringed) or apart. */
function line(e: HTMLElement, items: readonly AvatarGroupItem[], o: Options): void {
  const row = o.layout === 'row';
  const ring = 1;
  const overlap = Math.round(o.size / 3);
  const margin = row ? (o.spacing ?? overlap) : -(overlap + ring * 2);
  const shown = items.slice(0, Math.max(0, o.max ?? DEFAULT_MAX));
  const overflow =
    o.overflow === 'truncate' ? 0 : Math.max(0, (o.total ?? items.length) - shown.length);
  const inner = row ? o.size : o.size - ring * 2;
  const cell: Record<string, string> = {
    width: px(o.size),
    height: px(o.size),
    'border-radius': px(o.size / 2),
    ...(row
      ? {}
      : {
          'border-width': px(ring),
          'border-color': o.ring,
          overflow: 'hidden',
        }),
  };
  const nodes = shown.map((item, i) =>
    member(
      item,
      inner,
      o,
      cell,
      {
        ...(i > 0 ? { 'margin-left': px(margin) } : {}),
        ...(row ? {} : { 'z-index': String(shown.length - i) }),
      },
      row ? 0 : ring,
    ),
  );
  if (overflow > 0)
    nodes.push(
      overflowDisc(
        overflow,
        cell,
        {
          ...(shown.length > 0 ? { 'margin-left': px(margin) } : {}),
          ...(row ? {} : { 'z-index': '0' }),
        },
        Math.max(10, Math.round(o.size * 0.36)),
        shown.some(hasCharacter),
      ),
    );
  e.className = 'bl-h bl-avatar-group';
  e.style.width = e.style.height = '';
  e.removeAttribute('aria-hidden');
  e.replaceChildren(...nodes);
}

/** A cluster or a conversation: bubbles placed in a square of the group's size. */
function bubbles(e: HTMLElement, items: readonly AvatarGroupItem[], o: Options): void {
  const conversation = o.layout === 'conversation';
  const overflowMode = o.overflow ?? (conversation ? 'truncate' : 'count');
  const cap = Math.max(1, conversation ? Math.min(4, o.max ?? 4) : (o.max ?? CLUSTER_DEFAULT_MAX));
  const total = o.total ?? items.length;
  const hasOverflow = overflowMode !== 'truncate' && total > cap;
  const shown = items.slice(0, hasOverflow ? Math.max(0, cap - 1) : cap);
  const overflow = hasOverflow ? Math.max(0, total - shown.length) : 0;
  const count = shown.length + (overflow > 0 ? 1 : 0);
  const ringWidth =
    conversation && count === 1
      ? 0
      : conversation
        ? o.size >= 40
          ? 2
          : 1.5
        : Math.max(1, Math.round(o.size * CLUSTER_RING_RATIO));
  const layout = conversation ? conversationLayout(count, o.size, ringWidth) : clusterLayout(count);
  const at = (b: Bubble, z: number) => {
    const d = b.d * o.size;
    return {
      position: 'absolute',
      left: px(b.cx * o.size - d / 2),
      top: px(b.cy * o.size - d / 2),
      width: px(d),
      height: px(d),
      'z-index': String(z),
    };
  };
  const ringed = (d: number) => ({
    width: px(d),
    height: px(d),
    'border-radius': px(d / 2),
    'border-width': px(ringWidth),
    'border-color': o.ring,
  });
  const nodes: HTMLElement[] = [];
  shown.forEach((item, i) => {
    const b = layout[i];
    if (!b) return;
    const d = b.d * o.size;
    nodes.push(
      member(
        item,
        Math.max(1, d - ringWidth * 2),
        o,
        { ...ringed(d), overflow: 'hidden' },
        at(b, count - i),
        ringWidth,
      ),
    );
  });
  const last = layout[count - 1];
  if (overflow > 0 && last) {
    const d = last.d * o.size;
    nodes.push(
      overflowDisc(
        overflow,
        ringed(d),
        at(last, 0),
        Math.max(10, Math.round(d * 0.34)),
        shown.some(hasCharacter),
      ),
    );
  }
  e.className = 'bl-v bl-avatar-group';
  e.style.width = e.style.height = px(o.size);
  // A conversation's faces with no name say nothing (the thread's title names it).
  if (conversation && !e.hasAttribute('aria-label')) e.setAttribute('aria-hidden', 'true');
  else e.removeAttribute('aria-hidden');
  e.replaceChildren(...nodes);
}

/**
 * `AvatarGroup(items)`: its members, first on top. Its own modifiers: `.layout`, `.size` (a rung
 * or points; 32), `.shape`, `.max`, `.total`, `.overflow`, `.spacing`, `.initials()`,
 * `.ringColor`, `.label`, and `.variant` (the rendition of a file id: a URL has none).
 */
export function AvatarGroup(
  items: Value<readonly AvatarGroupItem[] | null | undefined>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-h bl-avatar-group');
  const [o, setO] = $signal<Options>({
    layout: 'stack',
    size: 32,
    shape: 'circle',
    max: undefined,
    total: undefined,
    overflow: undefined,
    spacing: undefined,
    initials: false,
    ring: 'var(--background)',
  });
  const set = <K extends keyof Options>(
    key: K,
    v: Value<unknown>,
    read: (x: unknown) => Options[K],
  ) =>
    effect(() => {
      const next = read($v(v));
      setO({ ...untrack(o), [key]: next });
    });
  // Drawn in the flush after the chain, as an avatar is: its own modifiers are in by then.
  const [ready, setReady] = $signal(false);
  effect(() => {
    if (!ready()) return;
    const list = $v(items) ?? [];
    const now = o();
    if (now.layout === 'cluster' || now.layout === 'conversation') bubbles(e, list, now);
    else line(e, list, now);
  });
  setReady(true);
  const num = (x: unknown) => (x == null ? undefined : Number(x));
  e.$own = {
    layout: (v: Value<string>) => set('layout', v, (x) => String(x ?? 'stack')),
    size: (v: Value<string | number>) =>
      set('size', v, (x) =>
        typeof x === 'number' ? x : (AVATAR_SIZES[String(x)] ?? (Number(x) || 32)),
      ),
    shape: (v: Value<string>) => set('shape', v, (x) => String(x ?? 'circle')),
    max: (v: Value<number>) => set('max', v, num),
    total: (v: Value<number>) => set('total', v, num),
    overflow: (v: Value<string>) => set('overflow', v, (x) => (x == null ? undefined : String(x))),
    spacing: (v: Value<string | number>) =>
      set('spacing', v, (x) =>
        x == null ? undefined : typeof x === 'number' ? x : Number(space[String(x)] ?? x),
      ),
    initials: (v: Value<boolean> = true) => set('initials', v, (x) => x !== false),
    ringColor: (v: Value<string>) =>
      set('ring', v, (x) => (x == null ? 'var(--background)' : (colors[String(x)] ?? String(x)))),
    label: (v: Value<string | null | undefined>) =>
      effect(() => {
        const l = $v(v);
        if (l == null) {
          e.removeAttribute('role');
          e.removeAttribute('aria-label');
        } else {
          e.setAttribute('role', 'img');
          e.setAttribute('aria-label', l);
          e.removeAttribute('aria-hidden');
        }
      }),
    variant: () => {},
  };
  return e;
}
