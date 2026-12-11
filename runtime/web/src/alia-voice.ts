// `.aliaVoice(level, speaking, speaker)` on the DOM: Alia's "aqua" light while a voice is heard, Gemies' `AliaAquaSurface`
// and `AliaAquaVoice` line for line: a shaded body of the speaker's accent along the pill, a lip of light that the voice
// pushes out of the trailing end (its upper shoulder forward, the lower one lagging), soft as a Gaussian of 7.2 % of the
// height, and a broad crest rolling from the upper shoulder into the cheek. It breathes every 4.6 s and swells with `level`
// (0 to 1, the session's own envelope, its low end expanded); below 0 a speaking voice's own swell. The accent is the theme's
// primary for Alia and its tertiary for the person (`speaker: "user"`), shaded and lit as `aliaVoicePalette` mixes it, in the
// scheme the view is drawn in. It rests, unmoving, under reduced motion; a speaker written as `none` is no light.
//
// Like the spectrum (`alia-light.ts`), it is part of the surface it lights, never a layer laid over it: the view's own
// `::after` (`nodes.css`, `.bl-alia-voiced`), sized to the material the surface shows, under what it holds, its spill past
// the edge the layer's border image (ink, which widens no page). The drawing is one SVG image a frame (`voiceImage`), the
// same paths, gradients and blur as Gemies' surface, its colours the theme's resolved on the view (an image reads no CSS).
import { materialBox } from './alia-light';
import { bind, type Node } from './core';
import type { BloomElement } from './nodes';
import { onCleanup, type Value } from './reactive';

const SVG = 'http://www.w3.org/2000/svg';

export interface AquaSignal {
  breath: number;
  voice: number;
}

/** Speech pushes the upper shoulder forward while the lower shoulder lags. */
export function lipPath(width: number, height: number, { breath, voice }: AquaSignal): string {
  const left = Math.max(0, width - height * 2.2);
  const shoulder = width - height * (0.51 - breath * 0.045 + voice * 0.13);
  const tip = width + height * (-0.041 + breath * 0.037 + voice * 0.13);
  const top = height * (0.069 - breath * 0.05 - voice * 0.119);
  const bottom = height * (0.949 + breath * 0.023 + voice * 0.083);
  const middle = height * (0.51 - breath * 0.047 - voice * 0.076);
  const lowerShoulder = width - height * (0.48 - voice * 0.16);
  return `M ${left} 0 C ${left + (shoulder - left) * 0.53} 0 ${shoulder - height * 0.22} ${top} ${shoulder} ${top} C ${tip - height * 0.14} ${top} ${tip} ${middle - height * 0.24} ${tip} ${middle} C ${tip} ${middle + height * 0.25} ${tip - height * 0.12} ${bottom} ${lowerShoulder} ${bottom} C ${lowerShoulder - height * 0.27} ${bottom} ${left + (shoulder - left) * 0.47} ${height} ${left} ${height} Z`;
}

/** A broad patch rolls from the top shoulder into the cheek; its diffuse edge spills past the button. */
export function crestGeometry(width: number, height: number, { breath, voice }: AquaSignal) {
  const reach = 0.39 * breath + 0.22 * voice;
  return {
    cx: width - height * (0.73 - reach),
    cy: height * (0.14 + 0.28 * breath + 0.14 * voice),
    rx: height * (0.73 - 0.24 * breath + 0.19 * voice),
    ry: height * (0.26 + 0.14 * breath + 0.14 * voice),
    opacity: 0.31 + 0.11 * breath + 0.49 * voice,
  };
}

/** The signal at `elapsed` ms: the 4.6 s breath, and the voice's level or a speaking voice's own swell. */
export function aquaSignal(elapsed: number, level: number, speaking: boolean): AquaSignal {
  const phase = ((elapsed % 4600) / 4600) * 2 * Math.PI;
  const breath = (1 - Math.cos(phase)) / 2;
  if (Number.isFinite(level) && level >= 0) return { breath, voice: Math.sqrt(Math.min(level, 1)) };
  const voice = speaking ? 0.48 + 0.22 * Math.sin(phase * 4) + 0.15 * Math.sin(phase * 7) : 0;
  return { breath, voice };
}

/** An sRGB colour as the browser resolved it (`rgb(…)`/`rgba(…)`), its channels 0–255 and its alpha 0–1. */
function channels(color: string): [number, number, number, number] {
  const n = color.match(/[\d.]+/g)?.map(Number) ?? [];
  return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1];
}

