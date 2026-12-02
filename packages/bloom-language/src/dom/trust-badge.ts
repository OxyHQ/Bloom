// A trust badge on the DOM (ADR 0004): Bloom's `TrustBadge` (`trust-badge/TrustBadge.tsx`) without
// React. The check-seal beside a person's name, tinted by their reputation score (clamped to 0 to
// 100; a non-finite one is 0): the theme's secondary grey at 1, mixed per sRGB channel toward the
// verified blue (`mixColors`), exactly `#0095F6` at 100. Score 0 draws nothing.
//
// A box of the size (`xs` 14, `sm` 16, `md` 18 by default, `lg` 22) centring the seal, an image
// named "Trust level N of 100" (`.label` renames it). With `.onPress` the seal is in a button
// (react-native-web's pressable), which keeps its press from the row around it.

import { doc, el } from './core';
import { taker } from './environment';
import { RiVerifiedBadgeFill } from './glyphs.generated';
import type { BloomElement } from './nodes';
import { $signal, $v, effect, type Value } from './reactive';
import { TRUST_BADGE, TRUST_GREY } from './trust-badge.generated';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SIDES: Readonly<Record<string, number>> = TRUST_BADGE.sizes;

/** `clampTrustScore`: 0 to 100, a non-finite number 0. */
function clamp(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.min(TRUST_BADGE.max, Math.max(0, score));
}

/** `mixColors(base, top, alpha)`: per sRGB channel, rounded. */
function mix(base: readonly number[], top: readonly number[], alpha: number): string {
  const ch = (i: number) => Math.round((top[i] ?? 0) * alpha + (base[i] ?? 0) * (1 - alpha));
  return `rgb(${ch(0)} ${ch(1)} ${ch(2)})`;
}

/** `trustBadgeColor`, in both modes (the grey is the theme's own). */
function colorOf(score: number): string {
  const s = Math.max(1, clamp(score));
  if (s >= TRUST_BADGE.max) return TRUST_BADGE.blue;
  const t = (s - 1) / (TRUST_BADGE.max - 1);
  const blue = TRUST_BADGE.blueRgb;
  return `light-dark(${mix(TRUST_GREY.light, blue, t)},${mix(TRUST_GREY.dark, blue, t)})`;
}

/** `TrustBadge(score)`: Bloom's reputation check-seal. */
export function TrustBadge(score: Value<number>): BloomElement {
  const e: BloomElement = el('div', 'bl-trust');
  e.setAttribute('role', 'img');
  const svg = doc().createElementNS(SVG_NS, 'svg');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('viewBox', '0 0 24 24');
  // Bloom's single-path glyph (`createSinglePathSVG`): its fill, no stroke, the even-odd rule.
  const path = doc().createElementNS(SVG_NS, 'path');
  path.setAttribute('stroke', 'none');
  path.setAttribute('stroke-width', '0');
  path.setAttribute('fill-rule', 'evenodd');
  path.setAttribute('clip-rule', 'evenodd');
  path.setAttribute('d', RiVerifiedBadgeFill);
  svg.appendChild(path);
  e.appendChild(svg);

  const [size, setSize] = $signal('md');
  const [label, setLabel] = $signal<string | null | undefined>(undefined);
  let button: HTMLButtonElement | null = null;
  let named = '';
  // The name is the button's when it is one, else the image's.
  let testID: string | undefined;
  const name = () => {
    const at = button ?? e;
    if (button) {
      e.removeAttribute('aria-label');
      e.removeAttribute('data-testid');
    }
    at.setAttribute('aria-label', named);
    if (testID) at.setAttribute('data-testid', testID);
  };
  effect(() => {
    const s = clamp(Number($v(score)));
    e.hidden = s === 0;
    const side = SIDES[size()] ?? TRUST_BADGE.sizes.md;
    e.style.width = e.style.height = `${side}px`;
    svg.setAttribute('width', String(side));
    svg.setAttribute('height', String(side));
    path.setAttribute('fill', s === 0 ? 'none' : colorOf(s));
    named = label() ?? `Trust level ${Math.round(s)} of ${TRUST_BADGE.max}`;
    name();
  });

  e.$own = {
    size: (v: Value<string | null | undefined>) => effect(() => setSize($v(v) ?? 'md')),
    label: (v: Value<string | null | undefined>) => effect(() => setLabel($v(v))),
    testID: (v: Value<string>) =>
      effect(() => {
        testID = $v(v);
        name();
      }),
    // A button that keeps its press from the row around it (`handlePress`'s `stopPropagation`):
    // react-native-web's pressable is a `<button>`, the seal in it, named in its place.
    onPress: (action: (() => unknown) | null | undefined) => {
      if (!action || button) return;
      button = el('button', 'bl-trust-press');
      button.type = 'button';
      button.setAttribute('role', 'button');
      button.tabIndex = 0;
      button.appendChild(svg);
      e.removeAttribute('role');
      e.appendChild(button);
      name();
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        void action();
      });
    },
  };
  // A `.controlSize()` above it is its size, as on the React path.
  return taker(e, 'trustBadge');
}
