// `Lottie(source)`: a Lottie animation (Oxy's stickers), drawn by lottie-web 5.13.0's light SVG player, vendored byte for byte
// (`vendor/lottie_light.min.js`, its licence beside it) and fetched as a chunk of its own the first time a Lottie comes into sight: a page
// that never shows one never loads it. What it costs is bounded by what is seen:
//
// - It plays only while it is in sight (one IntersectionObserver for every Lottie), its page is visible and the reader has not asked for
//   less motion; anything else pauses it, and lottie-web asks for no frame while nothing plays.
// - Out of sight for `LOTTIE_RELEASE_MS` it lets its player go (its SVG leaves the page) and shows its still again: a long grid of stickers
//   keeps players only for the ones on screen. Back in sight it builds one again from the decoded animation, which is kept by source.
// - Each source is fetched and parsed once (`animationData`, the last `LOTTIE_KEPT` sources kept): lottie-web completes a decoded animation
//   in place once (`__complete`) and only reads it after, so every Lottie of one sticker shares one object.
// - Under reduced motion it is still: its `.fallback` still alone (no player is loaded), else the animation's first frame.

import { bind, type Child, el, insert } from './core';
import { type BloomElement, own } from './nodes';
import { onCleanup, type Value } from './reactive';
import type { LottieAnimation } from './vendor/lottie_light.min.js';

type LottiePlayer = typeof import('./vendor/lottie_light.min.js').default;

/** How long a Lottie out of sight keeps its player before letting it go. */
export const LOTTIE_RELEASE_MS = 2000;
/** How many decoded animations are kept, by source, the most recently used last. */
export const LOTTIE_KEPT = 24;

const importPlayer = (): Promise<LottiePlayer> =>
  import('./vendor/lottie_light.min.js').then((module) => module.default);
let playerLoader: () => Promise<LottiePlayer> = importPlayer;
let playerLoading: Promise<LottiePlayer | null> | null = null;

/** lottie-web, fetched once (null when it could not be). */
function player(): Promise<LottiePlayer | null> {
  playerLoading ??= playerLoader().catch(() => null);
  return playerLoading;
}

/** Tests: what loads the player (`null` restores the vendored chunk), and the decoded animations forgotten. */
export function setLottieLoader(next: (() => Promise<LottiePlayer>) | null): void {
  playerLoader = next ?? importPlayer;
  playerLoading = null;
  animations.clear();
}

const animations = new Map<string, Promise<unknown>>();

/** The decoded animation of `source` (a URL, or the JSON itself), fetched and parsed once; null when it cannot be (not kept: tried again). */
function animationData(source: string): Promise<unknown> {
  const kept = animations.get(source);
  if (kept) {
    // The most recently used last: the first is the one to forget.
    animations.delete(source);
    animations.set(source, kept);
    return kept;
  }
  const loading = (
    source.trimStart().startsWith('{')
      ? Promise.resolve().then(() => JSON.parse(source) as unknown)
      : fetch(source, { credentials: 'omit' }).then((r) =>
          r.ok ? (r.json() as Promise<unknown>) : null,
        )
  ).catch(() => null);
  animations.set(source, loading);
  void loading.then((data) => {
    if (data == null && animations.get(source) === loading) animations.delete(source);
  });
  while (animations.size > LOTTIE_KEPT) {
    const first = animations.keys().next().value;
    if (first === undefined) break;
    animations.delete(first);
  }
  return loading;
}

/** Each live Lottie's update, run when what every one reads changes: the page's visibility, the reader's motion preference. */
const live = new Set<() => void>();
const pageVisible = (): boolean => globalThis.document?.visibilityState !== 'hidden';
const motionQuery = (): MediaQueryList | undefined =>
  globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const updateAll = (): void => {
  for (const update of live) update();
};

function join(update: () => void): () => void {
  if (live.size === 0) {
    globalThis.document?.addEventListener('visibilitychange', updateAll);
    motionQuery()?.addEventListener?.('change', updateAll);
  }
  live.add(update);
  return () => {
    live.delete(update);
    if (live.size > 0) return;
    globalThis.document?.removeEventListener('visibilitychange', updateAll);
    motionQuery()?.removeEventListener?.('change', updateAll);
  };
}

/** One observer for every Lottie: whether each is in sight. */
let sight: IntersectionObserver | undefined;
const seen = new WeakMap<Element, (inSight: boolean) => void>();

function watch(e: Element, change: (inSight: boolean) => void): () => void {
  if (typeof IntersectionObserver !== 'function') {
    // No observer (a test, an old engine): always in sight.
    queueMicrotask(() => change(true));
    return () => {};
  }
  sight ??= new IntersectionObserver((entries) => {
    for (const entry of entries) seen.get(entry.target)?.(entry.isIntersecting);
  });
  seen.set(e, change);
  sight.observe(e);
  return () => {
    sight?.unobserve(e);
    seen.delete(e);
  };
}

/**
 * `Lottie(source)`: the animation at `source` (a URL; or the animation's JSON itself, text starting with `{`), filling its box (square
 * unless the frame says otherwise; the animation kept whole in it). It plays once from the start (`.loop()`: again and again), at
 * `.speed(…)`; `.paused(true)` and `.autoplay(false)` hold it where it is. `.fallback(view)` is drawn until the first frame is, where the
 * animation cannot be loaded, and under reduced motion. `.label(…)` names it (an image); `.decorative()` hides it from assistive technology.
 */
