// BAV1: an agent preset's frames as `scripts/avatars/bake.ts` bakes them (the outlines and clips
// Bloom's own renderer, `agent-avatar-engine/`, draws, on a 30 fps grid per clip), read here for the DOM's `AgentAvatar`,
// `AvatarGroup` and `AgentAvatarSelection`. No engine and no React: a character is animated by writing
// the paths of frame N. The format is documented in docs/avatars-2026-12.md.

import { ACCOUNT_COLORS } from './agent-avatar-account-colors.generated';
import { normalizeAvatarSkinColor } from './paint-engine/agent-avatar/skin-color';
import { AGENT_AVATAR_FILES } from './agent-avatar-files';

/** The window an avatar is drawn through: a square round the figures of the 320 canvas. */
export const AVATAR_VIEWBOX = '52 70 216 216';
/** The grid a clip is baked on, frames a second. */
export const GRID_FPS = 30;
/** What an unclipped clip would be: the frame and a margin; the baker leaves it off, a clip adds it back. */
export const CLIP_RECT = 'M-2 -2H322V322H-2Z';
const Q = 16;

/** Accessories in the order the baker indexes them (`AVATAR_ACCESSORIES` without the retired `orb`). */
export const BAV_ACCESSORIES = [
  'none',
  'headphones',
  'bow',
  'beanie',
  'hat',
  'beret',
  'three_lobe',
  'crown',
  'felipe_beret',
] as const;
/** The clips a character plays: its three authored ones, and the head shake a sad mood starts with (a live character's only). */
export type BavClipName = 'idle' | 'reaction' | 'work' | 'decline';
const CLIP_NAMES: readonly BavClipName[] = ['idle', 'reaction', 'work', 'decline'];

/** What never changes about a path in a file: its paint. */
export interface BavSlot {
  /** 0 a fixed fill, 1 the body's paint, 2 an eye (its ink follows the body). */
  readonly paint: 0 | 1 | 2;
  readonly fill: string;
  readonly fillOpacity: number;
  /** An eye drawn as a dark disc with separate glints: it gets a light outline on a dark body. */
  readonly glint: boolean;
  /** A fixed stroke colour, or `fill`: the path's own fill (a panel). */
  readonly stroke: string | 'fill' | undefined;
  readonly strokeWidth: number;
}
/** One path of a frame: its slot, its outline, its clip (0 for none; else a shape's index + 1) and its opacity. */
export interface BavEntry {
  readonly slot: number;
  readonly d: number;
  readonly clip: number;
  readonly opacity: number;
}
/** A clip on its grid: how long it lasts, how many grid frames it has, and the paths of each. */
export interface BavClip {
  readonly duration: number;
  /** Frames on the grid. */
  readonly count: number;
  /** The paths of grid frame `grid` (0 to `count - 1`). */
  frame(grid: number): readonly BavEntry[];
}
/** A clip as a file stores it: its distinct frames, and for each grid frame which of them it shows. */
export interface BavFileClip extends BavClip {
  readonly frames: readonly (readonly BavEntry[])[];
  readonly index: Uint16Array;
}
/**
 * A character's frames, as a host draws them: a baked file (`parseBav`), or a live character's (`agent-avatar-live.ts`),
 * whose frames are made as they are first played.
 */
export interface Bav<Clip extends BavClip = BavClip> {
  /** The body paint the preset is drawn in when the app names none. */
  readonly body: string;
  /** The paths' paints. A live character's grows as frames are made. */
  readonly slots: readonly BavSlot[];
  readonly clips: Partial<Record<BavClipName, Clip>>;
  /** An accessory's still (index into `BAV_ACCESSORIES`). */
  readonly stills: ReadonlyMap<number, readonly BavEntry[]>;
  /** A shape as SVG path data (an outline) or the clip's (with the rectangle it is cut from). */
  path(shape: number): string;
  clipPath(shape: number): string;
}
/** A baked file. */
export interface BavFile extends Bav<BavFileClip> {
  readonly shapes: number;
  /** A shape's points, as the baker quantized them. */
  points(shape: number): number[][][];
}

