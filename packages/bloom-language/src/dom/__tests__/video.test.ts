/** @jest-environment jsdom */
// `Video` and the pool under `VideoPlayer` on the DOM (Mention's G15): one decoder by default (a player that starts takes the decoder of the one that
// played least recently), the position kept, the poster until it plays, `.muted` / `.loops` as the player's, and `.autoplay` as an observer.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import {
  $signal,
  m$autoplay,
  m$loops,
  m$muted,
  m$poster,
  mount,
  Observable,
  Video,
} from '../index';
import { setVideoDecoders, videoAttach, videoPause, videoPlay, videoSeek } from '../video';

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

function mounted(build: () => unknown): { host: HTMLElement; dispose: () => void } {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(build as never, host);
  return {
    host,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

beforeEach(() => {
  setVideoDecoders(1);
  // jsdom has no media: the element's play and pause only flip what the pool reads.
  const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  Object.defineProperty(proto, 'paused', {
    configurable: true,
    get: () => !(proto as { _on?: boolean })._on,
  });
  proto.play = function (this: HTMLVideoElement) {
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  };
  proto.pause = function (this: HTMLVideoElement) {
    this.dispatchEvent(new Event('pause'));
  };
  proto.load = () => {};
});

test('a player that starts takes the one decoder and the one that had it gives it up, keeping its place', () => {
  const a = new Model('https://x/a.mp4');
  const b = new Model('https://x/b.mp4');
  videoAttach(a);
  videoAttach(b);
  videoPlay(a);
  videoSeek(a, 12);
  expect(a.isPlaying).toBe(true);
  videoPlay(b);
  expect(b.isPlaying).toBe(true);
  expect(a.isPlaying).toBe(false);
  videoPlay(a);
  expect(a.currentTime).toBe(12);
  videoPause(a);
  expect(a.isPlaying).toBe(false);
});

test('a video draws its player, with the poster until it plays', async () => {
  const model = new Model('https://x/a.mp4');
  const { host, dispose } = mounted(() => Video(model, 'https://x/p.jpg'));
  const poster = host.querySelector<HTMLImageElement>('.bl-video-poster');
  expect(poster?.getAttribute('src')).toBe('https://x/p.jpg');
  expect(poster?.hidden).toBe(false);
  expect(host.querySelector('.bl-video-el')).toBeNull();
  videoPlay(model);
  await Promise.resolve();
  expect(host.querySelector('.bl-video-el')).not.toBeNull();
  expect(poster?.hidden).toBe(true);
  dispose();
});

test("`.muted` and `.loops` are the player's, and follow a signal", async () => {
  const [muted, setMuted] = $signal(true);
  const model = new Model('https://x/a.mp4');
  const { dispose } = mounted(() => m$loops(m$muted(Video(model), muted)));
  expect(model.isMuted).toBe(true);
  expect(model.loops).toBe(true);
  setMuted(false);
  await Promise.resolve();
  expect(model.isMuted).toBe(false);
  dispose();
});

test('a video made from a URL owns its player and frees it with the view', () => {
  const { host, dispose } = mounted(() => m$muted(Video('https://x/own.mp4')));
  expect(host.querySelector('.bl-video')).not.toBeNull();
  dispose();
});

test('`.autoplay` plays while the video is on screen and pauses off it', async () => {
  const seen: {
    callback: (e: { isIntersecting: boolean }[]) => void;
    options: { threshold: number };
  }[] = [];
  const original = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
    constructor(
      callback: (e: { isIntersecting: boolean }[]) => void,
      options: { threshold: number },
    ) {
      seen.push({ callback, options });
    }
    observe() {}
    disconnect() {}
  };
  const model = new Model('https://x/a.mp4');
  const { dispose } = mounted(() => m$autoplay(Video(model)));
  expect(seen).toHaveLength(1);
  expect(seen[0]?.options.threshold).toBe(0.6);
  seen[0]?.callback([{ isIntersecting: true }]);
  expect(model.isPlaying).toBe(true);
  seen[0]?.callback([{ isIntersecting: false }]);
  expect(model.isPlaying).toBe(false);
  dispose();
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = original;
});

test('a poster is a modifier too', () => {
  const { host, dispose } = mounted(() => m$poster(Video('https://x/a.mp4'), 'https://x/q.jpg'));
  expect(host.querySelector('.bl-video-poster')?.getAttribute('src')).toBe('https://x/q.jpg');
  dispose();
});
