import type * as React from 'react';
import type { ComponentType, ReactElement } from 'react';

/** chart-cards' `ChartIcon`: an element or an icon component. */
export type StatIcon = React.ReactNode | ComponentType<{ size?: number }>;

/** A row whose icon is an element or an icon component (chart-cards' `BarListItem`). */
export interface StatItem {
  label: string;
  icon?: StatIcon;
  trailing?: ReactElement | string;
}

export declare function StatList(props: { items: readonly StatItem[] }): ReactElement;
