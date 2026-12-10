// `LiveAudioRoom` (LiveAudio.bloom) on the web: the DOM runtime's room (`runtime/web/src/live-audio.ts`), which loads livekit-client only
// when a room is joined. Its own file, not `live-audio.ts`, so a case-blind file system never reads it as `LiveAudio.ts`.

export {
  liveAudioLeave,
  liveAudioMicrophone,
  liveAudioOpen,
  liveAudioState,
} from '@oxy.so/bloom-language/dom';
