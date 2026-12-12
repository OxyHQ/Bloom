import type { CanonicalToken } from '../canonical-tokens';
import type { ThemeColors } from '../types';

/**
 * The `theme.colors` fields each canonical token feeds. The first is the
 * token's own field, the one `buildTheme` reads from it (`--muted-foreground`
 * is `textSecondary`); the rest are aliases an exact override also sets.
 */
export const COLOR_FIELDS = {
  background: ['background', 'primaryDark'],
  foreground: ['text'],
  surface: ['backgroundSecondary', 'primaryLight'],
  popover: ['backgroundTertiary'],
  'muted-foreground': ['textSecondary', 'icon'],
  'faint-foreground': ['textTertiary'],
  border: ['border'],
  input: ['borderLight'],
  primary: ['primary', 'tint', 'iconActive'],
  'primary-foreground': ['primaryForeground'],
  vivid: ['vivid'],
  'vivid-foreground': ['vividForeground'],
  'primary-subtle': ['primarySubtle'],
  'primary-text': ['primarySubtleForeground'],
  secondary: ['secondary'],
  'secondary-foreground': ['secondaryForeground'],
  'secondary-subtle': ['secondarySubtle'],
  'secondary-text': ['secondarySubtleForeground'],
  tertiary: ['tertiary'],
  'tertiary-foreground': ['tertiaryForeground'],
  'tertiary-subtle': ['tertiarySubtle'],
  'tertiary-text': ['tertiarySubtleForeground'],
  success: ['success'],
  'success-foreground': ['successForeground'],
  'success-subtle': ['successSubtle'],
  'success-text': ['successSubtleForeground'],
  error: ['error', 'negative'],
  'error-foreground': ['errorForeground', 'negativeForeground'],
  'error-subtle': ['errorSubtle', 'negativeSubtle'],
  'error-text': ['errorSubtleForeground', 'negativeSubtleForeground'],
  warning: ['warning'],
  'warning-foreground': ['warningForeground'],
  'warning-subtle': ['warningSubtle'],
  'warning-text': ['warningSubtleForeground'],
  info: ['info'],
  'info-foreground': ['infoForeground'],
  'info-subtle': ['infoSubtle'],
  'info-text': ['infoSubtleForeground'],
  muted: ['contrast50'],
  card: ['card'],
  destructive: ['destructive'],
  'surface-foreground': ['surfaceForeground'],
  accent: ['accent'],
} satisfies Partial<Record<CanonicalToken, readonly [keyof ThemeColors, ...(keyof ThemeColors)[]]>>;
