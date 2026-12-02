/** TS components for `embed-element-props.bloom`: a row with a `ReactNode` slot, and a badge. */
import type { ReactElement } from 'react';
import { Text, View } from 'react-native';

export interface GroupedRowProps {
  title: string;
  /** As Bloom's `GroupedSectionItem` types it. */
  rightElement?: React.ReactNode;
}
export function GroupedRow(props: GroupedRowProps): ReactElement {
  return (
    <View>
      <Text>{props.title}</Text>
      {props.rightElement}
    </View>
  );
}
export function Badge(props: { count: number }): ReactElement {
  return <Text>{`badge ${props.count}`}</Text>;
}
