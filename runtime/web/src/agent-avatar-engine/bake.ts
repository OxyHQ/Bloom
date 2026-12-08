// The agent presets' frames in format BAV1 (docs/avatars-2026-12.md), the files the DOM and Kotlin `AgentAvatar` draw: the
// frames this engine's `renderVectorFrame` projects, taken on the 30 fps grid of each clip (idle, reaction, work) and packed as
// the outlines and clips only, so a host animates a character by drawing frame N and runs none of the engine. Platform
// neutral (no Node API): `scripts/avatars/bake.ts` writes what it returns.
//
// Two files per preset:
//   <preset>.still.bav  the portrait at rest, for the preset as authored and for each other accessory
//   <preset>.loops.bav  the idle, reaction and work clips
import { AVATAR_ACCESSORIES, type AvatarPresetId } from './catalog-ids';
import { avatarBodyHex, resolveAvatarCharacter } from './character';
import { CHARACTER_PRESET_DEFAULTS } from './character-preset-defaults';
import { composeVectorCharacter, loadVectorGeometry } from './vector-compose';
import { renderVectorFrame } from './vector-frame';
import type {
  VectorAction,
  VectorAssetLoader,
  VectorData,
  VectorFrame,
  VectorPart,
} from './vector-types';

/** Coordinates are stored in 1/Q of a unit of the 320 canvas (0.0625: a tenth of a pixel at 400 px). */
export const Q = 16;
export const GRID_FPS = 30;
const CLIPS: readonly VectorAction[] = ['idle', 'reaction', 'work'];
/** Retired ids never render. */
export const BAKED_ACCESSORIES = AVATAR_ACCESSORIES.filter((id) => id !== 'orb');
const UNCLIPPED = /^M-2 -2H322V322H-2Z/;
const GLINT_STYLES = new Set(['sparkle_capsules', 'highlight_capsules', 'double_highlights']);

/** The presets that are baked: every one but the retired `legacy`. */
export const BAKED_PRESETS = Object.keys(CHARACTER_PRESET_DEFAULTS).filter(
  (p) => p !== 'legacy',
) as AvatarPresetId[];

type Point = [number, number];

/** `M x y L x y … Z` subpaths as arrays of points. */
function subpaths(d: string): Point[][] {
  const subs: Point[][] = [];
  let cur: Point[] = [];
  let x = 0;
  let y = 0;
  for (const m of d.matchAll(/([MLHVZ])([^MLHVZ]*)/g)) {
    const body = m[2]!.trim();
    const nums = body ? body.split(/[ ,]+/).map(Number) : [];
    if (m[1] === 'M') {
      cur = [];
      subs.push(cur);
      for (let i = 0; i < nums.length; i += 2) cur.push([(x = nums[i]!), (y = nums[i + 1]!)]);
    } else if (m[1] === 'L') {
      for (let i = 0; i < nums.length; i += 2) cur.push([(x = nums[i]!), (y = nums[i + 1]!)]);
    } else if (m[1] === 'H') cur.push([(x = nums[0]!), y]);
    else if (m[1] === 'V') cur.push([x, (y = nums[0]!)]);
  }
  return subs;
}

