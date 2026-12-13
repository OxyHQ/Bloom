/** @jest-environment jsdom */
// Bloom's player on the DOM (`Video(…).controls(.automatic)`, `video-controls.ts`): the play button and its glyph, the times and the
// progress bar with its buffered part and its chapters, a seek, mute and the volume, the settings menu's speed, the controls hiding
// while it plays, a double tap, the keys and their hints, an unavailable video's retry, the words, the events (`.onTimeUpdate`,
// `.onEnded`), the autoplay switch, the toolbar's islands and what a phone's width leaves out; and the model the runtimes share
// (`video-controls-model.ts`).

import { m$controls, mount, Observable, Video } from '../index';
import { $signal } from '../reactive';
import { formatClock, formatRate, hintWithKey, PAUSE_SHAPE, PLAY_SHAPE } from '../video-controls';
import {
  barSegments,
  chapterIndexAt,
  placeChapters,
  playerItems,
  qualityBadge,
  settingsExtras,
  skipRangeAt,
  skipTarget,
} from '../video-controls-model';
import { setVideoDecoders, videoPlay } from '../video';
import { audioMuted, resetAudioSession } from '../audio-session';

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
  // A page the person touched, sound on: each test starts from the same audio session.
  resetAudioSession({ muted: false });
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
  expect(times).toEqual(['0:50', ' / 3:20']);
  const track = p.q('.bl-video-progress');
  expect(track.getAttribute('role')).toBe('slider');
  expect(track.getAttribute('aria-label')).toBe('Playback position');
  expect(track.getAttribute('aria-valuenow')).toBe('50');
  expect(track.getAttribute('aria-valuemax')).toBe('200');
  expect(track.getAttribute('aria-valuetext')).toBe('0:50 / 3:20');
  expect(track.style.getPropertyValue('--bl-f')).toBe('0.25');
  // Without chapters the bar is one segment, played to a quarter.
  const segments = [...p.root.querySelectorAll<HTMLElement>('.bl-video-segment')];
  expect(segments).toHaveLength(1);
  expect(segments[0]?.style.getPropertyValue('--bl-f')).toBe('0.25');
  const video = p.q<HTMLVideoElement>('video');
  Object.defineProperty(video, 'buffered', {
    configurable: true,
    value: { length: 1, start: () => 0, end: () => 100 },
  });
  Object.defineProperty(video, 'currentTime', { configurable: true, value: 50 });
  video.dispatchEvent(new Event('progress'));
  expect(track.style.getPropertyValue('--bl-b')).toBe('0.5');
  expect(segments[0]?.style.getPropertyValue('--bl-b')).toBe('0.5');
  p.dispose();
});

test('the arrows on the bar and the keys move ten seconds; Home and End go to the ends', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  model.$set('duration', 100);
  model.$set('currentTime', 40);
  const track = p.q('.bl-video-progress');
  track.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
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
  p.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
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
  // The sound is the app's: M mutes every video.
  expect(audioMuted()).toBe(true);
  p.dispose();
});

test('the speaker mutes and unmutes, its glyph and name following; the volume rail sets the level', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  p.play().click();
  const mute = p.q<HTMLButtonElement>('.bl-video-sound .bl-video-mute');
  expect(mute.getAttribute('aria-label')).toBe('Mute');
  mute.click();
  expect(audioMuted()).toBe(true);
  expect(model.isMuted).toBe(false);
  expect(p.q<HTMLVideoElement>('video').muted).toBe(true);
  expect(mute.getAttribute('aria-label')).toBe('Unmute');
  const volume = p.q('.bl-video-volume');
  expect(volume.getAttribute('aria-valuenow')).toBe('0');
  // Raising the volume while muted turns the sound back on.
  volume.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
  expect(audioMuted()).toBe(false);
  expect(p.q<HTMLVideoElement>('video').volume).toBe(0.05);
  volume.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  expect(p.q<HTMLVideoElement>('video').volume).toBe(0);
  p.dispose();
});

