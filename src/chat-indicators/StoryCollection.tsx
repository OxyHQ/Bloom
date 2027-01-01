import {
  type ComponentRef,
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { View } from 'react-native';

type RingNode = ComponentRef<typeof View>;

interface Source {
  id: string;
  view: RingNode;
}

interface StorySession {
  /** Mounted rings only, scoped to this tray and reader. */
  attach: (source: Source) => () => void;
  find: (id: string) => RingNode | undefined;
  awaiting?: string | null;
  present: (visible: boolean) => void;
}

const StoryContext = createContext<StorySession | null>(null);
export const useStorySession = () => useContext(StoryContext);

export interface StoryCollectionProps {
  /** Selected group, including the time its data or viewer is still loading. */
  activeId?: string | null;
  children: ReactNode;
}

/** Connect a tray or individual ring to a lazy story presentation without an
 * extra view in the document. Two trays can contain the same person. */
export function StoryCollection({ activeId, children }: StoryCollectionProps) {
  const sources = useRef(new Map<string, RingNode>());
  const [visible, present] = useState(false);
  const registry = useMemo(
    () => ({
      attach({ id, view }: Source) {
        sources.current.set(id, view);
        return () => {
          if (sources.current.get(id) === view) sources.current.delete(id);
        };
      },
      find(id: string) {
        return sources.current.get(id);
      },
    }),
    [],
  );
  const session = useMemo<StorySession>(
    () => ({
      ...registry,
      present,
      awaiting: visible ? undefined : activeId,
    }),
    [registry, visible, activeId],
  );
  return <StoryContext.Provider value={session}>{children}</StoryContext.Provider>;
}
