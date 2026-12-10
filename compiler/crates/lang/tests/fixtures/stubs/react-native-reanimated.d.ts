// A stand-in for react-native-reanimated's hooks a fixture names (`emit/ts_generic_constraint.bloom`), as its declarations type them:
// Reanimated is no dependency of Bloom, so CI installs none. `DefaultStyle` is React Native's view style, as far as the fixture writes.
type TransformEntry =
  | { scale?: number }
  | { translateX?: number }
  | { translateY?: number }
  | { rotate?: string };
export interface DefaultStyle {
  opacity?: number;
  transform?: readonly TransformEntry[];
}
export interface SharedValue<Value> {
  value: Value;
}
export type AnimatedStyleHandle<Style> = Style;
export declare function useSharedValue<Value>(
  initialValue: Value | (() => Value),
): SharedValue<Value>;
export declare function useAnimatedStyle<Style extends DefaultStyle>(
  updater: () => Style,
  dependencies?: readonly unknown[] | null,
): AnimatedStyleHandle<Style>;
export declare function interpolate(
  value: number,
  inputRange: readonly number[],
  outputRange: readonly number[],
  type?: string,
): number;
