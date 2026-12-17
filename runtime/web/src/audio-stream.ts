// `AudioStream` on the DOM (AudioStream.bloom; `stdlib/Bloom/audio-stream.ts` hands its externs here): the microphone and the speaker as
// live PCM16 streams, for a voice call over the app's own WebSocket. One `AudioContext` holds both, because the browser's echo canceller
// removes only what the same page plays: `getUserMedia` with echo cancellation, noise suppression and gain control feeds the capture
// worklet, which resamples to the stream's rate and posts a frame every `frameMs`; the playback worklet plays the frames the program
// hands in from a jitter buffer, drops them at once on a barge-in (`audioStreamFlush`, which says how much of the item playing was heard),
// and reports what it plays for the level meter. The worklets are one file the build serves from the app's own origin
// (`audio-stream-worklet.js`, written as `bloom-audio-stream.js`), so a page whose policy allows only its own scripts loads them.
//
// The app's audio session (`audio-session.ts`, ADR 0017): a running stream holds the sound, so a video playing with its sound yields; a
// video the person then plays with its sound takes it, and the stream is `interrupted` (the microphone's frames held back, the speaker
// silent, nothing dropped) until that video lets it go. A context the system suspends (Safari's, for a phone call) is `interrupted` too,
// until it runs again. The media's mute (`AudioSession.isMuted`) is not the stream's: a call is heard whatever the feed's choice.
//
// A stream that ends says why, once, just before `stopped` (`onStopped`): `requested` (the program, its task's signal), `routeLost` (the
// microphone's track ended: unplugged, its permission revoked) or `failed` (a worklet failed, or the system closed the context). The
// call's sound is muted in the playback worklet (`gain` 0): it goes on playing what is queued, so a barge-in still says what was heard.
import { appAddress } from './app-address';
import { claimAudio, releaseAudio, whenAudioFree } from './audio-session';

/** The worklet's file in a build, under the app's base. */
export const AUDIO_STREAM_WORKLET = 'bloom-audio-stream.js';

/** Before the first sample of a burst, nothing more has come for this long: it plays anyway. */
const PREBUFFER_IDLE_MS = 100;
/** A barge-in waits this long for the worklet's answer before it takes the last progress report as one (a suspended context never answers). */
const FLUSH_ANSWER_MS = 250;

type State = 'idle' | 'starting' | 'running' | 'interrupted' | 'stopped';

/** Why a stream ended (AudioStream.bloom's `AudioStreamStopReason`). */
export type StopReason = 'requested' | 'routeLost' | 'interrupted' | 'failed';
/** What the runtime keeps of one stream. */
export interface AudioStreamHandle {
  readonly sampleRate: number;
  readonly frameSamples: number;
  readonly prebufferMs: number;
  state: State;
  inputMuted: boolean;
  outputMuted: boolean;
  /** Interrupted by another source of the app's sound (a video), as opposed to the system (`context.state`). */
  yielded: boolean;
  inputLevel: number;
  outputLevel: number;
  context: AudioContext | null;
  media: MediaStream | null;
  capture: AudioWorkletNode | null;
  playback: AudioWorkletNode | null;
  /** The last progress the playback worklet reported: the item it plays and how much of it was heard. */
  progress: { itemId: string; playedMs: number } | null;
  flushes: Array<(heard: { itemId: string; playedMs: number } | null) => void>;
  stopFreeWait: (() => void) | null;
  onFrame: (bytes: number[]) => void;
  onState: (state: string) => void;
  onLevels: (input: number, output: number) => void;
  onPlayback: (event: string, itemId: string) => void;
  onStopped: (reason: string) => void;
  /** The program's task left: a stop it asked for. */
  leave: () => void;
  /** The microphone's track ended (unplugged, revoked): a stop nobody asked for. */
  lost: () => void;
  /** A worklet failed: a stop nobody asked for. */
  failed: () => void;
  signal: AbortSignal | undefined;
}

/** 0 to 1 from an RMS (-1 to 1 samples): dBFS over a -60 floor, as `AudioRecorder`'s meter reads it. */
export function levelOfRms(rms: number): number {
  if (!(rms > 0)) return 0;
  return Math.min(1, Math.max(0, (20 * Math.log10(rms) + 60) / 60));
}

