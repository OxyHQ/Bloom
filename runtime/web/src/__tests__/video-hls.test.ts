/** @jest-environment jsdom */
// HLS on the DOM (`video-hls.ts`, `video.ts`): a playlist plays where the browser plays HLS itself, through hls.js elsewhere (loaded only then),
// and falls back to the original file (`.fallback`) when it fails; with none the view says it is unavailable.

import { m$controls, m$fallback, mount, Observable, Video } from '../index';
import {
  setVideoDecoders,
  VIDEO_FAILED,
  videoAttach,
  videoChooseQuality,
  videoFallback,
  videoPlay,
  videoQuality,
} from '../video';
import { audioMuted, resetAudioSession } from '../audio-session';
import { isHlsUrl, setHlsLoader } from '../video-hls';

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

/** hls.js as the test drives it: each instance kept, its listeners fired by hand. */
class FakeHls {
  static supported = true;
  static made: FakeHls[] = [];
  static isSupported() {
    return FakeHls.supported;
  }
  static Events = {
    MANIFEST_PARSED: 'hlsManifestParsed',
    LEVEL_SWITCHED: 'hlsLevelSwitched',
    LEVELS_UPDATED: 'hlsLevelsUpdated',
    MEDIA_ATTACHED: 'hlsMediaAttached',
    ERROR: 'hlsError',
  } as const;
  static ErrorTypes = { NETWORK_ERROR: 'networkError', MEDIA_ERROR: 'mediaError' } as const;
  levels: { width: number; height: number; bitrate: number }[] = [];
  currentLevel = -1;
  nextLevel = -1;
  get autoLevelEnabled() {
    return this.nextLevel < 0;
  }
  source = '';
  media: HTMLMediaElement | null = null;
  recovered = 0;
  destroyed = false;
  private listeners = new Map<string, ((event: string, data: never) => void)[]>();
  constructor(readonly config: Record<string, unknown>) {
    FakeHls.made.push(this);
  }
  on(event: string, f: (event: string, data: never) => void) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), f]);
  }
  emit(event: string, data: unknown = {}) {
    for (const f of this.listeners.get(event) ?? []) f(event, data as never);
  }
  loadSource(url: string) {
    this.source = url;
  }
  attachMedia(media: HTMLMediaElement) {
    this.media = media;
    // hls.js gives the element its media source: a blob address.
    media.setAttribute('src', 'blob:hls');
    this.emit(FakeHls.Events.MEDIA_ATTACHED);
  }
  startLoad() {}
  stopLoad() {}
  recoverMediaError() {
    this.recovered++;
  }
  destroy() {
    this.destroyed = true;
  }
}

let native = '';
let loads = 0;
let played: HTMLVideoElement[] = [];
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

beforeEach(() => {
  // A page the person touched, sound on: each test starts from the same audio session.
  resetAudioSession({ muted: false });
  // A menu opened by an earlier test stays in the page's layer: each test starts with an empty page.
  document.body.replaceChildren();
  setVideoDecoders(1);
  FakeHls.made = [];
  FakeHls.supported = true;
  native = '';
  loads = 0;
  played = [];
  setHlsLoader(() => {
    loads++;
    return Promise.resolve(FakeHls as never);
  });
  const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  proto.canPlayType = () => native;
  Object.defineProperty(proto, 'paused', { configurable: true, get: () => true });
  proto.play = function (this: HTMLVideoElement) {
    played.push(this);
    return Promise.resolve();
  };
  proto.pause = () => {};
  proto.load = () => {};
});

afterAll(() => setHlsLoader(null));

test('a playlist is a .m3u8 path, Oxy’s ladder or one of them proxied; a file is not', () => {
  expect(isHlsUrl('https://cdn.example/v/master.m3u8')).toBe(true);
  expect(isHlsUrl('https://cdn.example/v/MASTER.M3U8?token=1')).toBe(true);
  expect(isHlsUrl('https://cloud.oxy.so/abc?variant=hls_master')).toBe(true);
  expect(isHlsUrl('https://proxy.example/p?url=https%3A%2F%2Fcdn.example%2Fa.m3u8')).toBe(true);
  expect(isHlsUrl('https://cdn.example/v/a.mp4')).toBe(false);
  expect(isHlsUrl('https://cloud.oxy.so/abc')).toBe(false);
});

