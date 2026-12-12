import type { BloomAppearance, BloomTone } from '../appearance/types';

/** The tint a button's menu takes: its own fill, or its tone's colour when it has one (a neutral or plain button's menu takes none). */
export function buttonMenuTint(
  appearance: BloomAppearance,
  tone: BloomTone,
  restBackground: string,
  customFill?: string,
) {
  return customFill ?? (appearance !== 'plain' && tone !== 'neutral' ? restBackground : undefined);
}
