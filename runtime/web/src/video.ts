// Video on the DOM (Mention's G15): the players under the Bloom language's `VideoPlayer` (`Video.bloom`: `videoAttach`, `videoPlay`,
// `videoPause`, `videoSeek`, which the standard library imports from `@oxy.so/bloom-language/video-view`) and `Video(url:poster:)` /
// `Video(player:)`, the picture of one. The same model as the React path's pool (`controls/video-pool.ts`) and Kotlin's: a feed of videos
// keeps `decoders` of them decoding (one by default); a player that starts takes a decoder, and when there is none free the one that played
// least recently pauses and gives its source up (its position kept) until it plays again. The players are `<video>` elements here, each
// one given up taken by the next player (`spare`), and a view shows its poster until its element's first frame is on screen (`videoPainted`).
// HLS (`.m3u8`, Oxy's `?variant=hls_master`) plays where the browser plays it itself (Safari, Chrome on Android) and through hls.js
// elsewhere (`video-hls.ts`, loaded only then); a playlist that fails falls back to the original file given with `.fallback(…)`.
// The sound is the app's audio session's (`audio-session.ts`): a player is silent when it says `.muted()` or the session is muted, and
// one player holds the sound at a time.

// The audio session, for the standard library's `AudioSession` (`audio-session.ts` in the standard library re-exports them from here).
export {
  audioLocked,
  audioMuted,
  audioPreferenceMuted,
  onAudioChange,
  setAudioMuted,
  toggleAudioMuted,
} from './audio-session';

import {
  audioLocked,
  audioMuted,
  audioRefused,
  claimAudio,
  onAudioChange,
  releaseAudio,
  setAudioMuted,
  toggleAudioMuted,
} from './audio-session';
import { bind, type Child, el } from './core';
import { afterFirstLoad, loadPicture, savesData } from './media-first-paint';
import { type Frame, length, m$aspectRatio, m$frame } from './modifiers';
import type { BloomElement } from './nodes';
import { Observable } from './observable';
import { $derive, $r, $v, isGetter, onCleanup, untrack, type Value } from './reactive';
import { keepAwakeHold } from './screensaver';
import { inSharedMove } from './shared-element';
import {
  claimSession,
  floatingTransport,
  holdsSession,
  releaseSession,
  type SessionHost,
  syncSession,
  type VideoNowPlaying,
} from './video-session';
import {
  attachHls,
  type HlsSession,
  isHlsUrl,
  needsHlsForAudio,
  playsHlsNatively,
  type VideoLevel,
} from './video-hls';
import { type AudioSource, nativeAudio, type VideoAudio } from './video-audio';
import { hoverPreview } from './video-preview';
import {
  type AutoplayBinding,
  type ChromeHost,
  unavailableLayer,
  VIDEO_WORDS,
  type VideoChrome,
  videoChrome,
  type VideoChapter,
  type VideoLabels,
  type VideoAction,
  type VideoSkipRange,
  type VideoUpNext,
} from './video-controls';

/** The slice of a player the pool drives (expo-video's, and a `<video>` element's under the same names). */
interface PooledPlayer {
  playing: boolean;
  muted: boolean;
  loop: boolean;
  currentTime: number;
  readonly duration: number;
  readonly element: HTMLVideoElement;
  /** The playlist's renditions when hls.js plays it (none where the browser plays the playlist or the file itself). */
  readonly hls: HlsSession | null;
  /** The playlist's audio renditions, where hls.js or the browser (Safari's `audioTracks`) lists them; none for a file. */
  readonly audio: AudioSource | null;
  play(): Promise<void> | void;
  pause(): void;
  release(): void;
  addListener(
    event: string,
    listener: (payload: Record<string, unknown>) => void,
  ): { remove(): void };
}

/** What a player tells the pool: its source failed for good (the pool falls back, or says so), its renditions changed. */
interface PlayerHooks {
  fail(): void;
  levels(): void;
  /** Its audio renditions or the one heard changed (the Audio menu). */
  audio(): void;
  /** The language the app says the reader hears by default (`.audioLanguage`). */
  audioLanguage(): string | null;
}

/** A caption track of a video (`VideoCaption(url:lang:label:)`, `.captions([…])`): its WebVTT file, its language and its name. */
export interface VideoCaption {
  readonly url: string;
  readonly lang: string;
  readonly label?: string | null;
}

const captionSources = new Map<string, Promise<string>>();
/**
 * Where a `<track>` reads a caption file: a same-origin address as it is; another origin's fetched once and handed over as a blob, since a
 * track from another origin needs the video itself to be fetched with CORS (`crossorigin`), which a video's own host may not allow.
 */
function captionSource(url: string): Promise<string> {
  let source = captionSources.get(url);
  if (!source) {
    let same = true;
    try {
      same = new URL(url, location.href).origin === location.origin;
    } catch {}
    source =
      same || typeof fetch !== 'function' || typeof URL.createObjectURL !== 'function'
        ? Promise.resolve(url)
        : fetch(url)
            .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
            .then((blob) => URL.createObjectURL(new Blob([blob], { type: 'text/vtt' })))
            .catch(() => url);
    captionSources.set(url, source);
  }
  return source;
}

/** A cue's text without its markup: tags removed until none is left, so one that removing another joins is removed too. */
function cueWords(text: string): string {
  let words = text;
  for (let before = ''; before !== words; ) {
    before = words;
    words = words.replace(/<[^>]*>/g, '');
  }
  return words;
}

/** The words of the cues showing on `track`, one per line: their markup (`<i>`, `<c.x>`, a voice) and entities read as text. */
export function cueText(track: TextTrack | null | undefined): string {
  const cues = track?.activeCues;
  if (!cues) return '';
  const lines: string[] = [];
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i] as
      | (TextTrackCue & { text?: string; getCueAsHTML?: () => DocumentFragment })
      | undefined;
    if (!cue) continue;
    const words =
      typeof cue.getCueAsHTML === 'function'
        ? (cue.getCueAsHTML().textContent ?? '')
        : cueWords(cue.text ?? '');
    if (words.trim()) lines.push(words.trim());
  }
  return lines.join('\n');
}

/**
 * Which of a video's caption languages (`langs`, BCP 47) a reader of `wanted` (theirs, the first preferred) reads: the same tag, else the
 * same language ("es" for "es-419"), else the first; -1 when there is none.
 */
export function preferredCaption(langs: readonly string[], wanted: readonly string[]): number {
  if (langs.length === 0) return -1;
  const lower = langs.map((l) => l.toLowerCase());
  for (const want of wanted) {
    const w = want.toLowerCase();
    const exact = lower.indexOf(w);
    if (exact >= 0) return exact;
    const base = w.split('-')[0] ?? w;
    const same = lower.findIndex((l) => (l.split('-')[0] ?? l) === base);
    if (same >= 0) return same;
  }
  return 0;
}

/** The reader's languages, the first preferred (the browser's). */
function readerLanguages(): readonly string[] {
  const nav = globalThis.navigator;
  if (nav?.languages?.length) return nav.languages;
  return nav?.language ? [nav.language] : [];
}

/** The event a view hears when its player's source failed with nothing to fall back to (the unavailable message). */
export const VIDEO_FAILED = 'bl-video-failed';

/** The `@Observable` model a player drives: the Bloom `VideoPlayer`'s fields. */
export interface VideoModel {
  readonly url: { readonly absoluteString: string } | string;
  isMuted: boolean;
  loops: boolean;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  $set(field: string, value: unknown): void;
  $subscribe(fields: readonly string[], listener: () => void): () => void;
}

/** The event a player's element sends once its first frame is on screen (`requestVideoFrameCallback`): its view takes the poster away then. */
export const VIDEO_PAINTED = 'bl-video-painted';
/** The elements whose source has put a frame on screen. */
const painted = new WeakSet<HTMLVideoElement>();

/**
 * Whether `element`'s picture is on screen: its source's first frame presented, as the browser says (`requestVideoFrameCallback`). A decoded
 * frame (`loadeddata`, `readyState` 2) is not yet a painted one: Chrome on Android put the poster away there and showed the empty box for
 * up to a sixth of a second as a reel slid in. A browser that cannot say counts a decoded frame.
 */
export function videoPainted(element: HTMLVideoElement): boolean {
  return typeof element.requestVideoFrameCallback === 'function'
    ? painted.has(element)
    : element.readyState >= 2;
}

/**
 * `<video>` elements players gave up, each taken by the next player (as many as a paging list decodes at once): a feed swiped through moves
 * a few elements from video to video instead of making and dropping one per video.
 */
const spare: HTMLVideoElement[] = [];

/**
 * A `<video>` element as the pool's player, from `start` seconds: its events under the pool's names. An HLS playlist the browser does not
 * play itself goes through hls.js. A position set before the media's length is known is kept and applied once it is (a seek, a start at
 * `t`), so it is never lost to the load.
 */
