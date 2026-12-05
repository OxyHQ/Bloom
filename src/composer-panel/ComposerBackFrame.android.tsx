import { requireNativeComponent, UIManager, View, type ViewProps } from 'react-native';

const NAME = 'BloomComposerBackFrame';
const NativeFrame = UIManager?.hasViewManagerConfig?.(NAME)
  ? requireNativeComponent<ViewProps & { editing: boolean }>(NAME)
  : undefined;

export function ComposerBackFrame({ editing, ...props }: ViewProps & { editing: boolean }) {
  return NativeFrame ? <NativeFrame {...props} editing={editing} /> : <View {...props} />;
}
