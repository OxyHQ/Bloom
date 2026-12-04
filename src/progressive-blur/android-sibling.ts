import { Platform, requireNativeComponent, UIManager, View, type ViewProps } from 'react-native';

type SiblingProps = ViewProps & {
  fromBottom: boolean;
  sourceId?: number;
  underlayId?: number;
  radiusPx: number;
};

const name = 'BloomProgressiveSiblingBlurV2';
export const AndroidSiblingBlur =
  Platform.OS === 'android' &&
  Number(Platform.Version) >= 31 &&
  UIManager?.hasViewManagerConfig?.(name)
    ? requireNativeComponent<SiblingProps>(name)
    : undefined;

const reading = 'BloomReadingContentV1';
export const AndroidReadingContent =
  AndroidSiblingBlur && UIManager?.hasViewManagerConfig?.(reading)
    ? (requireNativeComponent<ViewProps>(reading) as typeof View)
    : undefined;