function domPlayer(url: string, start: number, hooks: PlayerHooks, lightest = false): PooledPlayer {
  const element = spare.pop() ?? document.createElement('video');
  element.playsInline = true;
  // No cast button of the browser's own over the picture: the controls are Bloom's (or none).
  element.disableRemotePlayback = true;
  element.preload = 'metadata';
  // Its first frame on screen is told once (`videoPainted`).
  painted.delete(element);
  const paint =
    typeof element.requestVideoFrameCallback === 'function'
      ? element.requestVideoFrameCallback(() => {
          painted.add(element);
          element.dispatchEvent(new Event(VIDEO_PAINTED));
        })
      : null;
  let failed = false;
  const fail = () => {
    if (failed) return;
    failed = true;
    hooks.fail();
  };
  element.addEventListener('error', fail);
  // Where to go once the length is known (a position set before it, or the start).
  let pending: number | null = start > 0 ? start : null;
  const isHls = isHlsUrl(url);
  const withHls = (from: number): HlsSession =>
    attachHls(
      element,
      url,
      from,
      {
        fail,
        levels: hooks.levels,
        audio: hooks.audio,
        audioLanguage: hooks.audioLanguage,
      },
      lightest,
    );
  const native = isHls && playsHlsNatively(element);
  let hls: HlsSession | null = isHls && !native ? withHls(start) : null;
  if (!hls) element.src = url;
  // A playlist the browser plays itself lists its audio on the element (Safari); hls.js lists the one it plays.
  let audio: AudioSource | null = hls
    ? hls.audio
    : isHls
      ? nativeAudio(element, hooks.audio, hooks.audioLanguage)
      : null;
  // A browser that plays HLS itself but lists no audio tracks to choose from (Chrome's own player) plays a playlist with two or more audio
  // renditions through hls.js instead, from where it is: one with a single audio track, or a card's preview, stays with the browser.
  let released = false;
  if (native && !audio && !lightest) {
    void needsHlsForAudio(url).then((yes) => {
      if (!yes || released || failed || hls) return;
      const at = element.currentTime > 0 ? element.currentTime : (pending ?? start);
      const wasPlaying = !element.paused;
      element.removeAttribute('src');
      element.load();
      hls = withHls(at);
      audio = hls.audio;
      hooks.levels();
      hooks.audio();
      if (wasPlaying) void hls.attached.then(() => (failed ? undefined : element.play()));
    });
  }
  const known = () => {
    if (pending === null) return;
    const to = pending;
    pending = null;
    if (Math.abs(element.currentTime - to) > 0.25) element.currentTime = to;
  };
  element.addEventListener('loadedmetadata', known);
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
      return pending ?? element.currentTime;
    },
    set currentTime(value: number) {
      if (element.readyState < 1) pending = value;
      else element.currentTime = value;
    },
    get duration() {
      return Number.isFinite(element.duration) ? element.duration : 0;
    },
    element,
    get hls() {
      return hls;
    },
    get audio() {
      return audio;
    },
    // hls.js gives the element its media source once it is loaded: an element with none refuses to play, so it plays after that.
    play() {
      if (hls && !element.currentSrc && !element.getAttribute('src'))
        return hls.attached.then(() => (failed ? undefined : element.play()));
      return element.play();
    },
    pause: () => element.pause(),
    // Its source let go, the element goes back to the spares as a new one is: no listener, track, attribute or setting of this player's left.
    release() {
      released = true;
      element.removeEventListener('error', fail);
      element.removeEventListener('loadedmetadata', known);
      if (paint !== null) element.cancelVideoFrameCallback?.(paint);
      painted.delete(element);
      hls?.destroy();
      audio?.destroy();
      element.removeAttribute('src');
      element.load();
      if (spare.length >= VIDEO_PAGER_DECODERS) return;
      element.replaceChildren();
      for (const name of [...element.getAttributeNames()]) element.removeAttribute(name);
      element.muted = false;
      element.defaultPlaybackRate = 1;
      element.playbackRate = 1;
      spare.push(element);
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
  /** Who shows its renditions: told when they or the one playing change (the quality menu). */
  readonly levelViews: Set<() => void>;
  /** Its views that autoplay, each saying whether it would start it now (on screen, not paused by the reader): the page shown again. */
  readonly autoplayers: Set<() => boolean>;
  /** The original file behind a playlist (`.fallback(…)`), played once the playlist fails. */
  fallback: string | null;
  /** The language the app says the reader hears by default (`.audioLanguage(…)`): read as the playlist's audio renditions are known. */
  audioLanguage: string | null;
  /** Whether it plays the fallback now (its playlist failed). */
  failedOver: boolean;
  /** Whether it was asked to play (and not paused since): what a fallback resumes. */
  wantsPlay: boolean;
  /** How many views hold it warm (a paging list's page near the front, `videoWarm`): ready, buffering, paused. */
  warm: number;
  /**
   * Kept alive (`VideoPlayer.keepAlive(true)`, the shell's media dock): it plays on as the reader moves through the app, so it is never the
   * decoder another player takes, it does not count against the pool's bound, and a screen that is covered does not pause it.
   */
  kept: boolean;
  /** Told when another player starts with its sound while this one is kept and playing (`keepAlive`'s `onSuperseded`). */
  superseded: (() => unknown) | null;
  /** Whether it was ever asked to play: a kept player paused since stays paused as its page shows it again. */
  played: boolean;
  /** While a warm player puts its first frame on screen ahead of its page (`prime`): what ends that, else null. */
  priming: (() => void) | null;
  /** A card's preview (`.hoverPreview`): its playlist plays its lightest rendition. */
  lightest: boolean;
  /**
   * Started by `.autoplay()` as its view came on screen (a feed's preview), not by the reader or the app: it never takes the sound from a
   * kept player that plays (the shell's dock), so it plays silent beside it and never supersedes it (`videoSilentBeside`).
   */
  preview: boolean;
}

const leases = new WeakMap<object, Lease>();
/** The leases that hold a decoder, the least recently played first. */
const decoding: Lease[] = [];
/** The attribute a kept player's element carries: a covered screen leaves it playing (`navigator.ts`'s `cover`). */
export const VIDEO_KEPT = 'data-bl-kept';
/** The event a covered screen sends a kept element before it hides it: its place on screen is noted for the hand-over's movement. */
export const VIDEO_COVER = 'bl-video-cover';
/** The decoders that count against the bound: a kept one does not. */
const counted = (): number => decoding.reduce((n, l) => (l.kept ? n : n + 1), 0);
let decoders = 1;
/**
 * While a paging list shows videos, this many decode at once: the front page's and the one on each side, as Android's pager keeps them
 * (`VideoPool.PAGER_MAX`), so a swipe starts a video that is already loaded.
 */
export const VIDEO_PAGER_DECODERS = 3;
/** The views in a paging list (`videoWarm`): while there is one the pool decodes up to `VIDEO_PAGER_DECODERS`. */
let pagerViews = 0;
/** Warm leases waiting for a free decoder, first come first (a warm lease never takes one from another). */
const waiting = new Set<Lease>();
const limit = () => (pagerViews > 0 ? Math.max(decoders, VIDEO_PAGER_DECODERS) : decoders);

/** The lease a player that starts takes its decoder from: one neither playing nor warm, else one not playing, else the least recently played. */
const victim = (): Lease | undefined =>
  decoding.find((l) => !l.kept && !l.wantsPlay && l.warm === 0) ??
  decoding.find((l) => !l.kept && !l.wantsPlay) ??
  decoding.find((l) => !l.kept);

/** Gives decoders up until the pool is within its bound (those that play last). */
function trim(): void {
  while (counted() > limit()) {
    const lease = victim();
    if (!lease) break;
    detach(lease);
  }
}

/** Lends the free decoders to the warm leases waiting for one. */
function serve(): void {
  for (const lease of [...waiting]) {
    if (counted() >= limit()) return;
    waiting.delete(lease);
    if (lease.warm > 0 && !lease.player) acquire(lease, false);
  }
}

/** How many players decode at once (1 by default; `VIDEO_PAGER_DECODERS` while a paging list shows videos). */
export function setVideoDecoders(count: number): void {
  decoders = Math.max(1, Math.floor(count));
  trim();
  serve();
}

/** A view came into a paging list (or left it): the pool's bound follows. */
export function videoPager(on: boolean): void {
  pagerViews = Math.max(0, pagerViews + (on ? 1 : -1));
  trim();
  serve();
}

/**
 * Holds the model warm (a paging list's page near the front, `list.ts`'s `warmNearFront`) or lets it go: a warm player takes a free decoder
 * (never another's) and loads its source paused (`preload="auto"`), so playing it starts at once; one let go while it is not playing gives
 * its decoder up, keeping its position.
 */
