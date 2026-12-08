// `AgentAvatar` on the DOM: a character drawn from the frames Bloom's own renderer was baked into
// (`agent-avatar-bav.ts`), or, for a character built from its parts or in a mood, the frames the renderer makes as
// they are played (`agent-avatar-live.ts`), and animated as React Native's is: at rest the idle clip loops on its 30 fps
// grid, a change of `reactionKey` plays the reaction and returns to idle, a change of `workingKey` plays
// the work clip, `entranceKey` fades the character in. One `requestAnimationFrame` loop serves every
// avatar on the page; an avatar off screen, on a hidden tab, paused, a portrait or under reduced motion
// draws nothing after its first picture, and a frame that is the one already drawn is not written.

import { bind, doc, el } from './core';
import {
  AVATAR_VIEWBOX,
  type AvatarCharacter,
  type Bav,
  type BavClip,
  type BavClipName,
  type BavEntry,
  type BavPaint,
  bodyPaint,
  loadBav,
  paintSlots,
  peekBav,
  stillOf,
} from './agent-avatar-bav';
import { type AvatarMood, drawsLive, loadLive, peekLive } from './agent-avatar-live';
import type { BloomElement } from './nodes';
import { onCleanup, type Value } from './reactive';

const SVG_NS = 'http://www.w3.org/2000/svg';
let faces = 0;
/** The rungs of Bloom's avatar (`AVATAR_SIZES`), in px. */
export const AVATAR_SIZES: Readonly<Record<string, number>> = {
  xs: 20,
  sm: 24,
  md: 32,
  lg: 36,
  xl: 40,
};

/** The longest a frame may advance an avatar's clock (a stalled tab resumes where it was). */
const MAX_FRAME_SECONDS = 0.064;
const ENTRANCE_SECONDS = 0.25;

// ---- the one frame loop ----------------------------------------------------------------------

interface Ticker {
  /** Advances by `delta` seconds; false when it has nothing more to draw until it is woken. */
  tick(delta: number): boolean;
}
const tickers = new Set<Ticker>();
let handle = 0;
let last: number | undefined;

function frame(now: number): void {
  handle = 0;
  const delta =
    last === undefined ? 0 : Math.max(0, Math.min(MAX_FRAME_SECONDS, (now - last) / 1000));
  last = now;
  // A Set may be added to and deleted from while it is walked (a ticker that stops leaves, one that is woken joins the next frame): no copy.
  for (const t of tickers) if (!t.tick(delta)) tickers.delete(t);
  if (tickers.size > 0) handle = globalThis.requestAnimationFrame(frame);
  else last = undefined;
}

function start(t: Ticker): void {
  tickers.add(t);
  if (!handle && typeof globalThis.requestAnimationFrame === 'function')
    handle = globalThis.requestAnimationFrame(frame);
}

/** How many avatars the loop is drawing (for a test and for the page's own diagnostics). */
export function animatingAvatars(): number {
  return tickers.size;
}

// ---- state shared by the page ------------------------------------------------------------------

