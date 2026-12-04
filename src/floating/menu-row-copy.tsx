import { StyleSheet, View } from 'react-native';
import { createTokenStyles } from '../theme/color-tokens';
import { Text, TYPE_SCALE } from '../typography';

export interface MenuRowCopyProps {
  title: string;
  subtitle?: string;
}

const styles = StyleSheet.create({
  copy: { flex: 1, minWidth: 0, flexDirection: 'column' },
});

const useStyles = createTokenStyles((t) => ({
  title: { ...TYPE_SCALE['body-medium'], color: t.foreground },
  subtitle: { ...TYPE_SCALE['body-2-medium'], color: t.mutedForeground },
}));

/** A menu item's two lines. The native Lens renderer reads the same strings. */
export function MenuRowCopy({ title, subtitle }: MenuRowCopyProps) {
  const themed = useStyles();
  return (
    <View style={styles.copy}>
      <Text style={themed.title}>{title}</Text>
      {subtitle ? <Text style={themed.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}