test('where the browser has no HLS of its own, hls.js plays the playlist on the element, loaded only then', async () => {
  const file = new Model('https://x/a.mp4');
  videoAttach(file);
  videoPlay(file);
  await flush();
  expect(loads).toBe(0);
  const model = new Model('https://x/master.m3u8');
  videoAttach(model);
  videoPlay(model);
  await flush();
  expect(loads).toBe(1);
  const hls = FakeHls.made[0];
  expect(hls?.source).toBe('https://x/master.m3u8');
  // It plays once hls.js has given the element its media source, never before (an element with none refuses to play).
  expect(hls?.media).toBe(played[1]);
  expect(played[1]?.getAttribute('src')).toBe('blob:hls');
  // Ten seconds ahead, as Android buffers.
  expect(hls?.config.maxBufferLength).toBe(10);
});

test('where the browser plays HLS itself, the element is given the playlist and hls.js is never fetched', async () => {
  native = 'maybe';
  const model = new Model('https://x/master.m3u8');
  videoAttach(model);
  videoPlay(model);
  await flush();
  expect(loads).toBe(0);
  expect(played[0]?.getAttribute('src')).toBe('https://x/master.m3u8');
});

test('a playlist that fails for good plays its fallback from where it was, still playing', async () => {
  const model = new Model('https://x/master.m3u8');
  videoAttach(model);
  videoFallback(model, 'https://x/original.mp4');
  videoPlay(model);
  await flush();
  const hls = FakeHls.made[0] as FakeHls;
  // A media error is recovered once before it counts.
  hls.emit(FakeHls.Events.ERROR, { type: 'mediaError', details: 'x', fatal: true });
  expect(hls.recovered).toBe(1);
  expect(played).toHaveLength(1);
  hls.emit(FakeHls.Events.ERROR, {
    type: 'networkError',
    details: 'manifestLoadError',
    fatal: true,
  });
  expect(hls.destroyed).toBe(true);
  expect(played).toHaveLength(2);
  expect(played[1]?.getAttribute('src')).toBe('https://x/original.mp4');
  expect(model.isPlaying).toBe(true);
});

test('a browser with neither HLS nor Media Source Extensions plays the fallback', async () => {
  FakeHls.supported = false;
  const model = new Model('https://x/master.m3u8');
  videoAttach(model);
  videoFallback(model, 'https://x/original.mp4');
  videoPlay(model);
  await flush();
  expect(played[played.length - 1]?.getAttribute('src')).toBe('https://x/original.mp4');
});

test('a source the element cannot play falls back too, and with no fallback the view says it is unavailable', async () => {
  native = 'maybe';
  const host = document.createElement('div');
  document.body.appendChild(host);
  const model = new Model('https://x/master.m3u8');
  const stop = mount(
    (() => m$fallback(m$controls(Video(model), 'automatic'), 'https://x/original.mp4')) as never,
    host,
  );
  videoPlay(model);
  await flush();
  const first = host.querySelector('video');
  expect(first?.getAttribute('src')).toBe('https://x/master.m3u8');
  first?.dispatchEvent(new Event('error'));
  await flush();
  // The fallback is a new player (the element given up is taken again: `spare`), from the original file.
  const second = host.querySelector('video');
  expect(second?.getAttribute('src')).toBe('https://x/original.mp4');
  expect(host.querySelector<HTMLElement>('.bl-video-error')?.hidden).toBe(true);
  // The fallback fails too: nothing is left to try.
  second?.dispatchEvent(new Event('error'));
  await flush();
  expect(host.querySelector<HTMLElement>('.bl-video-error')?.hidden).toBe(false);
  stop();
  host.remove();
});