export function videoWarm(model: VideoModel, on: boolean): void {
  const lease = leaseOf(model);
  lease.warm = Math.max(0, lease.warm + (on ? 1 : -1));
  // A reader who saves data loads a video's file when they play it, never ahead (`media-first-paint.ts`).
  if (lease.warm > 0 && savesData()) return;
  if (lease.warm > 0) {
    if (lease.player) {
      lease.player.element.preload = 'auto';
      primeWhenLoaded(lease, lease.player);
    } else if (counted() < limit()) acquire(lease, false);
    else waiting.add(lease);
    return;
  }
  waiting.delete(lease);
  if (lease.player && !lease.wantsPlay) {
    detach(lease);
    serve();
  }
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
    levelViews: new Set(),
    autoplayers: new Set(),
    fallback: null,
    audioLanguage: null,
    failedOver: false,
    wantsPlay: false,
    warm: 0,
    kept: false,
    superseded: null,
    played: false,
    priming: null,
    lightest: false,
    preview: false,
  });
}

/**
 * `VideoPlayer.keepAlive(on, onSuperseded:)`: the model plays on as the reader moves through the app (the shell's media dock holds its
 * picture): never another player's victim, outside the pool's bound, left playing by a covered screen. `superseded` runs when another player
 * starts with its sound while this one plays (the original Watch dock's `dismissWhenAnotherVideoPlays`: a muted loop, a feed's preview, does not).
 * Let go, it is an ordinary player again, and the pool comes back within its bound.
 */
export function videoKeep(
  model: VideoModel,
  on: boolean,
  superseded?: (() => unknown) | null,
): void {
  const lease = leaseOf(model);
  lease.kept = on;
  // Kept, it is the reader's playback, whatever started it.
  if (on) lease.preview = false;
  lease.superseded = on ? (superseded ?? null) : null;
  lease.player?.element.toggleAttribute(VIDEO_KEPT, on);
  if (!on) trim();
}

/**
 * `.fallback(url)`: the original file behind the model's playlist, played from where the playlist was if it fails (its manifest, its
 * segments, a browser that can play neither it nor hls.js), as Mention's `VideoPreview.fallbackSource` does for a rendition still
 * transcoding. Without one a failed source says so (the unavailable message).
 */
export function videoFallback(model: VideoModel, url: string | null | undefined): void {
  const lease = leaseOf(model);
  const next = url || null;
  if (next === lease.fallback) return;
  lease.fallback = next;
  lease.failedOver = false;
}

/** The source the lease plays now: its URL, or its fallback once the URL failed. */
const sourceOf = (lease: Lease): string =>
  lease.failedOver && lease.fallback ? lease.fallback : lease.url;

/** The lease's source failed for good: it plays its fallback from where it was, or its views say it is unavailable. */
function failed(lease: Lease, player: PooledPlayer): void {
  if (lease.player !== player) return;
  if (lease.fallback && !lease.failedOver && lease.fallback !== lease.url) {
    const wants = lease.wantsPlay;
    detach(lease);
    lease.failedOver = true;
    acquire(lease);
    if (wants) videoPlay(lease.model, lease.preview);
    return;
  }
  player.element.dispatchEvent(new Event(VIDEO_FAILED));
}

/** The renditions of the model's playlist and the one playing, where hls.js plays it (null elsewhere, or before they are read). */
export interface VideoQuality {
  readonly levels: readonly VideoLevel[];
  /** The rendition playing now (-1 before one is). */
  readonly current: number;
  /** Whether the rendition follows the bandwidth (Auto). */
  readonly auto: boolean;
}

export function videoQuality(model: VideoModel): VideoQuality | null {
  const hls = leases.get(model)?.player?.hls;
  if (!hls) return null;
  const levels = hls.levels();
  return levels.length > 0 ? { levels, current: hls.current(), auto: hls.auto() } : null;
}

/** Plays rendition `index` of the model's playlist from now on (-1: Auto). */
export function videoChooseQuality(model: VideoModel, index: number): void {
  leases.get(model)?.player?.hls?.choose(index);
}

/**
 * `.audioLanguage(tag)`: the language the reader hears by default on the model's playlist, when it has more than one audio rendition and the
 * reader chose none before (`pickAudio`). Read as the renditions are known, so it counts from the next source loaded on.
 */
export function videoAudioLanguage(model: VideoModel, language: string | null | undefined): void {
  leaseOf(model).audioLanguage = language?.trim() || null;
}

/** The audio renditions of the model's playlist and the one heard, where there are two or more (null otherwise, or before they are read). */
export function videoAudio(model: VideoModel): VideoAudio | null {
  const source = leases.get(model)?.player?.audio;
  const tracks = source?.tracks() ?? [];
  return source && tracks.length >= 2 ? { tracks, current: source.current() } : null;
}

/** Plays audio rendition `index` of the model's playlist from now on, keeping the position, and remembers its language on this device. */
export function videoChooseAudio(model: VideoModel, index: number): void {
  leases.get(model)?.player?.audio?.choose(index);
}

function leaseOf(model: VideoModel): Lease {
  let lease = leases.get(model);
  if (!lease) {
    videoAttach(model);
    lease = leases.get(model) as Lease;
  }
  return lease;
}

/** Whether `model` plays without sound: it says so (`.muted()`, a GIF, a preview), or the app's audio session is muted. */
export function videoSilent(model: VideoModel): boolean {
  return model.isMuted || audioMuted();
}

/** Whether a kept player other than `lease` plays with its sound now (the shell's dock, the reader's own playback). */
const keptSounds = (lease: Lease): boolean =>
  decoding.some((l) => l !== lease && l.kept && l.wantsPlay && !videoSilent(l.model));

/**
 * Whether the lease plays silent: as its model and the session say, and, started by autoplay (`preview`), while a kept player plays with its
 * sound. The reader's playback has the sound: a feed's video coming on screen plays beside the dock, muted, and never closes it; only a video
 * the reader or the app starts (`play()`) takes the sound, and the dock with it.
 */
function videoSilentBeside(lease: Lease): boolean {
  return videoSilent(lease.model) || (lease.preview && keptSounds(lease));
}

/**
 * The lease's player sounds as the session and the model say; one that sounds while it plays holds the session, and the one that held it
 * before yields: a kept player (the shell's dock) is told it was superseded, any other pauses.
 */
function applySound(lease: Lease, player: PooledPlayer): void {
  const silent = videoSilentBeside(lease);
  // A player putting its first frame on screen ahead of its page is never heard (`prime`).
  player.muted = silent || lease.priming !== null;
  if (silent) releaseAudio(lease);
  else if (lease.wantsPlay) claimSound(lease);
}

function claimSound(lease: Lease): void {
  claimAudio(lease, () => {
    if (!lease.wantsPlay) return;
    if (lease.kept) void lease.superseded?.();
    else videoPause(lease.model);
  });
}

function changed(lease: Lease): void {
  for (const view of [...lease.views]) view();
}

/** Gives the lease's decoder up, keeping its position. */
function detach(lease: Lease): void {
  const player = lease.player;
  if (!player) return;
  lease.priming?.();
  lease.resume = player.currentTime;
  for (const stop of lease.stops.splice(0)) stop();
  player.pause();
  player.release();
  lease.player = null;
  releaseAudio(lease);
  const at = decoding.indexOf(lease);
  if (at >= 0) decoding.splice(at, 1);
  lease.model.$set('isPlaying', false);
  // Still warm: it waits for a decoder that comes free.
  if (lease.warm > 0) waiting.add(lease);
  changed(lease);
}

/**
 * The lease's player, taking a decoder: a free one, or, for a player that starts (`playing`), the one `victim` gives up. A warm lease takes
 * only a free one (`videoWarm`).
 */
function acquire(lease: Lease, playing = true): PooledPlayer {
  if (lease.player) {
    if (playing) {
      decoding.splice(decoding.indexOf(lease), 1);
      decoding.push(lease);
    }
    return lease.player;
  }
  waiting.delete(lease);
  while (!lease.kept && counted() >= limit()) {
    const from = victim();
    if (!from) break;
    detach(from);
  }
  const { model } = lease;
  const player: PooledPlayer = domPlayer(
    sourceOf(lease),
    lease.resume,
    {
      fail: () => failed(lease, player),
      levels: () => {
        for (const view of [...lease.levelViews]) view();
      },
      // The audio menu is drawn with the quality's: the same views follow both.
      audio: () => {
        for (const view of [...lease.levelViews]) view();
      },
      audioLanguage: () => lease.audioLanguage,
    },
    lease.lightest,
  );
  player.muted = videoSilentBeside(lease);
  player.loop = model.loops;
  player.element.toggleAttribute(VIDEO_KEPT, lease.kept);
  // A covered screen tells a kept element before it hides it: where it was is where the hand-over to the dock starts.
  const shown = player.element;
  const cover = () => coveredPlaces.set(shown, shown.getBoundingClientRect());
  shown.addEventListener(VIDEO_COVER, cover);
  lease.stops.push(() => shown.removeEventListener(VIDEO_COVER, cover));
  // A player that plays or is warm loads its source; one only drawn reads its length.
  player.element.preload = playing || lease.warm > 0 ? 'auto' : 'metadata';
  const listen = (event: string, f: (payload: Record<string, unknown>) => void) => {
    const subscription = player.addListener(event, f);
    lease.stops.push(() => subscription.remove());
  };
  listen('timeUpdate', (p) =>
    model.$set('currentTime', Number(p.currentTime ?? player.currentTime)),
  );
  // A warm player playing its way to its first frame (`prime`) is not playing for the app: no `isPlaying`, no media session, no keep-awake.
  listen('playingChange', (p) => {
    if (lease.priming === null) model.$set('isPlaying', Boolean(p.isPlaying ?? player.playing));
  });
  listen('sourceLoad', (p) => model.$set('duration', Number(p.duration ?? player.duration)));
  listen('statusChange', () => {
    if (player.duration > 0) model.$set('duration', player.duration);
  });
  lease.stops.push(
    model.$subscribe(['isMuted', 'loops'], () => {
      applySound(lease, player);
      player.loop = model.loops;
    }),
  );
  // The app's sound turned on or off (any video's mute button, a gesture that unlocks the page): every player follows.
  lease.stops.push(onAudioChange(() => applySound(lease, player)));
  lease.player = player;
  decoding.push(lease);
  changed(lease);
  if (!playing && lease.warm > 0) primeWhenLoaded(lease, player);
  return player;
}

