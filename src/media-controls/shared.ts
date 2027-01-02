import { IS_WEB } from '../styles/platform';
import { surfaceFillOn, surfaceTextOn } from '../styles/surface-levels';

import { resolveButtonRamps } from '../button/shared';
import type { Theme } from '../theme/types';
import { formatClock } from '../locale/format-number';
import { mixColors } from '../styles/color-contrast';

/**
 * Seconds as a clock: `m:ss` under an hour, `h:mm:ss` from an hour. Fractions
 * are floored (a player at 59.9s has not reached 1:00). Negative, `NaN` and
 * infinite input draw `0:00`.
 */
export function formatDuration(seconds: number): string {
  return formatClock(seconds);
}

/** Every colour the family paints, from the theme only. */
export interface MediaControlsPaint {
  accent: string;
  accentHover: string;
  accentPressed: string;
  onAccent: string;
  inverse: string;
  inverseHover: string;
  onInverse: string;
  text: string;
  textMuted: string;
  /** A neutral wash behind a glyph-only control under the pointer. */
  wash: string;
  rail: string;
  buffered: string;
  badge: string;
  onBadge: string;
  ring: string;
}

export function resolveMediaControlsPaint(theme: Theme): MediaControlsPaint {
  const { accent } = resolveButtonRamps(theme);
  const dark = theme.isDark;
  const { colors } = theme;
  return {
    accent: accent[500],
    accentHover: dark ? accent[400] : accent[600],
    accentPressed: dark ? accent[300] : accent[700],
    onAccent: colors.primaryForeground,
    inverse: colors.text,
    inverseHover: mixColors(colors.text, colors.background, 0.16),
    onInverse: colors.background,
    text: colors.text,
    textMuted: surfaceTextOn(theme, colors.background).textSecondary,
    wash: surfaceFillOn(theme, colors.background),
    rail: colors.contrast50,
    buffered: colors.border,
    badge: surfaceTextOn(theme, colors.background).textSecondary,
    onBadge: colors.background,
    ring: accent[500],
  };
}

// ---------------------------------------------------------------------------
//  Web CSS — focus rings and the hover reveal have no inline-style spelling, so
//  they hang off `dataSet` attributes in one adopted sheet.
// ---------------------------------------------------------------------------

export const MEDIA_CONTROLS_STYLE_ID = 'bloom-media-controls-web-css';

const FOCUSABLE = '[data-bloom-media-focusable]';
const THUMB = '[data-bloom-media-thumb]';
const TRACK = '[data-bloom-media-track]';
const VOLUME = '[data-bloom-volume-control]';
const VOLUME_SLIDER = '[data-bloom-volume-slider]';

export const MEDIA_CONTROLS_CSS = `
[data-bloom-video-idle] {
  cursor: none;
}
@keyframes bloom-video-pulse {
  from { opacity: 1; transform: scale(.85); }
  to { opacity: 0; transform: scale(1.25); }
}
@media (prefers-reduced-motion: no-preference) {
  [data-bloom-video-pulse] {
    animation: bloom-video-pulse 450ms cubic-bezier(.2, 0, 0, 1) forwards;
  }
}
${FOCUSABLE} {
  outline: none;
  cursor: pointer;
}
${FOCUSABLE}[aria-disabled="true"] {
  cursor: default;
}
${FOCUSABLE}:focus-visible {
  outline: 2px solid var(--bloom-media-ring, currentColor);
  outline-offset: 2px;
}
${TRACK}:focus-visible {
  outline-offset: 4px;
  border-radius: 4px;
}
${TRACK}:focus-visible ${THUMB} {
  opacity: 1 !important;
}
${TRACK}:focus-visible [data-bloom-media-fill] {
  background-color: var(--bloom-media-accent) !important;
}
${VOLUME}[data-bloom-volume-reveal="hover"] ${VOLUME_SLIDER} {
  opacity: 0;
  transition: opacity 150ms ease-out;
}
${VOLUME}[data-bloom-volume-reveal="hover"]:hover ${VOLUME_SLIDER},
${VOLUME}[data-bloom-volume-reveal="hover"]:focus-within ${VOLUME_SLIDER} {
  opacity: 1;
}
@media (hover: none) {
  ${VOLUME}[data-bloom-volume-reveal="hover"] ${VOLUME_SLIDER} {
    opacity: 1;
  }
}
@media (hover: hover) {
  ${VOLUME}[data-bloom-volume-reveal="expand"] ${VOLUME_SLIDER} {
    box-sizing: content-box;
    padding-inline-end: 12px;
  }
  ${VOLUME}[data-bloom-volume-reveal="expand"]:not(:hover):not(:focus-within) ${VOLUME_SLIDER} {
    max-width: 0;
    opacity: 0;
    padding-inline-end: 0;
    pointer-events: none;
  }
}
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  ${VOLUME}[data-bloom-volume-reveal="expand"] ${VOLUME_SLIDER} {
    transition: opacity 150ms ease-out, padding 150ms ease-out;
  }
}
@media (prefers-reduced-motion: reduce) {
  ${VOLUME} ${VOLUME_SLIDER} {
    transition: none;
  }
}
`;

/** Advertise a key only when the host actually handles it. */
export function mediaShortcut(label: string, key?: string) {
  if (!IS_WEB || !key) return {};
  return { title: `${label} (${key})`, 'aria-keyshortcuts': key };
}
