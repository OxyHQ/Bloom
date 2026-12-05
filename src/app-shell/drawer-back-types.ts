import type { ViewProps } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

/** The props of the compact Android reveal's back handler, shared by its native and neutral forks. */
export interface DrawerBackProps extends ViewProps {
  open: boolean;
  onPress: () => void;
  reveal: SharedValue<number>;
  reducedMotion: boolean;
  onCommit: (open: boolean) => void;
  onClosed?: () => void;
}
