// The system's media controls for a video on the DOM (`navigator.mediaSession`): what plays (its title, its artist, its artwork) on the
// lock screen, the notification shade, a headset's or a keyboard's media keys, and the actions they send (play, pause, seek back and
// forward, seek to a point, next). One video holds them at a time: the last that started playing with `.nowPlaying(…)`; it lets them go
// when its view goes.

/**
 * What a video says is playing (`VideoNowPlaying(title:artist:artwork:from:text:age:)`, `.nowPlaying(…)`). `from`, `text` and `age` are a
 * TV player's (the row it plays from, the caption's whole text and its age), kept until the web draws a TV's chrome.
 */
export interface VideoNowPlaying {
  readonly title: string;
  readonly artist?: string | null;
  readonly artwork?: string | { readonly absoluteString: string } | null;
  readonly from?: string | null;
  readonly text?: string | null;
  readonly age?: string | null;
}

/** What the system's controls drive: the video holding them. */
export interface SessionHost {
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  currentTime(): number;
  duration(): number;
  rate(): number;
  /** The next video (`.onNextVideo`, else `.onAutoplayNext` when the app offers one with `.upNext`). */
  next(): (() => void) | null;
  /** The previous video (`.onPreviousVideo`), when the app gives one. */
  previous(): (() => void) | null;
}

/** How far the system's back and forward buttons skip by default, in seconds (the player's own). */
const SKIP = 10;

type Session = MediaSession & { setPositionState?: (state?: MediaPositionState) => void };

const session = (): Session | null =>
  typeof navigator !== 'undefined' && 'mediaSession' in navigator
    ? (navigator.mediaSession as Session)
    : null;

let holder: SessionHost | null = null;
let lastPosition = 0;

const ACTIONS = [
  'play',
  'pause',
  'seekbackward',
  'seekforward',
  'seekto',
  'nexttrack',
  'previoustrack',
] as const;

function set(action: (typeof ACTIONS)[number], handler: MediaSessionActionHandler | null): void {
  try {
    session()?.setActionHandler(action, handler);
  } catch {
    // An action the browser does not know (an older one): left out.
  }
}

/** `host` holds the system's controls now, saying `now` is playing; the video that held them before lets them go. */
export function claimSession(host: SessionHost, now: VideoNowPlaying): void {
  const s = session();
  if (!s) return;
  holder = host;
  const art =
    now.artwork == null
      ? null
      : typeof now.artwork === 'string'
        ? now.artwork
        : now.artwork.absoluteString;
  const Metadata = (globalThis as { MediaMetadata?: typeof MediaMetadata }).MediaMetadata;
  if (Metadata)
    s.metadata = new Metadata({
      title: now.title,
      artist: now.artist ?? '',
      artwork: art ? [{ src: art }] : [],
    });
  set('play', () => host.play());
  set('pause', () => host.pause());
  set('seekbackward', (d) => host.seek(Math.max(0, host.currentTime() - (d.seekOffset ?? SKIP))));
  set('seekforward', (d) =>
    host.seek(Math.min(host.duration(), host.currentTime() + (d.seekOffset ?? SKIP))),
  );
  set('seekto', (d) => {
    if (typeof d.seekTime === 'number') host.seek(d.seekTime);
  });
  const next = host.next();
  set('nexttrack', next ? () => next() : null);
  const previous = host.previous();
  set('previoustrack', previous ? () => previous() : null);
  lastPosition = 0;
  syncSession(host, true);
}

/** Whether `host` holds the system's controls. */
export const holdsSession = (host: SessionHost): boolean => holder === host;

/** The playback state and, at most once a second (or when `force`d), the position the system shows. */
export function syncSession(host: SessionHost, force = false, playing?: boolean): void {
  const s = session();
  if (!s || holder !== host) return;
  if (playing !== undefined) s.playbackState = playing ? 'playing' : 'paused';
  const now = Date.now();
  if (!force && now - lastPosition < 1000) return;
  lastPosition = now;
  const duration = host.duration();
  if (!(duration > 0) || !s.setPositionState) return;
  try {
    s.setPositionState({
      duration,
      position: Math.min(Math.max(0, host.currentTime()), duration),
      playbackRate: host.rate() || 1,
    });
  } catch {}
}

/**
 * The previous and next track while `host` floats in picture in picture (Chromium draws them in the window), whether or not it holds the
 * session; withdrawn as it comes back unless it holds the session, whose own they are.
 */
export function floatingTransport(host: SessionHost, floating: boolean): void {
  if (!session()) return;
  const keep = floating || holder === host;
  const next = keep ? host.next() : null;
  const previous = keep ? host.previous() : null;
  set('nexttrack', next ? () => next() : null);
  set('previoustrack', previous ? () => previous() : null);
}

/** `host` lets the system's controls go (its view went): nothing is said to be playing. */
export function releaseSession(host: SessionHost): void {
  const s = session();
  if (!s || holder !== host) return;
  holder = null;
  s.metadata = null;
  s.playbackState = 'none';
  for (const action of ACTIONS) set(action, null);
}