class Out {
  bytes: number[] = [];
  varint(n: number) {
    let v = n >>> 0;
    while (v >= 0x80) {
      this.bytes.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    this.bytes.push(v);
  }
  zigzag(n: number) {
    this.varint((n << 1) ^ (n >> 31));
  }
  u8(n: number) {
    this.bytes.push(n & 0xff);
  }
  rgb(hex: string) {
    const n = Number.parseInt(hex.slice(1), 16);
    this.u8(n >> 16);
    this.u8(n >> 8);
    this.u8(n);
  }
  f32(n: number) {
    const view = new DataView(new ArrayBuffer(4));
    view.setFloat32(0, n, true);
    for (let i = 0; i < 4; i++) this.bytes.push(view.getUint8(i));
  }
  raw(buf: ArrayLike<number>) {
    for (let i = 0; i < buf.length; i++) this.bytes.push(buf[i]!);
  }
  buffer(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

/** One outline (or clip) as a shape: its subpaths, each a delta-coded run of quantized points. */
function encodeShape(subs: Point[][]): Uint8Array {
  const out = new Out();
  out.varint(subs.length);
  for (const sub of subs) {
    out.varint(sub.length);
    let px = 0;
    let py = 0;
    for (const [x, y] of sub) {
      const qx = Math.round(x * Q);
      const qy = Math.round(y * Q);
      out.zigzag(qx - px);
      out.zigzag(qy - py);
      px = qx;
      py = qy;
    }
  }
  return out.buffer();
}

export interface Slot {
  paint: 0 | 1 | 2;
  fill: string;
  fillOpacity: number;
  glint: boolean;
  stroke: string | undefined;
  strokeWidth: number;
}
export interface Entry {
  slot: number;
  d: number;
  clip: number;
  opacity: number;
}

const hexKey = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** A shape's outline as SVG path data, at the precision it is stored at (what `parseBav` reads back). */
function shapeText(subs: Point[][]): string {
  const at = (n: number) => String(Math.round(n * Q) / Q);
  return subs.map((sub) => `M${sub.map(([x, y]) => `${at(x)} ${at(y)}`).join('L')}Z`).join('');
}

/**
 * What a file is made of while it is built: the paths' constant paint, the shapes, and the frames. A live character
 * (`live.ts`) keeps one too, and reads its shapes back as `texts`.
 */
export class FramePack {
  slots: Slot[] = [];
  slotIndex = new Map<string, number>();
  shapes: Uint8Array[] = [];
  /** Each shape's outline as path data, by the same index as `shapes`. */
  texts: string[] = [];
  shapeIndex = new Map<string, number>();

  slot(path: VectorFrame['paths'][number], part: VectorPart, raw: string, eyes: string): number {
    const paint =
      part.role === 'body' || part.role === 'hand' || part.bodyPaint
        ? 1
        : part.role === 'eye'
          ? 2
          : 0;
    const key = JSON.stringify([
      paint,
      raw,
      path.fillOpacity,
      paint === 2 ? (GLINT_STYLES.has(eyes) ? 1 : 0) : (path.stroke ?? null),
      path.strokeWidth ?? null,
      path.role === 'panel',
    ]);
    let index = this.slotIndex.get(key);
    if (index === undefined) {
      index = this.slots.length;
      this.slotIndex.set(key, index);
      this.slots.push({
        paint,
        fill: raw,
        fillOpacity: path.fillOpacity,
        glint: paint === 2 && GLINT_STYLES.has(eyes),
        // A panel is outlined in its own colour; any other stroke is fixed, an eye's follows the body.
        stroke: paint === 2 ? undefined : path.role === 'panel' ? 'fill' : path.stroke,
        strokeWidth: path.strokeWidth ?? 1.5,
      });
    }
    return index;
  }

  shape(d: string): number {
    const subs = subpaths(d.replace(UNCLIPPED, ''));
    if (!subs.length) return 0;
    const bytes = encodeShape(subs);
    const key = hexKey(bytes);
    let index = this.shapeIndex.get(key);
    if (index === undefined) {
      index = this.shapes.length;
      this.shapeIndex.set(key, index);
      this.shapes.push(bytes);
      this.texts.push(shapeText(subs));
    }
    return index + 1;
  }

  /** A frame's paths as entries: path slot, outline, clip (0 for none) and opacity. */
  frame(drawn: VectorFrame, geometry: VectorData, eyes: string): Entry[] {
    return drawn.paths.map((path) => {
      const part = geometry.parts[Number(path.id)]!;
      return {
        slot: this.slot(path, part, part.color ?? '#171717', eyes),
        d: this.shape(path.d),
        clip: path.clip === undefined ? 0 : this.shape(path.clip),
        opacity: Math.round(Math.max(0, Math.min(1, path.opacity)) * 255),
      };
    });
  }

  header(out: Out, body: string) {
    out.raw([0x42, 0x41, 0x56, 0x31]); // BAV1
    // The body paint the preset is drawn in when the app names none.
    out.rgb(body);
    out.varint(this.slots.length);
    for (const s of this.slots) {
      out.u8(s.paint | (s.glint ? 4 : 0) | (s.stroke === 'fill' ? 8 : s.stroke ? 16 : 0));
      out.rgb(s.fill);
      out.u8(Math.round(s.fillOpacity * 255));
      if (s.stroke && s.stroke !== 'fill') out.rgb(s.stroke);
      if (s.stroke) out.u8(Math.round(s.strokeWidth * 10));
    }
    out.varint(this.shapes.length);
    for (const s of this.shapes) {
      out.varint(s.length);
      out.raw(s);
    }
  }
}

function writeFrame(out: Out, entries: readonly Entry[]) {
  out.varint(entries.length);
  for (const e of entries) {
    out.varint(e.slot);
    out.varint(e.d);
    out.varint(e.clip);
    out.u8(e.opacity);
  }
}

/** What one clip of a loops file holds: its frames, a run of equal frames stored once with its length. */
export interface BakedClip {
  readonly name: VectorAction;
  readonly duration: number;
  readonly count: number;
  readonly stored: number;
}

/** A preset's two files. */
export interface BakedPreset {
  readonly loops: Uint8Array;
  readonly still: Uint8Array;
  readonly clips: readonly BakedClip[];
}

/** The idle, reaction and work clips of a preset on the 30 fps grid. */
async function bakeLoops(preset: AvatarPresetId, loader: VectorAssetLoader) {
  const character = resolveAvatarCharacter({ preset });
  const geometry = await loadVectorGeometry(character, loader);
  const asset = await composeVectorCharacter(character, loader);
  const loops = new FramePack();
  const clips: {
    name: VectorAction;
    duration: number;
    count: number;
    frames: { key: string; entries: Entry[]; repeat: number }[];
  }[] = [];
  for (const name of CLIPS) {
    const clip = asset.clips[name];
    const count = Math.max(1, Math.round(clip.duration * GRID_FPS));
    const frames: { key: string; entries: Entry[]; repeat: number }[] = [];
    let last: (typeof frames)[number] | undefined;
    for (let i = 0; i < count; i++) {
      const drawn = renderVectorFrame(asset, { action: name, time: (i * clip.duration) / count });
      const entries = loops.frame(drawn, geometry, character.eyes);
      // A frame equal to the one before it is a repeat: stored once, held (`repeat` = how long).
      const key = JSON.stringify(entries);
      if (last && last.key === key) last.repeat++;
      else frames.push((last = { key, entries, repeat: 1 }));
    }
    clips.push({ name, duration: clip.duration, count, frames });
  }
  const out = new Out();
  loops.header(out, avatarBodyHex(character));
  out.varint(clips.length);
  for (const clip of clips) {
    out.u8(CLIPS.indexOf(clip.name));
    out.f32(clip.duration);
    out.varint(clip.count);
    out.varint(clip.frames.length);
    for (const frame of clip.frames) {
      out.varint(frame.repeat);
      writeFrame(out, frame.entries);
    }
  }
  return {
    bytes: out.buffer(),
    clips: clips.map(({ name, duration, count, frames }) => ({
      name,
      duration,
      count,
      stored: frames.length,
    })),
  };
}

/** The preset as authored, then each other accessory on its body, at rest. */
async function bakeStill(preset: AvatarPresetId, loader: VectorAssetLoader): Promise<Uint8Array> {
  const character = resolveAvatarCharacter({ preset });
  const stills = new FramePack();
  const variants: { accessory: (typeof BAKED_ACCESSORIES)[number]; entries: Entry[] }[] = [];
  for (const accessory of BAKED_ACCESSORIES) {
    let variant: ReturnType<typeof resolveAvatarCharacter>;
    try {
      variant = resolveAvatarCharacter({ preset, accessory });
    } catch {
      continue;
    }
    const geo = await loadVectorGeometry(variant, loader, ['idle']);
    const composed = await composeVectorCharacter(variant, loader, ['idle']);
    const drawn = renderVectorFrame(composed, { action: 'idle', time: 0 });
    variants.push({ accessory, entries: stills.frame(drawn, geo, variant.eyes) });
  }
  const out = new Out();
  stills.header(out, avatarBodyHex(character));
  out.varint(variants.length);
  for (const v of variants) {
    out.varint(BAKED_ACCESSORIES.indexOf(v.accessory));
    writeFrame(out, v.entries);
  }
  return out.buffer();
}

/** One preset's loops and still, drawn by this engine from the assets `loader` reads. */
export async function bakeAgentAvatar(
  preset: AvatarPresetId,
  loader: VectorAssetLoader,
): Promise<BakedPreset> {
  const loops = await bakeLoops(preset, loader);
  return { loops: loops.bytes, still: await bakeStill(preset, loader), clips: loops.clips };
}

/** Only the still: what a preset looks like at rest with each accessory (cheap; the loops take seconds). */
export function bakeAgentAvatarStill(
  preset: AvatarPresetId,
  loader: VectorAssetLoader,
): Promise<Uint8Array> {
  return bakeStill(preset, loader);
}
