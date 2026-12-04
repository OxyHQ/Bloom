import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export interface SuggestionStackItem {
  id: string;
  icon: ReactNode;
  title: string;
  body: string;
  actionLabel: string;
}

export interface SuggestionStackProps {
  greeting: string;
  subtitle?: string;
  items: readonly SuggestionStackItem[];
  onSelect: (id: string) => void;
  /** The parent supplies a bounded viewport, as with other scrollable children. */
  style?: StyleProp<ViewStyle>;
  /** Overlapping chrome above the first open card. Defaults to the owning Screen overlay. */
  topInset?: number;
  testID?: string;
}
