/** @jest-environment jsdom */
// `Video` and the pool under `VideoPlayer` on the DOM (Mention's G15): one decoder by default (a player that starts takes the decoder of the one that
// played least recently), the position kept, the poster until it plays, `.muted` / `.loops` as the player's, and `.autoplay` as an observer.

import {
  $r,
  $signal,
  m$aspectRatio,
  m$autoplay,
  m$frame,
  m$loops,
  m$muted,
  m$poster,
  mount,
  Observable,
  Video,
} from '../index';
import {
  m$captions,
  m$controls,
  m$onCaption,
  m$nowPlaying,
  m$onNextVideo,
  m$onPreviousVideo,
  m$startsPictureInPictureAutomatically,
  m$scrollPosition,
  m$scrollTargetBehavior,
  m$startAt,
  VirtualList,
} from '../index';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { effect, root } from '../reactive';
import {
  cueText,
  preferredCaption,
  setVideoDecoders,
  VIDEO_PAGER_DECODERS,
  videoAttach,
  videoKeep,
  videoPager,
  videoPause,
  videoPlay,
  videoSeek,
  videoWarm,
} from '../video';
import { audioMuted, resetAudioSession } from '../audio-session';
import { afterFirstLoad, resetMediaFirstPaint } from '../media-first-paint';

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

/** The element has decoded its first frame (jsdom decodes nothing: its ready state and the event are said by hand). */
function decoded(video: HTMLVideoElement | null): void {
  if (!video) return;
  Object.defineProperty(video, 'readyState', { configurable: true, get: () => 2 });
  video.dispatchEvent(new Event('loadeddata'));
}

/** Each `element.play()`: the element, whether it was muted then, and whether it was in the page. */
let played: { element: HTMLVideoElement; muted: boolean; connected: boolean }[] = [];

beforeEach(() => {
  // A page the person touched, sound on: each test starts from the same audio session.
  resetAudioSession({ muted: false });
  played = [];
  setVideoDecoders(1);
  // jsdom has no media: the element's play and pause only flip what the pool reads.
  const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  Object.defineProperty(proto, 'paused', {
    configurable: true,
    get: () => !(proto as { _on?: boolean })._on,
  });
  proto.play = function (this: HTMLVideoElement) {
    played.push({ element: this, muted: this.muted, connected: this.isConnected });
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
  const video = host.querySelector<HTMLVideoElement>('.bl-video-el');
  expect(video).not.toBeNull();
  // The poster stays until the first frame is decoded, so a load never flashes black.
  expect(poster?.hidden).toBe(false);
  decoded(video);
  expect(poster?.hidden).toBe(true);
  dispose();
});

test('a pause keeps the paused frame: no poster over it, the same element, its source kept', async () => {
  const model = new Model('https://x/a.mp4');
  const { host, dispose } = mounted(() => Video(model, 'https://x/p.jpg'));
  const poster = host.querySelector<HTMLImageElement>('.bl-video-poster');
  videoPlay(model);
  await Promise.resolve();
  const video = host.querySelector<HTMLVideoElement>('video.bl-video-el');
  decoded(video);
  const loads = jest.fn();
  if (video) video.load = loads;
  videoPause(model);
  await Promise.resolve();
  expect(model.isPlaying).toBe(false);
  expect(poster?.hidden).toBe(true);
  expect(host.querySelector('video.bl-video-el')).toBe(video);
  expect(video?.getAttribute('src')).toBe('https://x/a.mp4');
  expect(loads).not.toHaveBeenCalled();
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
  // Not before the page's first load is done (`media-first-paint.ts`): its file would compete with the first screen's.
  expect(model.isPlaying).toBe(false);
  await afterFirstLoad();
  expect(model.isPlaying).toBe(true);
  seen[0]?.callback([{ isIntersecting: false }]);
  expect(model.isPlaying).toBe(false);
  dispose();
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = original;
});

describe('the page hidden (another tab, the app switched away, the screen off)', () => {
  let state: DocumentVisibilityState = 'visible';
  beforeAll(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  });
  afterAll(() => {
    delete (document as { visibilityState?: unknown }).visibilityState;
  });
  const show = (next: DocumentVisibilityState) => {
    state = next;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  test('pauses every video playing, and none plays again with its sound when the page shows again', () => {
    setVideoDecoders(2);
    const film = new Model('https://x/film.mp4');
    const dock = new Model('https://x/dock.mp4');
    // One source sounds at a time: the dock plays a silent loop beside the film.
    dock.isMuted = true;
    videoAttach(film);
    videoAttach(dock);
    videoKeep(dock, true);
    videoPlay(film);
    videoPlay(dock);
    expect(film.isPlaying && dock.isPlaying).toBe(true);
    show('hidden');
    expect(film.isPlaying).toBe(false);
    expect(dock.isPlaying).toBe(false);
    show('visible');
    expect(film.isPlaying).toBe(false);
    expect(dock.isPlaying).toBe(false);
    videoKeep(dock, false);
  });

  test('a video floating in picture in picture, or set to float as the page hides, plays on', () => {
    setVideoDecoders(2);
    const floating = new Model('https://x/float.mp4');
    const reel = new Model('https://x/reel.mp4');
    reel.isMuted = true;
    const one = mounted(() => Video(floating));
    const two = mounted(() => Video(reel));
    videoPlay(floating);
    videoPlay(reel);
    Object.defineProperty(document, 'pictureInPictureElement', {
      configurable: true,
      value: one.host.querySelector('video'),
    });
    two.host.querySelector('video')?.setAttribute('autopictureinpicture', '');
    show('hidden');
    expect(floating.isPlaying).toBe(true);
    expect(reel.isPlaying).toBe(true);
    show('visible');
    delete (document as { pictureInPictureElement?: unknown }).pictureInPictureElement;
    one.dispose();
    two.dispose();
    videoPause(floating);
    videoPause(reel);
  });

  test('a silent preview autoplaying on screen plays again as the page shows; one with its sound stays paused', async () => {
    const callbacks: ((e: { isIntersecting: boolean }[]) => void)[] = [];
    const original = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
      constructor(callback: (e: { isIntersecting: boolean }[]) => void) {
        callbacks.push(callback);
      }
      observe() {}
      disconnect() {}
    };
    const preview = new Model('https://x/preview.mp4');
    const { dispose } = mounted(() => m$muted(m$autoplay(Video(preview)), true));
    callbacks[0]?.([{ isIntersecting: true }]);
    await afterFirstLoad();
    expect(preview.isPlaying).toBe(true);
    show('hidden');
    expect(preview.isPlaying).toBe(false);
    show('visible');
    expect(preview.isPlaying).toBe(true);
    // With its sound, it waits for the reader.
    preview.$set('isMuted', false);
    show('hidden');
    show('visible');
    expect(preview.isPlaying).toBe(false);
    dispose();
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = original;
  });
});

