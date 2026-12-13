// Adaptive HLS where the browser has none of its own (Chrome on a desktop, Firefox): a `.m3u8` playlist played through Media Source
// Extensions by hls.js 1.7.4, vendored byte for byte (`vendor/hls.light.min.js`, its licence beside it) and loaded only then, as a chunk of
// its own: a page that never plays such a playlist, or plays it where the browser plays HLS itself (Safari, Chrome on Android), never
// fetches it. The rendition levels it reads are the player's quality menu (`video-controls.ts`).

import type { HlsErrorData } from './vendor/hls.light.min.js';

type HlsClass = typeof import('./vendor/hls.light.min.js').default;

/**
 * Whether `url` is an HLS playlist (Android's `mediaItem` rule, Mention's `utils/hlsSource.ts`): a `.m3u8` path, Oxy's ladder
 * (`?variant=hls_master`, no extension), or one of those proxied (`?url=`).
 */
export function isHlsUrl(url: string): boolean {
  const playlist = (text: string): boolean => {
    let parsed: URL;
    try {
      parsed = new URL(text, 'http://bloom.invalid/');
    } catch {
      return false;
    }
    return (
      parsed.pathname.replace(/\/+$/, '').toLowerCase().endsWith('.m3u8') ||
      parsed.searchParams.get('variant') === 'hls_master'
    );
  };
  if (playlist(url)) return true;
  try {
    const inner = new URL(url, 'http://bloom.invalid/').searchParams.get('url');
    return inner !== null && playlist(inner);
  } catch {
    return false;
  }
}

/** Whether the browser plays HLS itself (Safari; Chrome on Android): the element is given the playlist as it is. */
export function playsHlsNatively(element: HTMLMediaElement): boolean {
  return (
    typeof element.canPlayType === 'function' &&
    element.canPlayType('application/vnd.apple.mpegurl') !== ''
  );
}

const importHls = (): Promise<HlsClass> =>
  import('./vendor/hls.light.min.js').then((module) => module.default);
let loader: () => Promise<HlsClass> = importHls;
let loading: Promise<HlsClass | null> | null = null;

/** hls.js, fetched once (null when it could not be). */
function hlsClass(): Promise<HlsClass | null> {
  loading ??= loader().catch(() => null);
  return loading;
}

/** Tests: what loads hls.js (`null` restores the vendored chunk). */
export function setHlsLoader(next: (() => Promise<HlsClass>) | null): void {
  loader = next ?? importHls;
  loading = null;
}

/** A rendition of the playlist: its picture's size and its bitrate. */
export interface VideoLevel {
  readonly width: number;
  readonly height: number;
  readonly bitrate: number;
}

/** What the player hears from a session: it failed for good (its manifest, its media), or its levels or the level playing changed. */
export interface HlsHooks {
  fail(): void;
  levels(): void;
}

/** A playlist played through hls.js on one element. */
export interface HlsSession {
  /** The renditions, as the playlist lists them (empty before it is read). */
  levels(): readonly VideoLevel[];
  /** The rendition playing now (-1 before one is). */
  current(): number;
  /** Whether hls.js picks the rendition by the bandwidth and the player's size (Auto). */
  auto(): boolean;
  /** Plays `index` from the next segment on; -1 is Auto. */
  choose(index: number): void;
  /** Settles once the element has its media source (an element with none refuses to play), or the session failed. */
  readonly attached: Promise<void>;
  destroy(): void;
}

/** hls.js's buffer ahead, in seconds: Android's ten (`VideoPool.BUFFER_AHEAD_MS`), not hls.js's thirty, so a warm reel costs little. */
export const HLS_BUFFER_AHEAD = 10;

/**
 * Plays the playlist `url` on `element` through hls.js from `start` seconds, once it is loaded. Where Media Source Extensions are missing,
 * hls.js cannot load, the manifest fails or the media fails twice (one recovery is tried), `hooks.fail` runs: the player falls back to
 * the original file when it has one (`Video(…).fallback`). `lightest` (a card's preview, `.hoverPreview`) loads and keeps the playlist's
 * lightest rendition (hls.js lists them by bitrate, the lowest first) instead of choosing by the bandwidth.
 */
export function attachHls(
  element: HTMLVideoElement,
  url: string,
  start: number,
  hooks: HlsHooks,
  lightest = false,
): HlsSession {
  let hls: InstanceType<HlsClass> | null = null;
  let gone = false;
  let failed = false;
  let recovered = false;
  let chosen = lightest ? 0 : -1;
  let attach: () => void = () => {};
  const attached = new Promise<void>((resolve) => {
    attach = resolve;
  });
  const fail = () => {
    attach();
    if (gone || failed) return;
    failed = true;
    hooks.fail();
  };
  void hlsClass().then((Hls) => {
    if (gone) return;
    if (!Hls || !Hls.isSupported()) {
      fail();
      return;
    }
    const session = new Hls({
      maxBufferLength: HLS_BUFFER_AHEAD,
      maxMaxBufferLength: HLS_BUFFER_AHEAD * 3,
      startPosition: start > 0 ? start : -1,
      capLevelToPlayerSize: true,
      // The lightest from the first segment on; any other starts where the bandwidth says.
      ...(lightest ? { startLevel: 0 } : {}),
    });
    hls = session;
    session.on(Hls.Events.MANIFEST_PARSED, () => {
      if (chosen >= 0) session.nextLevel = chosen;
      hooks.levels();
    });
    session.on(Hls.Events.LEVEL_SWITCHED, () => hooks.levels());
    session.on(Hls.Events.MEDIA_ATTACHED, () => attach());
    session.on(Hls.Events.ERROR, (_event, data: HlsErrorData) => {
      if (!data.fatal) return;
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
        recovered = true;
        session.recoverMediaError();
        return;
      }
      fail();
    });
    session.loadSource(url);
    session.attachMedia(element);
  });
  return {
    attached,
    levels: () =>
      (hls?.levels ?? []).map((l) => ({ width: l.width, height: l.height, bitrate: l.bitrate })),
    current: () => hls?.currentLevel ?? -1,
    auto: () => (hls ? hls.autoLevelEnabled : chosen < 0),
    choose(index) {
      chosen = index;
      if (hls) hls.nextLevel = index;
      hooks.levels();
    },
    destroy() {
      attach();
      gone = true;
      hls?.destroy();
      hls = null;
    },
  };
}
