import type { GlassTransition } from './glass';
import type { ViewNode } from './node';

/** The presentation policy authored on a sheet. A shared glass identity opts into matching. */
export function glassPresentationOf(node: ViewNode): GlassTransition | undefined {
  let identified = false;
  for (let i = node.modifiers.length - 1; i >= 0; i--) {
    const modifier = node.modifiers[i]!;
    if (modifier.kind === 'glassTransition') return modifier.value;
    if (modifier.kind === 'glassID') identified = true;
  }
  return identified ? 'matchedGeometry' : undefined;
}