test('a poster is a modifier too', () => {
  const { host, dispose } = mounted(() => m$poster(Video('https://x/a.mp4'), 'https://x/q.jpg'));
  expect(host.querySelector('.bl-video-poster')?.getAttribute('src')).toBe('https://x/q.jpg');
  dispose();
});

test('a player handed as a getter (`Video(player: player)` with the player in a `@State`) is the one drawn', async () => {
  // bloomc passes a node's value arguments as getters (`Video($r(() => player()))`): the view draws that player, not one of its own.
  const model = new Model('https://x/a.mp4');
  const [player] = $signal(model);
  const { host, dispose } = mounted(() =>
    Video(
      $r(() => player()),
      'https://x/p.jpg',
    ),
  );
  expect(host.querySelector('video')).toBeNull();
  model.$set('isMuted', true);
  videoPlay(model);
  await Promise.resolve();
  const video = host.querySelector<HTMLVideoElement>('video.bl-video-el');
  expect(video).not.toBeNull();
  expect(played).toHaveLength(1);
  expect(played[0]?.element).toBe(video);
  decoded(video);
  expect(host.querySelector<HTMLImageElement>('.bl-video-poster')?.hidden).toBe(true);
  dispose();
});

test('`videoPlay` creates the element and starts it with the sound already off when the player is muted', () => {
  const model = new Model('https://x/a.mp4');
  model.isMuted = true;
  videoAttach(model);
  videoPlay(model);
  expect(played).toHaveLength(1);
  expect(played[0]?.muted).toBe(true);
  expect(played[0]?.element.playsInline).toBe(true);
  expect(played[0]?.element.getAttribute('src')).toBe('https://x/a.mp4');
  expect(model.isPlaying).toBe(true);
});

test('a getter that gives another player swaps the picture', async () => {
  const a = new Model('https://x/a.mp4');
  const b = new Model('https://x/b.mp4');
  const [player, setPlayer] = $signal(a);
  const { host, dispose } = mounted(() => m$muted(Video($r(() => player()))));
  expect(a.isMuted).toBe(true);
  videoPlay(a);
  await Promise.resolve();
  expect(host.querySelector('video')?.getAttribute('src')).toBe('https://x/a.mp4');
  setPlayer(b);
  await Promise.resolve();
  // The new player gets what `.muted()` asked for; the old one's picture is gone until the new one plays.
  expect(b.isMuted).toBe(true);
  expect(host.querySelector('video')).toBeNull();
  videoPlay(b);
  await Promise.resolve();
  expect(host.querySelector('video')?.getAttribute('src')).toBe('https://x/b.mp4');
  dispose();
});

test('a video is positioned, so in a ZStack it paints over a blurred, scaled or faded layer drawn before it', () => {
  const sheet = (
    require('node:fs').readFileSync(
      require('node:path').join(__dirname, '../video.css'),
      'utf8',
    ) as string
  ).replace(/\/\*[\s\S]*?\*\//g, '');
  expect(sheet).toMatch(/\.bl-video \{[^}]*position: relative;/);
});

describe('a paging list keeps the videos beside the front ready', () => {
  test('in a pager three decode: the warm ones load paused, and the one swiped to starts on its own element', () => {
    videoPager(true);
    const [a, b, c] = ['a', 'b', 'c'].map((n) => new Model(`https://x/${n}.mp4`)) as [
      Model,
      Model,
      Model,
    ];
    videoWarm(a, true);
    videoWarm(b, true);
    videoPlay(a);
    const warmB = document.querySelectorAll('video');
    expect(VIDEO_PAGER_DECODERS).toBe(3);
    // `a` plays on the element it was warmed on; `b` waits paused, loading (`preload="auto"`).
    expect(played).toHaveLength(1);
    const bElement = played[0]?.element === warmB[0] ? null : undefined;
    expect(bElement).toBeUndefined();
    videoWarm(c, true);
    expect(a.isPlaying).toBe(true);
    // The swipe: `b` comes to the front and plays without a new element; `a` stays warm beside it.
    videoPause(a);
    videoPlay(b);
    expect(played).toHaveLength(2);
    const bPlayer = played[1]?.element as HTMLVideoElement;
    expect(bPlayer.preload).toBe('auto');
    expect(bPlayer.getAttribute('src')).toBe('https://x/b.mp4');
    expect(a.isPlaying).toBe(false);
    // `a` two pages away is let go; `c` keeps its decoder.
    videoWarm(a, false);
    videoPlay(c);
    expect(played[2]?.element.getAttribute('src')).toBe('https://x/c.mp4');
    for (const m of [b, c]) videoWarm(m, false);
    videoPager(false);
  });

  test('a warm player never takes another’s decoder: it waits for one to come free', () => {
    videoPager(true);
    const models = ['a', 'b', 'c', 'd'].map((n) => new Model(`https://x/${n}.mp4`));
    // Silent, so both may play at once (two with their sound would be one source too many: the audio session's test below).
    for (const m of models) m.isMuted = true;
    for (const m of models.slice(0, 3)) videoWarm(m, true);
    videoPlay(models[0] as Model);
    videoWarm(models[3] as Model, true);
    videoPlay(models[3] as Model);
    // `d` plays: it takes a decoder from a warm one that is not playing, never from `a`.
    expect(models[0]?.isPlaying).toBe(true);
    expect(models[3]?.isPlaying).toBe(true);
    for (const m of models) videoWarm(m, false);
    videoPager(false);
  });

  test('the list tells the videos in the front page and the one after it (before any page has crossed the middle, the first is the front)', async () => {
    const seen: string[] = [];
    const host = document.createElement('div');
    document.body.appendChild(host);
    const stop = mount(
      (() =>
        m$scrollTargetBehavior(
          VirtualList(
            ['a', 'b', 'c', 'd'].map((id) => ({ id })),
            ({ item }) => {
              const v = document.createElement('div');
              v.setAttribute('data-bl-warm', '');
              (v as HTMLElement & { $warm?: (on: boolean) => void }).$warm = (on) =>
                seen.push(`${item.id}:${on}`);
              return v;
            },
          ),
          'paging',
        )) as never,
      host,
    );
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(seen.sort()).toEqual(['a:true', 'b:true']);
    stop();
    expect(seen).toContain('a:false');
    host.remove();
  });

  test('the page in front is told once the scroll rests on it, never in a frame of the swipe (as Android’s settled page)', async () => {
    const observers: { callback: (e: unknown[]) => void; margin: string }[] = [];
    const original = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
      constructor(callback: (e: unknown[]) => void, options?: { rootMargin?: string }) {
        observers.push({ callback, margin: options?.rootMargin ?? '' });
      }
      observe() {}
      disconnect() {}
    };
    // A browser that says when a scroll ends.
    (window as unknown as { onscrollend: unknown }).onscrollend = null;
    const fronts: unknown[] = [];
    const host = document.createElement('div');
    document.body.appendChild(host);
    const stop = mount(
      (() =>
        m$scrollTargetBehavior(
          m$scrollPosition(
            VirtualList(
              ['a', 'b', 'c'].map((id) => ({ id })),
              ({ item }) => {
                const v = document.createElement('div');
                v.textContent = item.id;
                return v;
              },
            ),
            { id: [() => null, (id: unknown) => fronts.push(id)] },
          ),
          'paging',
        )) as never,
      host,
    );
    for (let i = 0; i < 5; i++) await Promise.resolve();
    const middle = observers.find((o) => o.margin === '-50% 0px -50% 0px');
    const rows = [...host.querySelectorAll<HTMLElement>('[data-bl-id]')];
    const crossing = (row: HTMLElement | undefined) => [{ isIntersecting: true, target: row }];
    // At rest, the first page across the middle is the front at once.
    middle?.callback(crossing(rows[0]));
    expect(fronts).toEqual(['a']);
    // A swipe: the next page crosses the middle while the scroller moves, and is told when it rests.
    document.dispatchEvent(new Event('scroll'));
    middle?.callback(crossing(rows[1]));
    expect(fronts).toEqual(['a']);
    document.dispatchEvent(new Event('scrollend'));
    expect(fronts).toEqual(['a', 'b']);
    stop();
    host.remove();
    delete (window as unknown as { onscrollend?: unknown }).onscrollend;
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = original;
  });
});

