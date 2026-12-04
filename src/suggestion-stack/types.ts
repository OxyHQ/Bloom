import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export interface SuggestionStackItem {
  id: string;
  icon: ReactNode;
  title: string;
  body: string;
  actionLabel: string;
}

export interface SuggestionDetailAccessibility {
  /** Native compiled content has its own accessibility tree. Hide it while covered. */
  hidden: boolean;
  /** Focus the first real heading or action after the person explicitly opens the cover. */
  focusOnReveal: boolean;
}

export interface SuggestionStackProps {
  greeting: string;
  subtitle?: string;
  items: readonly SuggestionStackItem[];
  onSelect: (id: string) => void;
  /** Content can be supplied by a platform-compiled view; the stack keeps the scroll and focus. */
  renderHeading?: () => ReactNode;
  renderSummary?: (item: SuggestionStackItem) => ReactNode;
  renderDetail?: (
    item: SuggestionStackItem,
    select: () => void,
    accessibility?: SuggestionDetailAccessibility,
  ) => ReactNode;
  /** The leading edge of the first card has scrolled out of the viewport. */
  onReadingChange?: (reading: boolean) => void;
  /** The parent supplies a bounded viewport, as with other scrollable children. */
  style?: StyleProp<ViewStyle>;
  /** Overlapping chrome above the first open card. Defaults to the owning Screen overlay. */
  topInset?: number;
  testID?: string;
}