/** The level of PCM16 samples. */
export function levelOfPcm16(samples: Int16Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const sample of samples) {
    const s = sample / 0x8000;
    sum += s * s;
  }
  return levelOfRms(Math.sqrt(sum / samples.length));
}

/** PCM16 little-endian bytes (numbers 0 to 255, as a WebSocket's binary message reads) to floats (-1 to 1); an odd last byte is dropped. */
export function pcm16BytesToFloats(bytes: ArrayLike<number>): Float32Array {
  const count = Math.floor(bytes.length / 2);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const value = ((bytes[2 * i] ?? 0) & 0xff) | (((bytes[2 * i + 1] ?? 0) & 0xff) << 8);
    out[i] = (value >= 0x8000 ? value - 0x10000 : value) / 0x8000;
  }
  return out;
}

/** PCM16 samples as little-endian bytes (numbers 0 to 255, as `WebSocket.sendBytes` takes them). */
export function pcm16ToBytes(samples: Int16Array): number[] {
  const bytes = new Array<number>(samples.length * 2);
  for (const [i, value] of samples.entries()) {
    bytes[2 * i] = value & 0xff;
    bytes[2 * i + 1] = (value >> 8) & 0xff;
  }
  return bytes;
}

const tell = (handle: AudioStreamHandle, state: State): void => {
  if (handle.state === state || handle.state === 'stopped') return;
  handle.state = state;
  handle.onState(state);
};

/** Running or interrupted, as the app's sound and the context say. */
function settle(handle: AudioStreamHandle): void {
  if (handle.state !== 'running' && handle.state !== 'interrupted') return;
  const suspended = handle.context !== null && handle.context.state !== 'running';
  const interrupted = handle.yielded || suspended;
  handle.playback?.port.postMessage({ type: 'hold', on: interrupted });
  tell(handle, interrupted ? 'interrupted' : 'running');
}

/** Another source took the app's sound: interrupted until it lets it go. */
function yieldSound(handle: AudioStreamHandle): void {
  if (handle.state === 'stopped') return;
  handle.yielded = true;
  handle.stopFreeWait?.();
  handle.stopFreeWait = whenAudioFree(() => {
    if (handle.state === 'stopped') return;
    handle.stopFreeWait?.();
    handle.stopFreeWait = null;
    handle.yielded = false;
    claimAudio(handle, () => yieldSound(handle));
    settle(handle);
  });
  settle(handle);
}

/**
 * Opens a stream: nothing is asked of the device until `audioStreamStart`. `signal` stops it when the task that made it leaves. A page
 * cannot choose where the sound comes out (the browser does): `route` and `onRoute` are Android's and iOS's, and nothing is said here.
 */
export function audioStreamOpen(
  sampleRate: number,
  frameMs: number,
  prebufferMs: number,
  _route: string,
  signal: AbortSignal | undefined,
  onFrame: (bytes: number[]) => void,
  onState: (state: string) => void,
  onLevels: (input: number, output: number) => void,
  onPlayback: (event: string, itemId: string) => void,
  _onRoute: (output: string) => void,
  onStopped: (reason: string) => void = () => {},
): AudioStreamHandle {
  const handle: AudioStreamHandle = {
    sampleRate,
    frameSamples: Math.max(1, Math.round((sampleRate * frameMs) / 1000)),
    prebufferMs,
    state: 'idle',
    inputMuted: false,
    outputMuted: false,
    yielded: false,
    inputLevel: 0,
    outputLevel: 0,
    context: null,
    media: null,
    capture: null,
    playback: null,
    progress: null,
    flushes: [],
    stopFreeWait: null,
    onFrame,
    onState,
    onLevels,
    onPlayback,
    onStopped,
    leave: () => audioStreamStop(handle),
    lost: () => end(handle, 'routeLost'),
    failed: () => end(handle, 'failed'),
    signal,
  };
  if (signal?.aborted) queueMicrotask(handle.leave);
  else signal?.addEventListener('abort', handle.leave, { once: true });
  return handle;
}

/** Opens the microphone and the speaker; throws when the page has neither (no `getUserMedia`, no worklets), the microphone is refused, or
 * the stream is stopped before it started. */