class Reader {
  at = 0;
  readonly bytes: Uint8Array;
  // Not a parameter property: the dev server's eraser (`erasableSyntaxOnly`) has none.
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }
  u8(): number {
    return this.bytes[this.at++]!;
  }
  varint(): number {
    let result = 0;
    let shift = 0;
    for (;;) {
      const b = this.u8();
      result |= (b & 0x7f) << shift;
      if (b < 0x80) return result >>> 0;
      shift += 7;
    }
  }
  zigzag(): number {
    const n = this.varint();
    return (n >>> 1) ^ -(n & 1);
  }
  rgb(): string {
    const r = this.u8();
    const g = this.u8();
    const b = this.u8();
    return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
  }
  f32(): number {
    const view = new DataView(this.bytes.buffer, this.bytes.byteOffset + this.at, 4);
    this.at += 4;
    return view.getFloat32(0, true);
  }
}

const num = (n: number) => String(Math.round(n * 10000) / 10000);

/** Reads a BAV1 file (inflated). `kind` says which sections follow the shared header. */
export function parseBav(bytes: Uint8Array, kind: 'loops' | 'still'): BavFile {
  const r = new Reader(bytes);
  if (String.fromCharCode(r.u8(), r.u8(), r.u8(), r.u8()) !== 'BAV1')
    throw new Error('Not a BAV1 avatar file.');
  const body = r.rgb();
  const slots: BavSlot[] = [];
  for (let n = r.varint(); n > 0; n--) {
    const flags = r.u8();
    const fill = r.rgb();
    const fillOpacity = r.u8() / 255;
    let stroke: BavSlot['stroke'];
    let strokeWidth = 1.5;
    if (flags & 16) stroke = r.rgb();
    else if (flags & 8) stroke = 'fill';
    if (flags & 24) strokeWidth = r.u8() / 10;
    slots.push({
      paint: (flags & 3) as 0 | 1 | 2,
      fill,
      fillOpacity,
      glint: (flags & 4) !== 0,
      stroke,
      strokeWidth,
    });
  }
  const starts: number[] = [];
  const shapeCount = r.varint();
  for (let n = 0; n < shapeCount; n++) {
    const length = r.varint();
    starts.push(r.at);
    r.at += length;
  }
  const frame = (): BavEntry[] => {
    const entries: BavEntry[] = [];
    for (let n = r.varint(); n > 0; n--) {
      entries.push({ slot: r.varint(), d: r.varint(), clip: r.varint(), opacity: r.u8() });
    }
    return entries;
  };
  const clips: Partial<Record<BavClipName, BavFileClip>> = {};
  const stills = new Map<number, readonly BavEntry[]>();
  if (kind === 'loops') {
    for (let n = r.varint(); n > 0; n--) {
      const name = CLIP_NAMES[r.u8()]!;
      const duration = r.f32();
      const count = r.varint();
      const distinct: BavEntry[][] = [];
      const index = new Uint16Array(count);
      let grid = 0;
      for (let f = r.varint(); f > 0; f--) {
        const repeat = r.varint();
        distinct.push(frame());
        for (let k = 0; k < repeat && grid < count; k++) index[grid++] = distinct.length - 1;
      }
      clips[name] = {
        duration,
        count,
        frames: distinct,
        index,
        frame: (grid) => distinct[index[grid]!]!,
      };
    }
  } else {
    for (let n = r.varint(); n > 0; n--) {
      const accessory = r.varint();
      stills.set(accessory, frame());
    }
  }
  const cache = new Map<number, number[][][]>();
  const points = (shape: number): number[][][] => {
    let known = cache.get(shape);
    if (known) return known;
    const p = new Reader(bytes);
    p.at = starts[shape - 1]!;
    known = [];
    for (let subs = p.varint(); subs > 0; subs--) {
      const sub: number[][] = [];
      let x = 0;
      let y = 0;
      for (let k = p.varint(); k > 0; k--) {
        x += p.zigzag();
        y += p.zigzag();
        sub.push([x / Q, y / Q]);
      }
      known.push(sub);
    }
    cache.set(shape, known);
    return known;
  };
  const text = new Map<number, string>();
  const path = (shape: number): string => {
    if (shape === 0) return '';
    let known = text.get(shape);
    if (known === undefined) {
      known = points(shape)
        .map((sub) => `M${sub.map(([x, y]) => `${num(x!)} ${num(y!)}`).join('L')}Z`)
        .join('');
      text.set(shape, known);
    }
    return known;
  };
  return {
    body,
    slots,
    shapes: shapeCount,
    clips,
    stills,
    path,
    clipPath: (shape) => (shape === 0 ? '' : CLIP_RECT + path(shape)),
    points,
  };
}