test('the failure event reaches a view without controls as the bare unavailable message', async () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const model = new Model('https://x/master.m3u8');
  const stop = mount((() => Video(model)) as never, host);
  videoPlay(model);
  await flush();
  (FakeHls.made[0] as FakeHls).emit(FakeHls.Events.ERROR, {
    type: 'networkError',
    details: 'x',
    fatal: true,
  });
  await flush();
  expect(host.querySelector<HTMLElement>('.bl-video-error')?.hidden).toBe(false);
  expect(VIDEO_FAILED).toBe('bl-video-failed');
  stop();
  host.remove();
});

test('the renditions hls.js reads are the quality, and choosing one sets the next level (-1: Auto)', async () => {
  const model = new Model('https://x/master.m3u8');
  videoAttach(model);
  videoPlay(model);
  await flush();
  expect(videoQuality(model)).toBeNull();
  const hls = FakeHls.made[0] as FakeHls;
  hls.levels = [
    { width: 640, height: 360, bitrate: 800_000 },
    { width: 1920, height: 1080, bitrate: 5_000_000 },
  ];
  hls.currentLevel = 1;
  hls.emit(FakeHls.Events.MANIFEST_PARSED);
  expect(videoQuality(model)).toEqual({ levels: hls.levels, current: 1, auto: true });
  videoChooseQuality(model, 0);
  expect(hls.nextLevel).toBe(0);
  expect(videoQuality(model)?.auto).toBe(false);
  videoChooseQuality(model, -1);
  expect(hls.nextLevel).toBe(-1);
});

test('the settings menu offers Auto and a row per height of the renditions; the badge follows the one playing', async () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const model = new Model('https://x/master.m3u8');
  const stop = mount((() => m$controls(Video(model), 'automatic')) as never, host);
  videoPlay(model);
  await flush();
  const hls = FakeHls.made[0] as FakeHls;
  hls.levels = [
    { width: 640, height: 360, bitrate: 800_000 },
    { width: 1280, height: 720, bitrate: 2_500_000 },
    { width: 1280, height: 720, bitrate: 3_000_000 },
    { width: 1920, height: 1080, bitrate: 5_000_000 },
  ];
  hls.currentLevel = 1;
  hls.emit(FakeHls.Events.MANIFEST_PARSED);
  await flush();
  expect(host.querySelector('.bl-video-settings .bl-button-badge')?.textContent).toBe('HD');
  host.querySelector<HTMLButtonElement>('.bl-video-settings')?.click();
  await flush();
  const rows = () => [...document.querySelectorAll<HTMLElement>('.bl-menu-item')];
  const text = (r: HTMLElement | undefined) => r?.querySelector('.bl-menu-text')?.textContent;
  const quality = rows().find((r) => text(r)?.startsWith('Quality'));
  expect(text(quality)).toBe('Quality · Auto · 720p');
  quality?.click();
  await flush();
  expect(rows().map(text)).toEqual(expect.arrayContaining(['Auto', '1080p HD', '720p HD', '360p']));
  rows()
    .find((r) => text(r) === '1080p HD')
    ?.click();
  await flush();
  expect(hls.nextLevel).toBe(3);
  hls.currentLevel = 3;
  hls.emit(FakeHls.Events.LEVEL_SWITCHED);
  await flush();
  expect(host.querySelector('.bl-video-settings .bl-button-badge')?.textContent).toBe('HD');
  host.querySelector<HTMLButtonElement>('.bl-video-settings')?.click();
  await flush();
  expect(text(rows().find((r) => text(r)?.startsWith('Quality')))).toBe('Quality · 1080p HD');
  stop();
  host.remove();
});

test('a file the browser plays itself has no quality menu', async () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const model = new Model('https://x/a.mp4');
  const stop = mount((() => m$controls(Video(model), 'automatic')) as never, host);
  videoPlay(model);
  await flush();
  host.querySelector<HTMLButtonElement>('.bl-video-settings')?.click();
  await flush();
  const texts = [...document.querySelectorAll<HTMLElement>('.bl-menu-item')]
    .filter((r) => !r.closest('[hidden]'))
    .map((r) => r.querySelector('.bl-menu-text')?.textContent);
  expect(texts.filter((t) => t?.startsWith('Quality'))).toEqual([]);
  stop();
  host.remove();
});
