// `AudioStream` on the DOM (`audio-stream.ts`, AudioStream.bloom's externs) and its worklets (`audio-stream-worklet.js`). The worklets
// run here as they are: the file is evaluated in a scope that has what an AudioWorkletGlobalScope gives (`AudioWorkletProcessor`,
// `registerProcessor`, `sampleRate`, `currentTime`), and the test renders its quanta by hand. The page's side runs against fakes of
// `getUserMedia`, `AudioContext` and `AudioWorkletNode` whose nodes are those processors, so a tone sent into the microphone goes through
// the capture worklet, the program's frames, `audioStreamPlay` and the playback worklet, and comes out of the speaker (the loopback).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { claimAudio, releaseAudio, resetAudioSession } from '../audio-session';
import {
  AUDIO_STREAM_WORKLET,
  type AudioStreamHandle,
  audioStreamFlush,
  audioStreamMuteInput,
  audioStreamMuteOutput,
  audioStreamOpen,
  audioStreamPlay,
  audioStreamStart,
  audioStreamStop,
  levelOfPcm16,
  levelOfRms,
  pcm16BytesToFloats,
  pcm16ToBytes,
} from '../audio-stream';

const SOURCE = readFileSync(join(__dirname, '..', 'audio-stream-worklet.js'), 'utf8');
const g = globalThis as Record<string, unknown>;

// ---- the worklets' scope ------------------------------------------------------------------------

interface Port {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage(data: unknown, transfer?: unknown[]): void;
  close(): void;
  other: Port | null;
  closed: boolean;
}

/** Two ends of a message channel; a message is delivered at once (the order a real port keeps, without its wait). */
function channel(): [Port, Port] {
  const make = (): Port => ({
    onmessage: null,
    other: null,
    closed: false,
    postMessage(data) {
      if (this.closed || this.other?.closed) return;
      this.other?.onmessage?.({ data });
    },
    close() {
      this.closed = true;
    },
  });
  const a = make();
  const b = make();
  a.other = b;
  b.other = a;
  return [a, b];
}

type Processor = {
  port: Port;
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
};
type ProcessorClass = new (options: { processorOptions: Record<string, number> }) => Processor;

/** The worklets' file evaluated in a scope at `rate`; `clock` is `currentTime`. */
function loadWorklets(rate: number, clock: { now: number }): Map<string, ProcessorClass> {
  const registry = new Map<string, ProcessorClass>();
  let nextPort: Port | null = null;
  class AudioWorkletProcessor {
    port: Port;
    constructor() {
      this.port = nextPort ?? channel()[0];
    }
  }
  const scope = {
    AudioWorkletProcessor,
    registerProcessor: (name: string, made: ProcessorClass) => registry.set(name, made),
    sampleRate: rate,
  };
  Object.defineProperty(g, 'currentTime', { configurable: true, get: () => clock.now });
  new Function(...Object.keys(scope), SOURCE)(...Object.values(scope));
  return Object.assign(registry, {
    withPort: (port: Port) => {
      nextPort = port;
    },
  });
}

const QUANTUM = 128;

/** The last of `list` (the runtime's lib has no `Array.prototype.at`). */
const last = <T>(list: readonly T[]): T | undefined => list[list.length - 1];

function sine(rate: number, hz: number, count: number, from = 0, amplitude = 0.5): Float32Array {
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++)
    out[i] = Math.sin((2 * Math.PI * hz * (from + i)) / rate) * amplitude;
  return out;
}

function rms(samples: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!;
  return Math.sqrt(sum / Math.max(1, samples.length));
}

