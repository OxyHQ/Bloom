// The timeline model shared by the browser and native video controls.
// Ported from Bloom’s video-controls-model at 6459cbb7cd.
/** Chapter starts are expressed in seconds. */
export interface VideoChapter {
  readonly title: string;
  readonly start: number;
}

/** A chapter placed on the media: from its start to where the next one starts (the last one to the end). */
export interface PlacedChapter {
  readonly title: string;
  readonly start: number;
  readonly end: number;
}

/** A segment of the bar: its chapter, and the played and buffered parts of it (0 to 1 each). */
export interface BarSegment extends PlacedChapter {
  /** Its share of the bar (0 to 1). */
  readonly share: number;
  readonly played: number;
  readonly buffered: number;
}

/** Below this width (px, dp, pt) the player is a phone's: the compact toolbar. */
export const COMPACT_WIDTH = 600;
/** From this width the compact toolbar has room for the chapter pill. */
export const CHAPTER_PILL_WIDTH = 360;

/**
 * The chapters on a media of `duration` seconds: sorted by start, the first starting at 0, each ending where the next starts and the
 * last at the end; a chapter at or past the end, or one at the same start as the one before, is dropped. Before the length is known
 * (`duration` 0) they are kept in order, the last one open (`end` Infinity).
 */
export function placeChapters(
  chapters: readonly VideoChapter[] | null | undefined,
  duration: number,
): PlacedChapter[] {
  if (!chapters || chapters.length === 0) return [];
  const known = Number.isFinite(duration) && duration > 0;
  const sorted = chapters
    .filter((c) => Number.isFinite(c.start) && (!known || c.start < duration))
    .map((c) => ({ title: String(c.title ?? ''), start: Math.max(0, c.start) }))
    .sort((a, b) => a.start - b.start);
  const kept: { title: string; start: number }[] = [];
  for (const c of sorted) {
    if (kept.length > 0 && c.start <= (kept[kept.length - 1]?.start ?? 0)) continue;
    kept.push(c);
  }
  if (kept.length > 0 && kept[0]) kept[0] = { ...kept[0], start: 0 };
  return kept.map((c, i) => ({
    title: c.title,
    start: c.start,
    end: kept[i + 1]?.start ?? (known ? duration : Number.POSITIVE_INFINITY),
  }));
}

/** The index of the chapter `seconds` falls in (-1 with none). */
export function chapterIndexAt(chapters: readonly PlacedChapter[], seconds: number): number {
  let at = -1;
  for (let i = 0; i < chapters.length; i++) {
    if ((chapters[i]?.start ?? 0) <= seconds) at = i;
    else break;
  }
  return chapters.length > 0 ? Math.max(0, at) : -1;
}

/** A time range the viewer can skip. */
export interface VideoSkipRange {
  readonly start: number;
  readonly end: number;
  readonly label: string;
}

/**
 * The stretch the playhead at `seconds` is inside (from its start, up to but not at its end), the first one given; null with none. One
 * that ends at or before it starts, or has an end that is not a number, is never offered; once the length is known (`duration` above 0),
 * one that starts at or past the end is not either. Its button seeks to `skipTarget`.
 */
export function skipRangeAt(
  ranges: readonly VideoSkipRange[] | null | undefined,
  seconds: number,
  duration: number,
): VideoSkipRange | null {
  if (!ranges || !Number.isFinite(seconds)) return null;
  const known = Number.isFinite(duration) && duration > 0;
  for (const range of ranges) {
    const { start, end } = range;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    if (known && start >= duration) continue;
    if (seconds >= Math.max(0, start) && seconds < end) return range;
  }
  return null;
}

/** Where skipping `range` goes: its end, never past the media's end once that is known. */
export function skipTarget(range: VideoSkipRange, duration: number): number {
  return Number.isFinite(duration) && duration > 0 ? Math.min(range.end, duration) : range.end;
}

const unit = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/**
 * The bar's segments for the position `seconds` and the buffered end `buffered` of a media of `duration` seconds: one per chapter, or
 * one across the whole bar with none.
 */
export function barSegments(
  chapters: readonly PlacedChapter[],
  seconds: number,
  buffered: number,
  duration: number,
): BarSegment[] {
  const length = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const parts: readonly PlacedChapter[] =
    chapters.length > 0 && length > 0 ? chapters : [{ title: '', start: 0, end: length }];
  return parts.map((c) => {
    const span = c.end - c.start;
    return {
      ...c,
      share: length > 0 ? unit(span / length) : 1,
      played: span > 0 ? unit((seconds - c.start) / span) : 0,
      buffered: span > 0 ? unit((buffered - c.start) / span) : 0,
    };
  });
}

/** The badge on the settings button for a picture `height` lines tall: `4K`, `HD` or none. */
export function qualityBadge(height: number): string | null {
  if (!Number.isFinite(height) || height <= 0) return null;
  if (height >= 2160) return '4K';
  if (height >= 720) return 'HD';
  return null;
}

/** Override individual translated controls. */
export interface VideoLabels {
  readonly controls?: string;
  readonly close?: string;
  readonly play?: string;
  readonly pause?: string;
  readonly seek?: string;
  readonly mute?: string;
  readonly unmute?: string;
  readonly volume?: string;
  readonly fullscreen?: string;
  readonly exitFullscreen?: string;
  readonly pictureInPicture?: string;
  readonly exitPictureInPicture?: string;
  readonly playbackSpeed?: string;
  readonly skipBack?: string;
  readonly skipForward?: string;
  readonly unavailable?: string;
  readonly retry?: string;
  readonly settings?: string;
  readonly captions?: string;
  readonly captionsOff?: string;
  readonly chapters?: string;
  readonly autoplay?: string;
  readonly upNext?: string;
  readonly cancel?: string;
  readonly replay?: string;
  readonly playNext?: string;
  readonly quality?: string;
  readonly qualityAuto?: string;
  readonly loop?: string;
  readonly sleepTimer?: string;
  readonly sleepTimerOff?: string;
  readonly endOfVideo?: string;
  /** The settings' Audio menu, where the stream has more than one audio rendition (a language each), and a TV's. */
  readonly audio?: string;
}

/** Surface actions and transport labels come from the shared catalogs. */
export type VideoWords = Omit<
  Required<VideoLabels>,
  'close' | 'cancel' | 'retry' | 'play' | 'pause' | 'seek' | 'mute' | 'unmute' | 'volume'
>;