/** The leases paused as the page hid, told when it shows again. */
const pausedHidden = new Set<Lease>();
let followsPage = false;

/** Whether the element floats (the browser's picture in picture) or floats as the page hides (`autopictureinpicture`, asked by the app). */
const floats = (element: HTMLVideoElement): boolean =>
  document.pictureInPictureElement === element || element.hasAttribute('autopictureinpicture');

/**
 * The page's place in front, followed from the first video that plays on (Android's `MediaLifecycle`): hidden (another tab, the app
 * switched away, the screen off), every video playing pauses but one that floats; shown again, nothing plays again with its sound, only a
 * silent preview autoplaying on screen, as autoplay starts it.
 */
function followPage(): void {
  if (followsPage || typeof document === 'undefined') return;
  followsPage = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      for (const lease of [...decoding]) {
        // A warm page reaching its first frame (`prime`) stops where it is: nothing plays behind the app.
        lease.priming?.();
        if (!lease.wantsPlay || !lease.player || floats(lease.player.element)) continue;
        videoPause(lease.model);
        pausedHidden.add(lease);
      }
      return;
    }
    const back = [...pausedHidden];
    pausedHidden.clear();
    for (const lease of back) {
      const autoplays = [...lease.autoplayers].some((wouldStart) => wouldStart());
      if (!lease.wantsPlay && autoplays && videoSilent(lease.model)) videoPlay(lease.model, true);
    }
  });
}

/**
 * A warm player (a paging list's page beside the front, `videoWarm`) puts its first frame on screen before its page comes into view, so
 * the page slides in on the video's own picture and never swaps its poster for it on screen. A paused element that has only loaded is not
 * presented: Chrome on Android composites a paused, off-screen video's frame only once it is in view, so the poster stayed (or the box
 * was empty) as the page slid in. Muted and unseen by the app (no `isPlaying`, no sound, no media session), it plays until the browser
 * presents a frame (`requestVideoFrameCallback`; a decoded one, `loadeddata`, where the browser cannot say) and pauses there, a frame
 * past where it started. Its source is loaded once: a player the page later plays goes on from that element, never a new `src` or `load()`.
 * Only after the page's first load (`afterFirstLoad`): the first screen's own picture and video come first.
 */
function primeWhenLoaded(lease: Lease, player: PooledPlayer): void {
  void afterFirstLoad().then(() => prime(lease, player));
}

function prime(lease: Lease, player: PooledPlayer): void {
  const element = player.element;
  if (
    lease.player !== player ||
    lease.priming !== null ||
    lease.wantsPlay ||
    lease.warm === 0 ||
    savesData() ||
    document.visibilityState === 'hidden' ||
    videoPainted(element)
  )
    return;
  const presents = typeof element.requestVideoFrameCallback === 'function';
  const end = () => {
    if (lease.priming !== end) return;
    lease.priming = null;
    element.removeEventListener(VIDEO_PAINTED, end);
    element.removeEventListener('loadeddata', decoded);
    // Played for real meanwhile (its page came to the front): it plays on from here, heard as the app says.
    if (!lease.wantsPlay) player.pause();
    applySound(lease, player);
  };
  const decoded = () => {
    if (!presents) end();
  };
  lease.priming = end;
  player.muted = true;
  element.addEventListener(VIDEO_PAINTED, end);
  element.addEventListener('loadeddata', decoded);
  void Promise.resolve(player.play()).catch(() => end());
}

/**
 * Plays the model, taking a decoder. `preview`: started by `.autoplay()` as its view came on screen, not by the reader or the app: beside a
 * kept player playing with its sound it plays silent and takes nothing from it (`videoSilentBeside`); a later `videoPlay` without it is the
 * reader's (a tap, the controls) and takes the sound.
 */
export function videoPlay(model: VideoModel, preview = false): void {
  followPage();
  const lease = leaseOf(model);
  lease.wantsPlay = true;
  lease.preview = preview && !lease.kept;
  // A warm player that was putting its first frame on screen plays on from there.
  lease.priming?.();
  const player = acquire(lease);
  lease.played = true;
  player.muted = videoSilentBeside(lease);
  // Started with its sound, it holds the app's audio session: the source that held it yields (a kept player is superseded; a muted loop,
  // a feed's preview, takes nothing).
  if (!videoSilentBeside(lease)) claimSound(lease);
  // A browser may refuse a sound it was not asked for (its autoplay policy, a `NotAllowedError`): the session plays everything muted until
  // the next gesture on the page (`audioRefused`), the controls offer the sound back, and this one starts muted; refused even muted, it
  // stays paused, and says so. A source that fails is the pool's (`failed`).
  void Promise.resolve(player.play()).catch((error: unknown) => {
    if (lease.player !== player || player.playing) return;
    const refused = (error as { name?: string } | null)?.name === 'NotAllowedError';
    if (refused && !player.muted) {
      audioRefused();
      player.muted = true;
      changed(lease);
      void Promise.resolve(player.play()).catch(() => {
        if (lease.player === player && !player.playing) model.$set('isPlaying', false);
      });
      return;
    }
    model.$set('isPlaying', false);
  });
  model.$set('isPlaying', true);
}

export function videoPause(model: VideoModel): void {
  const lease = leaseOf(model);
  pausedHidden.delete(lease);
  lease.wantsPlay = false;
  lease.player?.pause();
  releaseAudio(lease);
  model.$set('isPlaying', false);
}

export function videoSeek(model: VideoModel, seconds: number): void {
  const lease = leaseOf(model);
  if (lease.player) lease.player.currentTime = seconds;
  else lease.resume = seconds;
  model.$set('currentTime', seconds);
}

/** `.hoverPreview`: the model's playlist plays its lightest rendition, from the next time it takes a decoder. */
export function videoLightest(model: VideoModel, on: boolean): void {
  leaseOf(model).lightest = on;
}