describe('the PCM helpers', () => {
  it('reads and writes PCM16 little-endian bytes', () => {
    const samples = Int16Array.from([0, 1, -1, 32767, -32768]);
    const bytes = pcm16ToBytes(samples);
    expect(bytes.slice(0, 6)).toEqual([0, 0, 1, 0, 255, 255]);
    expect(Array.from(pcm16BytesToFloats(bytes)).map((s) => Math.round(s * 32768))).toEqual([
      0, 1, -1, 32767, -32768,
    ]);
    expect(pcm16BytesToFloats([1, 0, 7]).length).toBe(1);
  });

  it('measures on the recorder scale: dBFS over a -60 floor', () => {
    expect(levelOfRms(0)).toBe(0);
    expect(levelOfRms(1)).toBe(1);
    expect(levelOfRms(0.0316228)).toBeCloseTo(0.5, 3);
    expect(levelOfPcm16(new Int16Array(64))).toBe(0);
  });
});

describe('the capture worklet', () => {
  const capture = (rate: number, frameSamples: number) => {
    const clock = { now: 0 };
    const registry = loadWorklets(rate, clock) as Map<string, ProcessorClass> & {
      withPort(port: Port): void;
    };
    const [main, worklet] = channel();
    registry.withPort(worklet);
    const Capture = registry.get('bloom-audio-capture')!;
    const node = new Capture({ processorOptions: { streamSampleRate: 24000, frameSamples } });
    const frames: Int16Array[] = [];
    main.onmessage = ({ data }) => frames.push(new Int16Array(data as ArrayBuffer));
    const feed = (samples: Float32Array) => {
      for (let at = 0; at < samples.length; at += QUANTUM)
        node.process([[samples.subarray(at, at + QUANTUM)]], []);
    };
    return { frames, feed };
  };

  it('resamples a 48 kHz microphone to 24 kHz frames of 40 ms', () => {
    const { frames, feed } = capture(48000, 960);
    feed(sine(48000, 440, 48000));
    expect(frames).toHaveLength(25);
    expect(frames.every((f) => f.length === 960)).toBe(true);
    const got = Float32Array.from(
      frames.flatMap((f) => Array.from(f)),
      (s) => s / 32768,
    );
    const want = sine(24000, 440, 24000);
    let worst = 0;
    for (let i = 0; i < want.length; i++) worst = Math.max(worst, Math.abs(got[i]! - want[i]!));
    expect(worst).toBeLessThan(0.01);
  });

  it('resamples across quanta at a rate that does not divide (44.1 kHz)', () => {
    const { frames, feed } = capture(44100, 960);
    feed(sine(44100, 300, 44100 + 4 * QUANTUM));
    expect(frames).toHaveLength(25);
    const got = Float32Array.from(
      frames.flatMap((f) => Array.from(f)),
      (s) => s / 32768,
    );
    const want = sine(24000, 300, 24000);
    let worst = 0;
    for (let i = 0; i < want.length; i++) worst = Math.max(worst, Math.abs(got[i]! - want[i]!));
    expect(worst).toBeLessThan(0.01);
  });

  it('copies a microphone at the stream rate as it is, clipping what is past full scale', () => {
    const { frames, feed } = capture(24000, 256);
    const input = new Float32Array(256).fill(0.25);
    input[0] = 2;
    input[1] = -2;
    feed(input);
    expect(frames).toHaveLength(1);
    expect(frames[0]![0]).toBe(32767);
    expect(frames[0]![1]).toBe(-32768);
    expect(frames[0]![2]).toBe(Math.trunc(0.25 * 0x7fff));
  });
});

