/** @jest-environment jsdom */
// A card's preview on the DOM (`Video(…).hoverPreview(delay)`, `video-preview.ts`, BloomUI's `MediaCard`): a pointer that rests on it for the
// delay plays it muted and at its playlist's lightest rendition, leaving stops it and takes it back to its start, a finger and Save-Data
// never start it, one plays at a time, and the stylesheet draws it only hovered, once its first frame is on screen, where a pointer hovers.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resetAudioSession } from '../audio-session';
import { m$hoverPreview, m$muted, mount, Observable, Video } from '../index';
import { setVideoDecoders, VIDEO_PAINTED, videoPlay } from '../video';
import { setHlsLoader } from '../video-hls';

const DELAY = 870;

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

/** hls.js as the test sees it: its config and the level it was told to play. */
class FakeHls {
  static made: FakeHls[] = [];
  static isSupported() {
    return true;
  }
  static Events = {
    MANIFEST_PARSED: 'hlsManifestParsed',
    LEVEL_SWITCHED: 'hlsLevelSwitched',
    MEDIA_ATTACHED: 'hlsMediaAttached',
    ERROR: 'hlsError',
  } as const;
  static ErrorTypes = { MEDIA_ERROR: 'mediaError' } as const;
  levels = [
    { width: 640, height: 360, bitrate: 800_000 },
    { width: 1920, height: 1080, bitrate: 6_000_000 },
  ];
  nextLevel = -1;
  private listeners = new Map<string, (() => void)[]>();
  constructor(readonly config: Record<string, unknown>) {
    FakeHls.made.push(this);
  }
  on(event: string, f: () => void) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), f]);
  }
  emit(event: string) {
    for (const f of this.listeners.get(event) ?? []) f();
  }
  loadSource() {}
  attachMedia(media: HTMLMediaElement) {
    media.setAttribute('src', 'blob:hls');
    this.emit(FakeHls.Events.MEDIA_ATTACHED);
  }
  destroy() {}
}

let played: HTMLVideoElement[] = [];
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

beforeEach(() => {
  jest.useFakeTimers();
  resetAudioSession({ muted: false });
  document.body.replaceChildren();
  setVideoDecoders(1);
  played = [];
  FakeHls.made = [];
  setHlsLoader(() => Promise.resolve(FakeHls as never));
  const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  // A browser with no HLS of its own (Chrome on a desktop): a playlist goes through hls.js.
  proto.canPlayType = () => '';
  Object.defineProperty(proto, 'paused', { configurable: true, get: () => true });
  proto.play = function (this: HTMLVideoElement) {
    played.push(this);
    return Promise.resolve();
  };
  proto.pause = () => {};
  proto.load = () => {};
});

afterEach(() => {
  jest.useRealTimers();
  delete (navigator as { connection?: unknown }).connection;
});

afterAll(() => setHlsLoader(null));