export async function audioStreamStart(handle: AudioStreamHandle): Promise<void> {
  if (handle.state !== 'idle') throw new Error('Bloom: an audio stream starts once');
  const g = globalThis as {
    navigator?: Navigator;
    AudioContext?: typeof AudioContext;
    AudioWorkletNode?: typeof AudioWorkletNode;
  };
  const devices = g.navigator?.mediaDevices;
  if (!devices?.getUserMedia || !g.AudioContext || !g.AudioWorkletNode) {
    audioStreamStop(handle);
    throw new Error('Bloom: this browser has no live audio (getUserMedia and AudioWorklet)');
  }
  tell(handle, 'starting');
  // Each wait may end with the stream stopped (the program, its task's signal): what it opened is closed again.
  const stillWanted = () => {
    if (handle.state !== 'stopped') return;
    teardown(handle);
    throw new Error('Bloom: the audio stream was stopped while it started');
  };
  try {
    handle.media = await devices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    stillWanted();
    const context = new g.AudioContext({ latencyHint: 'interactive' });
    handle.context = context;
    await context.audioWorklet.addModule(appAddress(AUDIO_STREAM_WORKLET));
    stillWanted();
    await context.resume().catch(() => undefined);
    stillWanted();
    wire(handle, context, g.AudioWorkletNode);
    // A context the system closes (its device gone, the page's audio torn down) ends the stream; one it suspends interrupts it.
    context.onstatechange = () => {
      if (context.state === 'closed') end(handle, 'failed');
      else settle(handle);
    };
  } catch (error) {
    audioStreamStop(handle);
    throw error;
  }
  claimAudio(handle, () => yieldSound(handle));
  tell(handle, 'running');
  settle(handle);
}

function wire(
  handle: AudioStreamHandle,
  context: AudioContext,
  Node: typeof AudioWorkletNode,
): void {
  const media = handle.media as MediaStream;
  const capture = new Node(context, 'bloom-audio-capture', {
    numberOfInputs: 1,
    numberOfOutputs: 0,
    channelCount: 1,
    processorOptions: { streamSampleRate: handle.sampleRate, frameSamples: handle.frameSamples },
  });
  capture.onprocessorerror = handle.failed;
  capture.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
    if (handle.state === 'stopped') return;
    const samples = new Int16Array(event.data);
    const live = handle.state === 'running' && !handle.inputMuted;
    handle.inputLevel = live ? levelOfPcm16(samples) : 0;
    if (live) handle.onFrame(pcm16ToBytes(samples));
    handle.onLevels(handle.inputLevel, handle.outputLevel);
  };
  context.createMediaStreamSource(media).connect(capture);
  handle.capture = capture;

  const playback = new Node(context, 'bloom-audio-playback', {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [context.destination.channelCount || 2],
    processorOptions: {
      streamSampleRate: handle.sampleRate,
      prebufferMs: handle.prebufferMs,
      prebufferIdleMs: PREBUFFER_IDLE_MS,
    },
  });
  playback.onprocessorerror = handle.failed;
  playback.port.onmessage = (event: MessageEvent) => heard(handle, event.data);
  if (handle.outputMuted) playback.port.postMessage({ type: 'gain', gain: 0 });
  playback.connect(context.destination);
  handle.playback = playback;

  for (const track of media.getAudioTracks()) {
    // The microphone went away (unplugged, revoked): the stream is over, and says so.
    track.addEventListener('ended', handle.lost);
  }
}

type PlaybackMessage =
  | { type: 'started'; itemId: string }
  | { type: 'progress'; itemId: string | null; playedMs: number; rms: number }
  | { type: 'idle' }
  | { type: 'flushed'; itemId: string | null; playedMs: number | null };

function heard(handle: AudioStreamHandle, message: PlaybackMessage): void {
  if (handle.state === 'stopped') return;
  switch (message.type) {
    case 'started':
      handle.onPlayback('started', message.itemId);
      return;
    case 'progress':
      handle.progress =
        message.itemId === null ? null : { itemId: message.itemId, playedMs: message.playedMs };
      handle.outputLevel = levelOfRms(message.rms);
      return;
    case 'idle':
      handle.outputLevel = 0;
      handle.onPlayback('idle', '');
      return;
    case 'flushed': {
      handle.outputLevel = 0;
      handle.progress = null;
      const answer =
        message.itemId === null || message.playedMs === null
          ? null
          : { itemId: message.itemId, playedMs: message.playedMs };
      for (const resolve of handle.flushes.splice(0)) resolve(answer);
    }
  }
}