test('the poster stays until the element’s first frame is on screen (`requestVideoFrameCallback`), not only decoded', async () => {
  const proto = window.HTMLVideoElement.prototype as unknown as Record<string, unknown>;
  const frames: (() => void)[] = [];
  proto.requestVideoFrameCallback = (f: () => void) => frames.push(f);
  proto.cancelVideoFrameCallback = () => {};
  const model = new Model('https://x/a.mp4');
  const { host, dispose } = mounted(() => Video(model, 'https://x/p.jpg'));
  const poster = host.querySelector<HTMLImageElement>('.bl-video-poster');
  videoPlay(model);
  await Promise.resolve();
  const video = host.querySelector<HTMLVideoElement>('.bl-video-el');
  decoded(video);
  video?.dispatchEvent(new Event('playing'));
  // Decoded and playing, but not yet presented: the box keeps the poster rather than showing empty.
  expect(poster?.hidden).toBe(false);
  for (const f of frames.splice(0)) f();
  expect(poster?.hidden).toBe(true);
  dispose();
  delete proto.requestVideoFrameCallback;
  delete proto.cancelVideoFrameCallback;
});

test('a player given up hands its element to the next player as a new one: no source, track, attribute or sound of its own left', async () => {
  const a = new Model('https://x/a.mp4');
  const b = new Model('https://x/b.mp4');
  const { host, dispose } = mounted(() =>
    m$captions(Video(a), [{ url: '/subs/en.vtt', lang: 'en' }]),
  );
  videoPlay(a);
  await Promise.resolve();
  const first = host.querySelector<HTMLVideoElement>('video');
  expect(first?.querySelectorAll('track')).toHaveLength(1);
  first?.setAttribute('autopictureinpicture', '');
  // `b` takes the one decoder: `a` gives its element up, and `b` plays on it, from its own source alone.
  videoPlay(b);
  const second = played[played.length - 1]?.element;
  expect(second).toBe(first);
  expect(second?.getAttribute('src')).toBe('https://x/b.mp4');
  expect(second?.querySelectorAll('track')).toHaveLength(0);
  expect(second?.hasAttribute('autopictureinpicture')).toBe(false);
  expect(second?.className).toBe('');
  expect(host.querySelector('video')).toBeNull();
  videoPause(b);
  dispose();
});

test('`.captions` gives each element drawn a `<track>` per caption: its language, its name (else the language), none showing', async () => {
  const model = new Model('https://x/a.mp4');
  const { host, dispose } = mounted(() =>
    m$captions(Video(model), [
      { url: '/subs/en.vtt', lang: 'en', label: 'English' },
      { url: '/subs/es.vtt', lang: 'es' },
    ]),
  );
  videoPlay(model);
  await Promise.resolve();
  await Promise.resolve();
  const tracks = [...host.querySelectorAll<HTMLTrackElement>('video track')];
  expect(tracks.map((t) => [t.kind, t.srclang, t.label])).toEqual([
    ['subtitles', 'en', 'English'],
    ['subtitles', 'es', 'es'],
  ]);
  // A file of the page's own origin is read where it is.
  expect(tracks[0]?.getAttribute('src')).toBe('/subs/en.vtt');
  expect(tracks.some((t) => t.default)).toBe(false);
  dispose();
});

/** jsdom has no text tracks: each `<track>` gets one that keeps its mode, its listeners and the cues said active. */
function fakeTextTracks(): () => void {
  const proto = window.HTMLTrackElement.prototype as unknown as Record<string, unknown>;
  const made = new WeakMap<object, unknown>();
  Object.defineProperty(proto, 'track', {
    configurable: true,
    get(this: HTMLTrackElement) {
      let t = made.get(this);
      if (!t) {
        const target = new EventTarget() as EventTarget & { mode: string; activeCues: unknown[] };
        target.mode = 'disabled';
        target.activeCues = [];
        made.set(this, target);
        t = target;
      }
      return t;
    },
  });
  // And each element's list of them, which says when one's mode changed (jsdom's is a bare array).
  const media = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  const lists = new WeakMap<object, EventTarget>();
  const own = Object.getOwnPropertyDescriptor(media, 'textTracks');
  Object.defineProperty(media, 'textTracks', {
    configurable: true,
    get(this: HTMLMediaElement) {
      let list = lists.get(this);
      if (!list) {
        list = new EventTarget();
        lists.set(this, list);
      }
      return list;
    },
  });
  return () => {
    delete proto.track;
    delete media.textTracks;
    if (own) Object.defineProperty(media, 'textTracks', own);
  };
}

test('preferredCaption: the same tag, else the same language, else the first', () => {
  expect(preferredCaption(['en', 'es', 'pt-BR'], ['es-419'])).toBe(1);
  expect(preferredCaption(['en', 'pt-BR'], ['pt-PT', 'en'])).toBe(1);
  expect(preferredCaption(['en', 'ES'], ['es'])).toBe(1);
  expect(preferredCaption(['en', 'fr'], ['ja'])).toBe(0);
  expect(preferredCaption([], ['en'])).toBe(-1);
});

