// `.aliaVoice(level, speaking, speaker)` on the DOM: Alia's "aqua" light while a voice is heard, Gemies' `AliaAquaSurface`
// and `AliaAquaVoice` line for line. Over the view, reaching past its edge: a shaded body of the speaker's accent along the
// pill, a lip of light that the voice pushes out of the trailing end (its upper shoulder forward, the lower one lagging), soft
// as a Gaussian of 7.2 % of the height, and a broad crest rolling from the upper shoulder into the cheek. It breathes every
// 4.6 s and swells with `level` (0 to 1, the session's own envelope, its low end expanded); below 0 a speaking voice's own
// swell. The accent is the theme's primary for Alia and its tertiary for the person (`speaker: "user"`), shaded and lit as
// `aliaVoicePalette` mixes it, per scheme (`light-dark()`). It rests, unmoving, under reduced motion.
import { bind, type Node } from './core';
import type { BloomElement } from './nodes';
import { onCleanup, type Value } from './reactive';

const SVG = 'http://www.w3.org/2000/svg';
let counter = 0;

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

/** `aliaVoicePalette`: the accent shaded and lit, light then dark (`mixColors(accent, black | white, t)`). */
function ink(accent: string, part: 'shade' | 'primary' | 'highlight', alpha: number): string {
  const mixed = (dark: boolean) => {
    const base =
      part === 'shade'
        ? `color-mix(in srgb, ${accent} ${dark ? 72 : 85}%, #000)`
        : part === 'highlight'
          ? `color-mix(in srgb, ${accent} ${dark ? 69 : 78}%, #fff)`
          : accent;
    return `color-mix(in srgb, ${base} ${(alpha * 100).toFixed(2)}%, transparent)`;
  };
  return `light-dark(${mixed(false)}, ${mixed(true)})`;
}

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

