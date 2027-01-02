import { useMemo } from 'react';
import { Platform, type TextStyle } from 'react-native';

import { useMessages } from '../locale/messages';
import { COMMON_MESSAGES } from '../locale/common-messages';
import { formatInteger } from '../locale/format-number';
import { darkenUntilContrast } from '../styles/color-contrast';
import { useTheme } from '../theme/use-theme';
import { CHAT_PEOPLE_MESSAGES } from './messages';
import type {
  StoryStickerLabels,
  StoryStickerLayer,
  StoryStickerProps,
} from './story-sticker-types';

/** Card artwork at the editor's reference width of 360 points. */
export const STORY_STICKER_WIDTH = 240;
export const STORY_CANVAS_WIDTH = 360;

// These colours belong to the artwork. A white print and its ink must stay
// together, including when the viewer opens it in a dark shell.
export const paper = '#ffffff';
export const ink = '#111111';
export const quiet = '#626262';
export const wash = '#f2f2f2';
export const mono = Platform.select({ ios: 'Courier', default: 'monospace' });

export function useStickerPaint() {
  const { vivid, info } = useTheme().colors;
  return useMemo(
    () => ({
      accent: darkenUntilContrast(vivid, paper)?.color ?? ink,
      link: darkenUntilContrast(info, paper)?.color ?? ink,
    }),
    [vivid, info],
  );
}

export function useStickerLabels({ labels, locale: requested }: StoryStickerProps) {
  const { messages, locale } = useMessages(CHAT_PEOPLE_MESSAGES, requested);
  const { messages: common } = useMessages(COMMON_MESSAGES, requested);
  const { sticker } = messages;
  const l: StoryStickerLabels = {
    ...sticker,
    react: messages.story.react,
    send: common.send,
    responses: (count) =>
      count === undefined
        ? sticker.responses
        : `${sticker.responses} · ${formatInteger(count, locale)}`,
    participants: (count) => `${sticker.participants} · ${formatInteger(count, locale)}`,
    ...labels,
  };
  return { l, locale };
}

/** Names are rendered once, including a sigil supplied by an older client. */
export function storyDestinationName(layer: StoryStickerLayer, fallback?: string) {
  const words = layer.text?.trim() || layer.location?.name.trim() || fallback?.trim();
  if (!words) return '';
  if (layer.kind !== 'hashtag' && layer.kind !== 'mention') return words;
  const prefix = layer.kind === 'hashtag' ? '#' : '@';
  const name = words.replace(layer.kind === 'hashtag' ? /^#+/ : /^@+/, '').trim();
  return name ? prefix + name : '';
}

export function storyLettering({ style, x = 0.5 }: StoryStickerLayer, rtl: boolean): TextStyle {
  const align = style?.align ?? (x < 1 / 3 ? 'start' : x > 2 / 3 ? 'end' : 'center');
  const font = style?.font;
  const size = style ? Math.max(12, Math.min(96, style.size ?? 28)) : 18;
  const color = style && /^#[0-9a-f]{6}$/i.test(style.color) ? style.color : paper;
  const rgb = Number.parseInt(color.slice(1), 16);
  const light = (rgb >> 16) * 0.299 + ((rgb >> 8) & 255) * 0.587 + (rgb & 255) * 0.114 > 160;
  const glow = font === 'neon';
  const plate = style?.background ?? 'none';
  return {
    fontSize: size,
    lineHeight: Math.ceil(size * 1.24),
    fontWeight: !style
      ? '500'
      : font === 'modern'
        ? '300'
        : font === 'strong'
          ? '800'
          : glow
            ? '600'
            : font === 'typewriter' || font === 'serif'
              ? '400'
              : '700',
    fontFamily:
      font === 'typewriter'
        ? mono
        : font === 'serif'
          ? Platform.select({ ios: 'Georgia', default: 'serif' })
          : undefined,
    textTransform: font === 'strong' ? 'uppercase' : undefined,
    textAlign: align === 'center' ? 'center' : (align === 'end') !== rtl ? 'right' : 'left',
    color:
      glow || plate === 'translucent' ? paper : plate === 'solid' ? (light ? ink : paper) : color,
    backgroundColor:
      plate === 'solid' ? color : plate === 'translucent' ? `${color}8c` : 'transparent',
    ...(glow || plate === 'none'
      ? {
          textShadowColor: glow ? color : 'rgba(0,0,0,0.8)',
          textShadowRadius: glow ? 6 : 2,
          textShadowOffset: { width: 0, height: glow ? 0 : 1 },
        }
      : {}),
  };
}

const MINUTE = 60_000;
/** Minutes round up. The timer wakes only when a displayed unit changes. */
export function storyCountdown(end: number, now: number) {
  const delta = end - now;
  if (!(delta > 0) || !Number.isFinite(delta)) return null;
  const whole = Math.ceil(delta / MINUTE);
  return {
    days: Math.floor(whole / 1440),
    hours: Math.floor(whole / 60) % 24,
    minutes: whole % 60,
    next: delta % MINUTE || MINUTE,
  };
}