/** A card's preview of `url`, mounted in the page. */
function preview(source: string | Model): { box: HTMLElement; dispose: () => void } {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount((() => m$hoverPreview(Video(source), DELAY)) as never, host);
  const box = host.querySelector<HTMLElement>('.bl-video');
  if (!box) throw new Error('no video drawn');
  return {
    box,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

/** A pointer of `kind` comes onto or leaves `target`. */
function pointer(target: HTMLElement, type: 'pointerenter' | 'pointerleave', kind = 'mouse'): void {
  const event = new Event(type);
  Object.defineProperty(event, 'pointerType', { value: kind });
  target.dispatchEvent(event);
}

const element = (box: HTMLElement) => box.querySelector<HTMLVideoElement>('.bl-video-el');

test('a pointer resting on it for the delay plays it, muted; one that passes over it starts nothing', async () => {
  const { box, dispose } = preview('https://x/a.mp4');
  expect(box.hasAttribute('data-bl-preview')).toBe(true);
  pointer(box, 'pointerenter');
  jest.advanceTimersByTime(DELAY - 1);
  pointer(box, 'pointerleave');
  jest.advanceTimersByTime(DELAY);
  await flush();
  expect(element(box)).toBeNull();
  expect(played).toHaveLength(0);

  pointer(box, 'pointerenter');
  jest.advanceTimersByTime(DELAY);
  await flush();
  const video = element(box);
  expect(video).not.toBeNull();
  expect(played).toEqual([video]);
  // A preview never sounds, whatever the app's audio session says.
  expect(video?.muted).toBe(true);
  dispose();
});

test('leaving stops it and takes it back to its start: its element and its source let go', async () => {
  const model = new Model('https://x/a.mp4');
  const { box, dispose } = preview(model);
  pointer(box, 'pointerenter');
  jest.advanceTimersByTime(DELAY);
  await flush();
  const video = element(box) as HTMLVideoElement;
  video.currentTime = 4;
  video.dispatchEvent(new Event('timeupdate'));
  expect(model.currentTime).toBe(4);
  pointer(box, 'pointerleave');
  expect(element(box)).toBeNull();
  expect(video.getAttribute('src')).toBeNull();
  expect(model.isPlaying).toBe(false);
  // Back on it, it starts from its start again.
  expect(model.currentTime).toBe(0);
  dispose();
});

test('a finger and a reader who saves data never start it', async () => {
  const { box, dispose } = preview('https://x/a.mp4');
  pointer(box, 'pointerenter', 'touch');
  jest.advanceTimersByTime(DELAY * 2);
  await flush();
  expect(played).toHaveLength(0);
  pointer(box, 'pointerleave', 'touch');

  Object.defineProperty(navigator, 'connection', {
    configurable: true,
    get: () => ({ saveData: true }),
  });
  pointer(box, 'pointerenter');
  jest.advanceTimersByTime(DELAY * 2);
  await flush();
  expect(played).toHaveLength(0);
  dispose();
});

test('one preview plays at a time: the next takes the one decoder', async () => {
  const a = preview('https://x/a.mp4');
  const b = preview('https://x/b.mp4');
  pointer(a.box, 'pointerenter');
  jest.advanceTimersByTime(DELAY);
  await flush();
  expect(element(a.box)).not.toBeNull();
  pointer(b.box, 'pointerenter');
  jest.advanceTimersByTime(DELAY);
  await flush();
  expect(element(b.box)).not.toBeNull();
  expect(element(a.box)).toBeNull();
  a.dispose();
  b.dispose();
});

test('a view that goes while its delay runs starts nothing', async () => {
  const { box, dispose } = preview('https://x/a.mp4');
  pointer(box, 'pointerenter');
  dispose();
  jest.advanceTimersByTime(DELAY);
  await flush();
  expect(played).toHaveLength(0);
});

test('a playlist plays its lightest rendition, from its first segment on', async () => {
  const { box, dispose } = preview('https://x/v/master.m3u8');
  pointer(box, 'pointerenter');
  jest.advanceTimersByTime(DELAY);
  await flush();
  const hls = FakeHls.made[0] as FakeHls;
  expect(hls.config.startLevel).toBe(0);
  hls.emit(FakeHls.Events.MANIFEST_PARSED);
  expect(hls.nextLevel).toBe(0);
  dispose();
});

test('a video that is no longer a preview hears no pointer, and plays its playlist as any video', async () => {
  const { box, dispose } = preview('https://x/v/master.m3u8');
  m$hoverPreview(box, null);
  expect(box.hasAttribute('data-bl-preview')).toBe(false);
  pointer(box, 'pointerenter');
  jest.advanceTimersByTime(DELAY);
  await flush();
  expect(FakeHls.made).toHaveLength(0);
  dispose();
  // Any other video lets hls.js choose its rendition by the bandwidth.
  const model = new Model('https://x/v/other.m3u8');
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount((() => m$muted(Video(model))) as never, host);
  videoPlay(model);
  await flush();
  const hls = FakeHls.made[0] as FakeHls;
  expect(hls.config.startLevel).toBeUndefined();
  hls.emit(FakeHls.Events.MANIFEST_PARSED);
  expect(hls.nextLevel).toBe(-1);
  stop();
  host.remove();
});

test('its first frame on screen marks it framed, and the stylesheet draws it only then, hovered, where a pointer hovers', async () => {
  const { box, dispose } = preview('https://x/a.mp4');
  pointer(box, 'pointerenter');
  jest.advanceTimersByTime(DELAY);
  await flush();
  expect(box.hasAttribute('data-bl-framed')).toBe(false);
  const video = element(box) as HTMLVideoElement;
  Object.defineProperty(video, 'readyState', { configurable: true, get: () => 2 });
  video.dispatchEvent(new Event(VIDEO_PAINTED));
  video.dispatchEvent(new Event('loadeddata'));
  expect(box.hasAttribute('data-bl-framed')).toBe(true);
  pointer(box, 'pointerleave');
  expect(box.hasAttribute('data-bl-framed')).toBe(false);
  const css = readFileSync(join(__dirname, '..', 'video.css'), 'utf8');
  expect(css).toContain('.bl-video[data-bl-preview]:is(:not(:hover), :not([data-bl-framed])) > *');
  expect(css).toMatch(
    /@media \(hover: none\), \(prefers-reduced-motion: reduce\), \(prefers-reduced-data: reduce\) \{\s*\.bl-video\[data-bl-preview\] \{\s*display: none;/,
  );
  dispose();
});