/** The inflater: the browser's `DecompressionStream` unless a host (a test) sets another. */
let inflater: ((bytes: Uint8Array) => Promise<Uint8Array> | Uint8Array) | undefined;
export function setBavInflater(fn: typeof inflater): void {
  inflater = fn;
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  if (inflater) return inflater(bytes);
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function unbase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const loaded = new Map<string, Promise<BavFile | undefined>>();
const peeked = new Map<string, BavFile>();
/** A preset's file, loaded once (one chunk per preset and kind); `undefined` for a preset with none. */
export function loadBav(preset: string, kind: 'loops' | 'still'): Promise<BavFile | undefined> {
  const key = `${preset}/${kind}`;
  let known = loaded.get(key);
  if (!known) {
    const load = AGENT_AVATAR_FILES[key];
    known = load
      ? load().then(async (m) => {
          const bav = parseBav(await inflate(unbase64(m.default)), kind);
          peeked.set(key, bav);
          return bav;
        })
      : Promise.resolve(undefined);
    loaded.set(key, known);
  }
  return known;
}

/** A preset's file if it is already loaded (no waiting). */
export function peekBav(preset: string, kind: 'loops' | 'still'): BavFile | undefined {
  return peeked.get(`${preset}/${kind}`);
}

/** The accessory each preset is authored with (`CHARACTER_PRESET_DEFAULTS`). */
export const PRESET_ACCESSORIES: Readonly<Record<string, string>> = {
  blue_beret: 'felipe_beret',
  alfred: 'bow',
  purple_heart: 'none',
  lime_frog: 'bow',
  coral_monocle: 'none',
  gus: 'none',
  blue_spectacles: 'three_lobe',
  lime_headphones: 'headphones',
  clippo: 'none',
};

// ---- paint --------------------------------------------------------------------------------------

/** Bloom's named body paints (`CHARACTER_COLORS`). */
export const AVATAR_COLORS: Readonly<Record<string, string>> = {
  pink: '#fa70ab',
  orchid: '#dd6adc',
  violet: '#a25bff',
  blue: '#4778ff',
  cyan: '#00b1ff',
  teal: '#04bb9f',
  lime: '#b6d80b',
  yellow: '#ffcc38',
  coral: '#ff8066',
};

/** A character as the DOM nodes are given one: flat fields (a `character: {…}` record also works). */
export interface AvatarCharacter {
  readonly preset?: string | null;
  /** The parts a character is built from (all four without a `preset`; with one, any it changes): drawn live (`agent-avatar-live.ts`). */
  readonly shape?: string | null;
  readonly eyes?: string | null;
  readonly eyewear?: string | null;
  /** The eyes' separation, 0.5 to 1.5 of the shape's. */
  readonly eyeSpacing?: number | null;
  readonly color?: string | null;
  /** What `User.color` holds (a Bloom colour preset's key or a hex): the gemie's paint, over `bodyColor` and `color`. */
  readonly accountColor?: string | null;
  readonly bodyColor?: string | null;
  readonly accessory?: string | null;
}

/** An account colour as a seed: a colour preset's key, or a `#rrggbb` / `#rgb` hex. */
export function accountSeed(value: string): string | undefined {
  const key = value.trim().toLowerCase();
  const preset = ACCOUNT_COLORS[key];
  if (preset) return preset;
  if (/^#[0-9a-f]{6}$/.test(key)) return key;
  if (/^#[0-9a-f]{3}$/.test(key)) return `#${[...key.slice(1)].map((d) => d + d).join('')}`;
  return undefined;
}

/**
 * The body's paint: the account's colour (`accountColor`, lifted to the skin floor), else `bodyColor` (the same), else
 * the named `color`, else the preset's.
 */
export function bodyPaint(bav: Bav, character: AvatarCharacter): string {
  const account = character.accountColor ? accountSeed(character.accountColor) : undefined;
  if (account) return normalizeAvatarSkinColor(account);
  const hex = character.bodyColor;
  if (hex && /^#[0-9a-f]{6}$/i.test(hex)) return normalizeAvatarSkinColor(hex);
  const named = character.color ? AVATAR_COLORS[character.color] : undefined;
  if (named) return named;
  if (character.color && /^#[0-9a-f]{6}$/i.test(character.color))
    return normalizeAvatarSkinColor(character.color);
  return bav.body;
}

/**
 * The body paint an account colour draws (`User.color`: a colour preset's key or a hex), as `#rrggbb` lifted to the skin floor:
 * what `bodyPaint` paints for `accountColor`. `undefined` for a colour that names nothing (`AvatarPaint.bloom`'s
 * `avatarAccountPaint`).
 */
export function avatarAccountPaint(color: string): string | undefined {
  const seed = accountSeed(color);
  return seed === undefined ? undefined : normalizeAvatarSkinColor(seed);
}

/** `hex` (`#rrggbb`) lifted to the avatar skin floor, L* 45 (`normalizeAvatarSkinColor`); anything else as it is. */
export function avatarSkinColor(hex: string): string {
  return /^#[0-9a-f]{6}$/i.test(hex) ? normalizeAvatarSkinColor(hex.toLowerCase()) : hex;
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}
/** WCAG contrast of two `#rrggbb` colours (`contrastRatio`). */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}
const LIGHT_INK = '#f6f7f2';

/** What a path is drawn in once the body is painted `body`. */
export interface BavPaint {
  readonly fill: string;
  readonly stroke: string | undefined;
  readonly strokeWidth: number | undefined;
}

/**
 * The paint of every slot of a file for a body paint (eyes follow `resolveVectorEyeInk` and
 * `vectorEyeBaseOutline`). The eyes' inks are those of the character drawn: pass its `entries` (a still
 * of an accessory has its own eyes), or none for a file whose slots are all one character's (its loops).
 */
export function paintSlots(bav: Bav, body: string, entries?: readonly BavEntry[]): BavPaint[] {
  const used = entries && new Set(entries.map((e) => e.slot));
  const inks = new Set(
    bav.slots.filter((s, i) => s.paint === 2 && (!used || used.has(i))).map((s) => s.fill),
  );
  const [ink] = inks;
  const readable =
    inks.size === 1 &&
    ink !== undefined &&
    contrast(ink, body) < 3 &&
    contrast(LIGHT_INK, body) > contrast(ink, body)
      ? LIGHT_INK
      : undefined;
  return bav.slots.map((slot) => {
    if (slot.paint === 1) return { fill: body, stroke: undefined, strokeWidth: undefined };
    if (slot.paint === 2) {
      const outline =
        slot.glint &&
        contrast(slot.fill, body) < 3 &&
        contrast(LIGHT_INK, body) >= 3 &&
        contrast(slot.fill, LIGHT_INK) >= 3
          ? LIGHT_INK
          : undefined;
      return {
        fill: readable ?? slot.fill,
        stroke: outline,
        strokeWidth: outline ? 2 : undefined,
      };
    }
    const stroke = slot.stroke === 'fill' ? slot.fill : slot.stroke;
    return { fill: slot.fill, stroke, strokeWidth: stroke ? slot.strokeWidth : undefined };
  });
}

/**
 * The still of a preset wearing `accessory` (its own when none is named): the preset as authored, or
 * a variant that is not animated. `authored` says whether the loops of the file are this character's.
 */
export function stillOf(
  bav: Bav,
  preset: string,
  accessory: string | null | undefined,
): { entries: readonly BavEntry[]; authored: boolean } | undefined {
  const own = PRESET_ACCESSORIES[preset] ?? 'none';
  const wanted = accessory && accessory !== 'orb' ? accessory : own;
  const index = BAV_ACCESSORIES.indexOf(wanted as (typeof BAV_ACCESSORIES)[number]);
  const entries = index >= 0 ? bav.stills.get(index) : undefined;
  return entries ? { entries, authored: wanted === own } : undefined;
}