/** `color-mix(in srgb, a p, b)`, then that at `alpha`, as an `rgba()` an image reads. */
function mix(a: readonly number[], b: readonly number[], p: number, alpha: number): string {
  const c = [0, 1, 2].map((i) => Math.round((a[i] ?? 0) * p + (b[i] ?? 0) * (1 - p)));
  return `rgba(${c[0]},${c[1]},${c[2]},${Number(alpha.toFixed(4))})`;
}

/** The colours of the light for an accent, in a scheme: `aliaVoicePalette` (`ink` of the CSS it was), resolved. */
export function voiceColours(accent: string, dark: boolean) {
  const base = channels(accent);
  const black = [0, 0, 0];
  const white = [255, 255, 255];
  const part = (which: 'shade' | 'primary' | 'highlight', alpha: number) =>
    which === 'shade'
      ? mix(base, black, dark ? 0.72 : 0.85, alpha)
      : which === 'highlight'
        ? mix(base, white, dark ? 0.69 : 0.78, alpha)
        : mix(base, base, 1, alpha);
  // `bodyOpacity` is 0.13 light and 0.23 dark: the shade's alpha carries it per scheme.
  const shadeBody = (factor: number) => part('shade', (dark ? 0.23 : 0.13) * factor);
  return {
    body: [
      [0, shadeBody(1)],
      [0.56, shadeBody(1.16)],
      [1, part('primary', 0)],
    ] as const,
    volume: [
      [0, part('shade', 0)],
      [0.24, part('shade', 0.065)],
      [0.53, part('shade', 0.22)],
      [0.76, part('primary', 0.43)],
      [0.9, part('highlight', 0.66)],
      [1, part('highlight', 0.84)],
    ] as const,
    crest: [
      [0, part('highlight', 0.68)],
      [0.27, part('highlight', 0.56)],
      [0.55, part('primary', 0.29)],
      [0.82, part('primary', 0.052)],
      [1, part('primary', 0)],
    ] as const,
  };
}

type Colours = ReturnType<typeof voiceColours>;

const stops = (list: readonly (readonly [number, string])[]) =>
  list.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join('');

/** One frame of the light for a view of `width` × `height`, past its edge by `pad`: Gemies' surface, as an SVG image. */
export function voiceImage(
  width: number,
  height: number,
  pad: number,
  colours: Colours,
  signal: AquaSignal,
): string {
  const left = Math.max(0, width - height * 2.2);
  const c = crestGeometry(width, height, signal);
  const markup =
    `<svg xmlns="${SVG}" width="${width + 2 * pad}" height="${height + 2 * pad}" viewBox="${-pad} ${-pad} ${width + 2 * pad} ${height + 2 * pad}" preserveAspectRatio="none">` +
    '<defs>' +
    `<filter id="s" filterUnits="userSpaceOnUse" x="${left - pad}" y="${-pad}" width="${width - left + 2 * pad}" height="${height + 2 * pad}"><feGaussianBlur stdDeviation="${height * 0.072}"/></filter>` +
    `<linearGradient id="b" gradientUnits="userSpaceOnUse" x1="${left}" y1="0" x2="${width}" y2="0">${stops(colours.body)}</linearGradient>` +
    `<linearGradient id="v" gradientUnits="userSpaceOnUse" x1="${left}" y1="0" x2="${width}" y2="0">${stops(colours.volume)}</linearGradient>` +
    `<radialGradient id="c" cx="50%" cy="50%" r="50%">${stops(colours.crest)}</radialGradient>` +
    '</defs>' +
    `<rect width="${width}" height="${height}" rx="${height / 2}" ry="${height / 2}" fill="url(#b)"/>` +
    `<path filter="url(#s)" fill="url(#v)" d="${lipPath(width, height, signal)}"/>` +
    `<ellipse fill="url(#c)" cx="${c.cx}" cy="${c.cy}" rx="${c.rx}" ry="${c.ry}" opacity="${c.opacity}"/>` +
    '</svg>';
  return `url("data:image/svg+xml,${encodeURIComponent(markup)}")`;
}

/** The properties the light puts on its view. */
const PROPERTIES = [
  '--bl-voice-w',
  '--bl-voice-h',
  '--bl-voice-pad',
  '--bl-voice-image',
  '--bl-voice-accent',
  '--bl-voice-dark',
];

