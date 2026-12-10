// A stand-in for the React Native names the fixtures write (`emit/ts_expected_conditional.bloom`): React Native is no dependency of
// Bloom, so CI installs none.
export interface ViewProps {
  testID?: string;
  pointerEvents?: 'auto' | 'none' | 'box-none' | 'box-only';
}
export declare const Platform: {
  readonly OS: 'ios' | 'android' | 'web';
  select<T>(choices: { ios?: T; android?: T; web?: T; default?: T }): T;
};
export declare const StyleSheet: {
  create<T extends Record<string, object>>(styles: T): T;
  readonly hairlineWidth: number;
};