/** Queues a frame of the stream's audio (PCM16 little-endian bytes) behind what is queued, as part of `itemId`. */
export function audioStreamPlay(
  handle: AudioStreamHandle,
  itemId: string,
  bytes: readonly number[],
): void {
  if (handle.playback === null || handle.state === 'stopped') return;
  const samples = pcm16BytesToFloats(bytes);
  if (samples.length === 0) return;
  handle.playback.port.postMessage({ type: 'chunk', itemId, samples }, [samples.buffer]);
}

/**
 * Barge-in: everything queued is dropped and the speaker is silent at once. Gives the item that was playing and how many milliseconds of it
 * were heard (`[itemId, ms]`), or nothing when nothing was playing.
 */
export function audioStreamFlush(handle: AudioStreamHandle): Promise<string[]> {
  const playback = handle.playback;
  if (playback === null || handle.state === 'stopped') return Promise.resolve([]);
  const fallback = handle.progress;
  return new Promise<{ itemId: string; playedMs: number } | null>((resolve) => {
    const finish = (value: { itemId: string; playedMs: number } | null) => {
      clearTimeout(timer);
      const at = handle.flushes.indexOf(finish);
      if (at >= 0) handle.flushes.splice(at, 1);
      resolve(value);
    };
    const timer = setTimeout(() => finish(fallback), FLUSH_ANSWER_MS);
    handle.flushes.push(finish);
    playback.port.postMessage({ type: 'flush' });
  }).then((heardOf) =>
    heardOf === null ? [] : [heardOf.itemId, String(Math.round(heardOf.playedMs))],
  );
}

/** Where the sound comes out without a headset: the browser's own choice on a page, so nothing changes. */
export function audioStreamSetRoute(_handle: AudioStreamHandle, _route: string): void {}

/** The microphone's frames held back (`true`) or sent again: the device stays open, so unmuting is instant. */
export function audioStreamMuteInput(handle: AudioStreamHandle, muted: boolean): void {
  handle.inputMuted = muted;
}

/** The call's sound silenced (`true`) or given back: the playback worklet goes on through its queue at gain 0, so its level reads 0. */
export function audioStreamMuteOutput(handle: AudioStreamHandle, muted: boolean): void {
  handle.outputMuted = muted;
  handle.playback?.port.postMessage({ type: 'gain', gain: muted ? 0 : 1 });
}

function teardown(handle: AudioStreamHandle): void {
  handle.signal?.removeEventListener('abort', handle.leave);
  handle.stopFreeWait?.();
  handle.stopFreeWait = null;
  releaseAudio(handle);
  for (const resolve of handle.flushes.splice(0)) resolve(null);
  for (const node of [handle.capture, handle.playback]) {
    if (!node) continue;
    node.onprocessorerror = null;
    node.port.onmessage = null;
    node.port.close();
    node.disconnect();
  }
  handle.capture = handle.playback = null;
  for (const track of handle.media?.getTracks() ?? []) {
    track.removeEventListener('ended', handle.lost);
    track.stop();
  }
  handle.media = null;
  if (handle.context) {
    handle.context.onstatechange = null;
    void handle.context.close().catch(() => undefined);
  }
  handle.context = null;
  handle.inputLevel = handle.outputLevel = 0;
}

/** Closes the microphone and the speaker: `stopped`, told once and last, after why (`requested`). Safe to call more than once. */
export function audioStreamStop(handle: AudioStreamHandle): void {
  end(handle, 'requested');
}

/** Ends the stream for `reason`: everything given back, then why, then `stopped`, each told once. */
function end(handle: AudioStreamHandle, reason: StopReason): void {
  if (handle.state === 'stopped') return;
  const was = handle.state;
  handle.state = 'stopped';
  teardown(handle);
  if (was !== 'idle') handle.onLevels(0, 0);
  handle.onStopped(reason);
  handle.onState('stopped');
}
