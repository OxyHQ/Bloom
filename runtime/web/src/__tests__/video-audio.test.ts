/** @jest-environment jsdom */
// The audio language of an HLS stream (`video-audio.ts`, `video-hls.ts`, `video.ts`, `video-controls.ts`): the Audio menu of the settings,
// drawn only where the stream has two or more audio renditions; switching without a reload; the reader's choice kept on the device by
// language (and the player working with storage blocked); and the track heard first (remembered language, else `.audioLanguage`, else the
// stream's default).

import { m$audioLanguage, m$captions, m$controls, mount, Observable, Video } from '../index';
import { resetAudioSession } from '../audio-session';
import {
  AUDIO_CHOICE_KEY,
  audioName,
  matchAudio,
  pickAudio,
  rememberAudio,
  rememberedAudio,
} from '../video-audio';
import { resetAlternateAudio, setHlsLoader } from '../video-hls';
import {
  setVideoDecoders,
  videoAttach,
  videoAudio,
  videoAudioLanguage,
  videoChooseAudio,
  videoChooseQuality,
  videoPlay,
} from '../video';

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

interface FakeTrack {
  name: string;
  lang: string;
  default: boolean;
}

/** hls.js as the test drives it: each instance kept, its listeners fired by hand. */
class FakeHls {
  static made: FakeHls[] = [];
  static isSupported() {
    return true;
  }
  static Events = {
    MANIFEST_PARSED: 'hlsManifestParsed',
    LEVEL_SWITCHED: 'hlsLevelSwitched',
    LEVELS_UPDATED: 'hlsLevelsUpdated',
    MEDIA_ATTACHED: 'hlsMediaAttached',
    AUDIO_TRACKS_UPDATED: 'hlsAudioTracksUpdated',
    AUDIO_TRACK_SWITCHED: 'hlsAudioTrackSwitched',
    ERROR: 'hlsError',
  } as const;
  static ErrorTypes = { NETWORK_ERROR: 'networkError', MEDIA_ERROR: 'mediaError' } as const;
  levels: { width: number; height: number; bitrate: number }[] = [];
  currentLevel = -1;
  nextLevel = -1;
  get autoLevelEnabled() {
    return this.nextLevel < 0;
  }
  audioTracks: FakeTrack[] = [];
  /** What the playlist's default track would be (hls.js picks it when nothing is set while the tracks update). */
  private heard = -1;
  /** Every index the player set. */
  audioSets: number[] = [];
  get audioTrack() {
    return this.heard;
  }
  set audioTrack(index: number) {
    this.heard = index;
    this.audioSets.push(index);
    this.emit(FakeHls.Events.AUDIO_TRACK_SWITCHED);
  }
  media: HTMLMediaElement | null = null;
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
  loadSource() {}
  attachMedia(media: HTMLMediaElement) {
    this.media = media;
    media.setAttribute('src', 'blob:hls');
    this.emit(FakeHls.Events.MEDIA_ATTACHED);
  }
  startLoad() {}
  stopLoad() {}
  recoverMediaError() {}
  destroy() {
    this.destroyed = true;
  }
  /** The playlist's audio group is known: as hls.js does, the default track is heard unless the handler set another one. */
  offer(tracks: FakeTrack[]) {
    this.audioTracks = tracks;
    this.heard = -1;
    this.emit(FakeHls.Events.AUDIO_TRACKS_UPDATED, { audioTracks: tracks });
    if (this.heard === -1) {
      this.heard = Math.max(
        0,
        tracks.findIndex((t) => t.default),
      );
      this.emit(FakeHls.Events.AUDIO_TRACK_SWITCHED);
    }
  }
}

const english: FakeTrack = { name: 'English', lang: 'en', default: true };
const spanish: FakeTrack = { name: 'Español', lang: 'es', default: false };
const french: FakeTrack = { name: '', lang: 'fr', default: false };
const nameless: FakeTrack = { name: '', lang: '', default: false };

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

beforeEach(() => {
  resetAudioSession({ muted: false });
  document.body.replaceChildren();
  localStorage.clear();
  setVideoDecoders(1);
  FakeHls.made = [];
  setHlsLoader(() => Promise.resolve(FakeHls as never));
  const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  proto.canPlayType = () => '';
  Object.defineProperty(proto, 'paused', { configurable: true, get: () => true });
  proto.play = () => Promise.resolve();
  proto.pause = () => {};
  proto.load = () => {};
});

afterAll(() => setHlsLoader(null));

