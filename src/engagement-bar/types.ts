import type { ComponentRef, ReactNode, Ref } from 'react';
import type {
  AccessibilityActionEvent,
  AccessibilityActionInfo,
  Insets,
  PressableProps,
  StyleProp,
  View,
  ViewStyle,
} from 'react-native';

import type { WebAriaProps } from '../styles/aria-hosts';
import type { BloomIconComponent } from '../icons/icon-component';
import type { AccentTone } from '../theme/accent-colors';
import type { BloomSize } from '../appearance/types';

/** The colour an action takes while `active`: any accent tone but the neutral one. */
export type EngagementTone = Exclude<AccentTone, 'default'>;

export interface EngagementBarProps {
  /** Vertical rails stack actions and put each count below its glyph. Default horizontal. */
  orientation?: 'horizontal' | 'vertical';
  /** Inherits BloomScope (default md). Large uses 28px glyphs for media rails. */
  size?: BloomSize;
  /** White resting glyphs/counts over media; active actions retain their semantic tone. */
  tone?: 'default' | 'onImage';
  /** Keep zero counts visible, including the first 0→1 roll. Default false. */
  showZeroCounts?: boolean;
  /** The leading actions, in reading order. */
  children: ReactNode;
  /** Actions pushed to the far edge of the row (save, translate, insights). */
  trailing?: ReactNode;
  /**
   * Formats every count in the bar. Defaults to Bloom's locale-aware compact
   * form (`12.5K` in English, `12,5 mil` in Spanish).
   */
  formatCount?: (count: number) => string;
  /** Locale for the default count format. Defaults to the nearest `LocaleProvider`. */
  locale?: string;
  /** A light impact on press and a medium one on long press. Defaults to `true`. */
  haptics?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A recipient and the operation bound to that recipient by the host app. */
export interface QuickRecipient {
  id: string;
  name: string;
  picture?: string;
  onSend: () => void | Promise<void>;
}

/** A hold offers up to four people in the supplied order. A tap still calls onPress. */
export interface QuickSendOptions {
  /** Accessible name of the picker and the long-press action. */
  label: string;
  /** Change this when recycling a row or switching accounts to cancel an open picker. */
  contextKey?: string;
  /** Synchronous snapshot taken once on hold. */
  recent?: () => readonly QuickRecipient[];
  /** Read only when the snapshot is empty. Dismissal aborts an outstanding read. */
  suggestions?: (signal: AbortSignal) => Promise<readonly QuickRecipient[]>;
  /** A failed read leaves the regular action available. Delivery errors never retry. */
  onError?: (error: unknown) => void;
}

export interface EngagementActionProps {
  /** The pressable itself, including when quick send is enabled. */
  ref?: Ref<ComponentRef<typeof View>>;
  /** The glyph at rest. */
  icon: BloomIconComponent;
  /** The glyph while `active` (a filled heart). Defaults to `icon`. */
  activeIcon?: BloomIconComponent;
  /** Required: the action is a glyph, so nothing else names it. */
  accessibilityLabel: string;
  accessibilityHint?: string;
  /** Forward the primary surface's disclosure when this action is its asChild trigger. */
  'aria-haspopup'?: WebAriaProps['aria-haspopup'];
  'aria-expanded'?: boolean;
  /** Beside the glyph, or below in a vertical bar; zero follows the bar's showZeroCounts. */
  count?: number | null;
  /**
   * Whether the viewer has done this (liked, reposted, saved). Defined makes the
   * action a toggle: it paints in `tone` and announces its pressed state.
   */
  active?: boolean;
  /** The colour while `active`. Defaults to `primary`. */
  tone?: EngagementTone;
  /**
   * Return `false` to reject the press (the viewer must sign in first): no
   * haptic and no animation follow.
   */
  onPress?: () => unknown;
  /** Use the hold gesture for quick send. Takes precedence over onLongPress. */
  quickSend?: QuickSendOptions;
  onLongPress?: () => void;
  /**
   * The pressable's own press, hover and focus, as a consumer that answers
   * them (the Bloom language's state variants) reads them.
   */
  onPressIn?: PressableProps['onPressIn'];
  onPressOut?: PressableProps['onPressOut'];
  onHoverIn?: PressableProps['onHoverIn'];
  onHoverOut?: PressableProps['onHoverOut'];
  onFocus?: PressableProps['onFocus'];
  onBlur?: PressableProps['onBlur'];
  /** Screen-reader actions — the way to reach whatever `onLongPress` does. */
  accessibilityActions?: readonly AccessibilityActionInfo[];
  onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
  /** Pops the glyph with a ring when a press turns the action on. */
  popOnActivate?: boolean;
  /** Rolls the count to its new value when a press changes it. */
  rollCount?: boolean;
  /** Working: a spinner replaces the glyph and presses are ignored, without dimming. */
  busy?: boolean;
  disabled?: boolean;
  /** Defaults to 8 on every side. */
  hitSlop?: Insets | number;
  /** Drawn over the action's own style at rest and while held. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface EngagementGroupProps {
  /** Adjacent actions that read as one control, such as an up/down vote. */
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}
