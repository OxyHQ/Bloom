import type { BloomSize } from './types';
import type { TypeScaleVariant } from '../typography/scale';

/** Size names express the same progression, while each control keeps its own purpose. */
export const CONTROL_LABEL_TYPE: Record<BloomSize, TypeScaleVariant> = {
  xs: 'caption-1-regular',
  sm: 'body-2-regular',
  md: 'body-regular',
  lg: 'headline-regular',
};
export const MENU_GEOMETRY = {
  xs: {
    height: 24,
    rowGap: 1,
    separatorMargin: 3,
    icon: 16,
    gap: 6,
    gutter: 30,
  },
  sm: {
    height: 26,
    rowGap: 2,
    separatorMargin: 2,
    icon: 18,
    gap: 6,
    gutter: 32,
  },
  md: {
    height: 28,
    rowGap: 2,
    separatorMargin: 2,
    icon: 20,
    gap: 8,
    gutter: 36,
  },
  lg: {
    height: 32,
    rowGap: 4,
    separatorMargin: 0,
    icon: 20,
    gap: 8,
    gutter: 36,
  },
} as const;