/** A player with Bloom's controls, playing `url`; the settings menu opens with `openSettings`. */
async function player(url = 'https://x/master.m3u8', extra?: (video: HTMLElement) => HTMLElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const model = new Model(url);
  const stop = mount(
    (() => {
      const v = m$controls(Video(model), 'automatic') as HTMLElement;
      return extra ? extra(v) : v;
    }) as never,
    host,
  );
  videoPlay(model);
  await flush();
  const hls = FakeHls.made[0] as FakeHls;
  const rows = () => [...document.querySelectorAll<HTMLElement>('.bl-menu-item')];
  const text = (r: HTMLElement | undefined) => r?.querySelector('.bl-menu-text')?.textContent;
  const visible = () => rows().filter((r) => !r.closest('[hidden]'));
  return {
    model,
    hls,
    host,
    rows,
    text,
    visible,
    labels: () => visible().map(text),
    async openSettings() {
      host.querySelector<HTMLButtonElement>('.bl-video-settings')?.click();
      await flush();
    },
    dispose() {
      stop();
      host.remove();
    },
  };
}

describe('which track plays', () => {
  const tracks = [{ lang: 'en' }, { lang: 'es-419' }, { lang: 'pt-BR' }, { lang: 'en-GB' }];

  test('a language matches the full tag first, then the primary subtag, in any case', () => {
    expect(matchAudio(tracks, 'ES-419')).toBe(1);
    expect(matchAudio(tracks, 'pt_br')).toBe(2);
    // No "es" track: the primary subtag finds the regional one; "pt-PT" finds the Brazilian track by "pt".
    expect(matchAudio(tracks, 'es')).toBe(1);
    expect(matchAudio(tracks, 'pt-PT')).toBe(2);
    // The bare tag is the closer match for a region the stream has no track of.
    expect(matchAudio(tracks, 'en-AU')).toBe(0);
    expect(matchAudio(tracks, 'en-GB')).toBe(3);
    expect(matchAudio(tracks, 'ja')).toBe(-1);
    expect(matchAudio(tracks, '')).toBe(-1);
    expect(matchAudio(tracks, null)).toBe(-1);
  });

  test('the remembered language wins over the app’s, which wins over the stream’s default (-1)', () => {
    expect(pickAudio(tracks, 'pt', 'es')).toBe(2);
    // A remembered language the stream no longer has is passed over.
    expect(pickAudio(tracks, 'ja', 'es')).toBe(1);
    expect(pickAudio(tracks, null, 'es')).toBe(1);
    expect(pickAudio(tracks, 'ja', 'ko')).toBe(-1);
    expect(pickAudio(tracks, null, undefined)).toBe(-1);
  });

  test('a row is the track’s own name, else its language, else its place', () => {
    expect(audioName({ name: 'Español', lang: 'es' }, 0, 'Audio')).toBe('Español');
    expect(audioName({ name: ' ', lang: 'fr' }, 1, 'Audio')).toBe('fr');
    expect(audioName({ name: '', lang: '' }, 2, 'Audio')).toBe('Audio 3');
  });
});

describe('the reader’s choice on the device', () => {
  test('it is kept by language, and a track with none keeps nothing', () => {
    expect(rememberedAudio()).toBeNull();
    rememberAudio('es');
    expect(rememberedAudio()).toBe('es');
    expect(JSON.parse(localStorage.getItem(AUDIO_CHOICE_KEY) as string)).toEqual({ lang: 'es' });
    rememberAudio('  ');
    expect(rememberedAudio()).toBe('es');
    localStorage.setItem(AUDIO_CHOICE_KEY, '{not json');
    expect(rememberedAudio()).toBeNull();
  });

  test('a page whose storage is blocked reads and writes nothing and breaks nothing', async () => {
    const blocked = jest.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    try {
      expect(rememberedAudio()).toBeNull();
      expect(() => rememberAudio('es')).not.toThrow();
      const p = await player();
      p.hls.offer([english, spanish]);
      await flush();
      expect(videoAudio(p.model)?.tracks).toHaveLength(2);
      expect(() => videoChooseAudio(p.model, 1)).not.toThrow();
      expect(p.hls.audioTrack).toBe(1);
      p.dispose();
    } finally {
      blocked.mockRestore();
    }
  });

  test('a full storage keeps the choice for the visit and throws nothing', async () => {
    const full = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      const p = await player();
      p.hls.offer([english, spanish]);
      await flush();
      expect(() => videoChooseAudio(p.model, 1)).not.toThrow();
      expect(p.hls.audioTrack).toBe(1);
      p.dispose();
    } finally {
      full.mockRestore();
    }
  });
});

