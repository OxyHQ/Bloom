import type { VectorAction } from './vector-types';

/**
 * Every clip an asset carries; what an asset import loads when it is not told otherwise. A module
 * of its own so that the loader and the compositor, which start with the avatar renderer, do not
 * link the payload decoder (`vector-pack`), which only the lazy catalog modules need.
 */
export const VECTOR_ACTIONS: readonly VectorAction[] = ['idle', 'reaction', 'work'];
