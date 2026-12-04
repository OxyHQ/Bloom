import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { createTokenStyles } from '../theme/color-tokens';
import { Text, TYPE_SCALE } from '../typography';

export interface MenuRowCopyProps {
  title: string;
  subtitle?: string;
  /** Optional layout for the React menu. Lens always reads title and subtitle. */
  children?: ReactElement;
}

const styles = StyleSheet.create({
  copy: { flex: 1, minWidth: 0, flexDirection: 'column' },
});

const useStyles = createTokenStyles((t) => ({
  title: { ...TYPE_SCALE['body-medium'], color: t.foreground },
  subtitle: { ...TYPE_SCALE['body-2-medium'], color: t.mutedForeground },
}));

/** A menu item's two lines. The native Lens renderer reads the same strings. */
export function MenuRowCopy({ children, ...copy }: MenuRowCopyProps) {
  return children ?? <DefaultMenuRowCopy {...copy} />;
}

function DefaultMenuRowCopy({ title, subtitle }: MenuRowCopyProps) {
  const themed = useStyles();
  return (
    <View style={styles.copy}>
      <Text style={themed.title}>{title}</Text>
      {subtitle ? <Text style={themed.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}