test('cueText: the words of the cues showing, their markup left out, one per line', () => {
  const track = {
    activeCues: [{ text: '<v Nate>Hello <i>there</i>' }, { text: '  ' }, { text: 'Second' }],
  };
  expect(cueText(track as never)).toBe('Hello there\nSecond');
  expect(cueText(null)).toBe('');
});

test("`.onCaption` follows the track of the reader's language hidden and hands over the words of each cue", async () => {
  const restore = fakeTextTracks();
  const heard: string[] = [];
  const model = new Model('https://x/a.mp4');
  const { host, dispose } = mounted(() =>
    m$onCaption(
      m$captions(Video(model), [
        { url: '/subs/xx.vtt', lang: 'xx' },
        { url: '/subs/en.vtt', lang: 'en' },
      ]),
      (text: string) => heard.push(text),
    ),
  );
  videoPlay(model);
  await Promise.resolve();
  await Promise.resolve();
  const [other, mine] = [...host.querySelectorAll<HTMLTrackElement>('video track')].map(
    (t) => t.track as unknown as EventTarget & { mode: string; activeCues: unknown[] },
  );
  // jsdom's reader reads English: its track is followed, hidden (the app draws it), the other left off.
  expect(mine?.mode).toBe('hidden');
  expect(other?.mode).toBe('disabled');
  if (!mine) throw new Error('no track');
  mine.activeCues = [{ text: 'Hello' }];
  mine.dispatchEvent(new Event('cuechange'));
  mine.activeCues = [];
  mine.dispatchEvent(new Event('cuechange'));
  expect(heard).toEqual(['Hello', '']);
  dispose();
  restore();
});

test('the captions the reader turned on stay on in the next video drawn in the same view, in their language', async () => {
  const restore = fakeTextTracks();
  const first = new Model('https://x/a.mp4');
  const second = new Model('https://x/b.mp4');
  const [player, setPlayer] = $signal(first);
  const [subs, setSubs] = $signal([
    { url: '/subs/a-en.vtt', lang: 'en' },
    { url: '/subs/a-es.vtt', lang: 'es' },
  ]);
  const { host, dispose } = mounted(() => m$captions(Video($r(() => player())), subs));
  videoPlay(first);
  await Promise.resolve();
  await Promise.resolve();
  const spanish = [...host.querySelectorAll<HTMLTrackElement>('video track')][1];
  (spanish?.track as unknown as { mode: string }).mode = 'showing';
  host.querySelector('video')?.textTracks?.dispatchEvent?.(new Event('change'));
  setSubs([
    { url: '/subs/b-es.vtt', lang: 'es' },
    { url: '/subs/b-en.vtt', lang: 'en' },
  ]);
  setPlayer(second);
  videoPlay(second);
  await Promise.resolve();
  await Promise.resolve();
  const modes = [...host.querySelectorAll<HTMLTrackElement>('video track')].map((t) => [
    t.srclang,
    (t.track as unknown as { mode: string }).mode,
  ]);
  expect(modes).toEqual([
    ['es', 'showing'],
    ['en', 'disabled'],
  ]);
  dispose();
  restore();
});

test('`.startAt` starts the player there before it loads, and a new value moves it (a link to 1:23, another timestamp)', async () => {
  const [at, setAt] = $signal(83);
  const model = new Model('https://x/a.mp4');
  const { dispose } = mounted(() => m$startAt(Video(model), at));
  expect(model.currentTime).toBe(83);
  videoPlay(model);
  await Promise.resolve();
  // The element has no length yet: the position waits for it, and is what the player says it is.
  expect(model.currentTime).toBe(83);
  setAt(120);
  await Promise.resolve();
  expect(model.currentTime).toBe(120);
  dispose();
});

test('`seek(to:)` before the player has a decoder or a length is kept, and is where it starts', () => {
  const model = new Model('https://x/a.mp4');
  videoAttach(model);
  videoSeek(model, 42);
  videoPlay(model);
  expect(model.currentTime).toBe(42);
  videoSeek(model, 7);
  expect(model.currentTime).toBe(7);
});

describe('the system media controls', () => {
  const handlers = new Map<string, ((d: Record<string, unknown>) => void) | null>();
  const fake = {
    metadata: null as unknown,
    playbackState: 'none',
    positions: [] as unknown[],
    setActionHandler(action: string, h: ((d: Record<string, unknown>) => void) | null) {
      handlers.set(action, h);
    },
    setPositionState(state: unknown) {
      this.positions.push(state);
    },
  };
  beforeAll(() => {
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: fake });
    (globalThis as { MediaMetadata?: unknown }).MediaMetadata = class {
      constructor(readonly init: Record<string, unknown>) {}
    };
  });

  test('a video with `.nowPlaying` holds them while it plays: its title, artist and artwork, and the actions drive its player', async () => {
    const model = new Model('https://x/a.mp4');
    const { dispose } = mounted(() =>
      m$nowPlaying(Video(model), {
        title: 'The build',
        artist: 'Nate',
        artwork: 'https://x/p.jpg',
      }),
    );
    expect(fake.metadata).toBeNull();
    videoPlay(model);
    await Promise.resolve();
    expect((fake.metadata as { init: unknown }).init).toEqual({
      title: 'The build',
      artist: 'Nate',
      artwork: [{ src: 'https://x/p.jpg' }],
    });
    expect(fake.playbackState).toBe('playing');
    handlers.get('pause')?.({});
    expect(model.isPlaying).toBe(false);
    expect(fake.playbackState).toBe('paused');
    handlers.get('seekto')?.({ seekTime: 30 });
    expect(model.currentTime).toBe(30);
    handlers.get('play')?.({});
    expect(model.isPlaying).toBe(true);
    // No next video offered: no next action.
    expect(handlers.get('nexttrack')).toBeNull();
    dispose();
    expect(fake.metadata).toBeNull();
    expect(handlers.get('play')).toBeNull();
  });

  test("floating in picture in picture, the window's previous and next are the app's, withdrawn as it comes back", async () => {
    const model = new Model('https://x/a.mp4');
    const went: string[] = [];
    const { host, dispose } = mounted(() =>
      m$onPreviousVideo(
        m$onNextVideo(m$startsPictureInPictureAutomatically(Video(model), true), () =>
          went.push('next'),
        ),
        () => went.push('previous'),
      ),
    );
    videoPlay(model);
    await Promise.resolve();
    const video = host.querySelector<HTMLVideoElement>('.bl-video-el');
    // Chromium's own: it floats as the reader leaves while it plays.
    expect(video?.hasAttribute('autopictureinpicture')).toBe(true);
    video?.dispatchEvent(new Event('enterpictureinpicture'));
    handlers.get('nexttrack')?.({});
    handlers.get('previoustrack')?.({});
    expect(went).toEqual(['next', 'previous']);
    video?.dispatchEvent(new Event('leavepictureinpicture'));
    expect(handlers.get('nexttrack')).toBeNull();
    expect(handlers.get('previoustrack')).toBeNull();
    dispose();
  });
});

