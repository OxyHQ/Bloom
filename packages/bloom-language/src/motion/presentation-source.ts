import type { Frame, Namespace } from './namespace';

export interface GlassSourceFrame extends Frame {
  readonly nativeTag?: number;
}

type Covered = (covered: boolean, owner: 'native' | 'surface') => void;
type Measure = () => GlassSourceFrame | undefined;
interface Source {
  measure: Measure;
  onCovered?: Covered;
}
const sources = new WeakMap<Namespace, Map<string, Set<Source>>>();

/** A sheet can be hosted in a portal. Its source still belongs to the declaring namespace. */
export function registerGlassSource(
  namespace: Namespace,
  id: string,
  measure: Measure,
  onCovered?: Covered,
) {
  let group = sources.get(namespace);
  if (!group) sources.set(namespace, (group = new Map()));
  let members = group.get(id);
  if (!members) group.set(id, (members = new Set()));
  const source = { measure, onCovered };
  members.add(source);
  return () => {
    members.delete(source);
    if (members.size === 0) group.delete(id);
  };
}

export function measureGlassSource(namespace: Namespace, id: string) {
  const members = sources.get(namespace)?.get(id);
  if (!members) return undefined;
  let visible: { frame: GlassSourceFrame; onCovered?: Covered } | undefined;
  // If two screens briefly share the identity, the last mounted, laid-out source wins.
  for (const source of members) {
    const frame = source.measure();
    if (frame && frame.width > 0 && frame.height > 0)
      visible = { frame, onCovered: source.onCovered };
  }
  return visible;
}