describe('the playback worklet', () => {
  const playback = (rate = 24000) => {
    const clock = { now: 0 };
    const registry = loadWorklets(rate, clock) as Map<string, ProcessorClass> & {
      withPort(port: Port): void;
    };
    const [main, worklet] = channel();
    registry.withPort(worklet);
    const Playback = registry.get('bloom-audio-playback')!;
    const node = new Playback({
      processorOptions: { streamSampleRate: 24000, prebufferMs: 80, prebufferIdleMs: 100 },
    });
    const told: Array<Record<string, unknown>> = [];
    main.onmessage = ({ data }) => told.push(data as Record<string, unknown>);
    const render = () => {
      const out = [new Float32Array(QUANTUM), new Float32Array(QUANTUM)];
      node.process([], [out]);
      clock.now += QUANTUM / rate;
      return out;
    };
    const send = (itemId: string, samples: Float32Array) =>
      main.postMessage({ type: 'chunk', itemId, samples });
    return { told, render, send, main, clock };
  };
  const of = (told: Array<Record<string, unknown>>, type: string) =>
    told.filter((m) => m.type === type);

  it('waits for the prebuffer, then plays the item and says it started', () => {
    const { told, render, send } = playback();
    send('a', new Float32Array(960).fill(0.5));
    expect(render()[0]!.every((s) => s === 0)).toBe(true);
    send('a', new Float32Array(960).fill(0.5));
    const out = render();
    expect(out[0]!.every((s) => s === 0.5)).toBe(true);
    // Every channel the device has plays the same voice.
    expect(Array.from(out[1]!)).toEqual(Array.from(out[0]!));
    expect(of(told, 'started')).toEqual([{ type: 'started', itemId: 'a' }]);
  });

  it('plays a short burst once nothing more has come for 100 ms', () => {
    const { told, render, send } = playback();
    send('a', new Float32Array(240).fill(0.25));
    let quanta = 0;
    while (of(told, 'started').length === 0 && quanta < 100) {
      render();
      quanta++;
    }
    // 100 ms at 24 kHz is 18.75 quanta of 128: the 20th quantum, at 101 ms, plays it.
    expect(quanta).toBe(20);
  });

  it('says idle once when the queue runs dry, reports its progress, and the next item starts after the first', () => {
    const { told, render, send } = playback();
    send('a', new Float32Array(1920).fill(0.5));
    send('b', new Float32Array(240).fill(0.25));
    for (let i = 0; i < 30; i++) render();
    expect(of(told, 'started').map((m) => m.itemId)).toEqual(['a', 'b']);
    expect(of(told, 'idle')).toHaveLength(1);
    const progress = of(told, 'progress');
    expect(progress.length).toBeGreaterThan(0);
    expect(last(progress)).toMatchObject({ itemId: 'b', playedMs: 10 });
    expect(progress.some((m) => (m.rms as number) > 0.2)).toBe(true);
  });

  it('a flush drops everything at once and says how much of the item was heard', () => {
    const { told, render, send, main } = playback();
    send('a', new Float32Array(4800).fill(0.5));
    for (let i = 0; i < 15; i++) render();
    main.postMessage({ type: 'flush' });
    expect(of(told, 'flushed')).toEqual([{ type: 'flushed', itemId: 'a', playedMs: 80 }]);
    expect(render()[0]!.every((s) => s === 0)).toBe(true);
    main.postMessage({ type: 'flush' });
    expect(of(told, 'flushed')[1]).toEqual({ type: 'flushed', itemId: null, playedMs: null });
  });

  it('holds without losing anything, and ducks at its gain', () => {
    const { told, render, send, main } = playback();
    send('a', new Float32Array(2400).fill(0.5));
    render();
    main.postMessage({ type: 'hold', on: true });
    for (let i = 0; i < 5; i++) expect(render()[0]!.every((s) => s === 0)).toBe(true);
    main.postMessage({ type: 'hold', on: false });
    main.postMessage({ type: 'gain', gain: 0.5 });
    expect(render()[0]![0]).toBe(0.25);
    main.postMessage({ type: 'flush' });
    // Two quanta played: the held ones consumed nothing.
    expect(of(told, 'flushed')[0]).toMatchObject({ itemId: 'a', playedMs: 256 / 24 });
  });

  it('plays 24 kHz on a 48 kHz device at its pitch', () => {
    const { render, send } = playback(48000);
    send('a', sine(24000, 440, 24000));
    const out: number[] = [];
    for (let i = 0; i < 300; i++) out.push(...render()[0]!);
    const want = sine(48000, 440, out.length);
    let worst = 0;
    for (let i = 0; i < out.length; i++) worst = Math.max(worst, Math.abs(out[i]! - want[i]!));
    expect(worst).toBeLessThan(0.01);
  });
});

