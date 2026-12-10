// TS components whose props take icon components (Bloom's `Glyph`): a header's leading icon, a
// list of tips each with one, as Mention's NoteTipList and Header take them.
import type { ComponentType } from 'react';

export type IconComponent = ComponentType<{ width?: number; height?: number; fill?: string }>;
export interface NoteTip {
  icon: IconComponent;
  title: string;
}
export declare function NoteTipList(props: { tips: NoteTip[] }): React.JSX.Element;
export declare function Header(props: {
  title: string;
  leadingIcon?: IconComponent;
}): React.JSX.Element;