/** Frees the model's decoder (a `Video(url:)`'s own player, when its view goes). */
export function videoRelease(model: VideoModel): void {
  const lease = leases.get(model);
  if (!lease) return;
  lease.wantsPlay = false;
  detach(lease);
  serve();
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

/** The view that shows a player's element: the latest drawn of its views. */
function holder(lease: Lease): (() => void) | undefined {
  let last: (() => void) | undefined;
  for (const view of lease.views) last = view;
  return last;
}

/** Keep the decoder running when a page gives its player to the dock or takes it back. */
function placeVideo(
  lease: Lease,
  view: HTMLElement,
  video: HTMLVideoElement,
  before: Node,
  draw: () => void,
): void {
  const player = lease.player;
  if (!lease.kept || !lease.played || !player) {
    view.insertBefore(video, before);
    return;
  }
  const current = () => lease.player === player && holder(lease) === draw;
  const moving = typeof view.moveBefore === 'function';
  const playing =
    lease.wantsPlay &&
    !video.ended &&
    (player.playing || lease.model.isPlaying || !video.isConnected);
  const place = () => {
    if (!current()) return;
    if (
      moving &&
      view.isConnected &&
      video.isConnected &&
      view.ownerDocument === video.ownerDocument
    ) {
      view.moveBefore(video, before);
      return;
    }
    // insertBefore removes the element briefly. Some browsers pause it as a result, even after insertion.
    view.insertBefore(video, before);
    if (!playing) return;
    const resume = () => {
      if (
        current() &&
        lease.kept &&
        lease.wantsPlay &&
        video.paused &&
        !video.ended &&
        video.isConnected &&
        video.parentElement === view &&
        !video.ownerDocument.hidden
      )
        videoPlay(lease.model);
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(resume);
    else setTimeout(resume, 0);
  };
  // A view is built before it is inserted. Wait for this render so both ends can participate in a state-preserving move.
  if (moving && video.isConnected && !view.isConnected) queueMicrotask(place);
  else place();
}

/** Where a kept element was last seen on screen before its screen was covered (`VIDEO_COVER`). */
const coveredPlaces = new WeakMap<HTMLVideoElement, DOMRect>();

/** Where `element` is on screen: its box, or, hidden in a covered screen, where it was before; none when it has no size. */
function placeOf(element: HTMLVideoElement): DOMRect | null {
  const covered = coveredPlaces.get(element) ?? null;
  coveredPlaces.delete(element);
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0 ? box : covered;
}

/**
 * The picture handed to another view moves there, as one shared element: the view that takes it starts at the place it left and settles in its
 * own (a transform on the compositor, one animation per hand-over, nothing measured after it). Read once the new place is laid out.
 */
function handOver(view: HTMLElement, from: DOMRect): void {
  if (typeof requestAnimationFrame !== 'function' || typeof view.animate !== 'function') return;
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  requestAnimationFrame(() => {
    // A shared view the change of screen moves (`.sharedElement`): the browser moves it, with its corner and clip.
    if (inSharedMove(view)) return;
    const to = view.getBoundingClientRect();
    if (!view.isConnected || to.width <= 0 || to.height <= 0) return;
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    const sx = from.width / to.width;
    const sy = from.height / to.height;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01) return;
    view.animate(
      [
        { transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
        { transformOrigin: '0 0', transform: 'none' },
      ],
      { duration: 320, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    );
  });
}

/**
 * `Video(url: u, poster: p)`, `Video(player: p)`: the picture of a player, drawn from the pool's decoders, with its poster until the video plays.
 * The view builds and owns the player of a URL and frees it with the view. Its sound is the app's audio session's (`audio-session.ts`):
 * `.muted()` keeps it silent whatever the session says (a GIF, a preview), `.muted(false)` leaves it to the session. `.muted()` and
 * `.loops()` are that player's, `.autoplay()` plays it while
 * it is on screen and pauses it off it (the pool keeps one decoding), `.contentFit` and `.videoGravity` fit the picture.
 *
 * `.controls(.automatic)` draws Bloom's player over it (`video-controls.ts`: the progress bar, then a floating toolbar of glass islands: play,
 * the sound, the time, the chapter, and autoplay, captions, settings, picture in picture and full screen), `.controls(.hidden)` none;
 * `.chapters([…])` segments its bar and names the chapter, `.autoplayNext($on)` adds the autoplay switch; `.nativeControls(true)` is the browser's own instead. `.labels({ … })` words the
 * controls. `.onTimeUpdate { seconds in … }` follows the position and `.onEnded { … }` runs when it plays to its end (never while it loops). A video
 * that fails to load says so (with a retry under Bloom's controls).
 *
 * An HLS playlist plays where the browser plays HLS itself and through hls.js elsewhere (`video-hls.ts`); `.fallback(url)` is the original file
 * played if the playlist fails.
 *
 * Its box is what its frame gives it; with no height of its own it takes the media's shape once the size is known (`.aspectRatio` wins).
 * `.frame(maxHeight: h)` with no height (and no width, or `.full`) is the media's own width under that ceiling, as a post's video: as wide as
 * `h` times its ratio, never wider than its parent (or its `maxWidth`), as tall as that width gives (a tall video narrow, not a wide box with
 * black bars). The ratio is `.aspectRatio`'s from the first paint, else the media's once its size is known (16:9 until then): CSS, nothing measured.
 *
 * The source is a value like any node's argument: bloomc hands a `@State` player or a URL that is not a literal as a getter (`$r`), and the view
 * draws the player the getter gives, following it when it gives another one.
 */
export function Video(source: Value<VideoModel | UrlLike>, poster?: Value<UrlLike>): BloomElement {
  const e: BloomElement = el('div', 'bl-video');
  const image = el('img', 'bl-video-poster');
  image.alt = '';
  // As `Image`'s: decoded off the main thread, loaded once it is near the viewport.
  image.decoding = 'async';
  image.loading = 'lazy';
  image.hidden = true;
  image.draggable = false;
  e.appendChild(image);
  // The player drawn now: replaced when the source gives another one.
  let model: VideoModel = new OwnedPlayer('');
  let element: HTMLVideoElement | null = null;
  // While it plays the screen stays on and the app's screensaver waits (`screensaver.ts`): a video is watched, not idle.
  const awake = keepAwakeHold();
  onCleanup(awake.release);
  let nativeControls = false;
  let pip = true;
  // `.startsPictureInPictureAutomatically`: Chromium's `autopictureinpicture`, floating on its own as the reader leaves while it plays.
  let autoPip = false;
  // `.onPreviousVideo` / `.onNextVideo`: the picture-in-picture window's previous and next, the media session's tracks while it floats.
  let onPreviousVideo: (() => unknown) | undefined;
  let onNextVideo: (() => unknown) | undefined;
  // What `.muted()` and `.loops()` asked for, given to each player the view draws.
  let muted: boolean | undefined;
  let loops: boolean | undefined;
  // The reader paused it with the controls: autoplay does not start it again until they play it.
  let held = false;
  // `.autoplay()` and whether the observer last saw the video on screen: a source swapped in place (the next video, in full screen
  // or not) plays at once when it is, as the one before did.
  let autoplaying = false;
  let onScreen = false;
  // Whether autoplay would start it now: the page shown again starts a silent preview so (`followPage`).
  const autoplaysNow = () => autoplaying && onScreen && !held;
  // Whether a source was drawn before (the next one is a swap in place).
  let swapped = false;
  let failed = false;
  let waiting = false;
  let onTime: ((seconds: number) => unknown) | undefined;
  let onEnd: (() => unknown) | undefined;
  let chrome: VideoChrome | null = null;
  let labels: VideoLabels | null | undefined;
  let chapters: readonly VideoChapter[] | null | undefined;
  let upNext: VideoUpNext | null | undefined;
  let onNext: (() => unknown) | undefined;
  let endScreen: readonly VideoUpNext[] | null | undefined;
  let onEndScreen: ((index: number) => unknown) | undefined;
  let playerActions: readonly VideoAction[] | null | undefined;
  let onPlayerAction: ((index: number) => unknown) | undefined;
  let skipRanges: readonly VideoSkipRange[] | null | undefined;
  let ended = false;
  let autoplayNext: AutoplayBinding | null | undefined;
  let fallback: string | null = null;
  // `.audioLanguage(tag)`: the language heard by default on a playlist with several audio renditions.
  let audioLanguage: string | null = null;
  // Whether a paging list holds this page near its front (`$warm`).
  let near = false;
  // `.hoverPreview(delay)`: a card's preview (`video-preview.ts`), and what lets its pointer go.
  let previewDelay: number | null = null;
  let unhover: (() => void) | null = null;
  // Where the video starts (`.startAt`), given to each player drawn that has not played yet.
  let startAt = 0;
  // The caption tracks (`.captions`), given to each element drawn.
  let captions: readonly VideoCaption[] = [];
  // The language of the captions the reader turned on in this view: the next video drawn here (autoplay, a suggestion) shows its track of
  // that language, as YouTube keeps captions on from one video to the next.
  let captionLang: string | null = null;
  // `.onCaption { text in … }`: the app draws the captions (Clips' words over the reel). The track of the language chosen (else the reader's,
  // else the first) is followed hidden, and the words of its cues are handed over as they change ("" between them).
  let onCaption: ((text: string) => unknown) | undefined;
  let followed: TextTrack | null = null;
  let cueShown = '';
  const cueChanged = () => {
    const text = cueText(followed);
    if (text === cueShown) return;
    cueShown = text;
    void onCaption?.(text);
  };
  const followCaption = (next: TextTrack | null) => {
    if (next === followed) return;
    followed?.removeEventListener('cuechange', cueChanged);
    followed = next;
    if (next) {
      next.mode = 'hidden';
      next.addEventListener('cuechange', cueChanged);
    }
    cueChanged();
  };
  /** The caption the view shows on `video`: the app's (`.onCaption`), else the language the reader had on. */
  const showCaption = (video: HTMLVideoElement) => {
    const tracks = [...video.querySelectorAll<HTMLTrackElement>('track[data-bl-caption]')];
    if (onCaption) {
      const at = preferredCaption(
        tracks.map((t) => t.srclang),
        captionLang ? [captionLang] : readerLanguages(),
      );
      followCaption(tracks[at]?.track ?? null);
      return;
    }
    followCaption(null);
    if (!captionLang) return;
    const t = tracks.find((t) => t.srclang === captionLang)?.track;
    if (t && t.mode !== 'showing') t.mode = 'showing';
  };
  /** The reader turned captions on, changed them or turned them off (the controls): the language kept for the next video drawn here. */
  /** Chromium's `autopictureinpicture` (only where it is allowed); a browser without it ignores the attribute. */
  const setAutoPip = (el: HTMLVideoElement) => {
    el.toggleAttribute('autopictureinpicture', autoPip && pip);
  };
  /** The media session's previous and next track while this video floats (the window's buttons), withdrawn as it comes back. */
  const pipTransport = (on: boolean) => floatingTransport(sessionHost, on);
  const captionsChanged = () => {
    if (onCaption || !element) return;
    const tracks = [...element.querySelectorAll<HTMLTrackElement>('track[data-bl-caption]')];
    if (tracks.length === 0) return;
    captionLang = tracks.find((t) => t.track?.mode === 'showing')?.srclang ?? null;
  };
  /** `video`'s `<track>`s are the captions given now (none shown until the reader turns one on; the one showing kept when they stay). */
  const giveCaptions = (video: HTMLVideoElement) => {
    const have = [...video.querySelectorAll<HTMLTrackElement>('track[data-bl-caption]')];
    const key = (c: VideoCaption) => `${c.url}|${c.lang}|${c.label ?? ''}`;
    if (
      have.length === captions.length &&
      have.every((t, i) => t.dataset.blCaption === key(captions[i] as VideoCaption))
    ) {
      showCaption(video);
      return;
    }
    for (const t of have) t.remove();
    for (const c of captions) {
      const track = document.createElement('track');
      track.kind = 'subtitles';
      track.srclang = c.lang;
      track.label = c.label || c.lang;
      track.dataset.blCaption = key(c);
      video.appendChild(track);
      void captionSource(c.url).then((src) => {
        if (track.isConnected || track.parentElement === video) track.src = src;
      });
    }
    showCaption(video);
  };
  const words = () => ({ ...VIDEO_WORDS, ...(labels ?? {}) }) as Required<VideoLabels>;
  // Without controls an unavailable video still says so (no retry: nothing to press it with).
  let bare: ReturnType<typeof unavailableLayer> | null = null;
  // Whether the element drawn now has put its first frame on screen (`videoPainted`): from then on the picture is the video's, playing or
  // paused (a pause keeps its frame). The poster, in the same box with the same fit, is what is shown until then (the load, a player with no
  // decoder yet or one given up) and under a failure's message, so the box never shows empty between the two.
  let framed = false;
  const showPoster = () => {
    const moving = element !== null && framed && !failed;
    image.hidden = !image.getAttribute('src') || moving;
    // The picture is the video's: a card's preview is drawn from here on (`video.css`).
    e.toggleAttribute('data-bl-framed', moving);
  };
  const frame = () => {
    if (framed || !element || !videoPainted(element)) return;
    framed = true;
    showPoster();
  };
  const setFailed = (on: boolean) => {
    failed = on;
    showPoster();
    if (chrome) chrome.failed(on);
    else {
      if (on && !bare) {
        bare = unavailableLayer(words, null);
        bare.words();
        e.appendChild(bare.layer);
      }
      if (bare) bare.layer.hidden = !on;
    }
  };
  const setWaiting = (on: boolean) => {
    waiting = on;
    chrome?.waiting(on);
  };
  // The element's events the view follows: its size (the box's shape), a failure, waiting for data, the end.
  const events: Record<string, (event: Event) => void> = {
    // Floating, the window shows the app's previous and next as the media session's (Chromium draws them in the window).
    enterpictureinpicture: () => pipTransport(true),
    leavepictureinpicture: () => pipTransport(false),
    // Its shape once, a number (`video.css` multiplies a ceiling by it); a ratio the app gave (`.aspectRatio`) still wins.
    loadedmetadata: () => {
      if (element && element.videoWidth > 0 && element.videoHeight > 0)
        e.style.setProperty('--bl-video-ratio', String(element.videoWidth / element.videoHeight));
    },
    // The pool's word that the source failed with nothing to fall back to (`failed`): a playlist that fails with a `.fallback` plays it instead.
    [VIDEO_FAILED]: () => {
      setWaiting(false);
      setFailed(true);
    },
    loadstart: () => setWaiting(true),
    waiting: () => setWaiting(true),
    seeking: () => {
      setWaiting(true);
      if (ended && element && element.currentTime < element.duration - 0.25) {
        ended = false;
        chrome?.sync();
      }
    },
    loadeddata: frame,
    [VIDEO_PAINTED]: frame,
    playing: () => {
      setWaiting(false);
      // A warm page's player playing its way to its first frame (`prime`) holds no screen.
      if (model.isPlaying) awake.set(true);
      frame();
    },
    canplay: () => {
      setWaiting(false);
      frame();
    },
    seeked: () => setWaiting(false),
    pause: () => {
      setWaiting(false);
      awake.set(false);
    },
    ended: () => {
      setWaiting(false);
      awake.set(false);
      ended = true;
      chrome?.sync();
      void onEnd?.();
    },
    play: () => {
      if (ended) {
        ended = false;
        chrome?.sync();
      }
    },
  };
  const draw = () => {
    const lease = leases.get(model);
    // One element per player, so one view shows it: the latest drawn of the views of the player (the shell's dock over the page it came
    // from); the others show its poster, and take it back as the latest goes.
    const next = lease && holder(lease) === draw ? (lease.player?.element ?? null) : null;
    if (next === element && (!element || element.parentElement === e)) return;
    if (element) {
      for (const [name, run] of Object.entries(events)) element.removeEventListener(name, run);
      element.textTracks?.removeEventListener?.('change', captionsChanged);
      // The player's element another view takes stays where it is until that view moves it there (never out of the page between them).
      if (element.parentElement === e && lease?.player?.element !== element) element.remove();
    }
    // Where the picture was on screen, when it comes from another view: the hand-over's movement starts there.
    const from = next && next.parentElement && next.parentElement !== e ? placeOf(next) : null;
    element = next;
    framed = false;
    if (element) {
      // The view that shows the player now says how it sounds and loops (a feed's muted loop, a page's player), as it did when it was drawn.
      if (muted !== undefined && model.isMuted !== muted) model.$set('isMuted', muted);
      if (loops !== undefined && model.loops !== loops) model.$set('loops', loops);
      element.className = 'bl-video-el';
      element.controls = nativeControls;
      element.disablePictureInPicture = !pip;
      setAutoPip(element);
      placeVideo(leaseOf(model), e, element, image, draw);
      if (from) handOver(e, from);
      giveCaptions(element);
      element.textTracks?.addEventListener?.('change', captionsChanged);
      for (const [name, run] of Object.entries(events)) element.addEventListener(name, run);
      if (element.readyState >= 1) events.loadedmetadata?.(new Event('loadedmetadata'));
      frame();
    }
    // The view that shows the player holds the screen while it plays.
    awake.set(!!element && !element.paused && !element.ended);
    showPoster();
    chrome?.attach(element);
  };
  // The host the controls drive: always the player drawn now.
  const host: ChromeHost = {
    root: e,
    isPlaying: () => model.isPlaying,
    currentTime: () => model.currentTime,
    duration: () => model.duration,
    // The sound is the app's (`audio-session.ts`): the speaker turns it on or off for every video, now and at the next launch.
    isMuted: () => videoSilent(model),
    setMuted: (on) => {
      setAudioMuted(on);
      if (!on && model.isMuted) model.$set('isMuted', false);
    },
    toggleMuted: () => {
      toggleAudioMuted();
      if (!audioMuted() && model.isMuted) model.$set('isMuted', false);
    },
    element: () => element,
    play: () => {
      held = false;
      videoPlay(model);
    },
    pause: () => {
      held = true;
      videoPause(model);
    },
    seek: (seconds) => videoSeek(model, seconds),
    retry: () => {
      setFailed(false);
      videoRelease(model);
      held = false;
      videoPlay(model);
    },
    pictureInPicture: () => pip,
    policyMuted: () => audioLocked() && !model.isMuted,
    ended: () => ended,
    quality: () => videoQuality(model),
    chooseQuality: (index) => videoChooseQuality(model, index),
    audio: () => videoAudio(model),
    chooseAudio: (index) => videoChooseAudio(model, index),
    loops: () => model.loops,
    setLoops: (on) => model.$set('loops', on),
  };
  const levelsChanged = () => chrome?.levels();
  // The system's media controls (`.nowPlaying`, `video-session.ts`): held while this video plays, driving the player drawn now.
  let nowPlaying: VideoNowPlaying | null = null;
  const sessionHost: SessionHost = {
    play: () => host.play(),
    pause: () => host.pause(),
    seek: (seconds) => videoSeek(model, seconds),
    currentTime: () => model.currentTime,
    duration: () => model.duration,
    rate: () => element?.playbackRate ?? 1,
    next: () =>
      onNextVideo ? () => void onNextVideo?.() : upNext && onNext ? () => void onNext?.() : null,
    previous: () => (onPreviousVideo ? () => void onPreviousVideo?.() : null),
  };
  const followSession = () => {
    if (nowPlaying && model.isPlaying && !holdsSession(sessionHost))
      claimSession(sessionHost, nowPlaying);
    syncSession(sessionHost, true, model.isPlaying);
  };
  onCleanup(() => releaseSession(sessionHost));
  // The controls' speaker follows the app's sound as any video changes it.
  onCleanup(onAudioChange(() => chrome?.sync()));
  // The same player given again (the view around it drawn again) is no change: the view keeps it, and so its place among the player's views.
  bind(isGetter(source) ? $derive(() => $v(source)) : source, (given) =>
    untrack(() => {
      const owned = !isModel(given);
      const next: VideoModel = isModel(given) ? given : new OwnedPlayer(urlText(given) ?? '');
      model = next;
      videoAttach(next);
      videoFallback(next, fallback);
      if (audioLanguage) videoAudioLanguage(next, audioLanguage);
      if (startAt > 0 && next.currentTime === 0 && !next.isPlaying) videoSeek(next, startAt);
      if (muted !== undefined && next.isMuted !== muted) next.$set('isMuted', muted);
      if (loops !== undefined && next.loops !== loops) next.$set('loops', loops);
      e.style.removeProperty('--bl-video-ratio');
      ended = false;
      setFailed(false);
      const views = leaseOf(next).views;
      views.add(draw);
      // The latest view holds the element: the one that held it before lets it go.
      for (const view of [...views]) if (view !== draw) view();
      const levelViews = leaseOf(next).levelViews;
      levelViews.add(levelsChanged);
      const autoplayers = leaseOf(next).autoplayers;
      autoplayers.add(autoplaysNow);
      // A page near a paging list's front holds the player drawn now warm, whichever it is.
      if (near) videoWarm(next, true);
      // A card's preview plays the lightest rendition of whichever source it is given.
      if (previewDelay !== null) videoLightest(next, true);
      const unsubscribe = next.$subscribe(['isPlaying'], () => {
        // Played while its element already runs (a warm page's, `prime`): no `playing` comes, so the screen is held here.
        if (next.isPlaying && element && !element.paused) awake.set(true);
        showPoster();
      });
      const follow = next.$subscribe(['isPlaying', 'currentTime', 'duration', 'isMuted'], () =>
        chrome?.sync(),
      );
      const time = next.$subscribe(['currentTime'], () => {
        void onTime?.(next.currentTime);
        syncSession(sessionHost);
      });
      const media = next.$subscribe(['isPlaying', 'duration'], followSession);
      draw();
      showPoster();
      chrome?.sync();
      // Another source in the same view (the next video): the view, its box and so its full screen stay; the reader's pause was the
      // video before's, and an autoplaying video on screen plays the new one at once.
      if (swapped) {
        held = false;
        if (autoplaying && onScreen) videoPlay(next, true);
      }
      swapped = true;
      onCleanup(() => {
        views.delete(draw);
        if (element) {
          for (const [name, run] of Object.entries(events)) element.removeEventListener(name, run);
          element.textTracks?.removeEventListener?.('change', captionsChanged);
          // Shown by no other view, it leaves with this one.
          if (views.size === 0 && element.parentElement === e) element.remove();
          element = null;
        }
        // The view that held the element before this one takes it back, from where it is.
        if (views.size > 0) changed(leaseOf(next));
        levelViews.delete(levelsChanged);
        autoplayers.delete(autoplaysNow);
        unsubscribe();
        follow();
        time();
        media();
        if (near) videoWarm(next, false);
        if (owned) videoRelease(next);
      });
    }),
  );
  const setPoster = (p: UrlLike) => {
    const text = urlText(p);
    if (text) {
      // The poster the page preloads (the server's LCP hint) loads at once and first (`media-first-paint.ts`).
      loadPicture(image, text);
      if (near) image.loading = 'eager';
      image.src = text;
    } else image.removeAttribute('src');
    showPoster();
  };
  if (poster !== undefined) bind(poster, setPoster);
  // The controls are drawn with nothing around them following what they read (`untrack`): their state is their own. Read by a view's build
  // (a branch around the video), every write of it (waiting, the time) would build the view again, with new controls that write again:
  // the page would lock ("A reactive computation keeps scheduling itself").
  const setControls = (on: boolean) => untrack(() => drawControls(on));
  const drawControls = (on: boolean) => {
    e.toggleAttribute('data-controls', on);
    if (on && !chrome) {
      chrome = videoChrome(host);
      chrome.labels(labels);
      chrome.chapters(chapters);
      chrome.autoplayNext(autoplayNext);
      chrome.upNext(upNext);
      chrome.onAutoplayNext(onNext);
      chrome.endScreen(endScreen);
      chrome.onEndScreen(onEndScreen);
      chrome.playerActions(playerActions);
      chrome.onPlayerAction(onPlayerAction);
      chrome.skipRanges(skipRanges);
      for (const layer of chrome.layers) e.appendChild(layer);
      if (bare) {
        bare.layer.remove();
        bare = null;
      }
      chrome.attach(element);
      chrome.failed(failed);
      chrome.waiting(waiting);
      chrome.sync();
    } else if (!on && chrome) {
      chrome.dispose();
      for (const layer of chrome.layers) layer.remove();
      chrome = null;
      setFailed(failed);
    }
  };
  onCleanup(() => chrome?.dispose());
  // In a paging list (Clips' reels), the list says when this page is near its front (`list.ts`'s `warmNearFront`): the player loads, paused,
  // so a swipe to it starts at once.
  e.setAttribute('data-bl-warm', '');
  let pager = false;
  // Gone with its view: the source's cleanup let its warm player go once, so the list's word that the page left (it hears of the view's
  // removal later) changes nothing; a second release took the hold of another view of the same player (a page drawn again).
  let gone = false;
  (e as BloomElement & { $warm?: (on: boolean) => void }).$warm = (on: boolean) => {
    if (gone) return;
    if (!pager) {
      pager = true;
      videoPager(true);
    }
    if (on === near) return;
    near = on;
    // Its poster loads now, not once the page nears the screen: a page that slides in shows its picture from its first frame.
    if (on) image.loading = 'eager';
    videoWarm(model, on);
  };
  // The player's own cleanup (the source's) lets a warm player go.
  onCleanup(() => {
    gone = true;
    if (pager) videoPager(false);
  });
  let observer: IntersectionObserver | undefined;
  const setPreview = (delay: number | null) => {
    unhover?.();
    unhover = null;
    previewDelay = delay;
    e.toggleAttribute('data-bl-preview', delay !== null);
    videoLightest(model, delay !== null);
    if (delay === null) return;
    // A preview never sounds: whatever the app's audio session says, it plays muted.
    muted = true;
    if (!model.isMuted) model.$set('isMuted', true);
    unhover = hoverPreview(e, delay, {
      start: () => videoPlay(model),
      // Left, it stops and goes back to its start: its decoder and its download let go.
      stop: () => {
        videoRelease(model);
        videoSeek(model, 0);
      },
    });
  };
  onCleanup(() => unhover?.());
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
        autoplaying = !!on;
        if (!on || typeof IntersectionObserver === 'undefined') return;
        const watching = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              onScreen = entry.isIntersecting;
              // Another view shows the player now (the shell's dock): this one's place on screen no longer says whether it plays.
              const lease = leases.get(model);
              if (lease && lease.views.size > 1 && holder(lease) !== draw) continue;
              // A kept player plays on off screen (the reader scrolled its page on, the dock takes it), and one the reader paused since it
              // started (in the dock, or as its page left a narrow window) stays paused as its page shows it again.
              const kept = lease?.kept ?? false;
              if (entry.isIntersecting) {
                if (held || (kept && lease?.played && !lease.wantsPlay)) continue;
                // A kept player already playing plays on; any other starts once the page's first load is done, never before (its file would
                // compete with the first screen's), and not on its own when the reader saves data (`media-first-paint.ts`).
                if (lease?.wantsPlay) videoPlay(model, lease.preview);
                else if (!savesData()) {
                  void afterFirstLoad().then(() => {
                    if (autoplaying && onScreen && !held && observer === watching)
                      videoPlay(model, true);
                  });
                }
              } else if (!kept) videoPause(model);
            }
          },
          { threshold: 0.6 },
        );
        observer = watching;
        observer.observe(e);
        onCleanup(() => observer?.disconnect());
      }),
    contentFit: (v: Value<string>) => bind(v, (fit) => e.style.setProperty('--bl-video-fit', fit)),
    videoGravity: (v: Value<string>) =>
      bind(v, (gravity) => e.style.setProperty('--bl-video-fit', FIT[gravity] ?? 'contain')),
    controls: (v: Value<string>) => bind(v, (mode) => setControls(mode === 'automatic')),
    nativeControls: (v: Value<boolean>) =>
      bind(v, (on) => {
        nativeControls = !!on;
        if (on) setControls(false);
        if (element) element.controls = nativeControls;
      }),
    allowsPictureInPicture: (v: Value<boolean>) =>
      bind(v, (on) => {
        pip = !!on;
        if (element) element.disablePictureInPicture = !pip;
        if (element) setAutoPip(element);
        untrack(() => chrome?.attach(element));
      }),
    startsPictureInPictureAutomatically: (v: Value<boolean>) =>
      bind(v, (on) => {
        autoPip = !!on;
        if (element) setAutoPip(element);
      }),
    onPreviousVideo: (f: (() => unknown) | null | undefined) => {
      onPreviousVideo = f ?? undefined;
    },
    onNextVideo: (f: (() => unknown) | null | undefined) => {
      onNextVideo = f ?? undefined;
    },
    poster: (v: Value<UrlLike>) => bind(v, setPoster),
    hoverPreview: (v: Value<number | null | undefined>) =>
      bind(v, (ms) => setPreview(typeof ms === 'number' && Number.isFinite(ms) ? ms : null)),
    // `.nowPlaying(VideoNowPlaying(title:artist:artwork:))`: what the system's media controls say plays while this video does.
    nowPlaying: (v: Value<VideoNowPlaying | null | undefined>) =>
      bind(v, (now) => {
        nowPlaying = now ?? null;
        if (!nowPlaying) releaseSession(sessionHost);
        else if (holdsSession(sessionHost) || model.isPlaying)
          claimSession(sessionHost, nowPlaying);
      }),
    // `.startAt(seconds)`: where it starts; a new value (another timestamp opened) moves it there, playing or not.
    startAt: (v: Value<number | null | undefined>) =>
      bind(v, (t) => {
        const next = typeof t === 'number' && Number.isFinite(t) && t > 0 ? t : 0;
        if (next === startAt) return;
        startAt = next;
        if (next > 0) videoSeek(model, next);
      }),
    // `.captions([VideoCaption(url:lang:label:)])`: the caption tracks each element drawn is given (`giveCaptions`).
    captions: (v: Value<readonly VideoCaption[] | null | undefined>) =>
      bind(v, (list) => {
        captions = list ?? [];
        if (element) giveCaptions(element);
      }),
    // `.onCaption { text in … }`: the app draws the captions; the words of the cue showing are handed over (`followCaption`).
    onCaption: (f: ((text: string) => unknown) | null | undefined) => {
      onCaption = f ?? undefined;
      cueShown = '';
      if (element) showCaption(element);
      else if (!onCaption) followCaption(null);
    },
    // `.fallback(url)`: the original file behind an HLS playlist, played if the playlist fails (`videoFallback`).
    fallback: (v: Value<UrlLike>) =>
      bind(v, (u) => {
        fallback = urlText(u) ?? null;
        videoFallback(model, fallback);
      }),
    // `.audioLanguage(tag)`: the language the reader hears by default on a playlist with more than one audio rendition (`video-audio.ts`).
    audioLanguage: (v: Value<string | null | undefined>) =>
      bind(v, (language) => {
        audioLanguage = language?.trim() || null;
        videoAudioLanguage(model, audioLanguage);
      }),
    labels: (v: Value<VideoLabels | null | undefined>) =>
      bind(v, (l) => {
        labels = l;
        untrack(() => {
          chrome?.labels(l);
          bare?.words();
        });
      }),
    // `.chapters([VideoChapter(title:start:), …])`: the bar's segments and the chapter pill (`video-controls-model.ts`).
    chapters: (v: Value<readonly VideoChapter[] | null | undefined>) =>
      bind(v, (list) => {
        chapters = list;
        untrack(() => chrome?.chapters(list));
      }),
    // `.autoplayNext($on)`: the controls' autoplay switch, the app's to follow (its next video when this one ends).
    autoplayNext: (binding: AutoplayBinding | null | undefined) => {
      autoplayNext = binding;
      untrack(() => chrome?.autoplayNext(binding));
    },
    // `.upNext(VideoUpNext(title:poster:))`: the next video the app offers when this one ends with the autoplay switch on; `.onAutoplayNext`
    // runs when its countdown ends or its play is pressed (the app goes there).
    upNext: (v: Value<VideoUpNext | null | undefined>) =>
      bind(v, (next) => {
        upNext = next;
        untrack(() => chrome?.upNext(next));
      }),
    onAutoplayNext: (f: (() => unknown) | null | undefined) => {
      onNext = f ?? undefined;
      untrack(() => chrome?.onAutoplayNext(onNext));
    },
    // `.endScreen([VideoUpNext(…)])` and `.onEndScreen { index in … }`: the suggestions the controls offer at the end when no next video
    // counts down, and going to one.
    endScreen: (v: Value<readonly VideoUpNext[] | null | undefined>) =>
      bind(v, (list) => {
        endScreen = list;
        untrack(() => chrome?.endScreen(list));
      }),
    onEndScreen: (f: ((index: number) => unknown) | null | undefined) => {
      onEndScreen = f ?? undefined;
      untrack(() => chrome?.onEndScreen(onEndScreen));
    },
    // `.playerActions([VideoAction(…)])` and `.onPlayerAction { index in … }`: the app's actions beside play, and pressing one.
    playerActions: (v: Value<readonly VideoAction[] | null | undefined>) =>
      bind(v, (list) => {
        playerActions = list;
        untrack(() => chrome?.playerActions(list));
      }),
    onPlayerAction: (f: ((index: number) => unknown) | null | undefined) => {
      onPlayerAction = f ?? undefined;
      untrack(() => chrome?.onPlayerAction(onPlayerAction));
    },
    // `.playerShelf { … }`: what a TV's paused player shows under its chrome (Android's TV player, docs/tv.mdx §4). Kept: the web's
    // controls draw it with the TV's spatial navigation (§7).
    playerShelf: (..._shelf: Child[]) => {},
    // `.skipRanges([VideoSkipRange(…)])`: the stretches offered to skip (Skip intro) while the playhead is in one.
    skipRanges: (v: Value<readonly VideoSkipRange[] | null | undefined>) =>
      bind(v, (list) => {
        skipRanges = list;
        untrack(() => chrome?.skipRanges(list));
      }),
    // `.playerAuthorCard { … }`: the card a TV player's author opens (Android's TV player, docs/tv.mdx §4). Kept, as the shelf is.
    playerAuthorCard: (..._card: Child[]) => {},
    onTimeUpdate: (f: ((seconds: number) => unknown) | null | undefined) => {
      onTime = f ?? undefined;
    },
    onEnded: (f: (() => unknown) | null | undefined) => {
      onEnd = f ?? undefined;
    },
    // `.aspectRatio(r)`: the box's shape, and the media's before it loads (`--bl-video-given`, what a ceiling multiplies: `video.css`).
    aspectRatio: (v: Value<number>) => {
      bind(v, (r) => {
        if (Number.isFinite(r) && r > 0) e.style.setProperty('--bl-video-given', String(r));
        else e.style.removeProperty('--bl-video-given');
      });
      generic('aspectRatio', () => m$aspectRatio(e, v));
    },
    // `.frame(maxHeight: h)` with no height and no width of its own (`.full` is the parent's): the media's width under that ceiling (`ceiling`).
    // The width and the widest it may be are `video.css`'s, from the ratio: the frame keeps the rest (`uncapped`).
    frame: (a: Value<Frame | string | number>, b?: Value<string | number>) => {
      if (b !== undefined) {
        generic('frame', () => m$frame(e, a, b));
        return;
      }
      bind(a, (f) => {
        const cap = ceiling(f);
        e.toggleAttribute('data-bl-capped', cap !== undefined);
        if (cap === undefined) {
          e.style.removeProperty('--bl-video-cap');
          e.style.removeProperty('--bl-video-most');
          return;
        }
        e.style.setProperty('--bl-video-cap', cap);
        const most = (f as Frame).maxWidth;
        if (most !== undefined && String(most) !== 'full')
          e.style.setProperty('--bl-video-most', `min(100%, ${length(most)})`);
        else e.style.removeProperty('--bl-video-most');
      });
      generic('frame', () => m$frame(e, isGetter(a) ? $r(() => uncapped($v(a))) : uncapped(a)));
    },
  };
  /** A modifier the view takes over drawn as any view's too (its own handler set aside while the generic one runs). */
  const generic = (name: string, run: () => unknown) => {
    const own = e.$own as Record<string, unknown>;
    const handler = own[name];
    delete own[name];
    try {
      run();
    } finally {
      own[name] = handler;
    }
  };
  return e;
}

/** The ceiling of a frame that sizes a video from its ratio: a `maxHeight` (not `.full`), no height, and no width but `.full`. */
function ceiling(f: Frame | string | number): string | undefined {
  if (typeof f !== 'object' || f === null) return undefined;
  if (f.maxHeight === undefined || String(f.maxHeight) === 'full' || f.height !== undefined)
    return undefined;
  if (f.width !== undefined && String(f.width) !== 'full') return undefined;
  return length(f.maxHeight);
}

/** What the frame itself draws of a frame with a ceiling: all of it but the width and the widest (`video.css`'s, from the ratio). */
function uncapped(f: Frame | string | number): Frame | string | number {
  if (ceiling(f) === undefined) return f;
  const { width: _width, maxWidth: _maxWidth, ...rest } = f as Frame;
  return rest;
}