test('the settings menu sets the speed of the picture, its row saying the rate', async () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  p.play().click();
  const settings = p.q<HTMLButtonElement>('.bl-video-settings');
  expect(settings.getAttribute('aria-label')).toBe('Settings');
  settings.click();
  await Promise.resolve();
  const rows = () => [...document.querySelectorAll<HTMLElement>('.bl-menu-item')];
  const text = (r: HTMLElement | undefined) => r?.querySelector('.bl-menu-text')?.textContent;
  const speed = rows().find((r) => text(r)?.startsWith('Playback speed'));
  expect(text(speed)).toBe('Playback speed · 1×');
  speed?.click();
  await Promise.resolve();
  rows()
    .find((r) => text(r) === '1.5×')
    ?.click();
  await Promise.resolve();
  expect(p.q<HTMLVideoElement>('video').playbackRate).toBe(1.5);
  settings.click();
  await Promise.resolve();
  expect(text(rows().find((r) => text(r)?.startsWith('Playback speed')))).toBe(
    'Playback speed · 1.5×',
  );
  p.dispose();
});

test("the settings' Loop turns the player's loop on and off, its row checked while it loops", async () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  p.play().click();
  p.q<HTMLButtonElement>('.bl-video-settings').click();
  await Promise.resolve();
  const rows = () => [...document.querySelectorAll<HTMLElement>('.bl-menu-item')];
  const text = (r: HTMLElement | undefined) => r?.querySelector('.bl-menu-text')?.textContent;
  const loop = () => rows().find((r) => text(r) === 'Loop');
  expect(loop()?.hidden).toBe(false);
  loop()?.click();
  await Promise.resolve();
  expect(model.loops).toBe(true);
  expect(p.q<HTMLVideoElement>('video').loop).toBe(true);
  expect(loop()?.getAttribute('aria-checked')).toBe('true');
  loop()?.click();
  await Promise.resolve();
  expect(model.loops).toBe(false);
  p.dispose();
});

test('the sleep timer pauses the video when its minutes run out, and set to the end of the video plays nothing next', async () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  p.play().click();
  const rows = () => [...document.querySelectorAll<HTMLElement>('.bl-menu-item')];
  const text = (r: HTMLElement | undefined) => r?.querySelector('.bl-menu-text')?.textContent ?? '';
  const choose = async (row: string) => {
    p.q<HTMLButtonElement>('.bl-video-settings').click();
    await Promise.resolve();
    rows()
      .find((r) => text(r).startsWith('Sleep timer'))
      ?.click();
    await Promise.resolve();
    rows()
      .find((r) => text(r) === row)
      ?.click();
    await Promise.resolve();
  };
  await choose('15 minutes');
  p.q<HTMLButtonElement>('.bl-video-settings').click();
  await Promise.resolve();
  expect(text(rows().find((r) => text(r).startsWith('Sleep timer')))).toBe(
    'Sleep timer · 15 minutes',
  );
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  jest.advanceTimersByTime(14 * 60_000);
  expect(model.isPlaying).toBe(true);
  jest.advanceTimersByTime(60_000);
  expect(model.isPlaying).toBe(false);
  p.dispose();

  // The end of the video: the app's next video is not offered.
  const [on, setOn] = $signal(true);
  let went = 0;
  const second = new Model('https://x/b.mp4');
  const q = player(second, (v) => {
    own(v, 'autoplayNext', [on, setOn]);
    own(v, 'upNext', { title: 'Next one' });
    own(v, 'onAutoplayNext', () => went++);
  });
  q.play().click();
  const rowsQ = () => [...document.querySelectorAll<HTMLElement>('.bl-menu-item')];
  q.q<HTMLButtonElement>('.bl-video-settings').click();
  await Promise.resolve();
  rowsQ()
    .find((r) => text(r).startsWith('Sleep timer'))
    ?.click();
  await Promise.resolve();
  rowsQ()
    .find((r) => text(r) === 'End of video')
    ?.click();
  await Promise.resolve();
  second.$set('isPlaying', false);
  q.q<HTMLVideoElement>('video').dispatchEvent(new Event('ended'));
  expect(q.q('.bl-video-upnext').hidden).toBe(true);
  jest.advanceTimersByTime(6000);
  expect(went).toBe(0);
  q.dispose();
});

