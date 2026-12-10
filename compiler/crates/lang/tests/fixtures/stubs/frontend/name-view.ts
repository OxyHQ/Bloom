// A TS slot typed by the language's own view factory type (Mention's Profile/types.ts): a Bloom
// view is the DOM runtime's function of its props, giving its nodes.
import type { Node } from '@oxy.so/bloom-language/dom';
export type ComposedView = Node;
export interface NameProps {
  name: string;
}
export type NameView = (props: NameProps) => ComposedView;
export declare function drawName(view: NameView, name: string): ComposedView;