// ---- the page's side ----------------------------------------------------------------------------

/** The browser as `audio-stream.ts` sees it: the microphone, a context at `rate`, and nodes that are the real processors. */
class Browser {
  rate = 48000;
  clock = { now: 0 };
  registry!: Map<string, ProcessorClass> & { withPort(port: Port): void };
  contexts: FakeContext[] = [];
  nodes: FakeNode[] = [];
  tracks: Array<{ stopped: boolean; listeners: Map<string, () => void> }> = [];
  refuse: string | null = null;
  modules: string[] = [];
  gate: Promise<void> | null = null;
  asked: unknown[] = [];

  install(): void {
    const browser = this;
    this.registry = loadWorklets(this.rate, this.clock) as Browser['registry'];
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        mediaDevices: {
          getUserMedia: async (constraints: unknown) => {
            browser.asked.push(constraints);
            if (browser.gate) await browser.gate;
            if (browser.refuse) {
              const error = new Error('no');
              error.name = browser.refuse;
              throw error;
            }
            const track = {
              stopped: false,
              listeners: new Map<string, () => void>(),
              stop() {
                this.stopped = true;
              },
              addEventListener(type: string, listener: () => void) {
                this.listeners.set(type, listener);
              },
              removeEventListener(type: string) {
                this.listeners.delete(type);
              },
            };
            browser.tracks.push(track);
            return { getTracks: () => [track], getAudioTracks: () => [track] };
          },
        },
      },
    });
    g.AudioContext = class extends FakeContext {
      constructor() {
        super(browser);
      }
    };
    g.AudioWorkletNode = class extends FakeNode {
      constructor(context: FakeContext, name: string, options: Record<string, unknown>) {
        super(browser, context, name, options);
      }
    };
  }

  node(name: string): FakeNode {
    return this.nodes.find((n) => n.name === name)!;
  }

  /** One render quantum: the microphone's samples into the capture, the speaker's out of the playback. */
  render(input: Float32Array): Float32Array {
    this.node('bloom-audio-capture')?.processor.process([[input]], []);
    const out = new Float32Array(QUANTUM);
    this.node('bloom-audio-playback')?.processor.process([], [[out]]);
    this.clock.now += QUANTUM / this.rate;
    return out;
  }
}

class FakeContext {
  state = 'running';
  sampleRate: number;
  closed = false;
  onstatechange: (() => void) | null = null;
  destination = { channelCount: 1 };
  audioWorklet: { addModule: (url: string) => Promise<void> };
  constructor(readonly browser: Browser) {
    browser.contexts.push(this);
    this.sampleRate = browser.rate;
    this.audioWorklet = {
      addModule: async (url: string) => {
        browser.modules.push(url);
      },
    };
  }
  async resume() {}
  async close() {
    this.closed = true;
    this.state = 'closed';
  }
  createMediaStreamSource() {
    return { connect: () => undefined };
  }
  /** The system suspends it (Safari for a phone call), or lets it run again. */
  set(state: string) {
    this.state = state;
    this.onstatechange?.();
  }
}

class FakeNode {
  port: Port;
  processor: Processor;
  disconnected = false;
  constructor(
    browser: Browser,
    readonly context: FakeContext,
    readonly name: string,
    readonly options: Record<string, unknown>,
  ) {
    const [main, worklet] = channel();
    this.port = main;
    browser.registry.withPort(worklet);
    const Made = browser.registry.get(name);
    if (!Made) throw new Error(`no processor ${name}`);
    this.processor = new Made(options as { processorOptions: Record<string, number> });
    browser.nodes.push(this);
  }
  connect() {}
  disconnect() {
    this.disconnected = true;
  }
}

