export interface GestureResponderEvent {
  stopPropagation?: () => void;
}
export interface ViewStyle {
  flexGrow?: number;
}
export type StyleProp<T> = T | readonly T[] | null | undefined | false;
export interface ViewProps {
  style?: StyleProp<ViewStyle>;
}
export interface ListRenderItemInfo<T> {
  item: T;
  index: number;
}
export declare function FlatList<T>(props: {
  data: readonly T[] | null | undefined;
  renderItem: (info: ListRenderItemInfo<T>) => unknown;
  keyExtractor?: (item: T, index: number) => string;
  keyboardShouldPersistTaps?: 'always' | 'never' | 'handled';
  ListHeaderComponent?: unknown;
  ListFooterComponent?: unknown;
  ListEmptyComponent?: unknown;
  onEndReached?: () => void;
  onEndReachedThreshold?: number;
  className?: string;
  showsVerticalScrollIndicator?: boolean;
}): unknown;
