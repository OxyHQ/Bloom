import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';

import { useHoverCard } from './context';

const MountedContext = createContext<((present: boolean) => void) | null>(null);

/**
 * Mount an expensive preview only after hover intent. The rendered panel (or
 * native sheet) owns the exit, including reduced motion. A preview still loading
 * when its trigger closes has no mounted surface to retain.
 */
export function HoverCardPresence({ children }: { children: ReactNode }) {
  const { open } = useHoverCard();
  const [mounted, setMounted] = useState(false);
  return open || mounted ? (
    <MountedContext.Provider value={setMounted}>{children}</MountedContext.Provider>
  ) : null;
}

/** Inside the surface, so queries leave with the last painted frame. */
export function HoverCardBody({ children }: { children: ReactNode }) {
  const setMounted = useContext(MountedContext);
  useLayoutEffect(() => {
    if (!setMounted) return;
    setMounted(true);
    return () => setMounted(false);
  }, [setMounted]);
  return children;
}