describe('AudioStream on the DOM', () => {
  let browser: Browser;
  let frames: number[][];
  let states: string[];
  let levels: Array<[number, number]>;
  let playback: Array<[string, string]>;
  let stops: string[];

  const open = (signal?: AbortSignal): AudioStreamHandle =>
    audioStreamOpen(
      24000,
      40,
      80,
      'speaker',
      signal,
      (bytes) => frames.push(bytes),
      (state) => states.push(state),
      (input, output) => levels.push([input, output]),
      (event, item) => playback.push([event, item]),
      () => undefined,
      (reason) => stops.push(reason),
    );

  beforeEach(() => {
    browser = new Browser();
    browser.install();
    frames = [];
    states = [];
    levels = [];
    playback = [];
    stops = [];
    resetAudioSession({ muted: true });
    delete (g as { __bloomApp?: unknown }).__bloomApp;
  });
  afterEach(() => {
    delete g.AudioContext;
    delete g.AudioWorkletNode;
    delete g.currentTime;
  });

  it('opens the microphone with the voice path and loads the worklets from the app base', async () => {
    (g as { __bloomApp?: unknown }).__bloomApp = { base: '/app/' };
    const handle = open();
    expect(states).toEqual([]);
    await audioStreamStart(handle);
    expect(browser.asked).toEqual([
      {
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      },
    ]);
    expect(browser.modules).toEqual([`/app/${AUDIO_STREAM_WORKLET}`]);
    expect(states).toEqual(['starting', 'running']);
    expect(browser.node('bloom-audio-capture').options).toMatchObject({
      processorOptions: { streamSampleRate: 24000, frameSamples: 960 },
    });
    audioStreamStop(handle);
  });

  it('loops a tone back: the microphone through the frames and the speaker plays what it heard', async () => {
    const handle = open();
    await audioStreamStart(handle);
    const tone = sine(48000, 500, 48000 * 2);
    const heard: number[] = [];
    let sent = 0;
    for (let at = 0; at < tone.length; at += QUANTUM) {
      // What the program does with each frame: back into the speaker (a server that echoes).
      while (sent < frames.length) audioStreamPlay(handle, 'echo', frames[sent++]!);
      heard.push(...browser.render(tone.subarray(at, at + QUANTUM)));
    }
    expect(frames.length).toBe(50);
    expect(frames[0]).toHaveLength(1920);
    expect(playback[0]).toEqual(['started', 'echo']);
    // The speaker plays the tone late by the first frame and the prebuffer: found where each first rises, then compared sample by sample.
    const rises = (samples: ArrayLike<number>) =>
      Array.from(samples).findIndex((s) => Math.abs(s) > 0.01);
    const lag = rises(heard) - rises(tone);
    expect(lag).toBeGreaterThan(0);
    const window = heard.slice(lag + 4800, lag + 48000);
    let worst = 0;
    for (let i = 0; i < window.length; i++)
      worst = Math.max(worst, Math.abs(window[i]! - tone[4800 + i]!));
    expect(worst).toBeLessThan(0.02);
    // The levels: the microphone's tone and the speaker's.
    const [input, output] = last(levels)!;
    expect(input).toBeCloseTo(levelOfRms(rms(tone)), 1);
    expect(output).toBeGreaterThan(0.5);
    audioStreamStop(handle);
  });

  it('a barge-in silences the speaker at once and says how much of the item was heard', async () => {
    const handle = open();
    await audioStreamStart(handle);
    audioStreamPlay(handle, 'answer', pcm16ToBytes(new Int16Array(24000).fill(8000)));
    for (let i = 0; i < 75; i++) browser.render(new Float32Array(QUANTUM));
    // 75 quanta of 128 at 48 kHz: 200 ms.
    expect(await audioStreamFlush(handle)).toEqual(['answer', '200']);
    expect(browser.render(new Float32Array(QUANTUM)).every((s) => s === 0)).toBe(true);
    expect(await audioStreamFlush(handle)).toEqual([]);
    audioStreamStop(handle);
  });

  it('a barge-in on a context that never answers takes the last progress', async () => {
    jest.useFakeTimers();
    try {
      const handle = open();
      await audioStreamStart(handle);
      audioStreamPlay(handle, 'answer', pcm16ToBytes(new Int16Array(24000).fill(8000)));
      for (let i = 0; i < 40; i++) browser.render(new Float32Array(QUANTUM));
      browser.node('bloom-audio-playback').port.close();
      const answer = audioStreamFlush(handle);
      jest.advanceTimersByTime(250);
      // 40 quanta played (107 ms); the last progress was at the 38th (101 ms), and the worklet said nothing since.
      expect(await answer).toEqual(['answer', '101']);
      audioStreamStop(handle);
    } finally {
      jest.useRealTimers();
    }
  });

  it('holds the microphone frames back while muted, the device kept open', async () => {
    const handle = open();
    await audioStreamStart(handle);
    audioStreamMuteInput(handle, true);
    for (let i = 0; i < 20; i++) browser.render(sine(48000, 500, QUANTUM, i * QUANTUM));
    expect(frames).toHaveLength(0);
    expect(last(levels)![0]).toBe(0);
    audioStreamMuteInput(handle, false);
    for (let i = 0; i < 20; i++) browser.render(sine(48000, 500, QUANTUM, i * QUANTUM));
    expect(frames.length).toBeGreaterThan(0);
    expect(browser.tracks[0]!.stopped).toBe(false);
    audioStreamStop(handle);
  });

  it('holds the sound: a video yields, and a video the person plays interrupts it until it lets the sound go', async () => {
    const video = { name: 'video' };
    const paused = jest.fn();
    claimAudio(video, paused);
    const handle = open();
    await audioStreamStart(handle);
    expect(paused).toHaveBeenCalledTimes(1);
    audioStreamPlay(handle, 'a', pcm16ToBytes(new Int16Array(24000).fill(8000)));
    for (let i = 0; i < 20; i++) browser.render(sine(48000, 500, QUANTUM));
    const sentBefore = frames.length;
    const other = { name: 'another video' };
    claimAudio(other, () => undefined);
    expect(last(states)).toBe('interrupted');
    for (let i = 0; i < 40; i++) {
      expect(browser.render(sine(48000, 500, QUANTUM)).every((s) => s === 0)).toBe(true);
    }
    expect(frames.length).toBe(sentBefore);
    releaseAudio(other);
    expect(last(states)).toBe('running');
    // Nothing queued was lost: it plays on.
    expect(browser.render(new Float32Array(QUANTUM)).some((s) => s !== 0)).toBe(true);
    audioStreamStop(handle);
    // Stopped, it lets the sound go: nothing waits for it.
    claimAudio(other, () => undefined);
    expect(last(states)).toBe('stopped');
  });

  it('is interrupted while the system suspends its context (a phone call) and runs again after', async () => {
    const handle = open();
    await audioStreamStart(handle);
    browser.contexts[0]!.set('interrupted');
    expect(last(states)).toBe('interrupted');
    browser.contexts[0]!.set('running');
    expect(last(states)).toBe('running');
    audioStreamStop(handle);
  });

  it('stops cleanly: the microphone, the nodes, the context and the sound given back, said once and last', async () => {
    const handle = open();
    await audioStreamStart(handle);
    audioStreamStop(handle);
    audioStreamStop(handle);
    expect(states).toEqual(['starting', 'running', 'stopped']);
    expect(browser.tracks.every((t) => t.stopped)).toBe(true);
    expect(browser.nodes.every((n) => n.disconnected && n.port.closed)).toBe(true);
    expect(browser.contexts.every((c) => c.closed)).toBe(true);
    expect(last(levels)).toEqual([0, 0]);
    // Nothing more reaches the program.
    audioStreamPlay(handle, 'late', [0, 1]);
    expect(await audioStreamFlush(handle)).toEqual([]);
  });

  it('stops when its task leaves, and when the microphone goes away', async () => {
    const task = new AbortController();
    const handle = open(task.signal);
    await audioStreamStart(handle);
    task.abort();
    expect(last(states)).toBe('stopped');
    expect(browser.contexts[0]!.closed).toBe(true);

    states = [];
    const other = open();
    await audioStreamStart(other);
    last(browser.tracks)!.listeners.get('ended')?.();
    expect(last(states)).toBe('stopped');
  });

  it('says why it ended, once and before stopped: asked for, the microphone gone, a worklet failed, the context closed', async () => {
    const asked = open();
    await audioStreamStart(asked);
    audioStreamStop(asked);
    audioStreamStop(asked);
    expect(stops).toEqual(['requested']);

    stops = [];
    const task = new AbortController();
    await audioStreamStart(open(task.signal));
    task.abort();
    expect(stops).toEqual(['requested']);

    stops = [];
    states = [];
    await audioStreamStart(open());
    last(browser.tracks)!.listeners.get('ended')?.();
    expect(stops).toEqual(['routeLost']);
    expect(last(states)).toBe('stopped');

    stops = [];
    await audioStreamStart(open());
    (last(browser.nodes) as unknown as { onprocessorerror: () => void }).onprocessorerror();
    expect(stops).toEqual(['failed']);

    stops = [];
    states = [];
    await audioStreamStart(open());
    last(browser.contexts)!.set('closed');
    expect(stops).toEqual(['failed']);
    expect(states.slice(-1)).toEqual(['stopped']);
  });

  it('mutes the call sound: silent at once, the queue played on, its level 0, a barge-in still says what was heard', async () => {
    const handle = open();
    await audioStreamStart(handle);
    audioStreamPlay(handle, 'answer', pcm16ToBytes(new Int16Array(24000).fill(8000)));
    for (let i = 0; i < 20; i++) browser.render(new Float32Array(QUANTUM));
    audioStreamMuteOutput(handle, true);
    for (let i = 0; i < 40; i++) {
      expect(browser.render(new Float32Array(QUANTUM)).every((s) => s === 0)).toBe(true);
    }
    for (let i = 0; i < 4; i++) browser.render(sine(48000, 500, QUANTUM));
    expect(last(levels)![1]).toBe(0);
    const heard = await audioStreamFlush(handle);
    expect(heard[0]).toBe('answer');
    // Played on while muted: more of the item was heard than before the mute.
    expect(Number(heard[1])).toBeGreaterThan(50);
    audioStreamMuteOutput(handle, false);
    audioStreamPlay(handle, 'next', pcm16ToBytes(new Int16Array(24000).fill(8000)));
    let loud = false;
    for (let i = 0; i < 40; i++)
      loud ||= browser.render(new Float32Array(QUANTUM)).some((s) => s !== 0);
    expect(loud).toBe(true);
    audioStreamStop(handle);
  });

  it('stopped while it starts, it closes what it opened and refuses', async () => {
    let open_: () => void = () => undefined;
    browser.gate = new Promise<void>((resolve) => {
      open_ = resolve;
    });
    const handle = open();
    const started = audioStreamStart(handle);
    audioStreamStop(handle);
    open_();
    await expect(started).rejects.toThrow('stopped while it started');
    expect(browser.tracks.every((t) => t.stopped)).toBe(true);
    expect(browser.contexts).toHaveLength(0);
    expect(states).toEqual(['starting', 'stopped']);
  });

  it('refuses where the microphone is refused, or there is no live audio', async () => {
    browser.refuse = 'NotAllowedError';
    const handle = open();
    await expect(audioStreamStart(handle)).rejects.toThrow('no');
    expect(last(states)).toBe('stopped');
    delete g.AudioWorkletNode;
    const none = open();
    await expect(audioStreamStart(none)).rejects.toThrow('no live audio');
    expect(last(states)).toBe('stopped');
  });
});
