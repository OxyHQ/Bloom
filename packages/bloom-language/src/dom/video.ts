// Video on the DOM (Mention's G15): the players under the Bloom language's `VideoPlayer` (`Video.bloom`: `videoAttach`, `videoPlay`,
// `videoPause`, `videoSeek`, which the standard library imports from `@oxy.so/bloom-language/video-view`) and `Video(url:poster:)` /
// `Video(player:)`, the picture of one. The same model as the React path's pool (`controls/video-pool.ts`) and Kotlin's: a feed of videos
// keeps `decoders` of them decoding (one by default); a player that starts takes a decoder, and when there is none free the one that played
// least recently pauses and gives its source up (its position kept) until it plays again. The players are `<video>` elements here.
// HLS (`.m3u8`) plays where the browser plays it itself (Safari); the others need a source it can decode.

import { bind, el } from './core';
import type { BloomElement } from './nodes';
import { Observable } from './observable';
import { onCleanup, untrack, type Value } from './reactive';

/** The slice of a player the pool drives (expo-video's, and a `<video>` element's under the same names). */
interface PooledPlayer {
  playing: boolean;
  muted: boolean;
  loop: boolean;
  currentTime: number;
  readonly duration: number;
  readonly element: HTMLVideoElement;
  play(): void;
  pause(): void;
  release(): void;
  addListener(
    event: string,
    listener: (payload: Record<string, unknown>) => void,
  ): { remove(): void };
}

/** The `@Observable` model a player drives: the Bloom `VideoPlayer`'s fields. */
interface VideoModel {
  readonly url: { readonly absoluteString: string } | string;
  isMuted: boolean;
  loops: boolean;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  $set(field: string, value: unknown): void;
  $subscribe(fields: readonly string[], listener: () => void): () => void;
}

/** A `<video>` element as the pool's player: its events under the pool's names. */
function domPlayer(url: string): PooledPlayer {
  const element = document.createElement('video');
  element.playsInline = true;
  element.preload = 'metadata';
  element.src = url;
  const events: Record<string, readonly string[]> = {
    timeUpdate: ['timeupdate'],
    playingChange: ['play', 'pause', 'ended'],
    sourceLoad: ['loadedmetadata'],
    statusChange: ['durationchange'],
  };
  return {
    get playing() {
      return !element.paused && !element.ended;
    },
    get muted() {
      return element.muted;
    },
    set muted(value: boolean) {
      element.muted = value;
    },
    get loop() {
      return element.loop;
    },
    set loop(value: boolean) {
      element.loop = value;
    },
    get currentTime() {
      return element.currentTime;
    },
    set currentTime(value: number) {
      element.currentTime = value;
    },
    get duration() {
      return Number.isFinite(element.duration) ? element.duration : 0;
    },
    element,
    play() {
      // A browser may refuse a sound it was not asked for: the player stays paused, as it was.
      void element.play().catch(() => {});
    },
    pause: () => element.pause(),
    release() {
      element.removeAttribute('src');
      element.load();
    },
    addListener(event, listener) {
      const names = events[event] ?? [];
      const run = () =>
        listener({
          currentTime: element.currentTime,
          duration: Number.isFinite(element.duration) ? element.duration : 0,
          isPlaying: !element.paused && !element.ended,
        });
      for (const name of names) element.addEventListener(name, run);
      return { remove: () => names.forEach((name) => element.removeEventListener(name, run)) };
    },
  };
}

interface Lease {
  readonly model: VideoModel;
  readonly url: string;
  player: PooledPlayer | null;
  /** The position to start from when it plays again (after giving its decoder up, or a seek). */
  resume: number;
  stops: (() => void)[];
  /** Who draws it: a view subscribed here draws again when its player comes or goes. */
  readonly views: Set<() => void>;
}

const leases = new WeakMap<object, Lease>();
/** The leases that hold a decoder, the least recently played first. */
const decoding: Lease[] = [];
let decoders = 1;

/** How many players decode at once (1 by default). */
export function setVideoDecoders(count: number): void {
  decoders = Math.max(1, Math.floor(count));
  while (decoding.length > decoders) detach(decoding[0] as Lease);
}

const urlOf = (url: VideoModel['url']) => (typeof url === 'string' ? url : url.absoluteString);

