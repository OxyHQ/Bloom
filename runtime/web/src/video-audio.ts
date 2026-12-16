// The audio language of an HLS stream with more than one audio rendition (`EXT-X-MEDIA:TYPE=AUDIO`): what the player's Audio menu lists,
// which one plays first, and the choice the reader makes, kept on the device by LANGUAGE (never an index: the next stream lists its own).
//
// Which track plays at the start (`pickAudio`): the reader's remembered language if the stream still has it, else the language the app
// says (`Video(…).audioLanguage("es")`, the UI's), else the stream's own default track. A language matches a track by its full tag, then by
// its primary subtag ("pt-BR" finds "pt", "en" finds "en-GB"), without regard to case.
//
// hls.js plays the playlist where the browser has no HLS of its own (`video-hls.ts` lists its audio tracks); a browser that plays HLS itself
// (Safari) lists them on the element (`nativeAudio`). Android's track overrides and AVPlayer's media selection are the other runtimes'
// (`Video.kt`, `Video.swift`), under the same rule and the same menu.

/** An audio rendition of a stream: the name its playlist gives it (`NAME`, else what the browser knows) and its language tag (`LANGUAGE`). */
export interface VideoAudioTrack {
  readonly name: string;
  readonly lang: string;
}

/** The audio renditions of the stream playing and the one heard (-1 before one is), where the player can read them. */
export interface VideoAudio {
  readonly tracks: readonly VideoAudioTrack[];
  readonly current: number;
}

/** Where a stream's audio tracks are read and chosen: hls.js's, or the element's own (`nativeAudio`). */
export interface AudioSource {
  tracks(): readonly VideoAudioTrack[];
  /** The track heard now (-1 before one is). */
  current(): number;
  /** Plays track `index` from now on, and remembers its language on this device. */
  choose(index: number): void;
  destroy(): void;
}

/** Where the reader's choice is kept, per app (the page's origin). */
export const AUDIO_CHOICE_KEY = 'bloom.video.audio';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // A page whose storage is blocked (a private window in some browsers): the choice lasts the visit.
    return null;
  }
}

/** The language the reader chose last on this device (null when they never did, or the storage is blocked). */
export function rememberedAudio(): string | null {
  try {
    const text = storage()?.getItem(AUDIO_CHOICE_KEY);
    if (!text) return null;
    const lang = (JSON.parse(text) as { lang?: unknown } | null)?.lang;
    return typeof lang === 'string' && lang !== '' ? lang : null;
  } catch {
    return null;
  }
}

/** Keeps `lang` as the reader's choice on this device. A track without a language is never kept: there is nothing to find it by. */
export function rememberAudio(lang: string): void {
  if (!lang.trim()) return;
  try {
    storage()?.setItem(AUDIO_CHOICE_KEY, JSON.stringify({ lang }));
  } catch {
    // Full or blocked: the choice still holds for this visit.
  }
}

const normal = (tag: string | null | undefined): string =>
  (tag ?? '').trim().replace(/_/g, '-').toLowerCase();

/** The index of the track `wanted` names: its full tag, else the primary subtag (the track "en" first, then any "en-…"); -1 for none. */
export function matchAudio(
  tracks: readonly { readonly lang: string }[],
  wanted: string | null | undefined,
): number {
  const want = normal(wanted);
  if (!want) return -1;
  const full = tracks.findIndex((t) => normal(t.lang) === want);
  if (full >= 0) return full;
  const primary = want.split('-')[0] as string;
  const bare = tracks.findIndex((t) => normal(t.lang) === primary);
  if (bare >= 0) return bare;
  return tracks.findIndex((t) => (normal(t.lang).split('-')[0] as string) === primary);
}

/**
 * The track to start with: the reader's remembered language, else `preferred` (`.audioLanguage`); -1 leaves the stream's own default
 * (its `DEFAULT=YES` rendition) as it is.
 */
export function pickAudio(
  tracks: readonly { readonly lang: string }[],
  remembered: string | null,
  preferred: string | null | undefined,
): number {
  const own = matchAudio(tracks, remembered);
  return own >= 0 ? own : matchAudio(tracks, preferred);
}

/** The menu's row for a track: its name, else its language, else its place ("Audio 2"). */
export function audioName(track: VideoAudioTrack, index: number, word: string): string {
  return track.name.trim() || track.lang.trim() || `${word} ${index + 1}`;
}

/** The slice of an `AudioTrackList` (Safari's, for a playlist it plays itself) that the player drives. */
interface NativeAudioList {
  readonly length: number;
  [index: number]: { enabled: boolean; label?: string; language?: string } | undefined;
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

/**
 * The audio tracks of a playlist the browser plays itself (Safari's `audioTracks`), under the same rule: `preferred` is read once the
 * tracks are known (`.audioLanguage`), and the reader's choice enables one and mutes the others without a reload.
 */
export function nativeAudio(
  element: HTMLMediaElement,
  changed: () => void,
  preferred: () => string | null,
): AudioSource | null {
  const list = (element as unknown as { audioTracks?: NativeAudioList }).audioTracks;
  if (!list) return null;
  const read = (): VideoAudioTrack[] => {
    const out: VideoAudioTrack[] = [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      out.push({ name: t?.label ?? '', lang: t?.language ?? '' });
    }
    return out;
  };
  const current = (): number => {
    for (let i = 0; i < list.length; i++) if (list[i]?.enabled) return i;
    return -1;
  };
  const enable = (index: number) => {
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t) t.enabled = i === index;
    }
  };
  let settled = false;
  const settle = () => {
    if (settled || list.length < 2) return;
    settled = true;
    const first = pickAudio(read(), rememberedAudio(), preferred());
    if (first >= 0 && first !== current()) enable(first);
    changed();
  };
  const onTrack = () => {
    // The tracks of a playlist arrive one after another: they are all there once its metadata is.
    if (element.readyState >= 1) queueMicrotask(settle);
    changed();
  };
  const onMeta = () => settle();
  list.addEventListener?.('addtrack', onTrack);
  list.addEventListener?.('removetrack', onTrack);
  list.addEventListener?.('change', changed);
  element.addEventListener('loadedmetadata', onMeta);
  return {
    tracks: read,
    current,
    choose(index) {
      if (index < 0 || index >= list.length) return;
      enable(index);
      rememberAudio(list[index]?.language ?? '');
      changed();
    },
    destroy() {
      list.removeEventListener?.('addtrack', onTrack);
      list.removeEventListener?.('removetrack', onTrack);
      list.removeEventListener?.('change', changed);
      element.removeEventListener('loadedmetadata', onMeta);
    },
  };
}
