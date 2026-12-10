// The system's media controls for a video on the DOM (`navigator.mediaSession`): what plays (its title, its artist, its artwork) on the
// lock screen, the notification shade, a headset's or a keyboard's media keys, and the actions they send (play, pause, seek back and
// forward, seek to a point, next). One video holds them at a time: the last that started playing with `.nowPlaying(…)`; it lets them go
// when its view goes.

/** What a video says is playing (`VideoNowPlaying(title:artist:artwork:)`, `.nowPlaying(…)`). */
export interface VideoNowPlaying {
  readonly title: string;
  readonly artist?: string | null;
  readonly artwork?: string | { readonly absoluteString: string } | null;
}

/** What the system's controls drive: the video holding them. */
export interface SessionHost {
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  currentTime(): number;
  duration(): number;
  rate(): number;
  /** The next video (`.onAutoplayNext`), when the app offers one (`.upNext`). */
  next(): (() => void) | null;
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

const ACTIONS = ['play', 'pause', 'seekbackward', 'seekforward', 'seekto', 'nexttrack'] as const;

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

/** `host` lets the system's controls go (its view went): nothing is said to be playing. */
export function releaseSession(host: SessionHost): void {
  const s = session();
  if (!s || holder !== host) return;
  holder = null;
  s.metadata = null;
  s.playbackState = 'none';
  for (const action of ACTIONS) set(action, null);
}
