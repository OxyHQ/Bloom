import React, { useState, type PropsWithChildren } from 'react';
import { createEdgeStore } from '../layout/edge-store';
import { BottomToolbarContext } from './context';

/** Scope a page's bottom toolbar measurement to its sibling scroller. Adds no layout. */
export function BottomToolbarProvider({ children }: PropsWithChildren) {
  const [store] = useState(createEdgeStore);
  return <BottomToolbarContext.Provider value={store}>{children}</BottomToolbarContext.Provider>;
}