test('the controls hide 3 s after it plays and stay while it is paused; a click on the picture plays or pauses and shows them', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(false);
  p.play().click();
  jest.advanceTimersByTime(2900);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(false);
  jest.advanceTimersByTime(200);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(true);
  // A mouse's click pauses it at once and shows the controls, which stay while it is paused.
  p.root.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(model.isPlaying).toBe(false);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(false);
  jest.advanceTimersByTime(5000);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(false);
  p.root.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(model.isPlaying).toBe(true);
  p.dispose();
});

test("a touch shows the controls or hides them, never plays or pauses; on a side third after the double tap's moment", () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  p.root.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 200 }) as DOMRect;
  const tap = (x: number) => {
    const down = new MouseEvent('pointerdown', { bubbles: true });
    Object.defineProperty(down, 'pointerType', { value: 'touch' });
    p.root.dispatchEvent(down);
    p.root.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x }));
  };
  p.play().click();
  jest.advanceTimersByTime(3100);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(true);
  // The first tap in the middle shows the controls at once; it plays on.
  tap(150);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(false);
  expect(model.isPlaying).toBe(true);
  // A tap while they show hides them.
  tap(150);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(true);
  expect(model.isPlaying).toBe(true);
  // On a side third, after the double tap's moment.
  tap(20);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(true);
  jest.advanceTimersByTime(350);
  expect(p.chrome().hasAttribute('data-hidden')).toBe(false);
  expect(model.isPlaying).toBe(true);
  p.dispose();
});

test('a double click is full screen', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  let asked = 0;
  p.root.requestFullscreen = () => {
    asked++;
    return Promise.resolve();
  };
  const mouse = new MouseEvent('pointerdown', { bubbles: true });
  Object.defineProperty(mouse, 'pointerType', { value: 'mouse' });
  p.root.dispatchEvent(mouse);
  p.root.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  expect(asked).toBe(1);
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

test("waiting for data while it plays draws Bloom spinner over the middle after a moment, in the centre button's place", () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  p.play().click();
  const video = p.q<HTMLVideoElement>('video');
  video.dispatchEvent(new Event('waiting'));
  // A quick load never flashes it.
  expect(p.q('.bl-video-busy').hidden).toBe(true);
  jest.advanceTimersByTime(450);
  expect(p.q('.bl-video-busy').hidden).toBe(false);
  expect(p.chrome().hasAttribute('data-busy')).toBe(true);
  expect(p.root.getAttribute('aria-busy')).toBe('true');
  // The play island is a busy button: Bloom's spinner in its glyph's place, out of reach.
  return Promise.resolve().then(() => {
    expect(p.play().classList.contains('bl-loading')).toBe(true);
    expect(p.play().querySelector('.bl-button-spinner')).not.toBeNull();
    finishBusy(p, video);
  });
});

function finishBusy(p: ReturnType<typeof player>, video: HTMLVideoElement) {
  video.dispatchEvent(new Event('playing'));
  expect(p.q('.bl-video-busy').hidden).toBe(true);
  expect(p.chrome().hasAttribute('data-busy')).toBe(false);
  // Waiting that ends before the moment draws nothing.
  video.dispatchEvent(new Event('waiting'));
  jest.advanceTimersByTime(200);
  video.dispatchEvent(new Event('playing'));
  jest.advanceTimersByTime(400);
  expect(p.q('.bl-video-busy').hidden).toBe(true);
  p.dispose();
}