describe('the Audio menu of hls.js', () => {
  test('a stream with one audio track, or none, shows no Audio menu and reads none', async () => {
    const p = await player();
    // No audio group at all, then one track: neither lists anything.
    expect(videoAudio(p.model)).toBeNull();
    p.hls.offer([english]);
    await flush();
    expect(videoAudio(p.model)).toBeNull();
    await p.openSettings();
    expect(p.labels().some((t) => t?.startsWith('Audio'))).toBe(false);
    p.dispose();
  });

  test('with two or more it sits in the settings by Captions, each row the stream’s own name, else its language, else its place', async () => {
    const p = await player();
    p.hls.offer([english, spanish, french, nameless]);
    await flush();
    await p.openSettings();
    expect(p.labels()).toEqual(expect.arrayContaining(['Audio · English', 'Playback speed · 1×']));
    // Next to the captions: right after them in the settings' list (the Captions row is hidden while the media has none).
    const all = p.rows().map((r) => p.text(r) ?? '');
    const at = (start: string) => all.findIndex((t) => t.startsWith(start));
    expect(at('Captions')).toBeGreaterThanOrEqual(0);
    expect(at('Audio')).toBe(at('Captions') + 1);
    p.visible()
      .find((r) => p.text(r)?.startsWith('Audio'))
      ?.click();
    await flush();
    expect(p.labels()).toEqual(expect.arrayContaining(['English', 'Español', 'fr', 'Audio 4']));
    p.dispose();
  });

  test('choosing a track switches the audio on the same hls.js session: no reload, no new session, the position kept', async () => {
    const p = await player();
    const element = p.hls.media as HTMLVideoElement;
    p.hls.offer([english, spanish]);
    element.currentTime = 42;
    await flush();
    await p.openSettings();
    p.visible()
      .find((r) => p.text(r)?.startsWith('Audio'))
      ?.click();
    await flush();
    p.visible()
      .find((r) => p.text(r) === 'Español')
      ?.click();
    await flush();
    expect(p.hls.audioTrack).toBe(1);
    expect(p.hls.audioSets).toEqual([1]);
    expect(FakeHls.made).toHaveLength(1);
    expect(p.hls.destroyed).toBe(false);
    expect(element.currentTime).toBe(42);
    expect(element.getAttribute('src')).toBe('blob:hls');
    expect(videoAudio(p.model)?.current).toBe(1);
    // The summary follows the track heard.
    await p.openSettings();
    expect(p.labels()).toContain('Audio · Español');
    p.dispose();
  });

  test('it works beside the quality menu: Auto stays Auto, and a chosen rendition stays chosen', async () => {
    const p = await player();
    p.hls.levels = [
      { width: 640, height: 360, bitrate: 800_000 },
      { width: 1920, height: 1080, bitrate: 5_000_000 },
    ];
    p.hls.currentLevel = 1;
    p.hls.emit(FakeHls.Events.MANIFEST_PARSED);
    p.hls.offer([english, spanish]);
    await flush();
    videoChooseAudio(p.model, 1);
    expect(p.hls.nextLevel).toBe(-1);
    videoChooseQuality(p.model, 0);
    videoChooseAudio(p.model, 0);
    expect(p.hls.nextLevel).toBe(0);
    expect(p.hls.audioSets).toEqual([1, 0]);
    await p.openSettings();
    expect(p.labels()).toEqual(expect.arrayContaining(['Audio · English']));
    expect(p.labels().some((t) => t?.startsWith('Quality'))).toBe(true);
    p.dispose();
  });

  test('the choice is remembered by language, never by index', async () => {
    const p = await player();
    p.hls.offer([english, spanish]);
    await flush();
    videoChooseAudio(p.model, 1);
    expect(rememberedAudio()).toBe('es');
    p.dispose();
    // The next stream lists its tracks in another order: the reader still hears Spanish, and the remembered language is not rewritten.
    FakeHls.made = [];
    const q = await player('https://x/other.m3u8');
    q.hls.offer([french, english, spanish]);
    await flush();
    expect(q.hls.audioSets).toEqual([2]);
    expect(q.hls.audioTrack).toBe(2);
    q.dispose();
    expect(rememberedAudio()).toBe('es');
  });

  test('a track chosen from the menu on a stream with no language keeps nothing', async () => {
    const p = await player();
    p.hls.offer([english, nameless]);
    await flush();
    videoChooseAudio(p.model, 1);
    expect(rememberedAudio()).toBeNull();
    p.dispose();
  });

  test('the track heard first: the remembered language, else .audioLanguage (full tag, then the primary subtag), else the default', async () => {
    // Nothing remembered, nothing asked: hls.js keeps the stream’s own default track and the player sets none.
    const a = await player();
    a.hls.offer([english, spanish]);
    expect(a.hls.audioSets).toEqual([]);
    expect(a.hls.audioTrack).toBe(0);
    a.dispose();

    // The app’s language.
    FakeHls.made = [];
    const b = await player('https://x/b.m3u8', (v) => m$audioLanguage(v, 'es-419') as HTMLElement);
    b.hls.offer([english, spanish]);
    expect(b.hls.audioSets).toEqual([1]);
    b.dispose();

    // The app’s language is one the stream lacks: the default.
    FakeHls.made = [];
    const c = await player('https://x/c.m3u8', (v) => m$audioLanguage(v, 'ja') as HTMLElement);
    c.hls.offer([english, spanish]);
    expect(c.hls.audioSets).toEqual([]);
    c.dispose();

    // The reader’s choice wins over the app’s language; one the stream no longer has is passed over.
    FakeHls.made = [];
    rememberAudio('fr');
    const d = await player('https://x/d.m3u8', (v) => m$audioLanguage(v, 'es') as HTMLElement);
    d.hls.offer([english, spanish, french]);
    expect(d.hls.audioSets).toEqual([2]);
    d.dispose();
    FakeHls.made = [];
    const e = await player('https://x/e.m3u8', (v) => m$audioLanguage(v, 'es') as HTMLElement);
    e.hls.offer([english, spanish]);
    expect(e.hls.audioSets).toEqual([1]);
    e.dispose();
  });

  test('the language is set once as the tracks are first known: a later group update never overrides the reader', async () => {
    const p = await player();
    videoAudioLanguage(p.model, 'es');
    p.hls.offer([english, spanish]);
    expect(p.hls.audioSets).toEqual([1]);
    videoChooseAudio(p.model, 0);
    p.hls.offer([english, spanish]);
    expect(p.hls.audioSets).toEqual([1, 0]);
    p.dispose();
  });

  test('a file the browser plays itself, and an HLS stream hls.js reads without audio groups, have no Audio menu', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const model = new Model('https://x/a.mp4');
    const stop = mount((() => m$controls(Video(model), 'automatic')) as never, host);
    videoPlay(model);
    await flush();
    expect(videoAudio(model)).toBeNull();
    videoChooseAudio(model, 1);
    stop();
    host.remove();
  });

  test('the captions are unaffected: their <track>s stay as given, and hls.js adds none of its own', async () => {
    const subs = [{ url: '/subs/en.vtt', lang: 'en', label: 'English' }];
    const p = await player('https://x/master.m3u8', (v) => m$captions(v, subs) as HTMLElement);
    const tracks = () =>
      [...p.host.querySelectorAll<HTMLTrackElement>('video track')].map((t) => [
        t.kind,
        t.srclang,
        t.label,
        t.getAttribute('src'),
      ]);
    const before = tracks();
    expect(before).toEqual([['subtitles', 'en', 'English', '/subs/en.vtt']]);
    p.hls.offer([english, spanish]);
    await flush();
    videoChooseAudio(p.model, 1);
    await flush();
    expect(tracks()).toEqual(before);
    // hls.js's own subtitle and caption controllers stay off: a playlist's embedded captions never reach the Captions menu.
    expect(p.hls.config).toEqual(
      expect.objectContaining({
        enableWebVTT: false,
        enableIMSC1: false,
        enableCEA708Captions: false,
      }),
    );
    p.dispose();
  });
});

