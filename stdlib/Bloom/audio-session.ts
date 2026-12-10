// `AudioSession.bloom`'s externs on the web: the DOM runtime's session (`audio-session.ts` beside `video.ts`), which every `Video` reads,
// imported from the video pool's entry so the app carries one copy.
import {
  audioLocked,
  audioMuted,
  onAudioChange,
  setAudioMuted,
  toggleAudioMuted,
} from '@oxy.so/bloom-language/video-view';

export const audioSessionMuted = (): boolean => audioMuted();
export const audioSessionLocked = (): boolean => audioLocked();
export const audioSessionSetMuted = (muted: boolean): void => setAudioMuted(muted);
export const audioSessionToggle = (): void => toggleAudioMuted();
export function observeAudioSession(onChange: () => void): void {
  onAudioChange(onChange);
}