test('nothing stays in the middle at rest or paused; a click or a key pulses the glyph of what it did for a moment', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  const big = p.q<HTMLButtonElement>('.bl-video-center-play');
  const pulse = p.q('.bl-video-pulse');
  // At rest the middle holds no button (its replay is drawn only at the end) and no pulse.
  expect(big.hasAttribute('data-ended')).toBe(false);
  expect(pulse.hidden).toBe(true);
  p.root.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(model.isPlaying).toBe(true);
  expect(pulse.hidden).toBe(false);
  expect(pulse.querySelector('path')?.getAttribute('d')).toBe(PLAY_SHAPE);
  jest.advanceTimersByTime(500);
  expect(pulse.hidden).toBe(true);
  p.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }));
  expect(model.isPlaying).toBe(false);
  expect(pulse.hidden).toBe(false);
  expect(pulse.querySelector('path')?.getAttribute('d')).toBe(PAUSE_SHAPE);
  jest.advanceTimersByTime(500);
  expect(pulse.hidden).toBe(true);
  // The island plays and pauses with no pulse: it is a button of its own.
  p.play().click();
  expect(pulse.hidden).toBe(true);
  p.dispose();
});

test('`.labels` words the controls', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model, (v) => own(v, 'labels', { play: 'Reproducir', mute: 'Silenciar' }));
  expect(p.play().getAttribute('aria-label')).toBe('Reproducir');
  expect(p.q('.bl-video-mute').getAttribute('aria-label')).toBe('Silenciar');
  expect(p.q('.bl-video-full').getAttribute('aria-label')).toBe('Full screen');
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
  expect(p.root.style.getPropertyValue('--bl-video-ratio')).toBe(String(1920 / 1080));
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

test("the toolbar is Bloom's floating toolbar of glass islands: play alone, the speaker, the time, then one group", () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  const toolbar = p.q('.bl-video-toolbar');
  expect(toolbar.classList.contains('bl-bottom-toolbar')).toBe(true);
  expect(toolbar.dataset.presentation).toBe('floating');
  expect(p.play().classList.contains('bl-button-glass')).toBe(true);
  expect(p.play().classList.contains('bl-shape-circle')).toBe(true);
  expect(p.q('.bl-video-sound').classList.contains('bl-button-group')).toBe(true);
  expect(p.q('.bl-video-time-pill').classList.contains('bl-group-floating')).toBe(true);
  const group = p.q('.bl-video-tools');
  expect(group.classList.contains('bl-button-group')).toBe(true);
  // Without chapters, an autoplay binding or captions, those controls are not drawn.
  expect(p.q('.bl-video-chapter-menu').hidden).toBe(true);
  expect(p.q('.bl-video-autoplay').hidden).toBe(true);
  expect(p.q('.bl-video-captions').hidden).toBe(true);
  expect(p.q('.bl-video-settings-menu').hidden).toBe(false);
  expect(p.q('.bl-video-full').hidden).toBe(false);
  p.dispose();
});

test('each control names its key as the platform writes it', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  expect(p.play().getAttribute('aria-keyshortcuts')).toBe('K');
  expect(p.play().title).toBe(hintWithKey('Play', 'K'));
  expect(p.q('.bl-video-full').title).toBe(hintWithKey('Full screen', 'F'));
  expect(hintWithKey('Mute', 'M')).toBe('Mute (M)');
  p.dispose();
});

test('chapters split the bar and name the one playing in the pill, which lists them and seeks', async () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model, (v) =>
    own(v, 'chapters', [
      { title: 'Intro', start: 0 },
      { title: 'The build', start: 40 },
      { title: 'Outro', start: 90 },
    ]),
  );
  model.$set('duration', 100);
  model.$set('currentTime', 50);
  const segments = [...p.root.querySelectorAll<HTMLElement>('.bl-video-segment')];
  expect(segments.map((s) => s.style.flexGrow)).toEqual(['0.4', '0.5', '0.1']);
  expect(segments.map((s) => s.style.getPropertyValue('--bl-f'))).toEqual(['1', '0.2', '0']);
  const menu = p.q('.bl-video-chapter-menu');
  expect(menu.hidden).toBe(false);
  expect(p.q('.bl-video-chapter-title').textContent).toBe('The build');
  p.q<HTMLButtonElement>('.bl-video-chapter').click();
  await Promise.resolve();
  const outro = [...document.querySelectorAll<HTMLElement>('.bl-menu-item')].find(
    (r) => r.textContent === 'Outro · 1:30',
  );
  expect(outro).toBeDefined();
  outro?.click();
  expect(model.currentTime).toBe(90);
  p.dispose();
});

