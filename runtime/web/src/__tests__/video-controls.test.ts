/** @jest-environment jsdom */
// Bloom's player on the DOM (`Video(…).controls(.automatic)`, `video-controls.ts`): the play button and its glyph, the times and the
// scrubber with its buffered part, a seek, the skips, mute and the volume, the speed menu's rate, the controls hiding while it plays,
// a double tap, the keys, an unavailable video's retry, the words, and the events (`.onTimeUpdate`, `.onEnded`).

import { m$controls, mount, Observable, Video } from '../index';
import { formatClock, formatRate, PAUSE_SHAPE, PLAY_SHAPE } from '../video-controls';
import { setVideoDecoders, videoPlay } from '../video';

class Model extends Observable {
  isMuted = false;
  loops = false;
  currentTime = 0;
  duration = 0;
  isPlaying = false;
  constructor(readonly url: string) {
    super();
  }
}

const own = (e: unknown, name: string, ...args: unknown[]) =>
  (e as { $own: Record<string, (...a: unknown[]) => unknown> }).$own[name]?.(...args);

function player(model: Model, extra?: (video: HTMLElement) => void) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(
    (() => {
      const v = m$controls(Video(model, 'https://x/p.jpg'), 'automatic') as HTMLElement;
      extra?.(v);
      return v;
    }) as never,
    host,
  );
  const root = host.querySelector<HTMLElement>('.bl-video')!;
  const q = <T extends Element = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  return {
    root,
    q,
    play: () => q<HTMLButtonElement>('.bl-video-play'),
    chrome: () => q('.bl-video-chrome'),
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

beforeEach(() => {
  // The reactive flush is a microtask: only the clocks are faked.
  jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
  setVideoDecoders(1);
  const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  Object.defineProperty(proto, 'paused', { configurable: true, get: () => true });
  proto.play = function (this: HTMLVideoElement) {
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  };
  proto.pause = function (this: HTMLVideoElement) {
    this.dispatchEvent(new Event('pause'));
  };
  proto.load = () => {};
});

afterEach(() => {
  jest.useRealTimers();
});

test('clocks and rates are written as the media family writes them', () => {
  expect(formatClock(0)).toBe('0:00');
  expect(formatClock(59.9)).toBe('0:59');
  expect(formatClock(83)).toBe('1:23');
  expect(formatClock(3725)).toBe('1:02:05');
  expect(formatClock(Number.NaN)).toBe('0:00');
  expect(formatClock(-4)).toBe('0:00');
  expect(formatRate(1)).toBe('1×');
  expect(formatRate(1.25)).toBe('1.25×');
  expect(formatRate(0.5)).toBe('0.5×');
});

test('the play button plays and pauses, named by what it does, its glyph the shape of what it shows', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  const button = p.play();
  expect(button.getAttribute('aria-label')).toBe('Play');
  expect(button.querySelector('path')?.getAttribute('d')).toBe(PLAY_SHAPE);
  button.click();
  expect(model.isPlaying).toBe(true);
  expect(button.getAttribute('aria-label')).toBe('Pause');
  expect(button.querySelector('path')?.getAttribute('d')).toBe(PAUSE_SHAPE);
  button.click();
  expect(model.isPlaying).toBe(false);
  p.dispose();
});

test('the times and the scrubber follow the player, with the buffered part', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  p.play().click();
  model.$set('duration', 200);
  model.$set('currentTime', 50);
  const times = [...p.root.querySelectorAll('.bl-video-time')].map((t) => t.textContent);
  expect(times).toEqual(['0:50', '/ 3:20']);
  const track = p.q('.bl-video-timeline');
  expect(track.getAttribute('role')).toBe('slider');
  expect(track.getAttribute('aria-label')).toBe('Playback position');
  expect(track.getAttribute('aria-valuenow')).toBe('50');
  expect(track.getAttribute('aria-valuemax')).toBe('200');
  expect(track.getAttribute('aria-valuetext')).toBe('0:50 / 3:20');
  expect(track.style.getPropertyValue('--bl-f')).toBe('0.25');
  const video = p.q<HTMLVideoElement>('video');
  Object.defineProperty(video, 'buffered', {
    configurable: true,
    value: { length: 1, start: () => 0, end: () => 100 },
  });
  Object.defineProperty(video, 'currentTime', { configurable: true, value: 50 });
  video.dispatchEvent(new Event('progress'));
  expect(track.style.getPropertyValue('--bl-b')).toBe('0.5');
  p.dispose();
});

