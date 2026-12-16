// A video's own controls on the DOM (`Video(…).controls(.automatic)`): Bloom's player, the one every platform draws (Android's
// `VideoControlsLayer` in `VideoControls.kt`, SwiftUI's in `Video.swift`), on Bloom's toolbar and its islands of glass, the base the
// app toolbars are built on (`docs/toolbar-contract.md`): a floating `BottomToolbar`, round glass buttons, `ButtonGroup`s.
//
//   chrome      over the whole picture, white on the dark palette whatever the page's scheme; a scrim only under the foot (black
//               at 56% fading to nothing over 160, or 60% of the height when that is less), so a light frame keeps the glyphs legible
//   progress    across the foot, 12 in from the sides: one segment per chapter (2 apart), each a 4 rail (6 under the pointer) with
//               its buffered part and its played part in the tint; a 12 knob in the tint at the playhead; under a mouse a bubble
//               with the time (and the chapter) over the point; a `slider` named "Playback position", its value "1:23 / 3:45"
//   toolbar     under it, a floating `BottomToolbar` (`bottom-toolbar.ts`), its islands of glass (`glass.ts`):
//                 leading   play / pause, a round island (its glyph morphs between the two); the speaker, a round island that
//                           opens into a volume rail under a mouse; the time ("0:07 / 6:14", a group holding a text); the chapter
//                           pill (its title and a chevron, opening the chapters) when the media has chapters
//                 trailing  one group: the autoplay switch (a play glyph in its knob) when the app follows it (`.autoplayNext`),
//                           captions when the media has some, settings (the speed, the captions, and what a phone's toolbar left
//                           out; a "4K" / "HD" badge from the picture's height), picture in picture where the browser has it,
//                           full screen
//               A player under 600 wide (a phone) draws fewer (`playerItems`, `video-controls-model.ts`): play, the speaker, the
//               time, the chapter pill (from 360), settings and full screen; the islands are 44 under touch.
//
// The controls show while it is paused and hide 3 s after it plays or after the last touch of them; a tap on the picture shows or
// hides them (a touch never plays or pauses: the play island does), a mouse's click plays or pauses, the pointer over it shows them. A double tap on the picture's left or right third skips ten seconds back
// or forward. With focus in the player: Space and K play or pause, ← and → skip ten seconds, F is full screen, M mutes, C turns
// the captions on or off and I is picture in picture; each button's hint names its key as the platform writes it (`chord.ts`).
// In the middle of the picture nothing stays but Bloom's spinner while it waits for data (after 400 ms, so a quick load never flashes
// it): a mouse's click or a key pulses the glyph of what it did there for a moment (YouTube's), and once it has played to its end the kit's round
// button is the replay. The browser offers no cast here: its Remote Playback
// needs the element's own cast button over the picture, which Bloom keeps off. Layout is flow: the chrome is a layer of the
// video's grid, the foot a column at its end.

import { formatChord, parseChord } from './chord';
import { el } from './core';
import { innerControl } from './inner-press';
import { BottomToolbar } from './bottom-toolbar';
import {
  GlyphMetaChevronrightpano,
  GlyphClosedCaptionFill,
  GlyphClosedCaption,
  GlyphCloseFullscreen,
  GlyphOpenInFull,
  GlyphPipExit,
  GlyphPictureInPicture,
  GlyphMetaPlay,
  GlyphRefresh,
  GlyphRemixSettings3,
  GlyphSkipNext,
  GlyphVolumeDown,
  GlyphVolumeOff,
  GlyphVolumeUp,
} from './glyphs';
import { Item, Menu, Section, Submenu } from './menu';
import { m$colorScope } from './modifiers';
import { type BloomElement, Button, Icon, Toggle } from './nodes';
import { $r, $signal, $v, type Value } from './reactive';
import { ButtonGroup } from './rows';
import { spinnerGlyph } from './spinner';
import { audioName, type VideoAudio } from './video-audio';
import {
  barSegments,
  chapterIndexAt,
  type PlacedChapter,
  type PlayerCapabilities,
  type PlayerItem,
  placeChapters,
  playerItems,
  qualityBadge,
  qualityLabel,
  qualityRows,
  settingsExtras,
  skipRangeAt,
  skipTarget,
  type VideoChapter,
  type VideoSkipRange,
} from './video-controls-model';

export type { VideoChapter, VideoSkipRange } from './video-controls-model';

/** The words the controls say, each replaceable by `.labels({ … })` (English by default). */
export interface VideoLabels {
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
  readonly cast?: string;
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
  /** The picture-in-picture window's previous and next (`.onPreviousVideo`, `.onNextVideo`; Android draws them with these names). */
  readonly previous?: string;
  readonly next?: string;
  /** The settings' Audio menu, where the stream has more than one audio rendition (a language each), and a TV's. */
  readonly audio?: string;
}

export const VIDEO_WORDS: Required<VideoLabels> = {
  play: 'Play',
  pause: 'Pause',
  seek: 'Playback position',
  mute: 'Mute',
  unmute: 'Unmute',
  volume: 'Volume',
  fullscreen: 'Full screen',
  exitFullscreen: 'Exit full screen',
  pictureInPicture: 'Picture in picture',
  exitPictureInPicture: 'Exit picture in picture',
  playbackSpeed: 'Playback speed',
  skipBack: 'Back 10 seconds',
  skipForward: 'Forward 10 seconds',
  unavailable: 'Video unavailable',
  retry: 'Retry',
  settings: 'Settings',
  captions: 'Captions',
  captionsOff: 'Off',
  chapters: 'Chapters',
  autoplay: 'Autoplay',
  cast: 'Cast',
  upNext: 'Up next',
  cancel: 'Cancel',
  replay: 'Replay',
  playNext: 'Play now',
  quality: 'Quality',
  qualityAuto: 'Auto',
  loop: 'Loop',
  sleepTimer: 'Sleep timer',
  sleepTimerOff: 'Off',
  endOfVideo: 'End of video',
  previous: 'Previous',
  next: 'Next',
  audio: 'Audio',
};

/** The next video the app offers when this one ends (`VideoUpNext(title:poster:)`). */
/**
 * An app's action in the control bar (`VideoAction(label:icon:count:on:)`, `.playerActions([…])`), beside play: its name (what assistive
 * technology reads), its glyph, the count drawn beside it and its state (liked, saved), the Button's selected paint.
 */
export interface VideoAction {
  readonly label: string;
  readonly icon: string;
  readonly count?: string | null;
  readonly on?: boolean;
}

export interface VideoUpNext {
  readonly title: string;
  readonly poster?: string | { readonly absoluteString: string } | null;
}

/** How long the countdown to the next video runs, in seconds. */
export const UP_NEXT_SECONDS = 5;

/** The sleep timer's choices in minutes (YouTube's); the menu also has Off and the end of the video. */
export const SLEEP_MINUTES = [10, 15, 20, 30, 45, 60] as const;

/** Minutes as the sleep timer's menu writes them, in the reader's language: `15 minutes`. */
export function formatMinutes(minutes: number): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'unit',
      unit: 'minute',
      unitDisplay: 'long',
    }).format(minutes);
  } catch {
    return `${minutes} min`;
  }
}

/** The most videos the end screen offers: two on a phone's player (under 600 wide), four on a wider one. */
export const END_SCREEN_COMPACT = 2;
export const END_SCREEN_REGULAR = 4;

/** A poster's address, whether the app gave a string or a URL. */
function urlOf(poster: VideoUpNext['poster']): string {
  if (poster == null) return '';
  return typeof poster === 'string' ? poster : poster.absoluteString;
}

/** The rates of the speed menu, slowest first. */
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const;
/** How long the controls stay after the last thing that showed them, while it plays. */
export const CONTROLS_HIDE_MS = 3000;
/** How long a committed seek's position is drawn before the decoder's own reports are read again. */
const SEEK_SETTLE_MS = 300;
/** Two taps this close are a double tap. */
const DOUBLE_TAP_MS = 300;
/** How long it waits for data before Bloom's spinner shows (a quick load never flashes it). */
export const BUSY_DELAY_MS = 400;
/** How long the middle's play or pause glyph pulses after a click or a key. */
export const PULSE_MS = 450;
/** What a skip, a double tap and an arrow key move by. */
export const SKIP_SECONDS = 10;

/** The keys of the player (with focus in it), as `.keyboardShortcut` declares them. */
export const VIDEO_KEYS = {
  play: 'K',
  mute: 'M',
  fullscreen: 'F',
  captions: 'C',
  pictureInPicture: 'I',
} as const;

/** A control's hint: its name and its key as the platform writes it (`Pause (K)`). */
export function hintWithKey(name: string, key: string): string {
  const chord = parseChord(key);
  return chord ? `${name} (${formatChord(chord)})` : name;
}

