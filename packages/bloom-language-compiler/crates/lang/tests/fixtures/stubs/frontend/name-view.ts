// A TS slot typed by the language's own view factory type (Mention's Profile/types.ts).
import type { ComposedView } from '@oxy.so/bloom-language';
export interface NameProps {
  name: string;
}
export type NameView = (props: NameProps) => ComposedView;
export declare function drawName(view: NameView, name: string): ComposedView;
