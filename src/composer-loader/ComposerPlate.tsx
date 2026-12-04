import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LensMaterialProvider } from '../floating/lens/lens-material';
import type { Surface } from '../surface/Surface';

/** The field and its menu triggers remain above this optical layer. */
export function ComposerPlate({
  surface: Paint,
  radius,
  fill,
  style,
  testID,
}: {
  surface: typeof Surface;
  radius: number;
  fill?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View aria-hidden pointerEvents="none" style={[StyleSheet.absoluteFill, style]} testID={testID}>
      <LensMaterialProvider value="surface">
        <Paint material="lens" radius={radius} fill={fill} style={styles.fill} />
      </LensMaterialProvider>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