/** Seconds as a clock: `m:ss` under an hour, `h:mm:ss` from an hour, floored; anything not a finite positive number is `0:00`. */
export function formatClock(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** A rate as the menu writes it: `1×`, `1.25×`, `0.5×`. */
export function formatRate(rate: number): string {
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(rate)}×`;
}

/** The end of the buffered range the position is in (else the last one's end), in seconds. */
export function bufferedEnd(element: HTMLVideoElement): number {
  const ranges = element.buffered;
  if (!ranges || ranges.length === 0) return 0;
  const at = element.currentTime;
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) <= at + 0.5 && at <= ranges.end(i)) return ranges.end(i);
  }
  return ranges.end(ranges.length - 1);
}

// The play glyph and the pause glyph as two four-point shapes each, so one turns into the other point by point. The
// triangle is the play glyph's (x 8 to 19.6, its tip at y 12), cut at its middle; the bars are the pause glyph's own,
// widened to the triangle's weight (3 × 16 each: 96 units² against the triangle's 88, where a stock 2 × 14 pair has 56).
export const PLAY_SHAPE =
  'M8 4.43L13.8 8.215L13.8 15.785L8 19.57ZM13.8 8.215L19.6 12L19.6 12L13.8 15.785Z';
export const PAUSE_SHAPE = 'M6 4L9 4L9 20L6 20ZM15 4L18 4L18 20L15 20Z';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The play button's glyph: an icon box holding the morphing path. */
function playGlyph(): { box: HTMLElement; path: SVGPathElement } {
  const box = el('span', 'bl-icon bl-video-play-glyph');
  box.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', PLAY_SHAPE);
  path.setAttribute('fill', 'currentColor');
  svg.appendChild(path);
  box.appendChild(svg);
  return { box, path };
}

type Own = Record<string, (...args: never[]) => unknown>;
const call = (e: Element, name: string, ...args: unknown[]) =>
  ((e as BloomElement).$own as Own | undefined)?.[name]?.(...(args as never[]));

/**
 * A glyph button of the toolbar: Bloom's glass `Button` with an icon alone, round, the same button whether it is an island of its own or
 * stands in a group (the group's island is then its body, `nodes.css`).
 */
function glyphButton(glyph: Value<string>, className: string) {
  const icon = Icon(glyph);
  const b = Button(icon);
  b.classList.add(className);
  call(b, 'style', 'glass');
  call(b, 'shape', 'circle');
  call(b, 'iconOnly', true);
  return b;
}

/** An action with its count (`VideoAction(count:)`): its glyph and the count beside it, glass in its pill. */
function countButton(glyph: string, count: string) {
  const text = el('span', 'bl-video-action-count');
  text.textContent = count;
  const b = Button(Icon(glyph), text);
  b.classList.add('bl-video-action');
  call(b, 'style', 'glass');
  return b;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A slider of the controls (the volume rail, the progress bar): its value is dragged, clicked or stepped with keys. */
interface Track {
  readonly node: HTMLElement;
  set(value: number, max: number, buffered?: number): void;
  label(name: string): void;
}

interface TrackOptions {
  className: string;
  step: number;
  valueText: (value: number) => string;
  onPreview?: (value: number) => void;
  onCommit: (value: number) => void;
  onDrag?: (dragging: boolean) => void;
  /** The track's drawing: called with the shown value, its max and the buffered end whenever one of them changes. */
  draw?: (shown: number, max: number, buffered: number) => void;
  /** A mouse over the track (not dragging) at `value`, or null when it leaves. */
  onHover?: (value: number | null) => void;
}

function track(o: TrackOptions, ...layers: HTMLElement[]): Track {
  const node = el('div', `bl-video-track ${o.className}`);
  node.setAttribute('role', 'slider');
  node.tabIndex = 0;
  node.setAttribute('aria-valuemin', '0');
  node.append(...layers);
  let value = 0;
  let max = 0;
  let buffered = 0;
  let drag: number | null = null;
  const draw = () => {
    const shown = clamp(drag ?? value, 0, max);
    node.style.setProperty('--bl-f', String(max > 0 ? shown / max : 0));
    node.setAttribute('aria-valuemax', String(Math.round(max * 100) / 100));
    node.setAttribute('aria-valuenow', String(Math.round(shown * 100) / 100));
    node.setAttribute('aria-valuetext', o.valueText(shown));
    node.setAttribute('aria-disabled', max > 0 ? 'false' : 'true');
    o.draw?.(shown, max, buffered);
  };
  const at = (clientX: number) => {
    const r = node.getBoundingClientRect();
    return r.width > 0 && max > 0 ? clamp((clientX - r.left) / r.width, 0, 1) * max : 0;
  };
  node.addEventListener('pointerdown', (event) => {
    if (max <= 0 || event.button > 0) return;
    event.preventDefault();
    event.stopPropagation();
    node.setPointerCapture?.(event.pointerId);
    drag = at(event.clientX);
    node.dataset.dragging = '';
    o.onDrag?.(true);
    o.onPreview?.(drag);
    draw();
  });
  node.addEventListener('pointermove', (event) => {
    if (drag === null) {
      if (event.pointerType === 'mouse' && max > 0) o.onHover?.(at(event.clientX));
      return;
    }
    drag = at(event.clientX);
    o.onPreview?.(drag);
    o.onHover?.(drag);
    draw();
  });
  node.addEventListener('pointerleave', () => {
    if (drag === null) o.onHover?.(null);
  });
  const end = () => {
    if (drag === null) return;
    const to = drag;
    drag = null;
    delete node.dataset.dragging;
    o.onDrag?.(false);
    o.onHover?.(null);
    o.onCommit(to);
    draw();
  };
  node.addEventListener('pointerup', end);
  node.addEventListener('pointercancel', end);
  // A press on the rail is not a tap on the picture.
  node.addEventListener('click', (event) => event.stopPropagation());
  node.addEventListener('keydown', (event) => {
    if (max <= 0) return;
    const to =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? value + o.step
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? value - o.step
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? max
              : null;
    if (to === null) return;
    event.preventDefault();
    event.stopPropagation();
    o.onCommit(clamp(to, 0, max));
  });
  draw();
  return {
    node,
    set(v, m, b) {
      value = Number.isFinite(v) ? v : 0;
      max = Number.isFinite(m) && m > 0 ? m : 0;
      if (b !== undefined) {
        buffered = Number.isFinite(b) ? b : 0;
        node.style.setProperty('--bl-b', String(max > 0 ? clamp(buffered / max, 0, 1) : 0));
      }
      draw();
    },
    label: (name) => node.setAttribute('aria-label', name),
  };
}

/** The volume rail: a 4 rail, its fill and a 12 knob. */
function volumeRail(o: Omit<TrackOptions, 'className'>): Track {
  const rail = el('div', 'bl-video-rail');
  rail.appendChild(el('div', 'bl-video-fill'));
  const lane = el('div', 'bl-video-thumb-lane');
  lane.appendChild(el('div', 'bl-video-thumb'));
  return track({ ...o, className: 'bl-video-volume' }, rail, lane);
}

/** What the controls drive: the player of the view now, and its picture's element while it has a decoder. */
export interface ChromeHost {
  readonly root: HTMLElement;
  isPlaying(): boolean;
  currentTime(): number;
  duration(): number;
  isMuted(): boolean;
  setMuted(muted: boolean): void;
  /** The speaker pressed: the sound on or off (the app's, for every video). */
  toggleMuted(): void;
  element(): HTMLVideoElement | null;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  retry(): void;
  /** Whether picture in picture may be offered (`.allowsPictureInPicture`). */
  pictureInPicture(): boolean;
  /** Whether the browser refused to start it with sound and it plays muted instead (its autoplay policy). */
  policyMuted(): boolean;
  /** Whether it played to its end (and has not started again). */
  ended(): boolean;
  /** The playlist's renditions and the one playing, where the player reads them (hls.js); none elsewhere. */
  quality?(): {
    readonly levels: readonly { readonly height: number; readonly bitrate: number }[];
    readonly current: number;
    readonly auto: boolean;
  } | null;
  /** Plays rendition `index` from now on (-1: Auto). */
  chooseQuality?(index: number): void;
  /** The stream's audio renditions (two or more) and the one heard, where the player reads them (hls.js, Safari); none elsewhere. */
  audio?(): VideoAudio | null;
  /** Plays audio rendition `index` from now on, the position kept, and remembers its language on this device. */
  chooseAudio?(index: number): void;
  /** Whether it starts again from the beginning when it ends (the settings' Loop), and turning it. */
  loops?(): boolean;
  setLoops?(on: boolean): void;
}

/** The app's autoplay switch (`.autoplayNext($on)`): whether it is on, and turning it. */
export type AutoplayBinding = readonly [Value<boolean>, (on: boolean) => unknown];

export interface VideoChrome {
  /** The layers it adds over the picture, in order: the spinner, the controls and the unavailable message. */
  readonly layers: readonly HTMLElement[];
  /** The player's state changed (playing, position, length, sound): draws it again. */
  sync(): void;
  /** The picture's element came or went (the pool lends and takes decoders). */
  attach(element: HTMLVideoElement | null): void;
  /** Whether the video failed to load. */
  failed(failed: boolean): void;
  /** Whether it waits for data while it should be playing. */
  waiting(waiting: boolean): void;
  labels(labels: VideoLabels | null | undefined): void;
  /** The media's chapters (`.chapters([…])`). */
  chapters(chapters: readonly VideoChapter[] | null | undefined): void;
  /** The app's autoplay switch (`.autoplayNext($on)`), or none. */
  autoplayNext(binding: AutoplayBinding | null | undefined): void;
  /** The next video the app offers (`.upNext(VideoUpNext(…))`), or none. */
  upNext(next: VideoUpNext | null | undefined): void;
  /** What runs when the countdown to the next video ends, or its play is pressed (`.onAutoplayNext { … }`). */
  onAutoplayNext(action: (() => unknown) | null | undefined): void;
  /** The videos the end screen offers (`.endScreen([VideoUpNext(…)])`), or none. */
  endScreen(list: readonly VideoUpNext[] | null | undefined): void;
  /** What runs when one of the end screen's videos is pressed, with its place in the list (`.onEndScreen { index in … }`). */
  onEndScreen(action: ((index: number) => unknown) | null | undefined): void;
  /** The app's actions beside play (`.playerActions([VideoAction(…)])`), or none. */
  playerActions(list: readonly VideoAction[] | null | undefined): void;
  /** What runs when one of them is pressed, with its place in the list (`.onPlayerAction { index in … }`). */
  onPlayerAction(action: ((index: number) => unknown) | null | undefined): void;
  /** The stretches offered to skip while the playhead is in one (`.skipRanges([VideoSkipRange(…)])`), or none. */
  skipRanges(list: readonly VideoSkipRange[] | null | undefined): void;
  /** The playlist's renditions or the one playing changed, or its audio renditions: the quality and the audio menus and the badge follow. */
  levels(): void;
  /** The player's width changed (its observer; a test calls it). */
  resize(width: number): void;
  dispose(): void;
}

/** The unavailable message and its retry (`retry` is null where there are no controls: the message alone). */
export function unavailableLayer(words: () => Required<VideoLabels>, retry: (() => void) | null) {
  const layer = el('div', 'bl-video-error');
  layer.hidden = true;
  const text = el('span', 'bl-video-error-text');
  text.setAttribute('role', 'alert');
  layer.appendChild(text);
  let button: HTMLElement | null = null;
  if (retry) {
    button = Button($r(() => words().retry)) as HTMLElement;
    call(button, 'style', 'subtle');
    call(button, 'tint', 'neutral');
    call(button, 'size', 'sm');
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      retry();
    });
    layer.appendChild(button);
  }
  return {
    layer,
    words() {
      text.textContent = words().unavailable;
    },
  };
}

/** The captions the element has: its subtitle and caption tracks. */
function captionTracks(element: HTMLVideoElement | null): TextTrack[] {
  const list = element?.textTracks;
  if (!list) return [];
  const out: TextTrack[] = [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (t && (t.kind === 'subtitles' || t.kind === 'captions')) out.push(t);
  }
  return out;
}

/** Whether the pointer can hover (a mouse): the volume rail is offered then. */
function canHover(): boolean {
  const query = globalThis.matchMedia?.('(hover: hover) and (pointer: fine)');
  return query ? query.matches : true;
}

/** Builds the controls of `host`. */
export function videoChrome(host: ChromeHost): VideoChrome {
  const { root } = host;
  const [words, setWords] = $signal<Required<VideoLabels>>(VIDEO_WORDS);
  let element: HTMLVideoElement | null = null;
  let shown = true;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let scrubbing: number | null = null;
  let settle: { to: number; until: number } | null = null;
  let menusOpen = 0;
  let volume = 1;
  let failed = false;
  let waiting = false;
  let width = 0;
  let given: readonly VideoChapter[] = [];
  let chapters: PlacedChapter[] = [];
  const [rate, setRateSignal] = $signal(1);
  const [badge, setBadge] = $signal<string | null>(null);
  const [captionIndex, setCaptionIndex] = $signal(-1);
  const [captionList, setCaptionList] = $signal<readonly TextTrack[]>([]);
  const [chapterIndex, setChapterIndex] = $signal(-1);
  const [autoplay, setAutoplay] = $signal<AutoplayBinding | null>(null);
  const [soundGlyph, setSoundGlyph] = $signal<string>(GlyphVolumeUp);
  const [pipGlyph, setPipGlyph] = $signal<string>(GlyphPictureInPicture);
  const [fullGlyph, setFullGlyph] = $signal<string>(GlyphOpenInFull);
  let lastDuration = -1;

  const chrome = el('div', 'bl-video-chrome');
  // The controls are white on the dark palette whatever the page's scheme: its text, tint, lines and glass.
  m$colorScope(chrome, 'dark');
  const foot = el('div', 'bl-video-foot');

  // ---- the progress bar: a segment per chapter, the knob, the hover bubble
  const segments = el('div', 'bl-video-segments');
  const knobLane = el('div', 'bl-video-thumb-lane');
  knobLane.appendChild(el('div', 'bl-video-thumb'));
  const hoverLane = el('div', 'bl-video-hover-lane');
  const bubble = el('div', 'bl-video-preview');
  const bubbleTime = el('span', 'bl-video-preview-time');
  const bubbleChapter = el('span', 'bl-video-preview-chapter');
  bubble.append(bubbleChapter, bubbleTime);
  hoverLane.appendChild(bubble);
  hoverLane.hidden = true;
  let hovered: number | null = null;
  const drawSegments = (shown: number, max: number, buffered: number) => {
    const parts = barSegments(chapters, shown, buffered, max);
    while (segments.children.length > parts.length) segments.lastElementChild?.remove();
    while (segments.children.length < parts.length) {
      const seg = el('div', 'bl-video-segment');
      seg.append(el('div', 'bl-video-buffered'), el('div', 'bl-video-fill'));
      segments.appendChild(seg);
    }
    const hoverAt = hovered === null ? -1 : chapterIndexAt(chapters, hovered);
    parts.forEach((part, i) => {
      const seg = segments.children[i] as HTMLElement;
      seg.style.flexGrow = String(part.share);
      seg.style.setProperty('--bl-f', String(part.played));
      seg.style.setProperty('--bl-b', String(part.buffered));
      seg.toggleAttribute('data-hover', hoverAt === i || (hovered !== null && parts.length === 1));
    });
  };
  const progress = track(
    {
      className: 'bl-video-progress',
      step: SKIP_SECONDS,
      valueText: (v) => `${formatClock(v)} / ${formatClock(host.duration())}`,
      onPreview: (v) => {
        scrubbing = v;
        drawTimes();
      },
      onDrag: (dragging) => {
        if (dragging) clearTimeout(hideTimer);
        else scrubbing = null;
      },
      onCommit: (v) => seekTo(v),
      draw: drawSegments,
      onHover: (v) => {
        hovered = v;
        hoverLane.hidden = v === null;
        const d = host.duration();
        if (v !== null && d > 0) {
          progress.node.style.setProperty('--bl-h', String(v / d));
          bubbleTime.textContent = formatClock(v);
          const at = chapterIndexAt(chapters, v);
          bubbleChapter.textContent = at >= 0 ? (chapters[at]?.title ?? '') : '';
          bubbleChapter.hidden = at < 0;
        }
        drawTimes();
      },
    },
    segments,
    knobLane,
    hoverLane,
  );

  // ---- the toolbar
  const toolbar = BottomToolbar();
  call(toolbar, 'presentation', 'floating');
  toolbar.classList.add('bl-video-toolbar');

  // play / pause, its own round island
  const play = glyphButton('', 'bl-video-play');
  // While it waits for data the island is a busy button (`.loading`): Bloom's spinner in its glyph's place, out of reach.
  const [busySignal, setBusySignal] = $signal(false);
  call(play, 'loading', busySignal);
  const { box: playShape, path: playPath } = playGlyph();
  play.querySelector('.bl-button-label')?.replaceChildren(playShape);

  // the speaker and, under a mouse, its volume rail: one island
  const mute = glyphButton(soundGlyph, 'bl-video-mute');
  const level = volumeRail({
    step: 0.05,
    valueText: (v) => `${Math.round(v * 100)}%`,
    onPreview: (v) => setVolume(v),
    onCommit: (v) => setVolume(v),
  });
  // A browser that would not start it with sound started it muted (`policyMuted`): the island says so beside the speaker.
  const unmuteHint = el('span', 'bl-text bl-video-unmute');
  unmuteHint.hidden = true;
  const sound = ButtonGroup(mute, unmuteHint, level.node);
  sound.classList.add('bl-video-sound');
  call(sound, 'size', 'floating');
  call(sound, 'dividers', false);

  // the time, a pill of words
  const elapsed = el('span', 'bl-video-time');
  const length = el('span', 'bl-video-time');
  const times = el('span', 'bl-text bl-video-times');
  times.append(elapsed, length);
  const time = ButtonGroup(times);
  time.classList.add('bl-video-time-pill');
  call(time, 'size', 'floating');

  // the chapter pill and its menu
  const chapterTitle = el('span', 'bl-video-chapter-title');
  const chapterButton = Button(chapterTitle, Icon(GlyphMetaChevronrightpano));
  chapterButton.classList.add('bl-video-chapter');
  call(chapterButton, 'style', 'glass');
  const chapterRows = Section();
  call(chapterRows, 'selection', [
    $r(() => String(chapterIndex())),
    (v: string) => {
      const c = chapters[Number(v)];
      if (c) seekTo(c.start);
    },
  ] as const);
  const chapterMenu = Menu(chapterButton, chapterRows);
  chapterMenu.classList.add('bl-video-chapter-menu');

  // the trailing group: autoplay, captions, settings, picture in picture, full screen
  const autoSwitch = Toggle([
    $r(() => {
      const b = autoplay();
      return b ? !!$v(b[0]) : false;
    }),
    (on: boolean) => {
      void autoplay()?.[1](on);
      schedule();
      queueMicrotask(drawUpNext);
    },
  ]);
  autoSwitch.classList.add('bl-video-autoplay');
  call(autoSwitch, 'thumbIcon', GlyphMetaPlay);
  call(autoSwitch, 'tint', 'neutral');

  const captions = glyphButton(
    $r(() => (captionIndex() >= 0 ? GlyphClosedCaptionFill : GlyphClosedCaption)),
    'bl-video-captions',
  );

  const settingsButton = glyphButton(GlyphRemixSettings3, 'bl-video-settings');
  call(settingsButton, 'badge', badge);
  const autoRow = Item($r(() => words().autoplay));
  call(
    autoRow,
    'checked',
    $r(() => {
      const b = autoplay();
      return b ? !!$v(b[0]) : false;
    }),
  );
  call(autoRow, 'keepOpen', true);
  call(autoRow, 'onPress', () => {
    const b = autoplay();
    if (b) void b[1](!$v(b[0]));
  });
  const pipRow = Item($r(() => words().pictureInPicture));
  call(pipRow, 'icon', GlyphPictureInPicture);
  call(pipRow, 'onPress', () => togglePip());
  // Loop: the video starts again at its end (no up next then), the player's own setting.
  const [looping, setLooping] = $signal(false);
  const loopRow = Item($r(() => words().loop));
  call(loopRow, 'checked', looping);
  call(loopRow, 'keepOpen', true);
  call(loopRow, 'onPress', () => {
    host.setLoops?.(!host.loops?.());
    setLooping(host.loops?.() ?? false);
    schedule();
  });
  loopRow.hidden = !host.setLoops;
  const extras = Section(autoRow, loopRow, pipRow);
  const captionRows = Section();
  call(captionRows, 'selection', [
    $r(() => String(captionIndex())),
    (v: string) => setCaption(Number(v)),
  ] as const);
  const captionMenu = Submenu(
    $r(() => words().captions),
    captionRows,
  );
  const rateRows = Section(
    ...PLAYBACK_RATES.map((r) => {
      const row = Item(formatRate(r));
      call(row, 'tag', String(r));
      return row;
    }),
  );
  call(rateRows, 'selection', [
    $r(() => String(rate())),
    (v: string) => setRate(Number(v)),
  ] as const);
  const rateMenu = Submenu(
    $r(() => `${words().playbackSpeed} · ${formatRate(rate())}`),
    rateRows,
  );
  // The quality: Auto, then a row per picture height of the playlist's renditions (`qualityRows`), where the player reads them.
  const [qualityChoice, setQualityChoice] = $signal('-1');
  const [qualityNow, setQualityNow] = $signal('');
  const qualityRowList = Section();
  call(qualityRowList, 'selection', [
    qualityChoice,
    (v: string) => {
      setQualityChoice(v);
      host.chooseQuality?.(Number(v));
      schedule();
    },
  ] as const);
  const qualityMenu = Submenu(
    $r(() => `${words().quality} · ${qualityNow()}`),
    qualityRowList,
  );
  qualityMenu.hidden = true;
  let qualityKey = '';
  // The audio: a row per audio rendition of the stream (its own name, else its language), once there are two or more.
  const [audioChoice, setAudioChoice] = $signal('-1');
  const [audioNow, setAudioNow] = $signal('');
  const audioRowList = Section();
  call(audioRowList, 'selection', [
    audioChoice,
    (v: string) => {
      setAudioChoice(v);
      host.chooseAudio?.(Number(v));
      schedule();
    },
  ] as const);
  const audioMenu = Submenu(
    $r(() => (audioNow() ? `${words().audio} · ${audioNow()}` : words().audio)),
    audioRowList,
  );
  audioMenu.hidden = true;
  let audioKey = '';
  // The sleep timer: Off, a number of minutes or the end of the video; when it runs out the video pauses (`sleepFor`), and at the end of
  // the video nothing plays next.
  const [sleep, setSleepSignal] = $signal('off');
  let sleepTimer: ReturnType<typeof setTimeout> | undefined;
  let slept = false;
  const sleepOff = Item($r(() => words().sleepTimerOff));
  call(sleepOff, 'tag', 'off');
  const sleepEnd = Item($r(() => words().endOfVideo));
  call(sleepEnd, 'tag', 'end');
  const sleepRows = Section(
    sleepOff,
    ...SLEEP_MINUTES.map((m) => {
      const row = Item(formatMinutes(m));
      call(row, 'tag', String(m));
      return row;
    }),
    sleepEnd,
  );
  call(sleepRows, 'selection', [sleep, (v: string) => sleepFor(v)] as const);
  const sleepMenu = Submenu(
    $r(() => {
      const v = sleep();
      const w = words();
      const now =
        v === 'off' ? w.sleepTimerOff : v === 'end' ? w.endOfVideo : formatMinutes(Number(v));
      return `${w.sleepTimer} · ${now}`;
    }),
    sleepRows,
  );
  const settingsMenu = Menu(
    settingsButton,
    extras,
    Section(captionMenu, audioMenu, qualityMenu, rateMenu, sleepMenu),
  );
  settingsMenu.classList.add('bl-video-settings-menu');

  const pip = glyphButton(pipGlyph, 'bl-video-pip');
  const full = glyphButton(fullGlyph, 'bl-video-full');
  const tools = ButtonGroup(autoSwitch, captions, settingsMenu, pip, full);
  tools.classList.add('bl-video-tools');
  call(tools, 'size', 'floating');

  // The app's actions beside play (`.playerActions`): Replies, a channel.
  const actions = ButtonGroup();
  actions.classList.add('bl-video-actions');
  call(actions, 'size', 'floating');
  actions.hidden = true;
  let goAction: ((index: number) => unknown) | null = null;
  function drawActions(list: readonly VideoAction[]) {
    actions.replaceChildren(
      ...list.map((action, index) => {
        const b =
          action.count == null
            ? glyphButton(action.icon, 'bl-video-action')
            : countButton(action.icon, action.count);
        call(b, 'selected', action.on === true);
        named(b, action.label);
        press(b, () => {
          goAction?.(index);
          schedule();
        });
        return b;
      }),
    );
    actions.hidden = list.length === 0;
  }
  toolbar.append(play, actions, sound, time, chapterMenu);
  call(toolbar, 'toolbar', tools);
  foot.append(progress.node, toolbar);
  // The pulse: a play or pause glyph on a dark disc in the middle, out of reach, played once by a click or a key (`pulseOnce`).
  const pulse = el('div', 'bl-video-pulse');
  pulse.hidden = true;
  pulse.setAttribute('aria-hidden', 'true');
  const { box: pulseShape, path: pulsePath } = playGlyph();
  pulse.appendChild(pulseShape);
  let pulseRun: Animation | undefined;
  let pulseTimer: ReturnType<typeof setTimeout> | undefined;
  // The centre: the replay button once it has played to its end; never at rest. Bloom's Button (ADR 0015): glass, a circle, `xl`.
  const center = el('div', 'bl-video-center');
  const { box: bigShape, path: bigPath } = playGlyph();
  const replayIcon = Icon(GlyphRefresh);
  replayIcon.classList.add('bl-video-replay-glyph');
  const bigPlay = Button(bigShape, replayIcon);
  bigPlay.classList.add('bl-video-center-play');
  call(bigPlay, 'style', 'glass');
  call(bigPlay, 'shape', 'circle');
  call(bigPlay, 'size', 'xl');
  call(bigPlay, 'iconOnly', true);
  center.appendChild(bigPlay);
  chrome.append(center, foot);

  // Every menu of the controls keeps them shown while it is open.
  for (const menu of [chapterMenu, settingsMenu]) {
    const [open, setOpen] = $signal(false);
    call(menu, 'presented', [
      open,
      (next: boolean) => {
        setOpen(next);
        menusOpen = Math.max(0, menusOpen + (next ? 1 : -1));
        if (next) clearTimeout(hideTimer);
        else schedule();
      },
    ] as const);
  }

  // ---- the spinner while it waits, and the unavailable message
  // Bloom's spinner over the middle of the picture while it waits for data, after a moment (a quick load never flashes it); the centre
  // button gives it its place.
  const spinner = el('div', 'bl-video-busy');
  spinner.appendChild(spinnerGlyph(44));
  spinner.hidden = true;
  let busyTimer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;
  const unavailable = unavailableLayer(words, () => host.retry());

  // ---- up next: when it ends with the autoplay switch on and the app offers a next video, its card and a countdown ring round a play
  // button; at the ring's end (or a press of it) the app goes there (`.onAutoplayNext`); Cancel leaves the replay button.
  const [upNextValue, setUpNextValue] = $signal<VideoUpNext | null>(null);
  let goNext: (() => unknown) | null = null;
  let cancelled = false;
  let upNextTimer: ReturnType<typeof setInterval> | undefined;
  let upNextLeft = 0;
  const upNextLayer = el('div', 'bl-video-upnext');
  upNextLayer.hidden = true;
  m$colorScope(upNextLayer, 'dark');
  const upNextLabel = el('span', 'bl-video-upnext-label');
  const upNextCard = el('div', 'bl-video-upnext-card');
  const upNextPoster = el('img', 'bl-video-upnext-poster');
  upNextPoster.alt = '';
  const upNextTitle = el('span', 'bl-video-upnext-title');
  upNextCard.append(upNextPoster, upNextTitle);
  const ring = document.createElementNS(SVG_NS, 'svg');
  ring.setAttribute('viewBox', '0 0 64 64');
  ring.setAttribute('aria-hidden', 'true');
  ring.classList.add('bl-video-upnext-ring');
  const ringTrack = document.createElementNS(SVG_NS, 'circle');
  const arc = document.createElementNS(SVG_NS, 'circle');
  for (const c of [ringTrack, arc]) {
    c.setAttribute('cx', '32');
    c.setAttribute('cy', '32');
    c.setAttribute('r', '30');
    c.setAttribute('fill', 'none');
    c.setAttribute('stroke-width', '4');
  }
  ringTrack.classList.add('bl-video-upnext-track');
  arc.classList.add('bl-video-upnext-arc');
  arc.setAttribute('pathLength', '100');
  ring.append(ringTrack, arc);
  // The play button inside the countdown ring: Bloom's Button (glass, a circle, `xl`), the ring its decoration.
  const upNextRing = Button(Icon(GlyphMetaPlay));
  upNextRing.classList.add('bl-video-upnext-play');
  call(upNextRing, 'style', 'glass');
  call(upNextRing, 'shape', 'circle');
  call(upNextRing, 'size', 'xl');
  call(upNextRing, 'iconOnly', true);
  call(upNextRing, 'decoration', ring);
  const upNextCancel = Button($r(() => words().cancel)) as HTMLElement;
  call(upNextCancel, 'style', 'glass');
  call(upNextCancel, 'size', 'compact');
  upNextLayer.append(upNextLabel, upNextCard, upNextRing, upNextCancel);
  const upNextShown = () => !upNextLayer.hidden;
  const stopCountdown = () => {
    clearInterval(upNextTimer);
    upNextTimer = undefined;
  };
  const advance = () => {
    stopCountdown();
    upNextLayer.hidden = true;
    chrome.removeAttribute('data-upnext');
    void goNext?.();
  };
  upNextRing.addEventListener('click', (event) => {
    event.stopPropagation();
    advance();
  });
  upNextCancel.addEventListener('click', (event) => {
    event.stopPropagation();
    cancelled = true;
    stopCountdown();
    drawUpNext();
  });
  upNextLayer.addEventListener('click', (event) => event.stopPropagation());

  // ---- the end screen: at the end with no next video counting down (autoplay off, Cancel, the sleep timer), the app's suggestions
  // (`.endScreen`) as cards over the media's scrim, two on a phone's player and four on a wider one, each a press that goes there
  // (`.onEndScreen`), and the replay under them.
  const [endList, setEndList] = $signal<readonly VideoUpNext[]>([]);
  let goEnd: ((index: number) => unknown) | null = null;
  const endLayer = el('div', 'bl-video-endscreen');
  endLayer.hidden = true;
  m$colorScope(endLayer, 'dark');
  const endCards = el('div', 'bl-video-endscreen-cards');
  const endReplay = Button(
    Icon(GlyphRefresh),
    $r(() => words().replay),
  ) as HTMLElement;
  call(endReplay, 'style', 'glass');
  call(endReplay, 'size', 'compact');
  endReplay.classList.add('bl-video-endscreen-replay');
  endLayer.append(endCards, endReplay);
  endLayer.addEventListener('click', (event) => event.stopPropagation());
  endReplay.addEventListener('click', () => {
    host.seek(0);
    host.play();
    schedule();
  });
  let endKey = '';
  function drawEndScreen() {
    const list = endList();
    const show =
      !failed &&
      host.ended() &&
      !playing() &&
      upNextLayer.hidden &&
      list.length > 0 &&
      goEnd !== null;
    chrome.toggleAttribute('data-endscreen', show);
    endLayer.hidden = !show;
    if (!show) return;
    const compact = width > 0 && width < 600;
    endLayer.dataset.size = compact ? 'compact' : 'regular';
    const most = compact ? END_SCREEN_COMPACT : END_SCREEN_REGULAR;
    const shown = list.slice(0, most);
    const key = `${most}|${shown.map((v) => `${v.title}|${urlOf(v.poster)}`).join('\n')}`;
    if (key === endKey) return;
    endKey = key;
    endCards.replaceChildren(
      ...shown.map((v, i) => {
        const poster = el('img', 'bl-video-endscreen-poster');
        poster.alt = '';
        const src = urlOf(v.poster);
        if (src) poster.src = src;
        else poster.hidden = true;
        const title = el('span', 'bl-video-endscreen-title');
        title.textContent = v.title;
        const card = Button(poster, title) as HTMLElement;
        call(card, 'style', 'plain');
        call(card, 'tint', 'neutral');
        card.classList.add('bl-video-endscreen-card');
        card.setAttribute('aria-label', `${words().playNext}: ${v.title}`);
        card.addEventListener('click', () => void goEnd?.(i));
        return card;
      }),
    );
  }
  function autoplayOn() {
    const b = autoplay();
    return b ? !!$v(b[0]) : false;
  }
  function drawUpNext() {
    const next = upNextValue();
    const show =
      !failed &&
      host.ended() &&
      !playing() &&
      !cancelled &&
      !slept &&
      sleep() !== 'end' &&
      autoplayOn() &&
      next !== null &&
      goNext !== null;
    if (!host.ended() || playing()) cancelled = false;
    chrome.toggleAttribute('data-upnext', show);
    if (!show) {
      stopCountdown();
      upNextLayer.hidden = true;
      drawEndScreen();
      return;
    }
    // The next video counts down: no end screen under it.
    endLayer.hidden = true;
    chrome.removeAttribute('data-endscreen');
    const w = words();
    upNextLabel.textContent = w.upNext;
    upNextTitle.textContent = next.title;
    const poster =
      next.poster == null
        ? ''
        : typeof next.poster === 'string'
          ? next.poster
          : next.poster.absoluteString;
    if (poster) upNextPoster.src = poster;
    upNextPoster.hidden = !poster;
    upNextRing.setAttribute('aria-label', `${w.playNext}: ${next.title}`);
    if (upNextLayer.hidden) {
      upNextLayer.hidden = false;
      upNextLeft = UP_NEXT_SECONDS * 10;
      arc.style.setProperty('stroke-dashoffset', '100');
      stopCountdown();
      upNextTimer = setInterval(() => {
        upNextLeft -= 1;
        arc.style.setProperty(
          'stroke-dashoffset',
          String((upNextLeft / (UP_NEXT_SECONDS * 10)) * 100),
        );
        if (upNextLeft <= 0) advance();
      }, 100);
    }
  }

  // ---- skip: while the playhead is inside one of the app's stretches (`.skipRanges`: a film's opening titles), a glass Button with its
  // label and the skip glyph at the picture's bottom trailing corner, a layer of its own so it stays while the chrome hides; with the
  // chrome shown it stands over its foot (`--bl-video-foot`). A press seeks to the stretch's end.
  let skipList: readonly VideoSkipRange[] = [];
  let skipping: VideoSkipRange | null = null;
  const skipLayer = el('div', 'bl-video-skip');
  skipLayer.hidden = true;
  m$colorScope(skipLayer, 'dark');
  const skipLabel = el('span', 'bl-video-skip-label');
  const skipButton = Button(skipLabel, Icon(GlyphSkipNext)) as HTMLElement;
  call(skipButton, 'style', 'glass');
  skipLayer.appendChild(skipButton);
  skipButton.addEventListener('click', (event) => {
    event.stopPropagation();
    if (skipping) seekTo(skipTarget(skipping, host.duration()));
  });
  function drawSkip(t: number) {
    const at =
      failed || !upNextLayer.hidden || !endLayer.hidden
        ? null
        : skipRangeAt(skipList, t, host.duration());
    skipping = at;
    skipLayer.hidden = at === null;
    if (at && skipLabel.textContent !== at.label) {
      skipLabel.textContent = at.label;
      skipButton.setAttribute('aria-label', at.label);
    }
  }

  // ---- behaviour
  const playing = () => host.isPlaying();
  const schedule = () => {
    clearTimeout(hideTimer);
    if (!playing() || scrubbing !== null || menusOpen > 0) return;
    hideTimer = setTimeout(() => setShown(false), CONTROLS_HIDE_MS);
  };
  const setShown = (next: boolean) => {
    shown = next;
    if (next) delete chrome.dataset.hidden;
    else chrome.dataset.hidden = '';
    root.toggleAttribute('data-idle', !next);
    drawBusy();
    if (next) schedule();
  };
  const reveal = () => {
    if (!shown) setShown(true);
    else schedule();
  };
  const togglePlay = () => {
    if (playing()) {
      host.pause();
      clearTimeout(hideTimer);
    } else {
      host.play();
      schedule();
    }
  };
  // A tap on the picture or a key: the glyph of what it does now pulses in the middle and fades (YouTube's), only that moment.
  const pulseOnce = () => {
    const on = playing();
    pulsePath.setAttribute('d', on ? PLAY_SHAPE : PAUSE_SHAPE);
    pulse.hidden = false;
    pulseRun?.cancel();
    pulseRun = pulse.animate?.(
      [
        { opacity: 1, transform: 'scale(0.85)' },
        { opacity: 0, transform: 'scale(1.25)' },
      ],
      { duration: PULSE_MS, easing: 'cubic-bezier(0.2, 0, 0, 1)', fill: 'forwards' },
    );
    clearTimeout(pulseTimer);
    pulseTimer = setTimeout(() => {
      pulse.hidden = true;
    }, PULSE_MS);
  };
  const togglePlayPulse = () => {
    togglePlay();
    pulseOnce();
  };
  const seekTo = (seconds: number) => {
    const d = host.duration();
    if (!(d > 0) || !Number.isFinite(seconds)) return;
    const to = clamp(seconds, 0, d);
    settle = { to, until: Date.now() + SEEK_SETTLE_MS };
    host.seek(to);
    sync();
    schedule();
  };
  const skip = (by: number) => seekTo(host.currentTime() + by);
  /** The sleep timer set to `choice` ('off', minutes, or 'end'): minutes from now it pauses the video; 'end' waits for its end. */
  function sleepFor(choice: string) {
    clearTimeout(sleepTimer);
    sleepTimer = undefined;
    setSleepSignal(choice);
    const minutes = Number(choice);
    if (minutes > 0) {
      sleepTimer = setTimeout(() => {
        sleepTimer = undefined;
        setSleepSignal('off');
        if (playing()) host.pause();
      }, minutes * 60_000);
    }
    schedule();
  }
  function setRate(next: number) {
    setRateSignal(next);
    if (element) element.playbackRate = next;
    schedule();
  }
  function setVolume(next: number) {
    volume = Math.round(clamp(next, 0, 1) * 100) / 100;
    if (element) element.volume = volume;
    if (volume > 0 && host.isMuted()) host.setMuted(false);
    drawSound();
    schedule();
  }
  const toggleMute = () => {
    host.toggleMuted();
    if (!host.isMuted() && volume === 0) setVolume(1);
    drawSound();
    schedule();
  };
  function setCaption(index: number) {
    const list = captionTracks(element);
    list.forEach((t, i) => {
      t.mode = i === index ? 'showing' : 'disabled';
    });
    setCaptionIndex(index >= 0 && index < list.length ? index : -1);
    drawCaptions();
    schedule();
  }
  let lastCaption = 0;
  const toggleCaptions = () => {
    const list = captionTracks(element);
    if (list.length === 0) return;
    if (captionIndex() >= 0) {
      lastCaption = captionIndex();
      setCaption(-1);
    } else setCaption(Math.min(lastCaption, list.length - 1));
  };
  const isFullscreen = () => {
    const d = document as Document & { webkitFullscreenElement?: Element | null };
    return (d.fullscreenElement ?? d.webkitFullscreenElement ?? null) === root;
  };
  const toggleFullscreen = () => {
    const d = document as Document & { webkitExitFullscreen?: () => void };
    const r = root as HTMLElement & { webkitRequestFullscreen?: () => void };
    const v = element as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (isFullscreen()) {
      if (d.exitFullscreen) void d.exitFullscreen().catch(() => {});
      else d.webkitExitFullscreen?.();
    } else if (r.requestFullscreen) {
      r.requestFullscreen()
        .then(() => {
          // A wide video turns the phone on its side, as a native player does.
          const o = screen.orientation as ScreenOrientation & {
            lock?: (o: string) => Promise<void>;
          };
          if (v && v.videoWidth > v.videoHeight) void o?.lock?.('landscape').catch(() => {});
        })
        .catch(() => {});
    } else if (r.webkitRequestFullscreen) r.webkitRequestFullscreen();
    // iOS Safari has full screen for a video element only (its own controls there).
    else v?.webkitEnterFullscreen?.();
    schedule();
  };
  function togglePip() {
    if (!element || !canPip()) return;
    if (document.pictureInPictureElement === element)
      void document.exitPictureInPicture().catch(() => {});
    else void element.requestPictureInPicture?.().catch(() => {});
    schedule();
  }

  const press = (b: HTMLElement, run: () => void) =>
    b.addEventListener('click', (event) => {
      event.stopPropagation();
      run();
    });
  press(play, togglePlay);
  press(bigPlay, togglePlay);
  press(mute, toggleMute);
  press(captions, toggleCaptions);
  press(pip, togglePip);
  press(full, toggleFullscreen);
  // A press on a menu's button, the switch or a rail is the control's, not a tap on the picture.
  unmuteHint.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleMute();
  });
  for (const quiet of [chapterButton, settingsButton, autoSwitch, level.node, time])
    quiet.addEventListener('click', (event) => event.stopPropagation());
  level.node.addEventListener('pointerdown', () => clearTimeout(hideTimer));
  // The foot's room between the islands is the controls', not the picture.
  foot.addEventListener('click', (event) => event.stopPropagation());

  // A mouse's click on the picture plays or pauses it and shows the controls (a moment, while it plays); its double click is full screen
  // (YouTube's). A touch shows the controls, or hides them when they show (every phone player's: the play island pauses, never the
  // picture), and a double tap on a side third skips ten seconds: a tap there waits the double tap's moment, a tap in the middle never waits.
  let pendingTap: { at: number; side: -1 | 1; timer: ReturnType<typeof setTimeout> } | null = null;
  let lastPointer = '';
  const clickPlay = () => {
    togglePlayPulse();
    setShown(true);
  };
  const tapChrome = () => setShown(!shown);
  const onClick = (event: MouseEvent) => {
    if (failed || upNextShown() || !endLayer.hidden) return;
    // A control laid over the picture (an app's own button) takes its tap: the video neither plays nor pauses (`inner-press.ts`).
    if (innerControl(event, root)) return;
    const r = root.getBoundingClientRect();
    const x = r.width > 0 ? (event.clientX - r.left) / r.width : 0.5;
    const side: -1 | 0 | 1 = x < 1 / 3 ? -1 : x > 2 / 3 ? 1 : 0;
    const now = Date.now();
    const touch = (event as PointerEvent).pointerType === 'touch' || lastPointer === 'touch';
    if (!touch || side === 0) {
      if (pendingTap) {
        clearTimeout(pendingTap.timer);
        pendingTap = null;
      }
      if (touch) tapChrome();
      else clickPlay();
      return;
    }
    if (pendingTap && pendingTap.side === side && now - pendingTap.at < DOUBLE_TAP_MS) {
      clearTimeout(pendingTap.timer);
      pendingTap = null;
      skip(side * SKIP_SECONDS);
      setShown(true);
      return;
    }
    if (pendingTap) clearTimeout(pendingTap.timer);
    pendingTap = {
      at: now,
      side,
      timer: setTimeout(() => {
        pendingTap = null;
        tapChrome();
      }, DOUBLE_TAP_MS),
    };
  };
  const onDoubleClick = (event: MouseEvent) => {
    if (failed || lastPointer === 'touch' || innerControl(event, root)) return;
    if (
      (event.target as HTMLElement | null)?.closest(
        '.bl-video-foot, .bl-video-center, .bl-video-upnext',
      )
    )
      return;
    toggleFullscreen();
  };
  const onPointerDown = (event: PointerEvent) => {
    lastPointer = event.pointerType;
  };
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') reveal();
  };
  const onPointerLeave = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' && playing() && menusOpen === 0 && scrubbing === null) {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => setShown(false), 600);
    }
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('.bl-menu, input, textarea, [contenteditable="true"]')) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    // Space on a button presses it; elsewhere in the player it plays or pauses.
    if ((key === ' ' && !(target instanceof HTMLButtonElement)) || key === 'k') togglePlayPulse();
    else if (key === 'ArrowLeft') skip(-SKIP_SECONDS);
    else if (key === 'ArrowRight') skip(SKIP_SECONDS);
    else if (key === 'f') toggleFullscreen();
    else if (key === 'm') toggleMute();
    else if (key === 'c' && captionTracks(element).length > 0) toggleCaptions();
    else if (key === 'i' && canPip()) togglePip();
    else return;
    event.preventDefault();
    reveal();
  };
  // The player's ring is the keyboard's only: drawn when Tab brings focus to it, never after a click or a key (Space plays or pauses).
  // A control pressed with the pointer gives focus back to the player, so Space then plays or pauses instead of pressing it again;
  // a control reached with Tab keeps its own ring (`:focus-visible`).
  let tabbing = false;
  const onDocumentKey = (event: KeyboardEvent) => {
    tabbing = event.key === 'Tab';
  };
  const onDocumentPointer = () => {
    tabbing = false;
  };
  const onFocus = (event: FocusEvent) => {
    root.toggleAttribute('data-focus-ring', event.target === root && tabbing);
  };
  const onBlur = () => root.removeAttribute('data-focus-ring');
  const onPointerUp = (event: PointerEvent) => {
    const control = (event.target as HTMLElement | null)?.closest(
      'button, [role="slider"], [role="switch"]',
    );
    if (!control || control.closest('.bl-menu-trigger')) return;
    queueMicrotask(() => root.focus({ preventScroll: true }));
  };
  document.addEventListener('keydown', onDocumentKey, true);
  document.addEventListener('pointerdown', onDocumentPointer, true);
  root.addEventListener('focusin', onFocus);
  root.addEventListener('focusout', onBlur);
  root.addEventListener('pointerup', onPointerUp);
  root.tabIndex = 0;
  root.addEventListener('click', onClick);
  root.addEventListener('dblclick', onDoubleClick);
  root.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('pointermove', onPointerMove);
  root.addEventListener('pointerleave', onPointerLeave);
  root.addEventListener('keydown', onKey);
  const onFullscreen = () => {
    const on = isFullscreen();
    setFullGlyph(on ? GlyphCloseFullscreen : GlyphOpenInFull);
    named(full, on ? words().exitFullscreen : words().fullscreen, VIDEO_KEYS.fullscreen);
    if (!on) (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
  };
  document.addEventListener('fullscreenchange', onFullscreen);
  document.addEventListener('webkitfullscreenchange', onFullscreen);
  // The player's width picks the toolbar's items (`playerItems`): a phone's player draws fewer. The foot's height places the skip button.
  const observer =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver((entries) => {
          for (const entry of entries) {
            // The foot's height, which the skip button stands over while the chrome is shown; else the player's width.
            if (entry.target === foot)
              root.style.setProperty(
                '--bl-video-foot',
                `${entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height}px`,
              );
            else resize(entry.contentRect.width);
          }
        })
      : null;
  observer?.observe(root);
  observer?.observe(foot);

  // ---- drawing
  /** A control's name, and its hint with its key. */
  function named(b: HTMLElement, name: string, key?: string) {
    b.setAttribute('aria-label', name);
    if (key) {
      b.setAttribute('aria-keyshortcuts', key);
      b.title = hintWithKey(name, key);
    } else b.title = name;
  }
  const shownTime = () => {
    if (scrubbing !== null) return scrubbing;
    if (settle && Date.now() < settle.until) return settle.to;
    settle = null;
    return host.currentTime();
  };
  function drawTimes() {
    const d = host.duration();
    const t = shownTime();
    elapsed.textContent = formatClock(t);
    length.textContent = ` / ${formatClock(d)}`;
    progress.set(t, d, element ? bufferedEnd(element) : 0);
    drawChapter(t);
    drawSkip(t);
  }
  function drawChapter(t: number) {
    const at = chapterIndexAt(chapters, t);
    if (at !== chapterIndex()) setChapterIndex(at);
    chapterTitle.textContent = at >= 0 ? (chapters[at]?.title ?? '') : '';
    chapterButton.setAttribute(
      'aria-label',
      at >= 0 ? `${words().chapters}: ${chapters[at]?.title ?? ''}` : words().chapters,
    );
  }
  function drawSound() {
    const muted = host.isMuted();
    setSoundGlyph(
      muted || volume <= 0 ? GlyphVolumeOff : volume < 0.5 ? GlyphVolumeDown : GlyphVolumeUp,
    );
    named(mute, muted ? words().unmute : words().mute, VIDEO_KEYS.mute);
    unmuteHint.textContent = words().unmute;
    unmuteHint.hidden = !(muted && host.policyMuted());
    level.set(muted ? 0 : volume, 1);
  }
  function drawBusy() {
    const wait = waiting && playing() && !failed;
    if (!wait) {
      clearTimeout(busyTimer);
      busyTimer = undefined;
      busy = false;
    } else if (!busy && busyTimer === undefined) {
      busyTimer = setTimeout(() => {
        busyTimer = undefined;
        busy = true;
        drawBusy();
      }, BUSY_DELAY_MS);
    }
    root.setAttribute('aria-busy', busy ? 'true' : 'false');
    chrome.toggleAttribute('data-busy', busy);
    setBusySignal(busy);
    spinner.hidden = !busy;
  }
  function canPip() {
    return (
      host.pictureInPicture() &&
      element !== null &&
      typeof document !== 'undefined' &&
      (document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled ===
        true &&
      !element.disablePictureInPicture
    );
  }
  const drawPip = () => {
    const on = canPip() && document.pictureInPictureElement === element;
    setPipGlyph(on ? GlyphPipExit : GlyphPictureInPicture);
    named(
      pip,
      on ? words().exitPictureInPicture : words().pictureInPicture,
      VIDEO_KEYS.pictureInPicture,
    );
    drawItems();
  };
  function drawCaptions() {
    const list = captionTracks(element);
    if (list.length !== captionList().length || list.some((t, i) => t !== captionList()[i])) {
      setCaptionList(list);
      const off = Item($r(() => words().captionsOff));
      call(off, 'tag', '-1');
      captionRows.replaceChildren(
        off,
        ...list.map((t, i) => {
          const row = Item(t.label || t.language || `${words().captions} ${i + 1}`);
          call(row, 'tag', String(i));
          return row;
        }),
      );
    }
    const showing = list.findIndex((t) => t.mode === 'showing');
    if (showing !== captionIndex()) setCaptionIndex(showing);
    named(captions, words().captions, VIDEO_KEYS.captions);
    captions.setAttribute('aria-pressed', showing >= 0 ? 'true' : 'false');
    drawItems();
  }
  /** The quality menu's rows and its summary ("Auto · 720p", "1080p HD"), and the badge from the rendition playing (else the picture's height). */
  function drawQuality() {
    const q = host.quality?.() ?? null;
    const rows = q ? qualityRows(q.levels) : [];
    const key = rows.map((r) => `${r.index}:${r.height}`).join(',');
    if (key !== qualityKey) {
      qualityKey = key;
      const auto = Item($r(() => words().qualityAuto));
      call(auto, 'tag', '-1');
      qualityRowList.replaceChildren(
        auto,
        ...rows.map((r) => {
          const row = Item(r.label);
          call(row, 'tag', String(r.index));
          return row;
        }),
      );
    }
    qualityMenu.hidden = rows.length < 2;
    const playing = q && q.current >= 0 ? (q.levels[q.current]?.height ?? 0) : 0;
    const height = playing > 0 ? playing : (element?.videoHeight ?? 0);
    setBadge(qualityBadge(height));
    if (q) setQualityChoice(q.auto ? '-1' : String(q.current));
    const now = playing > 0 ? `${playing}p` : '';
    setQualityNow(
      q && !q.auto
        ? qualityLabel(playing)
        : now
          ? `${words().qualityAuto} · ${now}`
          : words().qualityAuto,
    );
  }
  /** The audio menu's rows and its summary ("Audio · Español"): shown only where the stream has two or more audio renditions. */
  function drawAudio() {
    const a = host.audio?.() ?? null;
    const tracks = a?.tracks ?? [];
    const key = tracks.map((t) => `${t.lang}\u0000${t.name}`).join('\u0001');
    if (key !== audioKey) {
      audioKey = key;
      audioRowList.replaceChildren(
        ...tracks.map((t, i) => {
          const row = Item(audioName(t, i, words().audio));
          call(row, 'tag', String(i));
          return row;
        }),
      );
    }
    audioMenu.hidden = tracks.length < 2;
    const now = a?.tracks[a.current];
    setAudioChoice(String(a?.current ?? -1));
    setAudioNow(a && now ? audioName(now, a.current, words().audio) : '');
  }
  function capabilities(): PlayerCapabilities {
    return {
      chapters: chapters.length > 0,
      autoplay: autoplay() !== null,
      captions: captionList().length > 0,
      cast: false,
      pictureInPicture: canPip(),
      volumeRail: canHover(),
    };
  }
  /** Shows the items the width and the media allow, and the settings rows for what the toolbar left out. */
  function drawItems() {
    const caps = capabilities();
    // Before it is laid out (0 wide) it is drawn as a wide player.
    const items = new Set<PlayerItem>(playerItems(width > 0 ? width : Infinity, caps));
    const parts: [HTMLElement, PlayerItem][] = [
      [play, 'play'],
      [mute, 'mute'],
      [level.node, 'volume'],
      [time, 'time'],
      [chapterMenu, 'chapter'],
      [autoSwitch, 'autoplay'],
      [captions, 'captions'],
      [settingsMenu, 'settings'],
      [pip, 'pictureInPicture'],
      [full, 'fullscreen'],
    ];
    for (const [node, item] of parts) node.hidden = !items.has(item);
    chrome.dataset.size = width > 0 && width < 600 ? 'compact' : 'regular';
    const more = settingsExtras([...items], caps);
    autoRow.hidden = !more.includes('autoplay');
    pipRow.hidden = !more.includes('pictureInPicture');
    extras.hidden = autoRow.hidden && pipRow.hidden && loopRow.hidden;
    captionMenu.hidden = !caps.captions;
  }
  const drawWords = () => {
    const w = words();
    progress.label(w.seek);
    level.label(w.volume);
    named(settingsButton, w.settings);
    autoSwitch.setAttribute('aria-label', w.autoplay);
    autoSwitch.title = w.autoplay;
    call(chapterMenu, 'label', w.chapters);
    call(settingsMenu, 'label', w.settings);
    unavailable.words();
    drawSound();
    drawPip();
    drawCaptions();
    onFullscreen();
    drawTimes();
  };
  let wasPlaying: boolean | null = null;
  function sync() {
    const on = playing();
    playPath.setAttribute('d', on ? PAUSE_SHAPE : PLAY_SHAPE);
    playPath.style.setProperty('d', `path("${on ? PAUSE_SHAPE : PLAY_SHAPE}")`);
    named(play, on ? words().pause : words().play, VIDEO_KEYS.play);
    bigPath.setAttribute('d', on ? PAUSE_SHAPE : PLAY_SHAPE);
    bigPath.style.setProperty('d', `path("${on ? PAUSE_SHAPE : PLAY_SHAPE}")`);
    const over = !on && host.ended();
    // The sleep timer set to the end of the video: it ends there, nothing next (the timer is spent); playing again plays on.
    if (over && sleep() === 'end') {
      slept = true;
      setSleepSignal('off');
    } else if (on) slept = false;
    setLooping(host.loops?.() ?? false);
    bigPlay.toggleAttribute('data-ended', over);
    named(bigPlay, over ? words().replay : on ? words().pause : words().play, VIDEO_KEYS.play);
    drawUpNext();
    if (on !== wasPlaying) {
      wasPlaying = on;
      if (on) schedule();
      else {
        clearTimeout(hideTimer);
        setShown(true);
      }
    }
    const d = host.duration();
    if (d !== lastDuration) {
      lastDuration = d;
      if (given.length > 0) relayChapters();
    }
    drawTimes();
    drawSound();
    drawBusy();
  }
  function resize(next: number) {
    if (next === width) return;
    width = next;
    drawItems();
    drawEndScreen();
  }

  // The element's own reports the model has no field for: the buffered part, the rate, the volume, picture in picture, the
  // picture's size (the quality badge) and its captions.
  const reports: Record<string, () => void> = {
    progress: drawTimes,
    ratechange: () => {
      if (element && element.playbackRate !== rate()) setRateSignal(element.playbackRate);
    },
    volumechange: () => {
      if (element && element.volume !== volume) {
        volume = element.volume;
        drawSound();
      }
    },
    enterpictureinpicture: drawPip,
    leavepictureinpicture: drawPip,
    loadedmetadata: () => {
      drawPip();
      drawQuality();
      drawAudio();
      drawCaptions();
      drawTimes();
    },
    resize: drawQuality,
  };
  const trackReports = ['addtrack', 'removetrack', 'change'];
  const listen = (on: boolean) => {
    if (!element) return;
    for (const [name, run] of Object.entries(reports)) {
      if (on) element.addEventListener(name, run);
      else element.removeEventListener(name, run);
    }
    const list = element.textTracks as (TextTrackList & EventTarget) | undefined;
    for (const name of trackReports) {
      if (on) list?.addEventListener?.(name, drawCaptions);
      else list?.removeEventListener?.(name, drawCaptions);
    }
  };

  setWords(VIDEO_WORDS);
  drawWords();
  sync();

  return {
    layers: [spinner, pulse, chrome, skipLayer, upNextLayer, endLayer, unavailable.layer],
    sync,
    attach(next) {
      if (next === element) return;
      listen(false);
      element = next;
      if (element) {
        element.playbackRate = rate();
        element.volume = volume;
      }
      listen(true);
      drawPip();
      drawQuality();
      drawAudio();
      drawCaptions();
      drawTimes();
    },
    failed(on) {
      failed = on;
      unavailable.layer.hidden = !on;
      chrome.hidden = on;
      drawBusy();
    },
    waiting(on) {
      waiting = on;
      drawBusy();
    },
    labels(labels) {
      setWords({ ...VIDEO_WORDS, ...(labels ?? {}) } as Required<VideoLabels>);
      drawWords();
      sync();
    },
    chapters(list) {
      given = list ?? [];
      relayChapters();
    },
    autoplayNext(binding) {
      setAutoplay(binding ?? null);
      drawItems();
      drawUpNext();
    },
    upNext(next) {
      setUpNextValue(next ?? null);
      drawUpNext();
    },
    onAutoplayNext(action) {
      goNext = action ?? null;
      drawUpNext();
    },
    endScreen(list) {
      setEndList(list ?? []);
      endKey = '';
      drawEndScreen();
    },
    onEndScreen(action) {
      goEnd = action ?? null;
      drawEndScreen();
    },
    playerActions(list) {
      drawActions(list ?? []);
    },
    onPlayerAction(action) {
      goAction = action ?? null;
    },
    skipRanges(list) {
      skipList = list ?? [];
      drawSkip(shownTime());
    },
    levels() {
      drawQuality();
      drawAudio();
    },
    resize,
    dispose() {
      clearTimeout(hideTimer);
      clearTimeout(sleepTimer);
      clearTimeout(busyTimer);
      clearTimeout(pulseTimer);
      pulseRun?.cancel();
      listen(false);
      observer?.disconnect();
      root.removeEventListener('click', onClick);
      root.removeEventListener('dblclick', onDoubleClick);
      if (pendingTap) clearTimeout(pendingTap.timer);
      clearInterval(upNextTimer);
      root.removeEventListener('pointerdown', onPointerDown);
      root.removeEventListener('pointermove', onPointerMove);
      root.removeEventListener('pointerleave', onPointerLeave);
      root.removeEventListener('keydown', onKey);
      document.removeEventListener('keydown', onDocumentKey, true);
      document.removeEventListener('pointerdown', onDocumentPointer, true);
      root.removeEventListener('focusin', onFocus);
      root.removeEventListener('focusout', onBlur);
      root.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('webkitfullscreenchange', onFullscreen);
    },
  };

  /** Places the given chapters on the media (again once its length is known) and draws their rows, the bar and the pill. */
  function relayChapters() {
    const placed = placeChapters(given, host.duration());
    const same =
      placed.length === chapters.length &&
      placed.every(
        (c, i) =>
          c.start === chapters[i]?.start &&
          c.end === chapters[i]?.end &&
          c.title === chapters[i]?.title,
      );
    if (!same) {
      chapters = placed;
      chapterRows.replaceChildren(
        ...placed.map((c, i) => {
          const row = Item(`${c.title} · ${formatClock(c.start)}`);
          call(row, 'tag', String(i));
          return row;
        }),
      );
      setChapterIndex(-2);
    }
    drawItems();
    drawTimes();
  }
}
