/**
 * `HoverCard`'s own state, plus the one fact a child card needs to know.
 */
import { createContext, useContext, type RefObject, type ComponentRef } from 'react';
import type { View } from 'react-native';

export interface HoverCardContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  anchorRef: RefObject<ComponentRef<typeof View> | null>;
  /** Open after the open delay (restarts nothing if already pending). */
  /** On web a second trigger can take over the open card's position. */
  contentAnchorRef?: RefObject<ComponentRef<typeof View> | null>;
  panelId?: string;
  linked?: boolean;
  describedBy?: string;
  leaveTrigger?: () => void;
  cancelTrigger?: () => void;
  show: () => void;
  /** Close after the close delay. */
  hide: () => void;
  /** Cancel whatever is pending — the pointer arrived where it was headed. */
  hold: () => void;
}

const HoverCardContext = createContext<HoverCardContextValue | null>(null);
HoverCardContext.displayName = 'BloomHoverCardContext';

export const HoverCardProvider = HoverCardContext.Provider;

export function useHoverCard(): HoverCardContextValue {
  const value = useContext(HoverCardContext);
  if (!value) {
    throw new Error('HoverCard parts must be rendered inside a <HoverCard>.');
  }
  return value;
}

// The floating panel supplies material and motion. A flush panel lets its
// child provide the inset, so an edge-to-edge cover still has a padded body.
const HoverCardSurfaceContext = createContext<false | true | 'flush'>(false);
HoverCardSurfaceContext.displayName = 'BloomHoverCardSurfaceContext';

export const HoverCardSurfaceProvider = HoverCardSurfaceContext.Provider;

export function useInsideHoverCardSurface() {
  return useContext(HoverCardSurfaceContext);
}
