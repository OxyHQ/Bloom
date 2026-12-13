// The model of Bloom's player controls (`Video(…).controls(.automatic)`): what they draw from the media and the room they have, the
// same rules on every runtime (Android's `VideoControlsModel` in `VideoControls.kt`, SwiftUI's in `Video.swift`). Pure functions, so
// the three draw one player:
//
//   chapters     the media's chapters sorted, each from its start to the next one's (the last to the end), the ones at or past
//                the end dropped; with none the bar is one segment and there is no chapter pill
//   segments     each chapter's share of the bar and how much of it is played and buffered
//   quality      the badge on the settings button from the picture's height: 4K from 2160 lines, HD from 720, none under
//   skip         the stretch (`.skipRanges`) the playhead is inside, whose button seeks to its end: Skip intro
//   items        which controls the toolbar draws: a player narrower than 600 (a phone) draws play, the speaker, the time, the
//                chapter pill (from 360) and settings and full screen; a wider one every control the platform and the media
//                support. What the compact toolbar leaves out is in the settings menu (autoplay, captions, picture in picture,
//                cast).

/** A chapter of a video (`VideoChapter(title:start:)`): its title and where it starts, in seconds from the start. */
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

/** A stretch of the video the controls offer to skip (`VideoSkipRange(start:end:label:)`, `.skipRanges([…])`): Skip intro. */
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

/** A rendition's row in the quality menu, as YouTube words it: "2160p 4K", "1080p HD", "480p". */
export function qualityLabel(height: number): string {
  const badge = qualityBadge(height);
  return badge ? `${height}p ${badge}` : `${height}p`;
}

/**
 * The quality menu's rows from a playlist's renditions: one per picture height, the highest first, each the rendition of that height with
 * the highest bitrate (its index among the renditions). Above them the menu has Auto.
 */
export function qualityRows(
  levels: readonly { readonly height: number; readonly bitrate: number }[],
): { readonly index: number; readonly height: number; readonly label: string }[] {
  const best = new Map<number, number>();
  levels.forEach((level, index) => {
    if (!(level.height > 0)) return;
    const at = best.get(level.height);
    if (at === undefined || (levels[at]?.bitrate ?? 0) < level.bitrate)
      best.set(level.height, index);
  });
  return [...best.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([height, index]) => ({ index, height, label: qualityLabel(height) }));
}

/** What the platform and the media offer: a control is drawn only for what is really there. */
export interface PlayerCapabilities {
  /** The media has chapters. */
  readonly chapters: boolean;
  /** The app follows the autoplay switch (`.autoplayNext($on)`). */
  readonly autoplay: boolean;
  /** The media has captions to show. */
  readonly captions: boolean;
  /** The platform can send the video to another screen. */
  readonly cast: boolean;
  /** The platform has picture in picture and the view allows it. */
  readonly pictureInPicture: boolean;
  /** The platform sets the volume on a rail (a mouse's hover); a phone's own buttons set it elsewhere. */
  readonly volumeRail: boolean;
}

export type PlayerItem =
  | 'play'
  | 'mute'
  | 'volume'
  | 'time'
  | 'chapter'
  | 'autoplay'
  | 'captions'
  | 'settings'
  | 'cast'
  | 'pictureInPicture'
  | 'fullscreen';

/** The toolbar's items for a player `width` wide, leading first, then the trailing group's. */
export function playerItems(width: number, caps: PlayerCapabilities): PlayerItem[] {
  const compact = width < COMPACT_WIDTH;
  const items: PlayerItem[] = ['play', 'mute'];
  if (!compact && caps.volumeRail) items.push('volume');
  items.push('time');
  if (caps.chapters && (!compact || width >= CHAPTER_PILL_WIDTH)) items.push('chapter');
  if (!compact) {
    if (caps.autoplay) items.push('autoplay');
    if (caps.captions) items.push('captions');
  }
  items.push('settings');
  if (!compact) {
    if (caps.cast) items.push('cast');
    if (caps.pictureInPicture) items.push('pictureInPicture');
  }
  items.push('fullscreen');
  return items;
}

/** What the settings menu holds besides the speed (and the captions, when there are some): what the toolbar left out. */
export function settingsExtras(
  items: readonly PlayerItem[],
  caps: PlayerCapabilities,
): PlayerItem[] {
  const extras: PlayerItem[] = [];
  if (caps.autoplay && !items.includes('autoplay')) extras.push('autoplay');
  if (caps.pictureInPicture && !items.includes('pictureInPicture')) extras.push('pictureInPicture');
  if (caps.cast && !items.includes('cast')) extras.push('cast');
  return extras;
}
