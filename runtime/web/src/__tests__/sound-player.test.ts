// `SoundPlayer` (Sound.bloom) on the DOM: a packed sound found by its name, an address as it is, a sound that ends said once however it
// ends, a ringtone that holds the app's sound while it rings, and an effect that holds nothing.
import { claimAudio, holdsAudio, releaseAudio, resetAudioSession } from '../audio-session';
import { soundPlay, soundStop, soundURL } from '../sound-player';

const g = globalThis as {
  Audio?: unknown;
  __bloomApp?: unknown;
};

/** The `<audio>` elements made, and whether the browser lets them play. */
let made: FakeAudio[] = [];
let refuse = false;

class FakeAudio {
  loop = false;
  preload = '';
  paused = true;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  src: string;
  constructor(src: string) {
    this.src = src;
    made.push(this);
  }
  play(): Promise<void> {
    if (refuse) return Promise.reject(new Error('NotAllowedError'));
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  removeAttribute(name: string) {
    if (name === 'src') this.src = '';
  }
  load() {}
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  made = [];
  refuse = false;
  g.Audio = FakeAudio;
  g.__bloomApp = { base: '/', resources: { 'voice-connect': 'resources/voice-connect.mp3' } };
  resetAudioSession({ muted: true });
});
afterEach(() => {
  delete g.Audio;
  delete g.__bloomApp;
});

test('a packed sound is found by its name, an address is played as it is', () => {
  expect(soundURL('voice-connect')).toBe('/resources/voice-connect.mp3');
  expect(soundURL('https://cdn.example.com/ring.mp3')).toBe('https://cdn.example.com/ring.mp3');
});

test('a sound plays once and says it ended once; a loop plays until it is stopped', async () => {
  const ends: string[] = [];
  const once = soundPlay('voice-connect', 'effect', false, () => ends.push('once'));
  expect(made[0]?.src).toBe('/resources/voice-connect.mp3');
  expect(made[0]?.loop).toBe(false);
  expect(made[0]?.paused).toBe(false);
  made[0]?.onended?.();
  soundStop(once);
  expect(ends).toEqual(['once']);
  const loop = soundPlay('voice-connect', 'callTone', true, () => ends.push('loop'));
  expect(made[1]?.loop).toBe(true);
  soundStop(loop);
  soundStop(loop);
  expect(ends).toEqual(['once', 'loop']);
  expect(made[1]?.paused).toBe(true);
  expect(made[1]?.src).toBe('');
  await settle();
});

test('a sound the browser refuses (before a gesture) ends at once', async () => {
  refuse = true;
  const ends: number[] = [];
  soundPlay('voice-connect', 'effect', false, () => ends.push(1));
  await settle();
  expect(ends).toEqual([1]);
});

test('a ringtone holds the sound while it rings and gives it back; an effect holds nothing', async () => {
  const video = { name: 'video' };
  const yielded = jest.fn();
  claimAudio(video, yielded);
  soundPlay('voice-connect', 'effect', false, () => undefined);
  expect(yielded).not.toHaveBeenCalled();
  expect(holdsAudio(video)).toBe(true);
  const ring = soundPlay('voice-connect', 'ringtone', true, () => undefined);
  expect(yielded).toHaveBeenCalledTimes(1);
  expect(holdsAudio(ring)).toBe(true);
  soundStop(ring);
  expect(holdsAudio(ring)).toBe(false);
  // Another source taking the sound stops the ring.
  const ends: number[] = [];
  const again = soundPlay('voice-connect', 'ringtone', true, () => ends.push(1));
  const other = { name: 'another video' };
  claimAudio(other, () => undefined);
  expect(ends).toEqual([1]);
  expect(holdsAudio(again)).toBe(false);
  releaseAudio(other);
  await settle();
});