test("the autoplay switch shows with `.autoplayNext` and turns the app's value", () => {
  const model = new Model('https://x/a.mp4');
  const [on, setOn] = $signal(false);
  const p = player(model, (v) => own(v, 'autoplayNext', [on, setOn]));
  const toggle = p.q<HTMLButtonElement>('.bl-video-autoplay');
  expect(toggle.hidden).toBe(false);
  expect(toggle.getAttribute('role')).toBe('switch');
  expect(toggle.getAttribute('aria-label')).toBe('Autoplay');
  expect(toggle.querySelector('.bl-switch-thumb .bl-icon')).not.toBeNull();
  toggle.click();
  expect(on()).toBe(true);
  p.dispose();
});

test("a phone's width draws fewer controls; what it leaves out moves to the settings menu", () => {
  // jsdom lays nothing out: the controls' observer is told the width as a browser would.
  let observed: ((entries: { contentRect: { width: number } }[]) => void) | undefined;
  const before = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(f: typeof observed) {
      observed = f;
    }
    observe() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  const model = new Model('https://x/a.mp4');
  const [on, setOn] = $signal(true);
  const p = player(model, (v) => own(v, 'autoplayNext', [on, setOn]));
  globalThis.ResizeObserver = before;
  const chrome = { resize: (width: number) => observed?.([{ contentRect: { width } }]) };
  chrome.resize(412);
  expect(p.chrome().dataset.size).toBe('compact');
  expect(p.q('.bl-video-autoplay').hidden).toBe(true);
  expect(p.q('.bl-video-volume').hidden).toBe(true);
  expect(p.q('.bl-video-settings-menu').hidden).toBe(false);
  chrome.resize(1200);
  expect(p.chrome().dataset.size).toBe('regular');
  expect(p.q('.bl-video-autoplay').hidden).toBe(false);
  p.dispose();
});

test("the settings button carries the picture's quality", () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  videoPlay(model);
  const video = p.q<HTMLVideoElement>('video');
  Object.defineProperty(video, 'videoHeight', { configurable: true, value: 2160 });
  Object.defineProperty(video, 'videoWidth', { configurable: true, value: 3840 });
  video.dispatchEvent(new Event('loadedmetadata'));
  return Promise.resolve().then(() => {
    expect(p.q('.bl-video-settings .bl-button-badge').textContent).toBe('4K');
    p.dispose();
  });
});

test("the model: chapters placed on the media, the bar's segments, the quality, the items for a width", () => {
  const placed = placeChapters(
    [
      { title: 'B', start: 30 },
      { title: 'A', start: 5 },
      { title: 'dup', start: 30 },
      { title: 'past', start: 200 },
    ],
    100,
  );
  expect(placed).toEqual([
    { title: 'A', start: 0, end: 30 },
    { title: 'B', start: 30, end: 100 },
  ]);
  expect(placeChapters([], 100)).toEqual([]);
  expect(placeChapters([{ title: 'A', start: 0 }], 0)[0]?.end).toBe(Number.POSITIVE_INFINITY);
  expect(chapterIndexAt(placed, 29.9)).toBe(0);
  expect(chapterIndexAt(placed, 30)).toBe(1);
  expect(chapterIndexAt([], 30)).toBe(-1);
  const bar = barSegments(placed, 45, 60, 100);
  expect(bar.map((s) => [s.share, s.played, Math.round(s.buffered * 100) / 100])).toEqual([
    [0.3, 1, 1],
    [0.7, 15 / 70, 0.43],
  ]);
  expect(barSegments([], 25, 50, 100)).toEqual([
    { title: '', start: 0, end: 100, share: 1, played: 0.25, buffered: 0.5 },
  ]);
  expect(qualityBadge(2160)).toBe('4K');
  expect(qualityBadge(1080)).toBe('HD');
  expect(qualityBadge(480)).toBeNull();
  const all = {
    chapters: true,
    autoplay: true,
    captions: true,
    cast: true,
    pictureInPicture: true,
    volumeRail: true,
  };
  expect(playerItems(1200, all)).toEqual([
    'play',
    'mute',
    'volume',
    'time',
    'chapter',
    'autoplay',
    'captions',
    'settings',
    'cast',
    'pictureInPicture',
    'fullscreen',
  ]);
  expect(playerItems(412, all)).toEqual([
    'play',
    'mute',
    'time',
    'chapter',
    'settings',
    'fullscreen',
  ]);
  expect(playerItems(320, all)).toEqual(['play', 'mute', 'time', 'settings', 'fullscreen']);
  expect(settingsExtras(playerItems(412, all), all)).toEqual([
    'autoplay',
    'pictureInPicture',
    'cast',
  ]);
  expect(settingsExtras(playerItems(1200, all), all)).toEqual([]);
  const none = {
    ...all,
    chapters: false,
    autoplay: false,
    captions: false,
    cast: false,
    volumeRail: false,
  };
  expect(playerItems(1200, none)).toEqual([
    'play',
    'mute',
    'time',
    'settings',
    'pictureInPicture',
    'fullscreen',
  ]);
});