describe('the Audio menu where the browser plays HLS itself (Safari)', () => {
  type Spec = { label: string; language: string; enabled: boolean };

  /** An `AudioTrackList` as Safari has it, on every media element: tracks with `enabled`, their events. */
  function safariTracks(list: Spec[]) {
    const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
    const made = new WeakMap<object, unknown>();
    Object.defineProperty(proto, 'audioTracks', {
      configurable: true,
      get(this: HTMLMediaElement) {
        let tracks = made.get(this);
        if (!tracks) {
          const bus = new EventTarget();
          tracks = Object.assign(
            list.map((t) => ({ ...t })),
            {
              addEventListener: bus.addEventListener.bind(bus),
              removeEventListener: bus.removeEventListener.bind(bus),
            },
          );
          made.set(this, tracks);
        }
        return tracks;
      },
    });
    return () => {
      Reflect.deleteProperty(proto, 'audioTracks');
    };
  }

  async function native(list: Spec[], language: string | null = null) {
    const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
    proto.canPlayType = () => 'maybe';
    const restore = safariTracks(list);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const model = new Model('https://x/master.m3u8');
    videoAttach(model);
    if (language) videoAudioLanguage(model, language);
    const stop = mount((() => m$controls(Video(model), 'automatic')) as never, host);
    videoPlay(model);
    await flush();
    const element = host.querySelector('video') as HTMLVideoElement;
    return {
      model,
      element,
      tracks: element.audioTracks as unknown as { enabled: boolean }[],
      host,
      dispose() {
        stop();
        restore();
        host.remove();
      },
    };
  }

  test('its audio tracks are listed, the first heard follows the app’s language, and choosing enables one and mutes the others', async () => {
    const n = await native(
      [
        { label: 'English', language: 'en', enabled: true },
        { label: 'Español', language: 'es', enabled: false },
      ],
      'es',
    );
    n.element.dispatchEvent(new Event('loadedmetadata'));
    await flush();
    expect(n.tracks.map((t) => t.enabled)).toEqual([false, true]);
    expect(videoAudio(n.model)).toEqual({
      tracks: [
        { name: 'English', lang: 'en' },
        { name: 'Español', lang: 'es' },
      ],
      current: 1,
    });
    videoChooseAudio(n.model, 0);
    expect(n.tracks.map((t) => t.enabled)).toEqual([true, false]);
    expect(rememberedAudio()).toBe('en');
    n.dispose();
  });

  test('a stream with one audio track shows no menu and keeps its track as it is', async () => {
    const n = await native([{ label: 'English', language: 'en', enabled: true }], 'es');
    n.element.dispatchEvent(new Event('loadedmetadata'));
    await flush();
    expect(videoAudio(n.model)).toBeNull();
    expect(n.tracks.map((t) => t.enabled)).toEqual([true]);
    n.dispose();
  });

  test('a browser with no audioTracks has no Audio menu', async () => {
    const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
    proto.canPlayType = () => 'maybe';
    const model = new Model('https://x/master.m3u8');
    videoAttach(model);
    videoPlay(model);
    await flush();
    expect(videoAudio(model)).toBeNull();
  });
});

