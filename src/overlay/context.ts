import { createContext } from 'react';
import type { OverlayLayer } from './stack';

// A drawer in the shell has no layer. Keep that distinct from the first
// portaled surface, even though paint consumers default to the first rank.
export const OverlayLayerContext = createContext<OverlayLayer | null>(null);
OverlayLayerContext.displayName = 'BloomOverlayLayerContext';
