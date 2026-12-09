// A video's own controls on the DOM (`Video(…).controls(.automatic)`): Bloom's player, the one every platform draws (Android's
// `VideoControls` in `Video.kt`, SwiftUI's in `Video.swift`). Its parts are the media family's: the round play button whose
// glyph morphs between play and pause, the scrubber with its buffered part and its times, the speaker that mutes beside a
// volume rail, the playback speed menu; and the player's own: a scrim over the picture's foot, back and forward ten seconds
// either side of the play button, full screen, picture in picture where the browser has it, Bloom's spinner while it waits,
// and an unavailable video's message with a retry.
//
//   chrome      over the whole picture: 12% black, and black at 82% fading up to nothing at 48% of its height
//   speed       top trailing, 12 in: the rate ("1.5×") on a capsule of 80% near-black, 12/500 tabular; opens the menu
//   transport   centred, 17 apart: back 10 (a 44 disc of 68% near-black, its 24 glyph), the play button (56, glyph 28, the
//               text colour's disc with the background's glyph), forward 10
//   timeline    12 in from the sides and 8 from the foot: the scrubber 23 tall, 7 in, over the bar: the time, "/ length",
//               then mute (with its volume rail on hover), picture in picture and full screen, 20 glyphs 4 in
//   scrubber    a 4 rail, the buffered part and the fill (the text colour, the accent under the pointer, dragging or focused),
//               a 12 thumb shown in those states; a `slider` named "Playback position", its value "1:23 / 3:45"
//
// The controls show while it is paused and hide 3 s after it plays or after the last touch of them; a tap on the picture
// shows or hides them, the pointer over it (a mouse) shows them. A double tap on the picture's left or right third skips
// ten seconds back or forward. With focus in the player: Space and K play or pause, ← and → skip ten seconds, F is full
// screen, M mutes. Layout is flow: the chrome is a layer of the video's grid, its rows a grid of their own.

import { el } from './core';
import {
  RiCollapseDiagonalLine,
  RiExpandDiagonalSLine,
  RiForward10Line,
  RiPictureInPictureExitLine,
  RiPictureInPictureLine,
  RiReplay10Line,
  RiVolumeDownLine,
  RiVolumeMuteLine,
  RiVolumeUpLine,
} from './glyphs.generated';
import { Item, Menu, Section } from './menu';
import { m$colorScope } from './modifiers';
import { Button } from './nodes';
import { $r, $signal } from './reactive';
import { spinnerGlyph } from './spinner';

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
};

/** The rates of the speed menu, slowest first. */
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const;
/** How long the controls stay after the last thing that showed them, while it plays. */
export const CONTROLS_HIDE_MS = 3000;
/** How long a committed seek's position is drawn before the decoder's own reports are read again. */
const SEEK_SETTLE_MS = 300;
/** Two taps this close are a double tap. */
const DOUBLE_TAP_MS = 300;
/** What a skip, a double tap and an arrow key move by. */
export const SKIP_SECONDS = 10;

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

function glyph(path: string, size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', path);
  p.setAttribute('fill', 'currentColor');
  svg.appendChild(p);
  return svg;
}

function setGlyph(svg: SVGSVGElement, path: string): void {
  svg.firstElementChild?.setAttribute('d', path);
}

