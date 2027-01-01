import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { RiCheckLine } from '../icons/remix/RiCheckLine';
import { DISABLED_OPACITY } from '../styles/tokens';
import { useTheme } from '../theme/use-theme';

export function AvatarSelectionFrame({
  size,
  checked,
  disabled,
  children,
  testID,
}: {
  size: number;
  checked: boolean;
  disabled?: boolean;
  children: ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{ width: size, height: size, opacity: disabled ? DISABLED_OPACITY : 1 }}
      testID={testID}
    >
      {children}
      {checked ? (
        <View style={[StyleSheet.absoluteFill, styles.check]}>
          <RiCheckLine width={size * 0.6} height={size * 0.6} fill={colors.primaryForeground} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  check: { alignItems: 'center', justifyContent: 'center' },
});