describe('a browser that plays HLS itself but lists no audio tracks (Chrome’s own player)', () => {
  const playlist = (media: string[]) =>
    ['#EXTM3U', ...media, '#EXT-X-STREAM-INF:BANDWIDTH=800000,AUDIO="a"', 'v0/index.m3u8'].join(
      '\n',
    );
  const alt = (name: string, lang: string) =>
    `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="${name}",LANGUAGE="${lang}",URI="${lang}/index.m3u8"`;
  const original = globalThis.fetch;

  beforeEach(() => {
    resetAlternateAudio();
    (window.HTMLMediaElement.prototype as unknown as Record<string, unknown>).canPlayType = () =>
      'maybe';
  });
  afterEach(() => {
    globalThis.fetch = original;
  });

  const serve = (text: string) => {
    globalThis.fetch = jest.fn(() =>
      Promise.resolve({ text: () => Promise.resolve(text) }),
    ) as never;
  };

  test('a playlist with two audio renditions is played by hls.js from where it was, and lists them', async () => {
    serve(playlist([alt('English', 'en'), alt('Español', 'es')]));
    const model = new Model('https://x/master.m3u8');
    videoAttach(model);
    videoPlay(model);
    await flush();
    await flush();
    expect(FakeHls.made).toHaveLength(1);
    const hls = FakeHls.made[0] as FakeHls;
    hls.offer([english, spanish]);
    expect(videoAudio(model)?.tracks).toHaveLength(2);
    videoChooseAudio(model, 1);
    expect(hls.audioTrack).toBe(1);
  });

  test('a playlist with one audio track stays with the browser, and so does one it cannot read', async () => {
    serve(playlist([alt('English', 'en')]));
    const one = new Model('https://x/one.m3u8');
    videoAttach(one);
    videoPlay(one);
    await flush();
    await flush();
    expect(FakeHls.made).toHaveLength(0);
    expect(videoAudio(one)).toBeNull();

    globalThis.fetch = jest.fn(() => Promise.reject(new TypeError('CORS'))) as never;
    const blocked = new Model('https://x/blocked.m3u8');
    videoAttach(blocked);
    videoPlay(blocked);
    await flush();
    await flush();
    expect(FakeHls.made).toHaveLength(0);
  });
});