function iconButton(className: string, path: string, size: number): HTMLButtonElement {
  const b = el('button', className);
  b.type = 'button';
  b.appendChild(glyph(path, size));
  return b;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The scrubber (`MediaTrack`): a rail, a buffered part, a fill and a thumb, dragged, clicked or stepped with keys. */
interface Track {
  readonly node: HTMLElement;
  set(value: number, max: number, buffered?: number): void;
  label(name: string): void;
}

function mediaTrack(o: {
  className: string;
  step: number;
  valueText: (value: number) => string;
  onPreview?: (value: number) => void;
  onCommit: (value: number) => void;
  onDrag?: (dragging: boolean) => void;
}): Track {
  const track = el('div', `bl-video-track ${o.className}`);
  track.setAttribute('role', 'slider');
  track.tabIndex = 0;
  track.setAttribute('aria-valuemin', '0');
  const rail = el('div', 'bl-video-rail');
  const buffered = el('div', 'bl-video-buffered');
  const fill = el('div', 'bl-video-fill');
  rail.append(buffered, fill);
  const lane = el('div', 'bl-video-thumb-lane');
  lane.appendChild(el('div', 'bl-video-thumb'));
  track.append(rail, lane);
  let value = 0;
  let max = 0;
  let drag: number | null = null;
  const draw = () => {
    const shown = clamp(drag ?? value, 0, max);
    track.style.setProperty('--bl-f', String(max > 0 ? shown / max : 0));
    track.setAttribute('aria-valuemax', String(Math.round(max * 100) / 100));
    track.setAttribute('aria-valuenow', String(Math.round(shown * 100) / 100));
    track.setAttribute('aria-valuetext', o.valueText(shown));
    track.setAttribute('aria-disabled', max > 0 ? 'false' : 'true');
  };
  const at = (clientX: number) => {
    const r = track.getBoundingClientRect();
    return r.width > 0 && max > 0 ? clamp((clientX - r.left) / r.width, 0, 1) * max : 0;
  };
  track.addEventListener('pointerdown', (event) => {
    if (max <= 0 || event.button > 0) return;
    event.preventDefault();
    event.stopPropagation();
    track.setPointerCapture?.(event.pointerId);
    drag = at(event.clientX);
    track.dataset.dragging = '';
    o.onDrag?.(true);
    o.onPreview?.(drag);
    draw();
  });
  track.addEventListener('pointermove', (event) => {
    if (drag === null) return;
    drag = at(event.clientX);
    o.onPreview?.(drag);
    draw();
  });
  const end = () => {
    if (drag === null) return;
    const to = drag;
    drag = null;
    delete track.dataset.dragging;
    o.onDrag?.(false);
    o.onCommit(to);
    draw();
  };
  track.addEventListener('pointerup', end);
  track.addEventListener('pointercancel', end);
  // A press on the rail is not a tap on the picture.
  track.addEventListener('click', (event) => event.stopPropagation());
  track.addEventListener('keydown', (event) => {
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
    node: track,
    set(v, m, b) {
      value = Number.isFinite(v) ? v : 0;
      max = Number.isFinite(m) && m > 0 ? m : 0;
      if (b !== undefined)
        track.style.setProperty('--bl-b', String(max > 0 ? clamp(b / max, 0, 1) : 0));
      draw();
    },
    label: (name) => track.setAttribute('aria-label', name),
  };
}

/** What the controls drive: the player of the view now, and its picture's element while it has a decoder. */
export interface ChromeHost {
  readonly root: HTMLElement;
  isPlaying(): boolean;
  currentTime(): number;
  duration(): number;
  isMuted(): boolean;
  setMuted(muted: boolean): void;
  element(): HTMLVideoElement | null;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  retry(): void;
  /** Whether picture in picture may be offered (`.allowsPictureInPicture`). */
  pictureInPicture(): boolean;
}

export interface VideoChrome {
  /** The layers it adds over the picture, in order: the controls, the spinner and the unavailable message. */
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
    const own = (button as { $own?: Record<string, (v: string) => void> }).$own;
    own?.style?.('subtle');
    own?.tint?.('neutral');
    own?.size?.('sm');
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

/** Builds the controls of `host`. */
export function videoChrome(host: ChromeHost): VideoChrome {
  const { root } = host;
  const [words, setWords] = $signal<Required<VideoLabels>>(VIDEO_WORDS);
  let element: HTMLVideoElement | null = null;
  let shown = true;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let scrubbing: number | null = null;
  let settle: { to: number; until: number } | null = null;
  let menuOpen = false;
  let rate = 1;
  let volume = 1;
  let failed = false;
  let waiting = false;

  const chrome = el('div', 'bl-video-chrome');
  // The controls are white on a dark scrim whatever the page's scheme: the dark palette's text, accent and lines.
  m$colorScope(chrome, 'dark');

  // ---- top: the speed menu
  const top = el('div', 'bl-video-top');
  const speed = el('button', 'bl-video-speed');
  speed.type = 'button';
  const rows = PLAYBACK_RATES.map((r) => {
    const row = Item(formatRate(r)) as HTMLElement & {
      $own?: Record<string, (v: unknown) => void>;
    };
    row.$own?.tag?.(String(r));
    return row;
  });
  const section = Section(...rows) as HTMLElement & { $own?: Record<string, (v: unknown) => void> };
  const [rateValue, setRateValue] = $signal<string>('1');
  section.$own?.title?.($r(() => words().playbackSpeed));
  section.$own?.selection?.([rateValue, (v: string) => setRate(Number(v))] as const);
  const menu = Menu(speed, section) as HTMLElement & {
    $own?: Record<string, (v: unknown) => void>;
  };
  const [open, setOpenSignal] = $signal(false);
  menu.$own?.presented?.([
    open,
    (next: boolean) => {
      menuOpen = next;
      setOpenSignal(next);
      if (next) clearTimeout(hideTimer);
      else schedule();
    },
  ] as const);
  menu.$own?.label?.($r(() => words().playbackSpeed));
  top.appendChild(menu);

  // ---- middle: back, play, forward
  const middle = el('div', 'bl-video-transport');
  const back = iconButton('bl-video-skip', RiReplay10Line, 24);
  const forward = iconButton('bl-video-skip', RiForward10Line, 24);
  const play = el('button', 'bl-video-play');
  play.type = 'button';
  const shape = glyph(PLAY_SHAPE, 28);
  shape.classList.add('bl-video-play-glyph');
  const busy = spinnerGlyph(28);
  busy.classList.add('bl-video-play-busy');
  play.append(shape, busy);
  middle.append(back, play, forward);

  // ---- bottom: the timeline and the bar
  const bottom = el('div', 'bl-video-bottom');
  const timeline = mediaTrack({
    className: 'bl-video-timeline',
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
  });
  const bar = el('div', 'bl-video-bar');
  const times = el('div', 'bl-video-times');
  const elapsed = el('span', 'bl-video-time');
  const length = el('span', 'bl-video-time');
  times.append(elapsed, length);
  const tools = el('div', 'bl-video-tools');
  const sound = el('div', 'bl-video-sound');
  const mute = iconButton('bl-video-tool', RiVolumeUpLine, 20);
  const level = mediaTrack({
    className: 'bl-video-volume',
    step: 0.05,
    valueText: (v) => `${Math.round(v * 100)}%`,
    onPreview: (v) => setVolume(v),
    onCommit: (v) => setVolume(v),
  });
  sound.append(mute, level.node);
  const pip = iconButton('bl-video-tool', RiPictureInPictureLine, 20);
  const full = iconButton('bl-video-tool', RiExpandDiagonalSLine, 20);
  tools.append(sound, pip, full);
  bar.append(times, tools);
  bottom.append(timeline.node, bar);
  chrome.append(top, middle, bottom);

  // ---- the spinner while the controls are hidden, and the unavailable message
  const spinner = el('div', 'bl-video-busy');
  spinner.appendChild(spinnerGlyph(44));
  spinner.hidden = true;
  const unavailable = unavailableLayer(words, () => host.retry());

  // ---- behaviour
  const playing = () => host.isPlaying();
  const schedule = () => {
    clearTimeout(hideTimer);
    if (!playing() || scrubbing !== null || menuOpen) return;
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
  function setRate(next: number) {
    rate = next;
    setRateValue(String(next));
    if (element) element.playbackRate = next;
    drawRate();
    schedule();
  }
  function setVolume(next: number) {
    volume = Math.round(clamp(next, 0, 1) * 100) / 100;
    if (element) element.volume = volume;
    if (volume > 0 && host.isMuted()) host.setMuted(false);
    drawSound();
    schedule();
  }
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
  const togglePip = () => {
    if (!element) return;
    if (document.pictureInPictureElement === element)
      void document.exitPictureInPicture().catch(() => {});
    else void element.requestPictureInPicture?.().catch(() => {});
    schedule();
  };

  const press = (b: HTMLElement, run: () => void) =>
    b.addEventListener('click', (event) => {
      event.stopPropagation();
      run();
    });
  press(play, togglePlay);
  press(back, () => skip(-SKIP_SECONDS));
  press(forward, () => skip(SKIP_SECONDS));
  press(mute, () => {
    const next = !host.isMuted();
    host.setMuted(next);
    if (!next && volume === 0) setVolume(1);
    schedule();
  });
  press(pip, togglePip);
  press(full, toggleFullscreen);
  speed.addEventListener('click', (event) => event.stopPropagation());
  level.node.addEventListener('pointerdown', () => clearTimeout(hideTimer));

  // A tap on the picture shows or hides the controls; a double tap on a side third skips.
  let lastTap: { at: number; side: -1 | 0 | 1; shown: boolean } | null = null;
  const onClick = (event: MouseEvent) => {
    if (failed) return;
    const r = root.getBoundingClientRect();
    const x = r.width > 0 ? (event.clientX - r.left) / r.width : 0.5;
    const side: -1 | 0 | 1 = x < 1 / 3 ? -1 : x > 2 / 3 ? 1 : 0;
    const now = Date.now();
    const touch = (event as PointerEvent).pointerType === 'touch' || lastPointer === 'touch';
    if (
      touch &&
      lastTap &&
      now - lastTap.at < DOUBLE_TAP_MS &&
      side !== 0 &&
      side === lastTap.side
    ) {
      skip(side * SKIP_SECONDS);
      setShown(true);
      lastTap = null;
      return;
    }
    lastTap = { at: now, side, shown };
    setShown(!shown);
  };
  let lastPointer = '';
  const onPointerDown = (event: PointerEvent) => {
    lastPointer = event.pointerType;
  };
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') reveal();
  };
  const onPointerLeave = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' && playing() && !menuOpen && scrubbing === null) {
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
    if ((key === ' ' && !(target instanceof HTMLButtonElement)) || key === 'k') togglePlay();
    else if (key === 'ArrowLeft') skip(-SKIP_SECONDS);
    else if (key === 'ArrowRight') skip(SKIP_SECONDS);
    else if (key === 'f') toggleFullscreen();
    else if (key === 'm') mute.click();
    else return;
    event.preventDefault();
    reveal();
  };
  root.tabIndex = 0;
  root.addEventListener('click', onClick);
  root.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('pointermove', onPointerMove);
  root.addEventListener('pointerleave', onPointerLeave);
  root.addEventListener('keydown', onKey);
  const onFullscreen = () => {
    const on = isFullscreen();
    setGlyph(
      full.firstElementChild as SVGSVGElement,
      on ? RiCollapseDiagonalLine : RiExpandDiagonalSLine,
    );
    full.setAttribute('aria-label', on ? words().exitFullscreen : words().fullscreen);
    if (!on) (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
  };
  document.addEventListener('fullscreenchange', onFullscreen);
  document.addEventListener('webkitfullscreenchange', onFullscreen);

  // ---- drawing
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
    length.textContent = `/ ${formatClock(d)}`;
    timeline.set(t, d, element ? bufferedEnd(element) : 0);
  }
  function drawRate() {
    speed.textContent = formatRate(rate);
    speed.toggleAttribute('data-active', rate !== 1);
    speed.setAttribute('aria-label', `${words().playbackSpeed}, ${formatRate(rate)}`);
  }
  function drawSound() {
    const muted = host.isMuted();
    setGlyph(
      mute.firstElementChild as SVGSVGElement,
      muted || volume <= 0 ? RiVolumeMuteLine : volume < 0.5 ? RiVolumeDownLine : RiVolumeUpLine,
    );
    mute.setAttribute('aria-label', muted ? words().unmute : words().mute);
    level.set(muted ? 0 : volume, 1);
  }
  function drawBusy() {
    const wait = waiting && playing() && !failed;
    play.toggleAttribute('data-busy', wait);
    play.setAttribute('aria-busy', wait ? 'true' : 'false');
    spinner.hidden = !wait || shown;
  }
  const drawPip = () => {
    const can =
      host.pictureInPicture() &&
      element !== null &&
      typeof document !== 'undefined' &&
      (document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled ===
        true &&
      !element.disablePictureInPicture;
    pip.hidden = !can;
    const on = can && document.pictureInPictureElement === element;
    setGlyph(
      pip.firstElementChild as SVGSVGElement,
      on ? RiPictureInPictureExitLine : RiPictureInPictureLine,
    );
    pip.setAttribute('aria-label', on ? words().exitPictureInPicture : words().pictureInPicture);
  };
  const drawWords = () => {
    const w = words();
    back.setAttribute('aria-label', w.skipBack);
    forward.setAttribute('aria-label', w.skipForward);
    timeline.label(w.seek);
    level.label(w.volume);
    unavailable.words();
    drawRate();
    drawSound();
    drawPip();
    onFullscreen();
  };
  let wasPlaying: boolean | null = null;
  function sync() {
    const on = playing();
    setGlyph(shape, on ? PAUSE_SHAPE : PLAY_SHAPE);
    shape.style.setProperty('d', `path("${on ? PAUSE_SHAPE : PLAY_SHAPE}")`);
    play.setAttribute('aria-label', on ? words().pause : words().play);
    if (on !== wasPlaying) {
      wasPlaying = on;
      if (on) schedule();
      else {
        clearTimeout(hideTimer);
        setShown(true);
      }
    }
    drawTimes();
    drawSound();
    drawBusy();
  }

  // The element's own reports the model has no field for: the buffered part, the rate, the volume, picture in picture.
  const reports: Record<string, () => void> = {
    progress: drawTimes,
    ratechange: () => {
      if (element && element.playbackRate !== rate) {
        rate = element.playbackRate;
        setRateValue(String(rate));
        drawRate();
      }
    },
    volumechange: () => {
      if (element && element.volume !== volume) {
        volume = element.volume;
        drawSound();
      }
    },
    enterpictureinpicture: drawPip,
    leavepictureinpicture: drawPip,
    loadedmetadata: drawPip,
  };
  const listen = (on: boolean) => {
    if (!element) return;
    for (const [name, run] of Object.entries(reports)) {
      if (on) element.addEventListener(name, run);
      else element.removeEventListener(name, run);
    }
  };

  setWords(VIDEO_WORDS);
  drawWords();
  sync();

  return {
    layers: [chrome, spinner, unavailable.layer],
    sync,
    attach(next) {
      if (next === element) return;
      listen(false);
      element = next;
      if (element) {
        element.playbackRate = rate;
        element.volume = volume;
      }
      listen(true);
      drawPip();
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
    dispose() {
      clearTimeout(hideTimer);
      listen(false);
      root.removeEventListener('click', onClick);
      root.removeEventListener('pointerdown', onPointerDown);
      root.removeEventListener('pointermove', onPointerMove);
      root.removeEventListener('pointerleave', onPointerLeave);
      root.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('webkitfullscreenchange', onFullscreen);
    },
  };
}
