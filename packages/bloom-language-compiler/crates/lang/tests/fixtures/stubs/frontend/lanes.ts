// A TS hook whose return type TS infers (emit/ts_child_foreign_line): Bloom cannot read its type,
// so `lane.name` is TS's own value there.
import type { ReactNode } from "react";

export interface Lane {
  id: string;
  name: string;
}

declare function query<T>(): { data: T | undefined };

export function useLanes() {
  const { data: lanes = [] } = query<Lane[]>();
  return { lanes };
}

export declare function LaneItem(props: { value: string; children?: ReactNode }): ReactNode;
