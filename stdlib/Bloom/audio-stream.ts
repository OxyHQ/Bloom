// `AudioStream` (AudioStream.bloom) on the web: the DOM runtime's stream (`runtime/web/src/audio-stream.ts`), one `AudioContext` with a
// capture and a playback worklet.

export {
  audioStreamFlush,
  audioStreamMuteInput,
  audioStreamMuteOutput,
  audioStreamOpen,
  audioStreamPlay,
  audioStreamSetRoute,
  audioStreamStart,
  audioStreamStop,
} from '@oxy.so/bloom-language/dom';