test("a browser that refuses the sound starts it muted, and the speaker's island offers the sound back", async () => {
  const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  const before = proto.play;
  let mutedPlays = 0;
  proto.play = function (this: HTMLVideoElement) {
    if (!this.muted) return Promise.reject(new DOMException('no', 'NotAllowedError'));
    mutedPlays++;
    return Promise.resolve();
  };
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  videoPlay(model);
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  // The session plays everything muted until the next gesture; the player's own choice is untouched.
  expect(audioMuted()).toBe(true);
  expect(model.isMuted).toBe(false);
  expect(mutedPlays).toBe(1);
  const hint = p.q('.bl-video-unmute');
  expect(hint.hidden).toBe(false);
  expect(hint.textContent).toBe('Unmute');
  hint.click();
  expect(audioMuted()).toBe(false);
  expect(p.q<HTMLVideoElement>('video').muted).toBe(false);
  expect(hint.hidden).toBe(true);
  proto.play = before;
  p.dispose();
});

test("at the end with the autoplay switch on, the next video's card counts down and the app goes there; Cancel leaves the replay", () => {
  const model = new Model('https://x/a.mp4');
  const [on, setOn] = $signal(true);
  let went = 0;
  const p = player(model, (v) => {
    own(v, 'autoplayNext', [on, setOn]);
    own(v, 'upNext', { title: 'Next one', poster: 'https://x/n.jpg' });
    own(v, 'onAutoplayNext', () => went++);
  });
  videoPlay(model);
  const video = p.q<HTMLVideoElement>('video');
  video.dispatchEvent(new Event('pause'));
  model.$set('isPlaying', false);
  video.dispatchEvent(new Event('ended'));
  const layer = p.q('.bl-video-upnext');
  expect(layer.hidden).toBe(false);
  expect(p.q('.bl-video-upnext-title').textContent).toBe('Next one');
  expect(p.q('.bl-video-upnext-label').textContent).toBe('Up next');
  jest.advanceTimersByTime(4900);
  expect(went).toBe(0);
  jest.advanceTimersByTime(200);
  expect(went).toBe(1);
  expect(layer.hidden).toBe(true);
  p.dispose();

  // Cancel: no next video; the centre button is the replay.
  const second = new Model('https://x/b.mp4');
  let again = 0;
  const q = player(second, (v) => {
    own(v, 'autoplayNext', [on, setOn]);
    own(v, 'upNext', { title: 'Next one' });
    own(v, 'onAutoplayNext', () => again++);
  });
  videoPlay(second);
  second.$set('isPlaying', false);
  q.q<HTMLVideoElement>('video').dispatchEvent(new Event('ended'));
  q.q<HTMLElement>('.bl-video-upnext > .bl-button:last-child').click();
  jest.advanceTimersByTime(6000);
  expect(again).toBe(0);
  expect(q.q('.bl-video-upnext').hidden).toBe(true);
  expect(q.q('.bl-video-center-play').hasAttribute('data-ended')).toBe(true);
  expect(q.q('.bl-video-center-play').getAttribute('aria-label')).toBe('Replay');
  q.dispose();

  // Off: it just ends.
  setOn(false);
  const third = new Model('https://x/c.mp4');
  const r = player(third, (v) => {
    own(v, 'autoplayNext', [on, setOn]);
    own(v, 'upNext', { title: 'Next one' });
    own(v, 'onAutoplayNext', () => again++);
  });
  videoPlay(third);
  third.$set('isPlaying', false);
  r.q<HTMLVideoElement>('video').dispatchEvent(new Event('ended'));
  expect(r.q('.bl-video-upnext').hidden).toBe(true);
  r.dispose();
});

