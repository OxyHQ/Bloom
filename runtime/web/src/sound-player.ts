// `SoundPlayer` (Sound.bloom) on the DOM: a short sound (a chime as a call connects) or a sound that loops (a ringtone), from a sound the
// app packs (`assets/`, `App(resources:)`: the build's `__bloomApp.resources`, by its name without the extension) or an address, played by
// an `<audio>` element the page never shows.
//
// The app's audio session (`audio-session.ts`, ADR 0017): a sound is not media, so the media's mute (`AudioSession.isMuted`) does not
// silence it. A ringtone holds the sound while it rings, and speech (a reply read aloud) while it plays, as a video playing with its sound
// does (a video yields, and comes back once it stops or is paused; another source that takes the sound ends them); an effect and a call's
// tone play beside whatever plays, a call's `AudioStream` included, and hold nothing. A browser that will not start a sound before the
// person touched the page (its autoplay policy) refuses it: the sound ends at once, said as it ends, and `soundFailed` says why.

import { appAddress } from './app-address';
import { claimAudio, releaseAudio } from './audio-session';

/** What a sound is for (Sound.bloom's `SoundUse`). */
export type SoundUse = 'effect' | 'callTone' | 'ringtone' | 'speech';

/** The uses that hold the app's sound while they sound: a video playing with its sound yields to them. */
const HOLDS: ReadonlySet<SoundUse> = new Set(['ringtone', 'speech']);

/** What the runtime keeps of one sound playing. */
export interface SoundHandle {
  readonly use: SoundUse;
  element: HTMLAudioElement | null;
  ended: boolean;
  /** It ended because its source would not play (an error, a refusal). */
  failed: boolean;
  readonly onEnded: () => void;
}

/** The address of `source`: an address or a path as it is, a bare name the sound the app packs under it. */
export function soundURL(source: string): string {
  if (!source) return '';
  if (/[/:]/.test(source)) return appAddress(source);
  const packed = (globalThis as { __bloomApp?: { resources?: Record<string, string> } }).__bloomApp
    ?.resources;
  const file = packed?.[source];
  return file === undefined ? appAddress(source) : appAddress(file);
}

function finish(handle: SoundHandle): void {
  if (handle.ended) return;
  handle.ended = true;
  const element = handle.element;
  handle.element = null;
  if (element) {
    element.onended = null;
    element.onerror = null;
    element.pause();
    element.removeAttribute('src');
    element.load();
  }
  if (HOLDS.has(handle.use)) releaseAudio(handle);
  handle.onEnded();
}

/** Ends it as a source that would not play. */
function fail(handle: SoundHandle): void {
  if (handle.ended) return;
  handle.failed = true;
  finish(handle);
}

/** Starts the element where it stands; a refusal ends the sound, failed. */
function start(handle: SoundHandle, element: HTMLAudioElement): void {
  // A ringtone or speech holds the app's sound while it sounds: a video playing with its sound yields; another taking it ends this one.
  if (HOLDS.has(handle.use)) claimAudio(handle, () => finish(handle));
  const started = element.play() as Promise<void> | undefined;
  // Refused (the autoplay policy before a gesture, a file the browser cannot play): it ends, said once.
  started?.catch(() => fail(handle));
}

/** Starts `source` from its beginning (`loops`: again and again until it is stopped); `onEnded` once it ends, however it ends. */
export function soundPlay(
  source: string,
  use: string,
  loops: boolean,
  onEnded: () => void,
): SoundHandle {
  const kind: SoundUse =
    use === 'ringtone' || use === 'callTone' || use === 'speech' ? use : 'effect';
  const handle: SoundHandle = { use: kind, element: null, ended: false, failed: false, onEnded };
  const Audio = (globalThis as { Audio?: new (src?: string) => HTMLAudioElement }).Audio;
  const url = soundURL(source);
  if (!Audio || !url) {
    queueMicrotask(() => fail(handle));
    return handle;
  }
  const element = new Audio(url);
  element.loop = loops;
  element.preload = 'auto';
  element.onended = () => finish(handle);
  element.onerror = () => fail(handle);
  handle.element = element;
  start(handle, element);
  return handle;
}

/** Holds it where it is: what it held of the app's sound is let go (a video waiting for it may sound again). */
export function soundPause(handle: SoundHandle): void {
  const element = handle.element;
  if (handle.ended || !element) return;
  element.pause();
  if (HOLDS.has(handle.use)) releaseAudio(handle);
}

/** Goes on from where it was held, holding the app's sound again as it started. */
export function soundResume(handle: SoundHandle): void {
  const element = handle.element;
  if (handle.ended || !element) return;
  start(handle, element);
}

/** Whether it ended because its source would not play. */
export function soundFailed(handle: SoundHandle): boolean {
  return handle.failed;
}

/** Stops it where it is and lets what it holds go; `onEnded` is told, once. Safe to call more than once. */
export function soundStop(handle: SoundHandle): void {
  finish(handle);
}