test('the next video swapped in place keeps the view, its box and so its full screen, and an autoplaying one plays at once', async () => {
  const observers: ((e: { isIntersecting: boolean }[]) => void)[] = [];
  const original = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
    constructor(callback: (e: { isIntersecting: boolean }[]) => void) {
      observers.push(callback);
    }
    observe() {}
    disconnect() {}
  };
  const [url, setUrl] = $signal('https://x/one.mp4');
  const { host, dispose } = mounted(() =>
    m$autoplay(m$controls(Video($r(() => url())), 'automatic')),
  );
  const root = host.querySelector<HTMLElement>('.bl-video') as HTMLElement;
  // Full screen is the player's own box, never the element of one source.
  let full: Element | null = null;
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => full });
  root.requestFullscreen = () => {
    full = root;
    return Promise.resolve();
  };
  observers[0]?.([{ isIntersecting: true }]);
  await afterFirstLoad();
  await Promise.resolve();
  const first = host.querySelector('video');
  expect(first?.getAttribute('src')).toBe('https://x/one.mp4');
  host.querySelector<HTMLButtonElement>('.bl-video-full')?.click();
  await Promise.resolve();
  expect(document.fullscreenElement).toBe(root);
  const plays = played.length;
  setUrl('https://x/two.mp4');
  await Promise.resolve();
  await Promise.resolve();
  // The same box, still in the page and in full screen; the new source plays in it.
  expect(host.querySelector('.bl-video')).toBe(root);
  expect(root.isConnected).toBe(true);
  expect(document.fullscreenElement).toBe(root);
  expect(played.length).toBe(plays + 1);
  expect(played[played.length - 1]?.element.getAttribute('src')).toBe('https://x/two.mp4');
  expect(root.contains(played[played.length - 1]?.element as Node)).toBe(true);
  dispose();
  full = null;
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = original;
});

describe('a video under a ceiling takes its own width (`.frame(maxHeight:)`, Mention’s single video)', () => {
  /** What `video.css` draws a capped box at in a column `column` wide: the ratio's width under the ceiling, never wider than the column. */
  function drawn(box: HTMLElement, column: number): { width: number; height: number } {
    const given = Number(box.style.getPropertyValue('--bl-video-given'));
    const natural = Number(box.style.getPropertyValue('--bl-video-ratio'));
    const k = given > 0 ? given : natural > 0 ? natural : 16 / 9;
    const cap = Number.parseFloat(box.style.getPropertyValue('--bl-video-cap'));
    const width = Math.min(column, cap * k);
    return { width: Math.round(width * 10) / 10, height: Math.round((width / k) * 10) / 10 };
  }
  const capped = (ratio?: number) =>
    mounted(() => {
      const v = m$frame(Video('https://x/a.mp4'), { minWidth: 100, maxHeight: 420 });
      return ratio === undefined ? v : m$aspectRatio(v, ratio);
    });

  test('a tall, a square and a wide video with their shape from the server: the shape from the first paint', () => {
    const cases: [number, { width: number; height: number }][] = [
      [9 / 16, { width: 236.3, height: 420 }],
      [1, { width: 388, height: 388 }],
      [16 / 9, { width: 388, height: 218.3 }],
    ];
    for (const [ratio, size] of cases) {
      const { host, dispose } = capped(ratio);
      const box = host.querySelector<HTMLElement>('.bl-video') as HTMLElement;
      expect(box.hasAttribute('data-bl-capped')).toBe(true);
      expect(box.style.getPropertyValue('--bl-video-cap')).toBe('420px');
      // The width is the stylesheet's (from the ratio), never the frame's: no width or widest of its own, its floor and ceiling kept.
      expect(box.style.width).toBe('');
      expect(box.style.maxWidth).toBe('');
      expect(box.style.minWidth).toBe('100px');
      expect(box.style.maxHeight).toBe('420px');
      expect(drawn(box, 388)).toEqual(size);
      dispose();
    }
  });

  test('a video with no shape from the server takes the video’s once it loads (16:9 until then), and the server’s wins when it has one', async () => {
    const vertical = (video: HTMLVideoElement) => {
      Object.defineProperty(video, 'videoWidth', { configurable: true, get: () => 1080 });
      Object.defineProperty(video, 'videoHeight', { configurable: true, get: () => 1920 });
      video.dispatchEvent(new Event('loadedmetadata'));
    };
    const model = new Model('https://x/tall.mp4');
    const { host, dispose } = mounted(() => m$frame(Video(model), { maxHeight: 420 }));
    const box = host.querySelector<HTMLElement>('.bl-video') as HTMLElement;
    expect(drawn(box, 388)).toEqual({ width: 388, height: 218.3 });
    videoPlay(model);
    await Promise.resolve();
    vertical(host.querySelector('video') as HTMLVideoElement);
    expect(drawn(box, 388)).toEqual({ width: 236.3, height: 420 });
    dispose();

    const given = new Model('https://x/given.mp4');
    const shaped = mounted(() => m$aspectRatio(m$frame(Video(given), { maxHeight: 420 }), 0.9));
    videoPlay(given);
    await Promise.resolve();
    vertical(shaped.host.querySelector('video') as HTMLVideoElement);
    const shapedBox = shaped.host.querySelector<HTMLElement>('.bl-video') as HTMLElement;
    expect(drawn(shapedBox, 388)).toEqual({ width: 378, height: 420 });
    shaped.dispose();
  });

  test('every shape stays inside both limits, the column and the ceiling, on a phone and a desktop column (21:9 to 9:21, and unknown)', () => {
    for (const column of [388, 336, 596]) {
      for (const ratio of [21 / 9, 16 / 9, 1, 9 / 16, 9 / 21, undefined]) {
        const { host, dispose } = capped(ratio);
        const box = host.querySelector<HTMLElement>('.bl-video') as HTMLElement;
        const { width, height } = drawn(box, column);
        expect(width).toBeLessThanOrEqual(column);
        expect(height).toBeLessThanOrEqual(420);
        // As wide as the ceiling allows, or the column: one of the two limits is met.
        expect(Math.abs(width - column) < 0.1 || Math.abs(height - 420) < 0.1).toBe(true);
        dispose();
      }
    }
  });

  test('the box that hugs it is never wider than its own parent, and a ZStack’s track is that width, not the video’s (`video.css`)', () => {
    const css = readFileSync(join(__dirname, '..', 'video.css'), 'utf8').replace(/\s+/g, ' ');
    expect(css).toContain(
      '.bl-video[data-bl-capped] { width: calc(var(--bl-video-cap) * var(--bl-video-k)); max-width: var(--bl-video-most, 100%);',
    );
    expect(css).toContain(
      ':is(.bl-z, .bl-v, .bl-h):has(> .bl-video[data-bl-capped]) { max-width: 100%; }',
    );
    expect(css).toContain(
      '.bl-z:has(> .bl-video[data-bl-capped]) { grid-template-columns: minmax(0, 1fr); }',
    );
  });

  test('a width of its own, or a height, is no ceiling: the frame draws it as any view’s', () => {
    const { host, dispose } = mounted(() =>
      m$frame(Video('https://x/a.mp4'), { width: 300, maxHeight: 420 }),
    );
    const box = host.querySelector<HTMLElement>('.bl-video') as HTMLElement;
    expect(box.hasAttribute('data-bl-capped')).toBe(false);
    expect(box.style.width).toBe('300px');
    dispose();
  });

  test('a `maxWidth` narrower than the column is the widest it may be', () => {
    const { host, dispose } = mounted(() =>
      m$frame(Video('https://x/a.mp4'), { maxWidth: 320, maxHeight: 420 }),
    );
    const box = host.querySelector<HTMLElement>('.bl-video') as HTMLElement;
    expect(box.style.getPropertyValue('--bl-video-most')).toBe('min(100%, 320px)');
    expect(box.classList.contains('bl-max-w')).toBe(false);
    dispose();
  });
});