test('the arrows on the scrubber, the skips and the keys move ten seconds; Home and End go to the ends', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  model.$set('duration', 100);
  model.$set('currentTime', 40);
  const track = p.q('.bl-video-timeline');
  track.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(model.currentTime).toBe(50);
  const [back, forward] = [...p.root.querySelectorAll<HTMLButtonElement>('.bl-video-skip')];
  expect(back?.getAttribute('aria-label')).toBe('Back 10 seconds');
  back?.click();
  expect(model.currentTime).toBe(40);
  forward?.click();
  expect(model.currentTime).toBe(50);
  p.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  expect(model.currentTime).toBe(40);
  track.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  expect(model.currentTime).toBe(100);
  track.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  expect(model.currentTime).toBe(0);
  // A skip past the end stops at the end.
  model.$set('currentTime', 95);
  jest.advanceTimersByTime(400);
  forward?.click();
  expect(model.currentTime).toBe(100);
  p.dispose();
});

test('Space and K play or pause, M mutes', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  p.root.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  expect(model.isPlaying).toBe(true);
  p.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }));
  expect(model.isPlaying).toBe(false);
  p.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }));
  expect(model.isMuted).toBe(true);
  p.dispose();
});

test('the speaker mutes and unmutes, its glyph and name following; the volume rail sets the level', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  p.play().click();
  const mute = p.q<HTMLButtonElement>('.bl-video-sound .bl-video-tool');
  expect(mute.getAttribute('aria-label')).toBe('Mute');
  mute.click();
  expect(model.isMuted).toBe(true);
  expect(mute.getAttribute('aria-label')).toBe('Unmute');
  const volume = p.q('.bl-video-volume');
  expect(volume.getAttribute('aria-valuenow')).toBe('0');
  // Raising the volume while muted turns the sound back on.
  volume.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
  expect(model.isMuted).toBe(false);
  expect(p.q<HTMLVideoElement>('video').volume).toBe(0.05);
  volume.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  expect(p.q<HTMLVideoElement>('video').volume).toBe(0);
  p.dispose();
});

test('the speed menu sets the rate of the picture, and its trigger says it', async () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  p.play().click();
  const speed = p.q<HTMLButtonElement>('.bl-video-speed');
  expect(speed.textContent).toBe('1×');
  expect(speed.getAttribute('aria-label')).toBe('Playback speed, 1×');
  speed.click();
  await Promise.resolve();
  const row = [...document.querySelectorAll<HTMLElement>('.bl-menu-item')].find(
    (r) => r.textContent === '1.5×',
  );
  expect(row).toBeDefined();
  expect(document.querySelector('.bl-menu-label')?.textContent).toBe('Playback speed');
  row?.click();
  await Promise.resolve();
  expect(p.q<HTMLVideoElement>('video').playbackRate).toBe(1.5);
  expect(speed.textContent).toBe('1.5×');
  expect(speed.hasAttribute('data-active')).toBe(true);
  p.dispose();
});

test('the controls hide 3 s after it plays, show on a tap, and stay while it is paused', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(false);
  p.play().click();
  jest.advanceTimersByTime(2900);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(false);
  jest.advanceTimersByTime(200);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(true);
  p.root.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(p.chrome().hasAttribute('data-hidden')).toBe(false);
  p.play().click();
  jest.advanceTimersByTime(5000);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(false);
  p.dispose();
});