test("at the end with no next video counting down, the end screen offers the app's suggestions and the replay", () => {
  const model = new Model('https://x/a.mp4');
  const [on, setOn] = $signal(false);
  const went: number[] = [];
  const p = player(model, (v) => {
    own(v, 'autoplayNext', [on, setOn]);
    own(v, 'upNext', { title: 'One' });
    own(v, 'onAutoplayNext', () => {});
    own(v, 'endScreen', [
      { title: 'One', poster: 'https://x/1.jpg' },
      { title: 'Two' },
      { title: 'Three' },
      { title: 'Four' },
      { title: 'Five' },
    ]);
    own(v, 'onEndScreen', (i: number) => went.push(i));
  });
  const layer = p.q('.bl-video-endscreen');
  expect(layer.hidden).toBe(true);
  videoPlay(model);
  model.$set('isPlaying', false);
  p.q<HTMLVideoElement>('video').dispatchEvent(new Event('ended'));
  // Autoplay is off: no countdown, the end screen with four of them on a wide player.
  expect(p.q('.bl-video-upnext').hidden).toBe(true);
  expect(layer.hidden).toBe(false);
  const cards = [...layer.querySelectorAll<HTMLElement>('.bl-video-endscreen-card')];
  expect(cards.map((c) => c.textContent)).toEqual(['One', 'Two', 'Three', 'Four']);
  expect(cards[0]?.querySelector('img')?.getAttribute('src')).toBe('https://x/1.jpg');
  cards[1]?.click();
  expect(went).toEqual([1]);
  p.dispose();
});

test("the app's actions are buttons beside play, named, each telling its place when pressed", () => {
  const model = new Model('https://x/a.mp4');
  const went: number[] = [];
  const p = player(model, (v) => {
    own(v, 'playerActions', [
      { label: 'Replies', icon: 'M0 0h24v24H0z' },
      { label: 'Channel', icon: 'M0 0h24v24H0z' },
    ]);
    own(v, 'onPlayerAction', (i: number) => went.push(i));
  });
  const group = p.q('.bl-video-actions');
  expect(group.hidden).toBe(false);
  const buttons = [...group.querySelectorAll<HTMLElement>('.bl-video-action')];
  expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Replies', 'Channel']);
  // Beside play, before the sound.
  expect(group.previousElementSibling?.classList.contains('bl-video-play')).toBe(true);
  buttons[1]?.click();
  expect(went).toEqual([1]);
  p.dispose();
});

test("an action draws its count beside its glyph and its state as the Button's selected paint", () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model, (v) => {
    own(v, 'playerActions', [
      { label: 'Like', icon: 'M0 0h24v24H0z', count: '1.2K', on: true },
      { label: 'Save', icon: 'M0 0h24v24H0z' },
    ]);
  });
  const buttons = [...p.q('.bl-video-actions').querySelectorAll<HTMLElement>('.bl-video-action')];
  expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Like', 'Save']);
  expect(buttons[0]?.querySelector('.bl-video-action-count')?.textContent).toBe('1.2K');
  expect(buttons[1]?.querySelector('.bl-video-action-count')).toBeNull();
  expect(buttons[0]?.getAttribute('aria-pressed')).toBe('true');
  expect(buttons[1]?.getAttribute('aria-pressed')).not.toBe('true');
  p.dispose();
});

