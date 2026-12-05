import { PROGRESSIVE_EDGE_RADIUS } from '../design-tokens/progressive-edge';

export const WEB_BLUR_PER_INTENSITY = 4;
export const DEFAULT_EDGE_INTENSITY = PROGRESSIVE_EDGE_RADIUS / WEB_BLUR_PER_INTENSITY;

export { progressiveEdgeMask as buildMaskGradient } from '../design-tokens/progressive-edge';