/** Draws the aqua light over `host` until the computation around the call goes. */
export function mountAliaVoice(
  host: HTMLElement,
  level: Value<number>,
  speaking: Value<boolean>,
  speaker: Value<string>,
): void {
  const id = `bl-alia-voice-${++counter}`;
  host.classList.add('bl-alia-lit');
  const root = svg('svg', { 'aria-hidden': 'true', class: 'bl-alia-voice', id });
  const defs = svg('defs');
  const soft = svg('filter', { id: `${id}-soft`, filterUnits: 'userSpaceOnUse' });
  const blur = svg('feGaussianBlur');
  soft.append(blur);
  const body = svg('linearGradient', { id: `${id}-body`, gradientUnits: 'userSpaceOnUse' });
  const volume = svg('linearGradient', { id: `${id}-volume`, gradientUnits: 'userSpaceOnUse' });
  const crestFill = svg('radialGradient', { id: `${id}-crest`, cx: '50%', cy: '50%', r: '50%' });
  const lip = svg('path', { id: `${id}-lip` });
  defs.append(soft, body, volume, crestFill, lip);
  const rect = svg('rect', { fill: `url(#${id}-body)` });
  const group = svg('g', { filter: `url(#${id}-soft)` });
  group.append(svg('use', { href: `#${id}-lip`, fill: `url(#${id}-volume)` }));
  const crest = svg('ellipse', { fill: `url(#${id}-crest)` });
  root.append(defs, rect, group, crest);
  host.append(root);

  const stops = (gradient: SVGElement, list: readonly (readonly [number, string])[]) => {
    gradient.replaceChildren(
      ...list.map(([offset, color]) => {
        const stop = svg('stop', { offset });
        stop.style.stopColor = color;
        return stop;
      }),
    );
  };
  const paintColours = (who: string) => {
    const accent = who === 'user' ? 'var(--tertiary)' : 'var(--primary)';
    // `bodyOpacity` is 0.13 light and 0.23 dark: the shade's alpha carries it per scheme.
    const shadeBody = (factor: number) =>
      `light-dark(color-mix(in srgb, color-mix(in srgb, ${accent} 85%, #000) ${(13 * factor).toFixed(2)}%, transparent), color-mix(in srgb, color-mix(in srgb, ${accent} 72%, #000) ${(23 * factor).toFixed(2)}%, transparent))`;
    stops(body, [
      [0, shadeBody(1)],
      [0.56, shadeBody(1.16)],
      [1, ink(accent, 'primary', 0)],
    ]);
    stops(volume, [
      [0, ink(accent, 'shade', 0)],
      [0.24, ink(accent, 'shade', 0.065)],
      [0.53, ink(accent, 'shade', 0.22)],
      [0.76, ink(accent, 'primary', 0.43)],
      [0.9, ink(accent, 'highlight', 0.66)],
      [1, ink(accent, 'highlight', 0.84)],
    ]);
    stops(crestFill, [
      [0, ink(accent, 'highlight', 0.68)],
      [0.27, ink(accent, 'highlight', 0.56)],
      [0.55, ink(accent, 'primary', 0.29)],
      [0.82, ink(accent, 'primary', 0.052)],
      [1, ink(accent, 'primary', 0)],
    ]);
  };

  let width = 0;
  let height = 0;
  let signalLevel = -1;
  let isSpeaking = true;
  const draw = (signal: AquaSignal) => {
    if (width <= 0 || height <= 0) return;
    lip.setAttribute('d', lipPath(width, height, signal));
    const c = crestGeometry(width, height, signal);
    crest.setAttribute('cx', String(c.cx));
    crest.setAttribute('cy', String(c.cy));
    crest.setAttribute('rx', String(c.rx));
    crest.setAttribute('ry', String(c.ry));
    crest.setAttribute('opacity', String(c.opacity));
  };
  const place = () => {
    width = host.offsetWidth;
    height = host.offsetHeight;
    if (width <= 0 || height <= 0) return;
    const pad = Math.ceil(height * 0.48);
    const left = Math.max(0, width - height * 2.2);
    root.setAttribute('width', String(width + pad * 2));
    root.setAttribute('height', String(height + pad * 2));
    root.setAttribute('viewBox', `${-pad} ${-pad} ${width + pad * 2} ${height + pad * 2}`);
    root.style.inset = `${-pad}px auto auto ${-pad}px`;
    for (const gradient of [body, volume]) {
      gradient.setAttribute('x1', String(left));
      gradient.setAttribute('y1', '0');
      gradient.setAttribute('x2', String(width));
      gradient.setAttribute('y2', '0');
    }
    soft.setAttribute('x', String(left - pad));
    soft.setAttribute('y', String(-pad));
    soft.setAttribute('width', String(width - left + 2 * pad));
    soft.setAttribute('height', String(height + pad * 2));
    blur.setAttribute('stdDeviation', String(height * 0.072));
    rect.setAttribute('width', String(width));
    rect.setAttribute('height', String(height));
    rect.setAttribute('rx', String(height / 2));
    rect.setAttribute('ry', String(height / 2));
    draw({ breath: 0, voice: 0 });
  };

  bind(speaker, (who) => paintColours(who));
  bind(level, (v) => {
    signalLevel = Number(v);
  });
  bind(speaking, (v) => {
    isSpeaking = Boolean(v);
  });
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const started = performance.now();
  let frame = 0;
  const tick = () => {
    frame = 0;
    if (motion?.matches || document.hidden) draw({ breath: 0, voice: 0 });
    else draw(aquaSignal(performance.now() - started, signalLevel, isSpeaking));
    frame = requestAnimationFrame(tick);
  };
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : undefined;
  resize?.observe(host);
  place();
  frame = requestAnimationFrame(tick);
  onCleanup(() => {
    if (frame) cancelAnimationFrame(frame);
    resize?.disconnect();
    root.remove();
    host.classList.remove('bl-alia-lit');
  });
}

/** `.aliaVoice(level, speaking, speaker)`: Alia's aqua light over the view while a voice is heard. */
export function m$aliaVoice(
  node: Node,
  level: Value<number> = -1,
  speaking: Value<boolean> = true,
  speaker: Value<string> = 'alia',
): BloomElement {
  const e = node as BloomElement;
  mountAliaVoice(e, level, speaking, speaker);
  return e;
}