export function Lottie(source: Value<string | null | undefined>): BloomElement {
  const e: BloomElement = el('div', 'bl-lottie');
  const still = el('div', 'bl-lottie-still');
  const canvas = el('div', 'bl-lottie-player');
  canvas.hidden = true;
  e.append(still, canvas);

  let src = '';
  let loop = false;
  let paused = false;
  let autoplay = true;
  let speed = 1;
  let hasFallback = false;
  let inSight = false;
  /** It played to its end (once): drawn again on its last frame. */
  let ended = false;
  let animation: LottieAnimation | null = null;
  /** A load is on its way (the player, the animation). */
  let pending = false;
  /** Each load's ticket: a load that is no longer the latest drops what it made. */
  let ticket = 0;
  let release: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const reduced = (): boolean => motionQuery()?.matches === true;
  const playing = (): boolean =>
    inSight && pageVisible() && !paused && autoplay && !ended && !reduced();

  const showStill = (): void => {
    canvas.hidden = true;
    still.hidden = false;
  };

  const letGo = (): void => {
    ticket += 1;
    pending = false;
    if (release !== undefined) clearTimeout(release);
    release = undefined;
    animation?.destroy();
    animation = null;
    canvas.replaceChildren();
    showStill();
  };

  /** What the player shows now: playing, or held where it is (its first frame under reduced motion, its last once it ended). */
  const apply = (): void => {
    const a = animation;
    if (!a?.isLoaded) return;
    a.loop = loop;
    a.setSpeed(speed);
    if (playing()) a.play();
    else if (ended) a.goToAndStop(Math.max(0, a.totalFrames - 1), true);
    else if (reduced()) a.goToAndStop(0, true);
    else a.pause();
  };

  const load = (): void => {
    const mine = ++ticket;
    pending = true;
    void Promise.all([player(), animationData(src)]).then(([lottie, data]) => {
      if (mine !== ticket || disposed) return;
      pending = false;
      if (!lottie || data == null || typeof data !== 'object') {
        showStill();
        return;
      }
      let made: LottieAnimation;
      try {
        made = lottie.loadAnimation({
          container: canvas,
          renderer: 'svg',
          loop,
          autoplay: false,
          animationData: data,
          rendererSettings: {
            preserveAspectRatio: 'xMidYMid meet',
            progressiveLoad: true,
            hideOnTransparent: true,
          },
        });
      } catch {
        showStill();
        return;
      }
      animation = made;
      made.addEventListener('DOMLoaded', () => {
        if (animation !== made) return;
        canvas.hidden = false;
        still.hidden = true;
        apply();
      });
      made.addEventListener('complete', () => {
        if (animation !== made || loop) return;
        ended = true;
      });
      const failed = (): void => {
        if (animation === made) letGo();
      };
      made.addEventListener('data_failed', failed);
      made.addEventListener('error', failed);
    });
  };

  const update = (): void => {
    if (disposed) return;
    if (!src) {
      letGo();
      return;
    }
    if (!inSight) {
      animation?.pause();
      if (animation && release === undefined) release = setTimeout(letGo, LOTTIE_RELEASE_MS);
      return;
    }
    if (release !== undefined) clearTimeout(release);
    release = undefined;
    // Under reduced motion a still of its own is enough: no player is loaded for it.
    if (reduced() && hasFallback) {
      letGo();
      return;
    }
    if (animation) apply();
    else if (!pending) load();
  };

  bind(source, (given) => {
    const next = given?.trim() ?? '';
    if (next === src) return;
    letGo();
    src = next;
    ended = false;
    update();
  });
  const leave = join(update);
  const unwatch = watch(e, (now) => {
    inSight = now;
    update();
  });
  onCleanup(() => {
    disposed = true;
    unwatch();
    leave();
    letGo();
  });

  const flag =
    (set: (on: boolean) => void) =>
    (v: Value<boolean | null | undefined> = true): void =>
      bind(v, (on) => {
        set(on !== false && on != null);
        update();
      });
  return own(e, {
    loop: flag((on) => {
      loop = on;
      if (on) ended = false;
    }),
    paused: flag((on) => {
      paused = on;
    }),
    autoplay: flag((on) => {
      autoplay = on;
    }),
    speed: (v: Value<number | null | undefined>) =>
      bind(v, (rate) => {
        speed = typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : 1;
        update();
      }),
    fallback: (view: Child) => {
      still.replaceChildren();
      insert(still, view);
      hasFallback = still.childNodes.length > 0;
      update();
    },
    label: (v: Value<string | null | undefined>) =>
      bind(v, (name) => {
        // An image, unless the chain made it something else (a sticker drawn as a button keeps its role).
        const role = e.getAttribute('role');
        if (name) {
          if (role === null) e.setAttribute('role', 'img');
          e.setAttribute('aria-label', name);
        } else {
          if (role === 'img') e.removeAttribute('role');
          e.removeAttribute('aria-label');
        }
      }),
    decorative: (v: Value<boolean | null | undefined> = true) =>
      bind(v, (on) => {
        if (on === false) e.removeAttribute('aria-hidden');
        else e.setAttribute('aria-hidden', 'true');
      }),
  });
}
