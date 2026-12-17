// `SoundPlayer` (Sound.bloom) on the DOM: a short sound (a chime as a call connects) or a sound that loops (a ringtone), from a sound the
// app packs (`assets/`, `App(resources:)`: the build's `__bloomApp.resources`, by its name without the extension) or an address, played by
// an `<audio>` element the page never shows.
//
// The app's audio session (`audio-session.ts`, ADR 0017): a sound is not media, so the media's mute (`AudioSession.isMuted`) does not
// silence it. A ringtone holds the sound while it rings, as a video playing with its sound does (a video yields, and comes back once it
// stops); an effect and a call's tone play beside whatever plays, a call's `AudioStream` included, and hold nothing. A browser that will
// not start a sound before the person touched the page (its autoplay policy) refuses it: the sound ends at once, said as it ends.

import { appAddress } from './app-address';
import { claimAudio, releaseAudio } from './audio-session';

/** What a sound is for (Sound.bloom's `SoundUse`). */
export type SoundUse = 'effect' | 'callTone' | 'ringtone';

/** What the runtime keeps of one sound playing. */
export interface SoundHandle {
  readonly use: SoundUse;
  element: HTMLAudioElement | null;
  ended: boolean;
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
  if (handle.use === 'ringtone') releaseAudio(handle);
  handle.onEnded();
}

/** Starts `source` from its beginning (`loops`: again and again until it is stopped); `onEnded` once it ends, however it ends. */
export function soundPlay(
  source: string,
  use: string,
  loops: boolean,
  onEnded: () => void,
): SoundHandle {
  const kind: SoundUse = use === 'ringtone' || use === 'callTone' ? use : 'effect';
  const handle: SoundHandle = { use: kind, element: null, ended: false, onEnded };
  const Audio = (globalThis as { Audio?: new (src?: string) => HTMLAudioElement }).Audio;
  const url = soundURL(source);
  if (!Audio || !url) {
    queueMicrotask(() => finish(handle));
    return handle;
  }
  const element = new Audio(url);
  element.loop = loops;
  element.preload = 'auto';
  element.onended = () => finish(handle);
  element.onerror = () => finish(handle);
  handle.element = element;
  // A ringtone holds the app's sound while it rings: a video playing with its sound yields; another taking it stops the ring.
  if (kind === 'ringtone') claimAudio(handle, () => finish(handle));
  const started = element.play() as Promise<void> | undefined;
  // Refused (the autoplay policy before a gesture, a file the browser cannot play): it ends, said once.
  started?.catch(() => finish(handle));
  return handle;
}

/** Stops it where it is and lets what it holds go; `onEnded` is told, once. Safe to call more than once. */
export function soundStop(handle: SoundHandle): void {
  finish(handle);
}
