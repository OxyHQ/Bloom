// Videos on the DOM (ADR 0004): Bloom's `VideoView` (`Video(url:poster:)`, `controls/video-view.tsx`)
// and `VideoPlayback` (`video-playback/`) without React, as they draw on the web:
//
// - **A video** is expo-video's web view: a bare `<video>` (no style of its own but the chain's),
//   inline, without picture in picture or a fullscreen button, with the browser's controls unless
//   `.controls(.hidden)` or `.nativeControls(false)`, fitted by `.contentFit` (`.videoGravity`).
//   `.muted()` and `.loops()` are its own player's.
// - **The pool**: its player decodes only while it plays, and one plays at a time (Bloom's
//   `video-pool.ts`, one decoder by default). The `<video>` has a source only while it holds the
//   decoder; one that starts takes it from the one that played least recently, which pauses and
//   gives its source up, keeping its position.
// - **Its poster**, until it plays: Bloom's image over it, covering what it is placed in (absolute,
//   beside the video, as the React path's fragment draws it).
// - **`.autoplay()`** plays it while at least half of it is on screen, as `VideoPlayback` decides:
//   a silent one whenever it is visible (and autoplay is on), the audible ones one at a time, the
//   visible one nearest the line 1/2.5 down the window (`VideoPlaybackProvider`'s election).
//   `VideoPlayback { … }`, once at the app's root, holds the election; `.autoplay(false)` on it
//   turns autoplay off.
//
// `Video(player:)` (a `VideoPlayer` model) is B0960.

import { el, insert, type Child } from './core';
import { Image } from './image';
import type { BloomElement } from './nodes';
import { $signal, $v, effect, onCleanup, type Value } from './reactive';

/** A URL as Bloom's `URL` struct carries it, or its text. */
type UrlLike = string | { readonly absoluteString: string } | null | undefined;

const urlText = (url: UrlLike): string | undefined =>
  url == null ? undefined : typeof url === 'string' ? url : url.absoluteString;

// ---- the pool -------------------------------------------------------------------------------

/** A video's own player: its `<video>`, its source and where it was when it gave its decoder up. */
interface Lease {
  readonly video: HTMLVideoElement;
  readonly url: string;
  resume: number;
  readonly setPlaying: (playing: boolean) => void;
  /** What its player takes when it starts: muted, looping. */
  readonly sound: () => void;
}

/** The leases that hold a decoder, the least recently played first. */
const decoding: Lease[] = [];
const DECODERS = 1;

/** Gives the lease's decoder up, keeping its position. */
function detach(lease: Lease): void {
  const at = decoding.indexOf(lease);
  if (at < 0) return;
  decoding.splice(at, 1);
  lease.resume = lease.video.currentTime || 0;
  lease.video.pause();
  lease.video.removeAttribute('src');
  lease.video.load();
  lease.setPlaying(false);
}

function play(lease: Lease): void {
  const at = decoding.indexOf(lease);
  if (at >= 0) decoding.splice(at, 1);
  else {
    while (decoding.length >= DECODERS) detach(decoding[0] as Lease);
    lease.video.src = lease.url;
    lease.sound();
    if (lease.resume > 0) lease.video.currentTime = lease.resume;
  }
  decoding.push(lease);
  lease.video.play()?.catch(() => undefined);
  lease.setPlaying(true);
}

function pause(lease: Lease): void {
  lease.video.pause();
  lease.setPlaying(false);
}

// ---- the election -----------------------------------------------------------------------------

/** A player's candidacy: silent or not, at least half on screen or not. */
interface Candidate {
  silent: boolean;
  eligible: boolean;
  readonly element: Element;
  readonly decide: () => void;
}

/** `VideoPlaybackProvider`'s answer: autoplay on or off, and the one audible player elected. */
class Election {
  autoplay = true;
  active: Candidate | null = null;
  readonly players = new Set<Candidate>();

  publish(candidate: Candidate): void {
    this.players.add(candidate);
    this.reselect();
  }

  unpublish(candidate: Candidate): void {
    this.players.delete(candidate);
    this.reselect();
  }

  /** The visible audible player nearest the line 1/2.5 down the window, measured now. */
  reselect(): void {
    let best: Candidate | null = null;
    if (this.autoplay) {
      const line = (globalThis.innerHeight ?? 0) / 2.5;
      let rank = Number.POSITIVE_INFINITY;
      for (const player of this.players) {
        if (player.silent || !player.eligible) continue;
        const box = player.element.getBoundingClientRect();
        const distance = Math.abs(box.y + box.height / 2 - line);
        if (distance < rank) {
          rank = distance;
          best = player;
        }
      }
    }
    this.active = best;
    for (const player of this.players) player.decide();
  }

  shouldPlay(candidate: Candidate): boolean {
    return candidate.eligible && (this.active === candidate || (candidate.silent && this.autoplay));
  }
}

/** The election a page without a `VideoPlayback` uses (the React path requires one). */
let fallback: Election | null = null;

type ElectionElement = BloomElement & { $election?: Election };

/** `VideoPlayback { … }`: Bloom's `VideoPlaybackProvider`, the election for what it holds. */
export function VideoPlayback(...children: Child[]): BloomElement {
  const e: ElectionElement = el('div', 'bl-group-contents');
  const election = new Election();
  e.$election = election;
  e.dataset.blVideoPlayback = '';
  insert(e, children);
  e.$own = {
    autoplay: (v: Value<boolean | null | undefined> = true) =>
      effect(() => {
        election.autoplay = $v(v) !== false;
        election.reselect();
      }),
  };
  return e;
}