/** A frame every other display frame: the light moves at 30 a second, as the native one does. */
const FRAME_MS = 1000 / 30;

/**
 * Lights `host` with the aqua light, its own `::after` (`nodes.css`), until the computation around the call goes. A
 * `speaker` that is none (a getter giving none included) is no light.
 */
export function mountAliaVoice(
  host: HTMLElement,
  level: Value<number>,
  speaking: Value<boolean>,
  speaker: Value<string | undefined>,
): void {
  let width = 0;
  let height = 0;
  let pad = 0;
  let signalLevel = -1;
  let isSpeaking = true;
  let who: string | undefined;
  let colours: Colours | undefined;
  let frame = 0;
  let last = -Infinity;
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const started = performance.now();

  // The accent and the scheme as the view draws them (`--bl-voice-accent`, `--bl-voice-dark`: registered colours, so the
  // browser resolves the theme's role and `light-dark()` on this very view).
  const resolve = () => {
    const drawn = getComputedStyle(host);
    const accent = drawn.getPropertyValue('--bl-voice-accent').trim();
    const dark =
      channels(drawn.getPropertyValue('--bl-voice-dark').trim() || 'rgb(0,0,0)')[0] > 127;
    colours = voiceColours(accent || 'rgb(0,0,0)', dark);
  };
  const draw = (signal: AquaSignal) => {
    if (width <= 0 || height <= 0) return;
    if (!colours) resolve();
    if (colours)
      host.style.setProperty('--bl-voice-image', voiceImage(width, height, pad, colours, signal));
  };
  const place = () => {
    if (who === undefined) return;
    const box = materialBox(host);
    width = box.width;
    height = box.height;
    if (width <= 0 || height <= 0) return;
    pad = Math.ceil(height * 0.48);
    host.style.setProperty('--bl-voice-w', `${width}px`);
    host.style.setProperty('--bl-voice-h', `${height}px`);
    host.style.setProperty('--bl-voice-pad', `${pad}px`);
    colours = undefined;
    draw({ breath: 0, voice: 0 });
  };
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (now - last < FRAME_MS - 1) return;
    last = now;
    if (motion?.matches || document.hidden) draw({ breath: 0, voice: 0 });
    else draw(aquaSignal(performance.now() - started, signalLevel, isSpeaking));
  };
  const stop = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };
  const off = () => {
    stop();
    host.classList.remove('bl-alia-voiced');
    for (const name of PROPERTIES) host.style.removeProperty(name);
  };
  const on = (next: string) => {
    host.classList.add('bl-alia-voiced');
    host.style.setProperty(
      '--bl-voice-accent',
      next === 'user' ? 'var(--tertiary)' : 'var(--primary)',
    );
    host.style.setProperty('--bl-voice-dark', 'light-dark(#000, #fff)');
    colours = undefined;
    place();
    if (!frame) frame = requestAnimationFrame(tick);
  };

  bind(level, (v) => {
    signalLevel = Number(v);
  });
  bind(speaking, (v) => {
    isSpeaking = Boolean(v);
  });
  bind(speaker, (next) => {
    who = next ?? undefined;
    if (who === undefined) off();
    else on(who);
  });
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : undefined;
  resize?.observe(host);
  // The theme changing under it (the scheme, a colour scope): its colours are read again.
  const scheme = window.matchMedia?.('(prefers-color-scheme: dark)');
  const reread = () => {
    colours = undefined;
  };
  scheme?.addEventListener?.('change', reread);
  onCleanup(() => {
    resize?.disconnect();
    scheme?.removeEventListener?.('change', reread);
    off();
  });
}

/**
 * `.aliaVoice(level, speaking, speaker)`: Alia's aqua light, part of the surface it lights, while a voice is heard. A
 * speaker written as `none` (`voice ? "alia" : none`) is no light.
 */
export function m$aliaVoice(
  node: Node,
  level: Value<number> = -1,
  speaking: Value<boolean> = true,
  speaker?: Value<string | undefined>,
): BloomElement {
  const e = node as BloomElement;
  const who = (arguments.length > 3 ? speaker : 'alia') as Value<string | undefined>;
  if (arguments.length > 3 && who === undefined) return e;
  mountAliaVoice(e, level, speaking, who);
  return e;
}
