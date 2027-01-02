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
  /** Hide custom content while another card covers it. */
  hidden: boolean;
  /** Focus the first real heading or action after the person explicitly opens the cover. */
  focusOnReveal: boolean;
  /** Supplied to custom actions when the host allows reading but not selection. */
  actionDisabled?: boolean;
}

export interface SuggestionStackProps {
  greeting: string;
  subtitle?: string;
  items: readonly SuggestionStackItem[];
  onSelect: (id: string) => void;
  /** Allow opening and reading without selecting a suggestion. */
  actionDisabled?: boolean;
  /** Custom content keeps the same scroll owner and card placement. */
  renderHeading?: () => ReactNode;
  renderSummary?: (item: SuggestionStackItem) => ReactNode;
  renderDetail?: (
    item: SuggestionStackItem,
    select: () => void,
    accessibility?: SuggestionDetailAccessibility,
  ) => ReactNode;
  /** The leading edge of the first card has scrolled out of the viewport. */
  onReadingChange?: (reading: boolean) => void;
  /** Optional content after the last open card, in the same scroll region. */
  footer?: ReactNode;
  /** Own a bounded scroll region independently of any Screen behind the host. */
  embedded?: boolean;
  /** The parent supplies a bounded viewport, as with other scrollable children. */
  style?: StyleProp<ViewStyle>;
  /** Overlapping chrome above the first open card. Defaults to the owning Screen overlay. */
  topInset?: number;
  testID?: string;
}