function electionOf(e: Element): Election {
  const at = e.closest('[data-bl-video-playback]') as ElectionElement | null;
  if (at?.$election) return at.$election;
  if (!fallback) {
    fallback = new Election();
    if (globalThis.console)
      console.warn('Bloom DOM: a Video with .autoplay() outside a VideoPlayback { … }');
  }
  return fallback;
}

// ---- the view ---------------------------------------------------------------------------------

/** `Video(url:, poster:)`: Bloom's `VideoView` of a URL, its own player. */
export function Video(source: Value<UrlLike>, poster?: Value<UrlLike>): BloomElement {
  const video = el('video', 'bl-video') as HTMLVideoElement & BloomElement;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('controlslist', 'nofullscreen');
  video.setAttribute('disablepictureinpicture', '');
  video.controls = true;

  const [playing, setPlaying] = $signal(false);
  const [muted, setMuted] = $signal(false);
  const [loops, setLoops] = $signal(false);
  const [posterURL, setPosterURL] = $signal<string | undefined>(undefined);
  const [fit, setFit] = $signal<string | undefined>(undefined);
  let lease: Lease | null = null;

  // Its player's sound and loop, on the video while the player holds a decoder (expo-video's
  // `mountVideoView`); a video with no player has neither.
  const sound = () => {
    video.muted = muted();
    video.loop = loops();
  };
  effect(() => {
    const url = urlText($v(source));
    if (lease) detach(lease);
    lease = url === undefined ? null : { video, url, resume: 0, setPlaying, sound };
  });
  effect(() => {
    muted();
    loops();
    if (lease && decoding.includes(lease)) sound();
  });
  if (poster !== undefined) effect(() => setPosterURL(urlText($v(poster))));

  // The poster, beside the video until it plays, covering what the video is placed in.
  let cover: BloomElement | null = null;
  const place = () => {
    const url = posterURL();
    const show = url !== undefined && !playing() && video.parentNode !== null;
    if (!show) {
      cover?.remove();
      return;
    }
    if (!cover || cover.dataset.source !== url) {
      cover?.remove();
      cover = Image(url);
      cover.dataset.source = url;
      cover.style.position = 'absolute';
      cover.style.inset = '0px';
    }
    cover.dataset.fit = fit() === 'contain' ? 'contain' : 'cover';
    if (cover.previousSibling !== video) video.after(cover);
  };
  // As it plays and as its poster changes, and once the video is in its parent (the view around
  // it is built after it).
  effect(place);
  queueMicrotask(place);

  // `.autoplay()`: a candidate in the election while it is drawn.
  let candidate: Candidate | null = null;
  let observer: IntersectionObserver | null = null;
  const decide = () => {
    if (!candidate || !lease) return;
    const election = electionOf(video);
    if (election.shouldPlay(candidate)) {
      if (!playing()) play(lease);
    } else if (playing()) pause(lease);
  };
  const candidacy = () => {
    if (candidate || typeof IntersectionObserver === 'undefined') return;
    candidate = { silent: muted(), eligible: false, element: video, decide };
    const own = candidate;
    observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        own.eligible = entry.isIntersecting;
        electionOf(video).publish(own);
      },
      { threshold: 0.5 },
    );
    observer.observe(video);
    effect(() => {
      own.silent = muted();
      if (observer) electionOf(video).reselect();
    });
  };

  onCleanup(() => {
    observer?.disconnect();
    if (candidate) electionOf(video).unpublish(candidate);
    if (lease) detach(lease);
    cover?.remove();
  });

  const fitted = () => {
    const f = fit();
    if (f) video.style.objectFit = f;
    else video.style.removeProperty('object-fit');
  };
  video.$own = {
    muted: (v: Value<boolean | null | undefined> = true) => effect(() => setMuted($v(v) !== false)),
    loops: (v: Value<boolean | null | undefined> = true) => effect(() => setLoops($v(v) !== false)),
    autoplay: (v: Value<boolean | null | undefined> = true) => {
      if ($v(v) !== false) candidacy();
    },
    poster: (v: Value<UrlLike>) => effect(() => setPosterURL(urlText($v(v)))),
    contentFit: (v: Value<string | null | undefined>) =>
      effect(() => {
        setFit($v(v) ?? undefined);
        fitted();
      }),
    videoGravity: (v: Value<string | null | undefined>) =>
      effect(() => {
        const g = $v(v);
        setFit(g === 'fill' ? 'cover' : g === 'fit' ? 'contain' : undefined);
        fitted();
      }),
    nativeControls: (v: Value<boolean | null | undefined>) =>
      effect(() => {
        video.controls = $v(v) !== false;
      }),
    controls: (v: Value<string | null | undefined>) =>
      effect(() => {
        video.controls = $v(v) !== 'hidden';
      }),
    allowsPictureInPicture: (v: Value<boolean | null | undefined>) =>
      effect(() => {
        if ($v(v)) video.removeAttribute('disablepictureinpicture');
        else video.setAttribute('disablepictureinpicture', '');
      }),
  };
  return video;
}