test('a video with controls under a ceiling, built by a view, never builds that view again (the controls’ own state is not the view’s)', async () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const model = new Model('https://x/a.mp4');
  let builds = 0;
  const stop = root((dispose) => {
    // A view's build (a branch around the player): before the fix it read the controls' state, so their first write built it again, with
    // new controls that wrote again, and the page locked ("A reactive computation keeps scheduling itself").
    effect(() => {
      builds += 1;
      if (builds > 5) throw new Error('the view is built again and again');
      host.replaceChildren(
        m$aspectRatio(m$frame(m$controls(Video(model), 'automatic'), { maxHeight: 420 }), 16 / 9),
      );
    });
    return dispose;
  });
  videoPlay(model);
  await new Promise((done) => setTimeout(done, 20));
  const video = host.querySelector('video') as HTMLVideoElement;
  Object.defineProperty(video, 'videoWidth', { configurable: true, get: () => 1920 });
  Object.defineProperty(video, 'videoHeight', { configurable: true, get: () => 1080 });
  video.dispatchEvent(new Event('loadedmetadata'));
  video.dispatchEvent(new Event('waiting'));
  model.$set('duration', 10);
  model.$set('currentTime', 3);
  video.dispatchEvent(new Event('playing'));
  await new Promise((done) => setTimeout(done, 20));
  expect(builds).toBe(1);
  expect(host.querySelector('.bl-video')?.hasAttribute('data-bl-capped')).toBe(true);
  stop();
  host.remove();
});

test('a kept player is nobody else’s decoder, outside the bound, and another video with its sound supersedes it', () => {
  const kept = new Model('https://x/kept.mp4');
  const feed = new Model('https://x/feed.mp4');
  const other = new Model('https://x/other.mp4');
  videoAttach(kept);
  videoAttach(feed);
  videoAttach(other);
  const superseded = jest.fn();
  videoKeep(kept, true, superseded);
  videoPlay(kept);
  // A feed's muted loop takes a decoder of its own (the bound is one, the kept one is outside it) and does not supersede the kept one.
  feed.isMuted = true;
  feed.loops = true;
  videoPlay(feed);
  expect(kept.isPlaying).toBe(true);
  expect(feed.isPlaying).toBe(true);
  expect(superseded).not.toHaveBeenCalled();
  // A video with its sound takes the feed's decoder, never the kept one's, and supersedes it.
  videoPlay(other);
  expect(kept.isPlaying).toBe(true);
  expect(feed.isPlaying).toBe(false);
  expect(superseded).toHaveBeenCalledTimes(1);
  // Let go, it is an ordinary player: the next one to start takes its decoder.
  videoKeep(kept, false);
  videoPlay(feed);
  expect(kept.isPlaying).toBe(false);
});

test('one player in two views: the latest drawn shows its element, the same element, and gives it back as it goes', async () => {
  const model = new Model('https://x/a.mp4');
  videoAttach(model);
  videoKeep(model, true);
  const page = mounted(() => Video(model));
  videoPlay(model);
  await Promise.resolve();
  const element = page.host.querySelector<HTMLVideoElement>('.bl-video-el');
  expect(element).not.toBeNull();
  expect(element?.hasAttribute('data-bl-kept')).toBe(true);
  const [shown, setShown] = $signal(true);
  const dock = mounted(() => $r(() => (shown() ? Video(model) : null)));
  // The dock, drawn last, holds the very element (moved, never made again); the page shows nothing of it meanwhile.
  expect(dock.host.querySelector('.bl-video-el')).toBe(element);
  expect(page.host.querySelector('.bl-video-el')).toBeNull();
  expect(model.isPlaying).toBe(true);
  setShown(false);
  await Promise.resolve();
  // The dock gone, the page takes it back, still playing.
  expect(page.host.querySelector('.bl-video-el')).toBe(element);
  expect(model.isPlaying).toBe(true);
  dock.dispose();
  page.dispose();
  videoKeep(model, false);
});

test('a kept player moves to the dock once the new view is connected, without leaving the document', async () => {
  const model = new Model('https://x/page.mp4');
  videoKeep(model, true);
  const page = mounted(() => Video(model));
  videoPlay(model);
  const element = page.host.querySelector('video');
  if (!element) throw new Error('Missing page video');
  const proto = Element.prototype as unknown as { moveBefore?: unknown };
  const original = proto.moveBefore;
  const move = jest.fn(function (this: Element, node: Node, before: Node | null) {
    expect(node.isConnected && this.isConnected).toBe(true);
    this.insertBefore(node, before);
  });
  proto.moveBefore = move;
  try {
    const dock = mounted(() => Video(model));
    await Promise.resolve();
    expect(dock.host.querySelector('video')).toBe(element);
    expect(move).toHaveBeenCalledWith(element, expect.any(HTMLImageElement));
    expect(played).toHaveLength(1);
    dock.dispose();
    await Promise.resolve();
    expect(page.host.querySelector('video')).toBe(element);
    expect(model.isPlaying).toBe(true);
  } finally {
    if (original === undefined) delete proto.moveBefore;
    else proto.moveBefore = original;
    videoPause(model);
    videoKeep(model, false);
    page.dispose();
  }
});