/** `VideoPlayer(url:)`'s model: registered with the pool, with no decoder yet. */
export function videoAttach(model: VideoModel, url?: string): void {
  if (leases.has(model)) return;
  leases.set(model, {
    model,
    url: url ?? urlOf(model.url),
    player: null,
    resume: 0,
    stops: [],
    views: new Set(),
  });
}

function leaseOf(model: VideoModel): Lease {
  let lease = leases.get(model);
  if (!lease) {
    videoAttach(model);
    lease = leases.get(model) as Lease;
  }
  return lease;
}

function changed(lease: Lease): void {
  for (const view of [...lease.views]) view();
}

/** Gives the lease's decoder up, keeping its position. */
function detach(lease: Lease): void {
  const player = lease.player;
  if (!player) return;
  lease.resume = player.currentTime;
  for (const stop of lease.stops.splice(0)) stop();
  player.pause();
  player.release();
  lease.player = null;
  const at = decoding.indexOf(lease);
  if (at >= 0) decoding.splice(at, 1);
  lease.model.$set('isPlaying', false);
  changed(lease);
}

/** The lease's player, taking a decoder (the least recently played one's, when none is free). */
function acquire(lease: Lease): PooledPlayer {
  if (lease.player) {
    decoding.splice(decoding.indexOf(lease), 1);
    decoding.push(lease);
    return lease.player;
  }
  while (decoding.length >= decoders) detach(decoding[0] as Lease);
  const { model } = lease;
  const player = domPlayer(lease.url);
  player.muted = model.isMuted;
  player.loop = model.loops;
  if (lease.resume > 0) player.currentTime = lease.resume;
  const listen = (event: string, f: (payload: Record<string, unknown>) => void) => {
    const subscription = player.addListener(event, f);
    lease.stops.push(() => subscription.remove());
  };
  listen('timeUpdate', (p) =>
    model.$set('currentTime', Number(p.currentTime ?? player.currentTime)),
  );
  listen('playingChange', (p) => model.$set('isPlaying', Boolean(p.isPlaying ?? player.playing)));
  listen('sourceLoad', (p) => model.$set('duration', Number(p.duration ?? player.duration)));
  listen('statusChange', () => {
    if (player.duration > 0) model.$set('duration', player.duration);
  });
  lease.stops.push(
    model.$subscribe(['isMuted', 'loops'], () => {
      player.muted = model.isMuted;
      player.loop = model.loops;
    }),
  );
  lease.player = player;
  decoding.push(lease);
  changed(lease);
  return player;
}

export function videoPlay(model: VideoModel): void {
  const player = acquire(leaseOf(model));
  player.play();
  model.$set('isPlaying', true);
}

export function videoPause(model: VideoModel): void {
  const lease = leaseOf(model);
  lease.player?.pause();
  model.$set('isPlaying', false);
}

export function videoSeek(model: VideoModel, seconds: number): void {
  const lease = leaseOf(model);
  if (lease.player) lease.player.currentTime = seconds;
  else lease.resume = seconds;
  model.$set('currentTime', seconds);
}

/** Frees the model's decoder (a `Video(url:)`'s own player, when its view goes). */
export function videoRelease(model: VideoModel): void {
  const lease = leases.get(model);
  if (lease) detach(lease);
}

/** A `Video(url:)`'s own player: the Bloom `VideoPlayer`'s fields, made by the view. */
class OwnedPlayer extends Observable {
  isMuted = false;
  loops = false;
  currentTime = 0;
  duration = 0;
  isPlaying = false;
  readonly url: string;
  constructor(url: string) {
    super();
    this.url = url;
  }
}

type UrlLike = string | { readonly absoluteString: string } | null | undefined;
const urlText = (url: UrlLike): string | undefined =>
  url == null ? undefined : typeof url === 'string' ? url : url.absoluteString;

const isModel = (value: unknown): value is VideoModel =>
  typeof value === 'object' && value !== null && '$subscribe' in value && 'isPlaying' in value;

const FIT: Readonly<Record<string, string>> = { fill: 'cover', fit: 'contain' };

