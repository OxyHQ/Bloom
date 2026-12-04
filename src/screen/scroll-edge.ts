import { createContext, useContext } from 'react';

export type ScreenScrollEdge = 'auto' | 'none';

/** Screen-wide edge paint is independent of the material on each control. */
export const ScrollEdgeContext = createContext<ScreenScrollEdge>('auto');

export function useScrollEdge() {
  return useContext(ScrollEdgeContext);
}