test.each(['playing', 'paused before', 'paused during'])(
  'a kept player interrupted by a DOM move resumes only if still wanted (%s)',
  async (state) => {
    const model = new Model('https://x/page.mp4');
    videoKeep(model, true);
    const page = mounted(() => Video(model));
    videoPlay(model);
    const element = page.host.querySelector('video');
    if (!element) throw new Error('Missing page video');
    let paused = false;
    Object.defineProperty(element, 'paused', { configurable: true, get: () => paused });
    const resumed = () => {
      paused = false;
    };
    element.addEventListener('play', resumed);
    element.currentTime = 15;
    if (state === 'paused before') videoPause(model);
    const dock = mounted(() => Video(model));
    // An insertBefore move in a browser without state-preserving moves can interrupt the video after insertion.
    paused = true;
    element.dispatchEvent(new Event('pause'));
    if (state === 'paused during') videoPause(model);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    element.removeEventListener('play', resumed);
    Reflect.deleteProperty(element, 'paused');
    expect(dock.host.querySelector('video')).toBe(element);
    expect(element.currentTime).toBe(15);
    expect(model.isPlaying).toBe(state === 'playing');
    expect(played).toHaveLength(state === 'playing' ? 2 : 1);
    expect(played.every((call) => call.element === element && call.connected)).toBe(true);
    videoPause(model);
    videoKeep(model, false);
    dock.dispose();
    page.dispose();
  },
);

test('`.autoplay` does not start a video on its own for a reader who saves data, and a warm player loads nothing ahead', async () => {
  const seen: ((e: { isIntersecting: boolean }[]) => void)[] = [];
  const original = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
    constructor(callback: (e: { isIntersecting: boolean }[]) => void) {
      seen.push(callback);
    }
    observe() {}
    disconnect() {}
  };
  Object.defineProperty(navigator, 'connection', {
    configurable: true,
    get: () => ({ saveData: true }),
  });
  try {
    const model = new Model('https://x/saver.mp4');
    const { host, dispose } = mounted(() => m$autoplay(Video(model, 'https://x/saver.jpg')));
    seen[0]?.([{ isIntersecting: true }]);
    await afterFirstLoad();
    await Promise.resolve();
    expect(model.isPlaying).toBe(false);
    // Its poster stays until the reader plays it.
    expect(host.querySelector<HTMLImageElement>('.bl-video-poster')?.getAttribute('src')).toBe(
      'https://x/saver.jpg',
    );
    // A warm player would take a decoder and load its file paused: none is made.
    const warm = new Model('https://x/warm.mp4');
    videoAttach(warm);
    const made = jest.spyOn(document, 'createElement');
    videoWarm(warm, true);
    expect(made.mock.calls.filter(([tag]) => tag === 'video')).toHaveLength(0);
    made.mockRestore();
    videoWarm(warm, false);
    dispose();
  } finally {
    delete (navigator as { connection?: unknown }).connection;
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = original;
  }
});

test('the poster the page preloads (the server’s LCP hint) loads at once and first, any other lazily', () => {
  const link = document.createElement('link');
  link.rel = 'preload';
  link.setAttribute('as', 'image');
  link.href = 'https://x/lcp.jpg';
  document.head.appendChild(link);
  resetMediaFirstPaint();
  try {
    const first = mounted(() => Video('https://x/a.mp4', 'https://x/lcp.jpg'));
    const lcp = first.host.querySelector<HTMLImageElement>('.bl-video-poster');
    expect(lcp?.loading).toBe('eager');
    expect(lcp?.getAttribute('fetchpriority')).toBe('high');
    const other = mounted(() => Video('https://x/b.mp4', 'https://x/other.jpg'));
    const lazy = other.host.querySelector<HTMLImageElement>('.bl-video-poster');
    expect(lazy?.loading).toBe('lazy');
    expect(lazy?.hasAttribute('fetchpriority')).toBe(false);
    first.dispose();
    other.dispose();
  } finally {
    link.remove();
    resetMediaFirstPaint();
  }
});