/**
 * `Video(url: u, poster: p)`, `Video(player: p)`: the picture of a player, drawn from the pool's decoders, with its poster until the video plays.
 * The view builds and owns the player of a URL and frees it with the view. `.muted()` and `.loops()` are that player's, `.autoplay()` plays it while
 * it is on screen and pauses it off it (the pool keeps one decoding), `.contentFit`, `.videoGravity`, `.controls` and `.nativeControls` as the
 * kit's. It has no size of its own until its frame says: a picture of the video's own shape is `.aspectRatio`.
 *
 * The source is a value like any node's argument: bloomc hands a `@State` player or a URL that is not a literal as a getter (`$r`), and the view
 * draws the player the getter gives, following it when it gives another one.
 */
export function Video(source: Value<VideoModel | UrlLike>, poster?: Value<UrlLike>): BloomElement {
  const e: BloomElement = el('div', 'bl-video');
  const image = el('img', 'bl-video-poster');
  image.alt = '';
  image.hidden = true;
  image.draggable = false;
  e.appendChild(image);
  // The player drawn now: replaced when the source gives another one.
  let model: VideoModel = new OwnedPlayer('');
  let element: HTMLVideoElement | null = null;
  let controls = false;
  let pip = true;
  // What `.muted()` and `.loops()` asked for, given to each player the view draws.
  let muted: boolean | undefined;
  let loops: boolean | undefined;
  const showPoster = () => {
    image.hidden = !image.getAttribute('src') || model.isPlaying;
  };
  const draw = () => {
    const player = leases.get(model)?.player ?? null;
    const next = player?.element ?? null;
    if (next === element) return;
    element?.remove();
    element = next;
    if (element) {
      element.className = 'bl-video-el';
      element.controls = controls;
      element.disablePictureInPicture = !pip;
      e.insertBefore(element, image);
    }
  };
  bind(source, (given) =>
    untrack(() => {
      const owned = !isModel(given);
      const next: VideoModel = isModel(given) ? given : new OwnedPlayer(urlText(given) ?? '');
      model = next;
      videoAttach(next);
      if (muted !== undefined && next.isMuted !== muted) next.$set('isMuted', muted);
      if (loops !== undefined && next.loops !== loops) next.$set('loops', loops);
      const views = leaseOf(next).views;
      views.add(draw);
      const unsubscribe = next.$subscribe(['isPlaying'], showPoster);
      draw();
      showPoster();
      onCleanup(() => {
        views.delete(draw);
        unsubscribe();
        if (owned) videoRelease(next);
      });
    }),
  );
  if (poster !== undefined)
    bind(poster, (p) => {
      const text = urlText(p);
      if (text) image.src = text;
      else image.removeAttribute('src');
      showPoster();
    });
  let observer: IntersectionObserver | undefined;
  e.$own = {
    muted: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        muted = !!on;
        if (model.isMuted !== muted) model.$set('isMuted', muted);
      }),
    loops: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        loops = !!on;
        if (model.loops !== loops) model.$set('loops', loops);
      }),
    // Plays while it is on screen and pauses off it: the browser says when it is (an observer), nothing is measured.
    autoplay: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        observer?.disconnect();
        observer = undefined;
        if (!on || typeof IntersectionObserver === 'undefined') return;
        observer = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting) videoPlay(model);
              else videoPause(model);
            }
          },
          { threshold: 0.6 },
        );
        observer.observe(e);
        onCleanup(() => observer?.disconnect());
      }),
    contentFit: (v: Value<string>) => bind(v, (fit) => e.style.setProperty('--bl-video-fit', fit)),
    videoGravity: (v: Value<string>) =>
      bind(v, (gravity) => e.style.setProperty('--bl-video-fit', FIT[gravity] ?? 'contain')),
    controls: (v: Value<string>) =>
      bind(v, (mode) => {
        controls = mode === 'automatic';
        if (element) element.controls = controls;
      }),
    nativeControls: (v: Value<boolean>) =>
      bind(v, (on) => {
        controls = !!on;
        if (element) element.controls = controls;
      }),
    allowsPictureInPicture: (v: Value<boolean>) =>
      bind(v, (on) => {
        pip = !!on;
        if (element) element.disablePictureInPicture = !pip;
      }),
    poster: (v: Value<UrlLike>) =>
      bind(v, (p) => {
        const text = urlText(p);
        if (text) image.src = text;
        else image.removeAttribute('src');
        showPoster();
      }),
  };
  return e;
}