function prefersReducedMotion(): boolean {
  return (
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** What an avatar is told besides its look: a change of a key plays its motion. */
export interface AgentAvatarOptions {
  readonly reactionKey?: number | null;
  readonly idleKey?: number | null;
  readonly workingKey?: number | null;
  readonly entranceKey?: number | null;
  /** How many times the work clip plays (once when none). */
  readonly workingCycles?: number | null;
}

/** The character a node is given: flat fields, or the same under `character`. */
export function characterOf(given: unknown): AvatarCharacter {
  const value = (given ?? {}) as AvatarCharacter & { character?: AvatarCharacter | null };
  return value.character ?? value;
}

export type FaceMotion = 'auto' | 'always' | 'never';

/** A gap cut around the character's silhouette, painted in the surface's colour (`withHalo`). */
export interface FaceHalo {
  readonly color: string;
  readonly width: number;
}

export class Face {
  readonly el: BloomElement;
  private readonly svg: SVGSVGElement;
  private readonly defs: SVGDefsElement;
  private readonly halo: SVGPathElement;
  private readonly id = `bl-aa${++faces}`;
  private paths: SVGPathElement[] = [];
  private clips: SVGClipPathElement[] = [];
  private clipPaths: SVGPathElement[] = [];
  private written: { d: number; clip: number; sig: string }[] = [];

  private character: AvatarCharacter = {};
  private mood: AvatarMood | undefined;
  /** Whether the character is the engine's (`drawsLive`) rather than a preset's baked file. */
  private engineDrawn = false;
  /** Whether the sad mood's head shake has played for the loops now held. */
  private declined = false;
  private size = 64;
  private haloStyle: FaceHalo | undefined;
  private portrait = false;
  private paused = false;
  private interactive = false;
  private motion: FaceMotion = 'auto';
  private reduced = prefersReducedMotion();
  private visible = true;
  private disposed = false;
  private generation = 0;

  private still: Bav | undefined;
  private stillEntries: readonly BavEntry[] | undefined;
  private authored = false;
  private loops: Bav | undefined;
  private loading: Promise<void> | undefined;
  private paint: BavPaint[] = [];
  private painted: { bav: Bav; scope: readonly BavEntry[] | undefined; body: string } | undefined;
  private body = '';
  /** What is drawn now. */
  private drawn: { bav: Bav; entries: readonly BavEntry[] } | undefined;
  private silhouetteOf: readonly BavEntry[] | undefined;
  private silhouetteText = '';

  private action: BavClipName = 'idle';
  private time = 0;
  private repeats = 1;
  private entrance = 1;
  private cycles = 1;
  private keys: AgentAvatarOptions | undefined;
  private observer: IntersectionObserver | undefined;
  private ticker: Ticker = { tick: (delta) => this.advance(delta) };
  private mediaQuery: MediaQueryList | undefined;
  private onMedia = () => {
    this.reduced = prefersReducedMotion();
    this.refresh();
  };

  constructor(tag: 'span' | 'div' = 'span') {
    this.el = el(tag, 'bl-agent-avatar') as BloomElement;
    this.el.setAttribute('role', 'img');
    const svg = doc().createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', AVATAR_VIEWBOX);
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.setAttribute('aria-hidden', 'true');
    this.svg = svg;
    this.defs = doc().createElementNS(SVG_NS, 'defs');
    this.halo = doc().createElementNS(SVG_NS, 'path');
    this.halo.setAttribute('data-halo', '');
    this.halo.setAttribute('stroke-linejoin', 'round');
    svg.append(this.defs);
    this.el.appendChild(svg);
    if (typeof IntersectionObserver !== 'undefined') {
      this.observer = new IntersectionObserver((entries) => {
        const seen = entries[entries.length - 1]?.isIntersecting ?? true;
        if (seen !== this.visible) {
          this.visible = seen;
          this.refresh();
        }
      });
      this.observer.observe(this.el);
    }
    if (typeof globalThis.matchMedia === 'function') {
      this.mediaQuery = globalThis.matchMedia('(prefers-reduced-motion: reduce)');
      this.mediaQuery.addEventListener?.('change', this.onMedia);
    }
    this.el.addEventListener('pointerdown', () => {
      if (this.interactive) this.play('reaction');
    });
  }

  // ---- what the node is told

  setCharacter(value: unknown): void {
    this.character = characterOf(value);
    this.reload();
  }
  /** `.mood(.sad)`: the character shakes its head once, then stays dejected over every clip (`neutral` lifts it). */
  setMood(mood: AvatarMood | undefined): void {
    if (mood === this.mood) return;
    this.mood = mood;
    this.reload();
  }
  private reload(): void {
    this.engineDrawn = drawsLive(this.character, this.mood);
    this.declined = false;
    this.generation++;
    this.still = undefined;
    this.stillEntries = undefined;
    this.loops = undefined;
    this.loading = undefined;
    this.authored = false;
    this.action = 'idle';
    this.time = 0;
    this.clear();
    this.loadStill();
  }
  setSize(px: number): void {
    this.size = px;
    this.el.style.setProperty('--bl-avatar', `${px}px`);
    this.redrawHalo();
  }
  setHalo(halo: FaceHalo | undefined): void {
    this.haloStyle = halo;
    this.svg.style.overflow = halo ? 'visible' : '';
    if (halo) {
      this.halo.style.fill = halo.color;
      this.halo.style.stroke = halo.color;
      if (!this.halo.parentNode) this.svg.insertBefore(this.halo, this.defs.nextSibling);
    } else this.halo.remove();
    this.redrawHalo();
  }
  setPortrait(on: boolean): void {
    this.portrait = on;
    this.refresh();
  }
  setPaused(on: boolean): void {
    this.paused = on;
    this.refresh();
  }
  setInteractive(on: boolean): void {
    this.interactive = on;
  }
  setMotion(motion: FaceMotion): void {
    this.motion = motion;
    this.refresh();
  }
  /** A change of a key plays its motion (the first value only records it). */
  setKeys(next: AgentAvatarOptions): void {
    const before = this.keys;
    this.keys = next;
    this.cycles = Math.max(1, Math.floor(next.workingCycles ?? 1)) || 1;
    if (before === undefined) return;
    if (next.reactionKey !== before.reactionKey) this.play('reaction');
    if (next.workingKey !== before.workingKey) this.play('work');
    if (next.idleKey !== before.idleKey) this.play('idle');
    if (next.entranceKey !== before.entranceKey && this.live) {
      this.entrance = 0;
      this.svg.style.opacity = '0';
      this.play('idle');
    }
  }

  /** The union of the paths of the picture now drawn: the character's outline, as one path. */
  silhouette(): string {
    const drawn = this.drawn;
    if (!drawn) return '';
    if (this.silhouetteOf !== drawn.entries) {
      this.silhouetteOf = drawn.entries;
      this.silhouetteText = drawn.entries.map((e) => drawn.bav.path(e.d)).join('');
    }
    return this.silhouetteText;
  }
  /** The silhouette of the character at rest, whatever the avatar is drawing. */
  restSilhouette(): string {
    const still = this.still;
    const entries = this.stillEntries;
    return still && entries ? entries.map((e) => still.path(e.d)).join('') : '';
  }
  /** Called when the character's still has been drawn (it arrives after the node is built). */
  onStill: (() => void) | undefined;
  /** Whether the character is Clippo's wire (its silhouette is drawn as a circle). */
  get isWire(): boolean {
    return (this.character.shape ?? this.character.preset) === 'clippo';
  }
  /** The body paint the character is drawn in. */
  get bodyColor(): string {
    return this.body;
  }
  /** Whether the avatar moves at all right now (its loop is in the frame loop). */
  get animating(): boolean {
    return tickers.has(this.ticker);
  }

  dispose(): void {
    this.disposed = true;
    this.generation++;
    tickers.delete(this.ticker);
    this.observer?.disconnect();
    this.mediaQuery?.removeEventListener?.('change', this.onMedia);
  }

  // ---- loading

  private peekFile(kind: 'loops' | 'still'): Bav | undefined {
    return this.engineDrawn
      ? peekLive(this.character, this.mood, kind)
      : peekBav(this.character.preset ?? '', kind);
  }
  private loadFile(kind: 'loops' | 'still'): Promise<Bav | undefined> {
    return this.engineDrawn
      ? loadLive(this.character, this.mood, kind)
      : loadBav(this.character.preset ?? '', kind);
  }

  private loadStill(): void {
    const generation = this.generation;
    const known = this.peekFile('still');
    if (known) {
      this.takeStill(known);
      return;
    }
    void this.loadFile('still').then((bav) => {
      if (bav && generation === this.generation && !this.disposed) this.takeStill(bav);
    });
  }

  private takeStill(bav: Bav): void {
    // A live character's still is its own look's, and its loops are that look's.
    const [own] = bav.stills.values();
    const found = this.engineDrawn
      ? own && { entries: own, authored: true }
      : stillOf(bav, this.character.preset ?? '', this.character.accessory);
    if (!found) return;
    this.still = bav;
    this.stillEntries = found.entries;
    this.authored = found.authored;
    this.body = bodyPaint(bav, this.character);
    this.useEntries(bav, found.entries);
    this.refresh();
    this.onStill?.();
  }

  private ensureLoops(): void {
    if (this.loops || this.loading || !this.authored) return;
    const generation = this.generation;
    const known = this.peekFile('loops');
    if (known) {
      this.takeLoops(known);
      return;
    }
    this.loading = this.loadFile('loops').then((bav) => {
      this.loading = undefined;
      if (!bav || generation !== this.generation || this.disposed) return;
      this.takeLoops(bav);
      this.refresh();
    });
  }

  /** The loops arrive; a sad character starts by shaking its head (the kit's `initialVectorMood`). */
  private takeLoops(bav: Bav): void {
    this.loops = bav;
    if (bav.clips.decline && !this.declined) {
      this.declined = true;
      this.action = 'decline';
      this.time = 0;
    }
  }

  // ---- state

  /** Whether the avatar may move: not paused, not a portrait, not reduced, not `never`, and authored. */
  private get live(): boolean {
    return (
      this.authored &&
      !this.paused &&
      !this.portrait &&
      !this.reduced &&
      this.motion !== 'never' &&
      !this.disposed
    );
  }

  private play(action: BavClipName): void {
    if (!this.live) return;
    this.action = action;
    this.time = 0;
    this.repeats = action === 'work' ? this.cycles : 1;
    this.refresh();
  }

  /** Brings the drawing and the frame loop in line with the state. */
  private refresh(): void {
    if (this.disposed) return;
    if (!this.live) {
      tickers.delete(this.ticker);
      this.action = 'idle';
      this.time = 0;
      this.entrance = 1;
      this.svg.style.opacity = '';
      if (this.still && this.stillEntries) this.useEntries(this.still, this.stillEntries);
      return;
    }
    if (!this.visible) {
      tickers.delete(this.ticker);
      return;
    }
    this.ensureLoops();
    if (this.loops && !tickers.has(this.ticker)) {
      this.advance(0);
      start(this.ticker);
    }
  }

  private advance(delta: number): boolean {
    const loops = this.loops;
    if (!loops || !this.live || !this.visible) return false;
    if (this.entrance < 1) {
      this.entrance = Math.min(1, this.entrance + delta / ENTRANCE_SECONDS);
      this.svg.style.opacity = this.entrance >= 1 ? '' : String(this.entrance);
    }
    this.time += delta;
    let clip: BavClip | undefined = loops.clips[this.action];
    if (clip && this.action !== 'idle' && this.time >= clip.duration) {
      if (this.action === 'work' && this.repeats > 1) {
        this.repeats--;
        this.time -= clip.duration;
      } else if (this.action === 'decline') {
        // The shake was laid over the idle clip: the idle carries on where it is.
        this.action = 'idle';
        clip = loops.clips.idle;
      } else {
        this.action = 'idle';
        this.time = 0;
        this.repeats = 1;
        clip = loops.clips.idle;
      }
    }
    if (!clip) return true;
    const t =
      this.action === 'idle' ? this.time % clip.duration : Math.min(this.time, clip.duration);
    const grid = Math.max(
      0,
      Math.min(clip.count - 1, Math.floor((t / clip.duration) * clip.count)),
    );
    this.useEntries(loops, clip.frame(grid));
    return true;
  }

  // ---- drawing

  private clear(): void {
    this.drawn = undefined;
    this.silhouetteOf = undefined;
    for (const p of this.paths) p.remove();
    for (const c of this.clips) c.remove();
    this.paths = [];
    this.clips = [];
    this.clipPaths = [];
    this.written = [];
    this.halo.setAttribute('d', '');
  }

  /** Draws `entries` of `bav`; one already drawn is left alone. */
  private useEntries(bav: Bav, entries: readonly BavEntry[]): void {
    if (this.drawn?.entries === entries && this.drawn.bav === bav) return;
    // A still of an accessory has its own eyes, so its paint is its own; a file of loops is one character's.
    const scope = bav === this.still ? entries : undefined;
    const was = this.painted;
    // A live character's paints grow as its frames are made.
    if (
      !was ||
      was.bav !== bav ||
      was.scope !== scope ||
      was.body !== this.body ||
      this.paint.length !== bav.slots.length
    ) {
      this.painted = { bav, scope, body: this.body };
      this.paint = paintSlots(bav, this.body, scope);
      for (const w of this.written) w.sig = '';
    }
    this.drawn = { bav, entries };
    const n = entries.length;
    while (this.paths.length < n) this.grow();
    while (this.paths.length > n) {
      this.paths.pop()!.remove();
      this.clips.pop()!.remove();
      this.clipPaths.pop();
      this.written.pop();
    }
    for (let i = 0; i < n; i++) {
      const entry = entries[i]!;
      const path = this.paths[i]!;
      const was = this.written[i]!;
      if (was.d !== entry.d) {
        path.setAttribute('d', bav.path(entry.d));
        was.d = entry.d;
      }
      if (was.clip !== entry.clip) {
        if (entry.clip) {
          this.clipPaths[i]!.setAttribute('d', bav.clipPath(entry.clip));
          if (was.clip <= 0) path.setAttribute('clip-path', `url(#${this.id}-${i})`);
        } else path.removeAttribute('clip-path');
        was.clip = entry.clip;
      }
      const sig = `${entry.slot}|${entry.opacity}`;
      if (was.sig !== sig) {
        was.sig = sig;
        const slot = bav.slots[entry.slot]!;
        const paint = this.paint[entry.slot]!;
        path.setAttribute('fill', paint.fill);
        const opacity = entry.opacity / 255;
        if (opacity !== 1) path.setAttribute('opacity', String(Math.round(opacity * 1000) / 1000));
        else path.removeAttribute('opacity');
        if (slot.fillOpacity !== 1)
          path.setAttribute('fill-opacity', String(Math.round(slot.fillOpacity * 1000) / 1000));
        else path.removeAttribute('fill-opacity');
        if (paint.stroke) {
          path.setAttribute('stroke', paint.stroke);
          path.setAttribute('stroke-width', String(paint.strokeWidth ?? 1.5));
        } else {
          path.removeAttribute('stroke');
          path.removeAttribute('stroke-width');
        }
      }
    }
    this.redrawHalo();
  }
  private grow(): void {
    const i = this.paths.length;
    const path = doc().createElementNS(SVG_NS, 'path');
    const clip = doc().createElementNS(SVG_NS, 'clipPath');
    clip.setAttribute('id', `${this.id}-${i}`);
    clip.setAttribute('clipPathUnits', 'userSpaceOnUse');
    const inner = doc().createElementNS(SVG_NS, 'path');
    inner.setAttribute('clip-rule', 'nonzero');
    clip.appendChild(inner);
    this.defs.appendChild(clip);
    this.svg.appendChild(path);
    this.paths.push(path);
    this.clips.push(clip);
    this.clipPaths.push(inner);
    this.written.push({ d: -1, clip: -1, sig: '' });
  }

  private redrawHalo(): void {
    const halo = this.haloStyle;
    if (!halo || !this.drawn) return;
    this.halo.setAttribute('d', this.silhouette());
    // Units of the 216-wide window per pixel, so the gap is `width` pixels at any size.
    this.halo.setAttribute(
      'stroke-width',
      String(Math.round(((halo.width * 216 * 2) / this.size) * 1000) / 1000),
    );
  }
}

/** `AgentAvatar`'s `own` modifiers over a face. */
export function faceModifiers(face: Face): Record<string, (...args: never[]) => void> {
  return {
    size: (v: Value<string | number>) =>
      bind(v, (s) =>
        face.setSize(typeof s === 'number' ? s : (AVATAR_SIZES[s] ?? (Number(s) || 64))),
      ),
    mood: (v: Value<string | null | undefined>) =>
      bind(v, (m) => face.setMood(m === 'sad' ? 'sad' : undefined)),
    paused: (v: Value<boolean> = true) => bind(v, (on) => face.setPaused(!!on)),
    interactive: (v: Value<boolean> = true) => bind(v, (on) => face.setInteractive(!!on)),
    portrait: (v: Value<boolean> = true) => bind(v, (on) => face.setPortrait(!!on)),
  };
}

/**
 * `AgentAvatar({ preset: "blue_beret", color: "violet" }).size(.xl).label("Pepe")`: the character as Bloom's
 * renderer draws it, 64 px unless `.size` says. `{ preset, color, bodyColor, accessory }` name its look
 * (an accessory of its own is the preset as authored and moves; another is a still). The second
 * argument carries the keys that play its motion (`reactionKey`, `workingKey`, `idleKey`, `entranceKey`,
 * `workingCycles`). `.portrait()` holds the still, `.paused()` the pose at rest, `.interactive()` makes a
 * press play the reaction, `.mood(.sad)` shakes its head and leaves it dejected. A look built from parts
 * (`shape`, `eyes`, `eyewear`, `accessory`, `eyeSpacing`, no preset) is drawn live by the runtime's engine; a part it
 * does not have draws an empty box.
 */
export function AgentAvatar(
  character?: Value<unknown>,
  options?: Value<AgentAvatarOptions | null | undefined>,
): BloomElement {
  const face = new Face();
  face.setSize(64);
  bind(character as Value<unknown>, (given) => face.setCharacter(given));
  if (options !== undefined) bind(options, (given) => face.setKeys(given ?? {}));
  onCleanup(() => face.dispose());
  face.el.$own = faceModifiers(face);
  return face.el;
}
