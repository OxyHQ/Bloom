import { Text } from '@oxy.so/bloom-language/dom';
import type { ComposedView } from '../name-view';

/** Mention's AccountBadge: a function returning a Bloom view's nodes (or nothing), not a component. */
export function AccountBadge(props: { kind?: string }): ComposedView | null {
  if (!props.kind) return null;
  return Text(props.kind);
}
