/**
 * @jest-environment jsdom
 *
 * `AudioRecorder` on the web (`stdlib/Bloom/audio-recorder.ts`): the browser's `getUserMedia` and `MediaRecorder` and an analyser, replaced here by what
 * each does (jsdom has none): the level maths, a recording that starts, reports levels and stops with its clip, and one that is refused or cancelled.
 */
import {
  levelOfSamples,
  recorderCancel,
  recorderSession,
  recorderStart,
  recorderStop,
} from '../../stdlib/Bloom/audio-recorder';

const g = globalThis as Record<string, unknown>;

describe('levelOfSamples', () => {
  it('is 0 for silence and 1 at full scale, over a -60 dBFS floor', () => {
    expect(levelOfSamples(new Float32Array(64))).toBe(0);
    expect(levelOfSamples(new Float32Array(64).fill(1))).toBe(1);
    expect(levelOfSamples(new Float32Array(64).fill(0.001))).toBeCloseTo(0, 5);
    // -30 dBFS (0.0316) is half way.
    expect(levelOfSamples(new Float32Array(64).fill(0.0316228))).toBeCloseTo(0.5, 2);
  });
});

describe('AudioRecorder on the web', () => {
  let recorders: FakeRecorder[] = [];
  class FakeRecorder {
    state = 'inactive';
    mimeType = 'audio/webm;codecs=opus';
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    constructor(
      public stream: unknown,
      public options?: { mimeType: string },
    ) {
      recorders.push(this);
    }
    static isTypeSupported = (type: string) => type === 'audio/webm;codecs=opus';
    start() {
      this.state = 'recording';
    }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['sound'], { type: 'audio/webm' }) });
      this.onstop?.();
    }
  }
  const stopped = jest.fn();

  beforeEach(() => {
    recorders = [];
    jest.useFakeTimers();
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        mediaDevices: {
          getUserMedia: jest.fn(async () => ({ getTracks: () => [{ stop: stopped }] })),
        },
      },
    });
    g.MediaRecorder = FakeRecorder;
    g.URL = Object.assign(URL, { createObjectURL: () => 'blob:clip' });
    g.AudioContext = class {
      createAnalyser() {
        return {
          fftSize: 0,
          getFloatTimeDomainData: (samples: Float32Array) => samples.fill(0.0316228),
        };
      }
      createMediaStreamSource() {
        return { connect: () => undefined };
      }
      close = async () => undefined;
    };
  });
  afterEach(() => {
    jest.useRealTimers();
    delete g.MediaRecorder;
    delete g.AudioContext;
    stopped.mockClear();
  });

  it('starts, reports the level about 25 times a second, and stops with the clip', async () => {
    const session = recorderSession(300000);
    const levels: number[] = [];
    await recorderStart(session, (level) => levels.push(level));
    expect(recorders[0]!.options).toEqual({ mimeType: 'audio/webm;codecs=opus' });
    jest.advanceTimersByTime(1000);
    expect(levels.length).toBe(25);
    expect(levels[0]).toBeCloseTo(0.5, 2);
    const clip = await recorderStop(session);
    expect(clip.slice(0, 4)).toEqual(['blob:clip', 'recording.webm', '5', 'audio/webm']);
    expect(Number(clip[4])).toBeGreaterThanOrEqual(1000);
    expect(stopped).toHaveBeenCalled();
    jest.advanceTimersByTime(1000);
    expect(levels.length).toBe(25);
  });

  it('stops by itself at its maximum duration', async () => {
    const session = recorderSession(2000);
    await recorderStart(session, () => undefined);
    jest.advanceTimersByTime(2100);
    expect(recorders[0]!.state).toBe('inactive');
    expect(stopped).toHaveBeenCalledTimes(1);
    const clip = await recorderStop(session);
    expect(clip[4]).toBe('2000');
    await expect(recorderStop(session)).rejects.toThrow('not recording');
  });

  it('closes a late stream when the requesting composer has gone away', async () => {
    const session = recorderSession(300000);
    const opening = recorderStart(session, () => undefined);
    recorderCancel(session);
    await expect(opening).rejects.toThrow('cancelled');
    expect(stopped).toHaveBeenCalledTimes(1);
    expect(recorders).toHaveLength(0);
  });

  it('discards an in-flight stop without consuming a new recording', async () => {
    const session = recorderSession(0);
    await recorderStart(session, () => undefined);
    const stopping = recorderStop(session);
    recorderCancel(session);
    await recorderStart(session, () => undefined);
    await expect(stopping).rejects.toThrow('cancelled');
    expect((await recorderStop(session))[2]).toBe('5');
  });

  it('throws where there is no microphone, and cancel throws the clip away', async () => {
    const none = recorderSession(0);
    delete g.MediaRecorder;
    await expect(recorderStart(none, () => undefined)).rejects.toThrow('no microphone');
    g.MediaRecorder = FakeRecorder;
    const session = recorderSession(0);
    await recorderStart(session, () => undefined);
    recorderCancel(session);
    expect(recorders[0]!.state).toBe('inactive');
    await expect(recorderStop(session)).rejects.toThrow('not recording');
  });
});