test('a skip range offers its button only while the playhead is inside it, and a press goes to its end', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model, (v) =>
    own(v, 'skipRanges', [{ start: 10, end: 95, label: 'Skip intro' }]),
  );
  model.$set('duration', 600);
  model.$set('currentTime', 5);
  const layer = p.q('.bl-video-skip');
  expect(layer.hidden).toBe(true);
  model.$set('currentTime', 10);
  expect(layer.hidden).toBe(false);
  const button = layer.querySelector<HTMLElement>('.bl-button')!;
  expect(button.getAttribute('aria-label')).toBe('Skip intro');
  expect(button.textContent).toContain('Skip intro');
  // A layer of the player's own, not of the chrome: it stays while the chrome hides.
  expect(layer.parentElement).toBe(p.root);
  // A press is the skip's, never the picture's play or pause.
  button.click();
  expect(model.currentTime).toBe(95);
  expect(model.isPlaying).toBe(false);
  expect(layer.hidden).toBe(true);
  // Back inside it once the seek has settled (a scrub back, the arrows): offered again.
  jest.advanceTimersByTime(400);
  model.$set('currentTime', 94.9);
  expect(layer.hidden).toBe(false);
  own(p.root, 'skipRanges', []);
  expect(layer.hidden).toBe(true);
  p.dispose();
});

test('the skip model: inside from its start up to its end, never a range that ends first, never past the media', () => {
  const intro = { start: 12, end: 95, label: 'Skip intro' };
  expect(skipRangeAt([intro], 11.9, 600)).toBeNull();
  expect(skipRangeAt([intro], 12, 600)).toBe(intro);
  expect(skipRangeAt([intro], 94.99, 600)).toBe(intro);
  expect(skipRangeAt([intro], 95, 600)).toBeNull();
  expect(skipRangeAt([{ start: 30, end: 30, label: 'x' }], 30, 600)).toBeNull();
  expect(skipRangeAt([{ start: 30, end: 20, label: 'x' }], 25, 600)).toBeNull();
  expect(skipRangeAt([{ start: 700, end: 800, label: 'x' }], 750, 600)).toBeNull();
  // Before the length is known the range stands; the first one the playhead is in wins.
  const recap = { start: 0, end: 30, label: 'Skip recap' };
  expect(skipRangeAt([recap, { ...intro, start: 20 }], 25, 0)).toBe(recap);
  expect(skipRangeAt(null, 25, 0)).toBeNull();
  expect(skipTarget(intro, 600)).toBe(95);
  expect(skipTarget({ ...intro, end: 900 }, 600)).toBe(600);
  expect(skipTarget(intro, 0)).toBe(95);
});

test('the player draws its ring only when Tab brings focus to it, never after Space or a click', () => {
  const model = new Model('https://x/a.mp4');
  const p = player(model);
  p.root.focus();
  p.root.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
  expect(model.isPlaying).toBe(true);
  expect(p.root.hasAttribute('data-focus-ring')).toBe(false);
  // Space is the player's: the page does not scroll.
  const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
  p.root.dispatchEvent(space);
  expect(space.defaultPrevented).toBe(true);
  p.root.blur();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  p.root.focus();
  expect(p.root.hasAttribute('data-focus-ring')).toBe(true);
  p.root.blur();
  expect(p.root.hasAttribute('data-focus-ring')).toBe(false);
  // A control pressed with the pointer gives focus back to the player.
  document.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  const full = p.q<HTMLButtonElement>('.bl-video-full');
  full.focus();
  full.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
  return Promise.resolve().then(() => {
    expect(document.activeElement).toBe(p.root);
    expect(p.root.hasAttribute('data-focus-ring')).toBe(false);
    p.dispose();
  });
});
