/**
 * The options of the input family's choices (`RadioGroup`, `Segmented`, `Picker`): their props and
 * how a choice reads them, apart from any Bloom component, so each choice's module carries only
 * its own Bloom family (controls/inputs.tsx).
 */
import type { Binding } from '../binding';
import { type Child, isNode, type Node } from '../node';
import { lastOf } from './draw';
import type { Selection } from './inputs';

export interface ChoiceProps<V extends string = string> {
  readonly selection: Binding<V> | Selection<V>;
}
export interface OptionProps {
  readonly value: string;
  readonly label: string;
}
export interface OptionGroupProps {
  readonly label: string;
}

export interface OptionOf {
  readonly node: Node;
  readonly props: OptionProps;
  /** The heading of the group it is in, if any. */
  readonly group: string | undefined;
}

/** A picker's options, in order (groups and arrays flattened, absent ones left out). */
export function optionsOf(children: readonly Child[], group?: string): OptionOf[] {
  const out: OptionOf[] = [];
  for (const child of children) {
    if (Array.isArray(child)) out.push(...optionsOf(child, group));
    else if (isNode(child) && child.kind === 'optionGroup')
      out.push(...optionsOf(child.children, (child.props as OptionGroupProps).label));
    else if (isNode(child) && child.kind === 'option')
      out.push({ node: child, props: child.props as OptionProps, group });
  }
  return out;
}

/** An option's own value modifier (an option takes no box). */
export function optionValue<K extends 'description' | 'disabled' | 'testID'>(
  node: Node,
  kind: K,
): string | boolean | undefined {
  return (lastOf(node, kind) as { value: string | boolean } | undefined)?.value;
}
