// A TS component with a `ReactNode` slot Bloom reads (Bloom's `GroupedSectionItem`'s
// `rightElement`), and one whose props Bloom cannot read (they extend React Native's `ViewProps`).
import type { ReactNode } from 'react';
import type { ViewProps } from 'react-native';

export interface GroupedRowProps {
  title: string;
  rightElement?: React.ReactNode;
}
export declare function GroupedRow(props: GroupedRowProps): React.JSX.Element;

export interface OpaqueRowProps extends ViewProps {
  title: string;
  rightElement?: ReactNode;
}
export declare function OpaqueRow(props: OpaqueRowProps): React.JSX.Element;

/** A TS component drawn inside a Bloom view through `Embed`. */
export declare function Badge(props: { count: number }): React.JSX.Element;
