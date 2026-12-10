/**
 * @jest-environment node
 *
 * The web sides of `Haptics` and the camera's recording, over stand-ins for the browser's globals: an effect is one short
 * `navigator.vibrate` pulse where the browser has it and nothing (no error) where it does not; a recording needs a stream and
 * `MediaRecorder`, gathers its chunks and hands back one blob with its type, and refuses a second start.
 */
// The recording never draws: the DOM runtime the preview uses stays out of the test.
jest.mock('@oxy.so/bloom-language/dom', () => ({ $effect: () => {} }), { virtual: true });

import {
  cameraSession,
  cameraStartRecording,
  cameraStopRecording,
} from '../../stdlib/Bloom/camera-surface';
import { hapticPlay } from '../../stdlib/Bloom/haptic-feedback';

const g = globalThis as Record<string, unknown>;

describe('Haptics on the web', () => {
  const saved = g.navigator;
  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', {
      value: saved,
      configurable: true,
      writable: true,
    });
  });

  test('a selection is a short pulse, a heavy impact a longer one', () => {
    const pulses: number[] = [];
    Object.defineProperty(globalThis, 'navigator', {
      value: { vibrate: (ms: number) => pulses.push(ms) > 0 },
      configurable: true,
      writable: true,
    });
    hapticPlay('selection');
    hapticPlay('heavy');
    expect(pulses.length).toBe(2);
    expect(pulses[0]).toBeLessThan(pulses[1]);
  });

  test('a browser without vibrate does nothing, a refusing one throws nothing', () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      configurable: true,
      writable: true,
    });
    expect(() => hapticPlay('light')).not.toThrow();
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        vibrate: () => {
          throw new Error('not allowed');
        },
      },
      configurable: true,
      writable: true,
    });
    expect(() => hapticPlay('medium')).not.toThrow();
  });
});

describe('the camera recording on the web', () => {
  class FakeRecorder {
    state = 'inactive';
    mimeType = 'video/webm';
    ondataavailable?: (event: { data: Blob }) => void;
    onstop?: () => void;
    start() {
      this.state = 'recording';
      this.ondataavailable?.({ data: new Blob(['frame'], { type: 'video/webm' }) });
    }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['last'], { type: 'video/webm' }) });
      this.onstop?.();
    }
  }
  const savedRecorder = g.MediaRecorder;
  beforeAll(() => {
    g.MediaRecorder = FakeRecorder;
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = () =>
      'blob:clip';
  });
  afterAll(() => {
    g.MediaRecorder = savedRecorder;
  });

  test('no stream: nothing starts', async () => {
    expect(await cameraStartRecording(cameraSession(), true)).toBe(false);
    expect(await cameraStopRecording(cameraSession())).toEqual([]);
  });

  test('a stream records once, and stopping hands back the clip', async () => {
    const session = cameraSession() as { stream?: unknown };
    session.stream = { getTracks: () => [] };
    expect(await cameraStartRecording(session as never, true)).toBe(true);
    expect(await cameraStartRecording(session as never, true)).toBe(false);
    const parts = await cameraStopRecording(session as never);
    expect(parts[0]).toBe('blob:clip');
    expect(parts[1]).toMatch(/^VID_\d+\.webm$/);
    expect(Number(parts[2])).toBeGreaterThan(0);
    expect(parts[3]).toBe('video/webm');
    expect(Number(parts[4])).toBeGreaterThanOrEqual(0);
  });
});
