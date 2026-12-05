import { Platform, requireNativeComponent, UIManager, View, type ViewProps } from 'react-native';

const manager = 'BloomReadingContentV1';
export const AppleReadingContent =
  Platform.OS === 'ios' && UIManager?.hasViewManagerConfig?.(manager)
    ? (requireNativeComponent<ViewProps & { readingKey: string }>(manager) as typeof View)
    : undefined;

export function appleReadingKey(target: unknown): string | undefined {
  return target &&
    typeof target === 'object' &&
    'readingKey' in target &&
    typeof target.readingKey === 'string'
    ? target.readingKey
    : undefined;
}