describe('the first frame: the poster until it, never after it', () => {
  let frames: (() => void)[] = [];
  let pauses: HTMLVideoElement[] = [];
  const proto = window.HTMLVideoElement.prototype as unknown as Record<string, unknown>;
  const media = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  let pause: unknown;
  beforeEach(() => {
    frames = [];
    pauses = [];
    proto.requestVideoFrameCallback = (f: () => void) => frames.push(f);
    proto.cancelVideoFrameCallback = () => {};
    pause = media.pause;
    media.pause = function (this: HTMLVideoElement) {
      pauses.push(this);
      this.dispatchEvent(new Event('pause'));
    };
  });
  afterEach(() => {
    delete proto.requestVideoFrameCallback;
    delete proto.cancelVideoFrameCallback;
    media.pause = pause;
  });
  /** The browser presents the frames asked for: each `requestVideoFrameCallback` runs. */
  const present = () => {
    for (const f of frames.splice(0)) f();
  };
  const warmView = (view: Element | null, on: boolean) =>
    (view as (Element & { $warm?: (on: boolean) => void }) | null)?.$warm?.(on);

  test('a warm page beside the front puts its first frame on screen before it is shown: muted, unseen by the app, paused on it', async () => {
    const model = new Model('https://x/next.mp4');
    const { host, dispose } = mounted(() => Video(model, 'https://x/next.jpg'));
    const poster = host.querySelector<HTMLImageElement>('.bl-video-poster');
    warmView(host.querySelector('[data-bl-warm]'), true);
    const element = host.querySelector<HTMLVideoElement>('video.bl-video-el');
    expect(element?.preload).toBe('auto');
    await afterFirstLoad();
    await Promise.resolve();
    // It plays, muted, to reach a frame the browser presents; the app hears nothing of it.
    expect(played.map((p) => p.element)).toEqual([element]);
    expect(played[0]?.muted).toBe(true);
    expect(model.isPlaying).toBe(false);
    expect(poster?.hidden).toBe(false);
    present();
    // The frame is on screen: the poster goes, and the element pauses on that frame, its sound back to the app's.
    expect(poster?.hidden).toBe(true);
    expect(pauses).toContain(element);
    expect(element?.muted).toBe(false);
    expect(model.isPlaying).toBe(false);
    // The page comes to the front: the same element plays on, no new source, no `load()`.
    const loads = jest.fn();
    if (element) element.load = loads;
    videoPlay(model);
    await Promise.resolve();
    expect(host.querySelector('video.bl-video-el')).toBe(element);
    expect(element?.getAttribute('src')).toBe('https://x/next.mp4');
    expect(loads).not.toHaveBeenCalled();
    expect(poster?.hidden).toBe(true);
    videoPause(model);
    warmView(host.querySelector('[data-bl-warm]'), false);
    dispose();
  });

  test('a page played while it was still reaching its first frame plays on from there, heard, never paused', async () => {
    const model = new Model('https://x/swiped.mp4');
    const { host, dispose } = mounted(() => Video(model, 'https://x/swiped.jpg'));
    warmView(host.querySelector('[data-bl-warm]'), true);
    await afterFirstLoad();
    await Promise.resolve();
    const element = host.querySelector<HTMLVideoElement>('video.bl-video-el');
    expect(played[0]?.muted).toBe(true);
    videoPlay(model);
    present();
    expect(model.isPlaying).toBe(true);
    expect(pauses).not.toContain(element);
    expect(element?.muted).toBe(false);
    videoPause(model);
    warmView(host.querySelector('[data-bl-warm]'), false);
    dispose();
  });

  test('after the first frame a pause, a loop, a seek, buffering and a view drawn again never bring the poster back', async () => {
    const [player, setPlayer] = $signal<Model>(new Model('https://x/loop.mp4'));
    const model = player();
    model.loops = true;
    const [round, setRound] = $signal(0);
    const { host, dispose } = mounted(() =>
      Video(
        $r(() => {
          round();
          return player();
        }),
        'https://x/loop.jpg',
      ),
    );
    const poster = host.querySelector<HTMLImageElement>('.bl-video-poster');
    videoPlay(model);
    await Promise.resolve();
    const element = host.querySelector<HTMLVideoElement>('video.bl-video-el') as HTMLVideoElement;
    expect(poster?.hidden).toBe(false);
    present();
    expect(poster?.hidden).toBe(true);
    const loads = jest.fn();
    element.load = loads;
    const still = () => {
      expect(poster?.hidden).toBe(true);
      expect(host.querySelector('video.bl-video-el')).toBe(element);
      expect(element.getAttribute('src')).toBe('https://x/loop.mp4');
    };
    // The loop's restart is a seek to the start: the element seeks and plays on.
    for (const name of ['seeking', 'waiting', 'seeked', 'playing', 'timeupdate'])
      element.dispatchEvent(new Event(name));
    still();
    videoSeek(model, 3);
    element.dispatchEvent(new Event('seeking'));
    element.dispatchEvent(new Event('waiting'));
    still();
    videoPause(model);
    still();
    // The view around it drawn again with the same player (its getter read again), then the same player handed again.
    setRound(1);
    await Promise.resolve();
    still();
    setPlayer(model);
    await Promise.resolve();
    still();
    videoPlay(model);
    still();
    expect(loads).not.toHaveBeenCalled();
    videoPause(model);
    dispose();
  });

  test('a page drawn again lets its warm player go once: the list’s later word that the old view left takes no other view’s hold', async () => {
    const model = new Model('https://x/redrawn.mp4');
    const before = mounted(() => Video(model, 'https://x/redrawn.jpg'));
    const old = before.host.querySelector('[data-bl-warm]');
    warmView(old, true);
    const after = mounted(() => Video(model, 'https://x/redrawn.jpg'));
    warmView(after.host.querySelector('[data-bl-warm]'), true);
    const element = after.host.querySelector<HTMLVideoElement>('video.bl-video-el');
    expect(element).not.toBeNull();
    // The old view goes (its cleanup lets its hold go), then the list hears it left and says so.
    before.dispose();
    warmView(old, false);
    // The page drawn now still holds the player warm: its element, its source.
    expect(after.host.querySelector('video.bl-video-el')).toBe(element);
    expect(element?.getAttribute('src')).toBe('https://x/redrawn.mp4');
    warmView(after.host.querySelector('[data-bl-warm]'), false);
    expect(after.host.querySelector('video.bl-video-el')).toBeNull();
    after.dispose();
  });
});

test('the dock keeps playing as a feed video autoplays into view: the preview plays muted beside it and only a video the reader starts supersedes it', async () => {
  const seen: ((e: { isIntersecting: boolean }[]) => void)[] = [];
  const original = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
    constructor(callback: (e: { isIntersecting: boolean }[]) => void) {
      seen.push(callback);
    }
    observe() {}
    disconnect() {}
  };
  try {
    // The reader watched a video with its sound and went elsewhere: the dock keeps it, playing.
    const docked = new Model('https://x/watched.mp4');
    const superseded = jest.fn();
    const dock = mounted(() => Video(docked));
    videoKeep(docked, true, superseded);
    videoPlay(docked);
    await Promise.resolve();
    const dockElement = dock.host.querySelector<HTMLVideoElement>('video.bl-video-el');
    expect(audioMuted()).toBe(false);
    // A feed video with its sound comes into view and autoplays.
    const preview = new Model('https://x/feed.mp4');
    const [source, setSource] = $signal(preview);
    const feed = mounted(() =>
      m$autoplay(
        Video(
          $r(() => source()),
          'https://x/feed.jpg',
        ),
      ),
    );
    seen[seen.length - 1]?.([{ isIntersecting: true }]);
    await afterFirstLoad();
    await Promise.resolve();
    expect(preview.isPlaying).toBe(true);
    const feedElement = feed.host.querySelector<HTMLVideoElement>('video.bl-video-el');
    // The preview plays on its own element, muted; the dock plays on with its sound, its element where it was, never superseded.
    expect(feedElement).not.toBeNull();
    expect(feedElement).not.toBe(dockElement);
    expect(feedElement?.muted).toBe(true);
    expect(docked.isPlaying).toBe(true);
    expect(dockElement?.muted).toBe(false);
    expect(dock.host.querySelector('video.bl-video-el')).toBe(dockElement);
    expect(superseded).not.toHaveBeenCalled();
    // The visible row gets another source. Autoplay on a source change is still a preview.
    const next = new Model('https://x/next.mp4');
    setSource(next);
    await Promise.resolve();
    await Promise.resolve();
    const nextElement = feed.host.querySelector<HTMLVideoElement>('video.bl-video-el');
    expect(next.isPlaying).toBe(true);
    expect(nextElement?.muted).toBe(true);
    expect(superseded).not.toHaveBeenCalled();
    // The reader taps the feed video (its controls' play): that one is theirs now, with its sound, and the dock is told.
    videoPlay(next);
    expect(nextElement?.muted).toBe(false);
    expect(superseded).toHaveBeenCalledTimes(1);
    videoPause(next);
    videoPause(docked);
    videoKeep(docked, false);
    feed.dispose();
    dock.dispose();
  } finally {
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = original;
  }
});