test('a double tap on a side third skips ten seconds that way', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  model.$set('duration', 100);
  model.$set('currentTime', 50);
  p.root.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 200 }) as DOMRect;
  const tap = (x: number) => {
    const down = new MouseEvent('pointerdown', { bubbles: true });
    Object.defineProperty(down, 'pointerType', { value: 'touch' });
    p.root.dispatchEvent(down);
    p.root.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x }));
  };
  tap(280);
  tap(280);
  expect(model.currentTime).toBe(60);
  jest.advanceTimersByTime(1000);
  tap(20);
  tap(20);
  expect(model.currentTime).toBe(50);
  p.dispose();
});

test('a video that fails says so, and its retry plays it again', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  p.play().click();
  p.q<HTMLVideoElement>('video').dispatchEvent(new Event('error'));
  const error = p.q('.bl-video-error');
  expect(error.hidden).toBe(false);
  expect(error.textContent).toContain('Video unavailable');
  expect(p.chrome().hidden).toBe(true);
  error.querySelector<HTMLButtonElement>('button')?.click();
  expect(error.hidden).toBe(true);
  expect(model.isPlaying).toBe(true);
  expect(p.root.querySelector('video')).not.toBeNull();
  p.dispose();
});

test('waiting for data while it plays draws Bloom spinner in the button, or alone over the picture when the controls are hidden', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  p.play().click();
  const video = p.q<HTMLVideoElement>('video');
  video.dispatchEvent(new Event('waiting'));
  expect(p.play().hasAttribute('data-busy')).toBe(true);
  expect(p.q('.bl-video-busy').hidden).toBe(true);
  jest.advanceTimersByTime(3100);
  expect(p.q('.bl-video-busy').hidden).toBe(false);
  video.dispatchEvent(new Event('playing'));
  expect(p.q('.bl-video-busy').hidden).toBe(true);
  expect(p.play().hasAttribute('data-busy')).toBe(false);
  p.dispose();
});

test('`.labels` words the controls', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model, (v) => own(v, 'labels', { play: 'Reproducir', mute: 'Silenciar' }));
  expect(p.play().getAttribute('aria-label')).toBe('Reproducir');
  expect(p.q('.bl-video-sound .bl-video-tool').getAttribute('aria-label')).toBe('Silenciar');
  expect(p.q('.bl-video-skip').getAttribute('aria-label')).toBe('Back 10 seconds');
  p.dispose();
});

test('`.onTimeUpdate` follows the position, `.onEnded` runs at the end, and the media size is the box shape', () => {
  const model = new Model('https://x/a.mp4');
  const seen: number[] = [];
  let ended = 0;
  const p = player(model, (v) => {
    own(v, 'onTimeUpdate', (t: number) => seen.push(t));
    own(v, 'onEnded', () => ended++);
  });
  videoPlay(model);
  model.$set('currentTime', 3);
  model.$set('currentTime', 4);
  expect(seen).toEqual([3, 4]);
  const video = p.q<HTMLVideoElement>('video');
  Object.defineProperty(video, 'videoWidth', { configurable: true, value: 1920 });
  Object.defineProperty(video, 'videoHeight', { configurable: true, value: 1080 });
  video.dispatchEvent(new Event('loadedmetadata'));
  expect(p.root.style.getPropertyValue('--bl-video-ratio')).toBe('1920 / 1080');
  video.dispatchEvent(new Event('ended'));
  expect(ended).toBe(1);
  p.dispose();
});

test('without controls a failed video still says so, with no retry', () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const model = new Model('https://x/a.mp4');
  const stop = mount((() => Video(model)) as never, host);
  videoPlay(model);
  host.querySelector('video')?.dispatchEvent(new Event('error'));
  const error = host.querySelector<HTMLElement>('.bl-video-error');
  expect(error?.hidden).toBe(false);
  expect(error?.querySelector('button')).toBeNull();
  expect(host.querySelector('.bl-video-chrome')).toBeNull();
  stop();
  host.remove();
});
