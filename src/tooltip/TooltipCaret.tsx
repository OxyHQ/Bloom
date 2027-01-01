/**
 * The tooltip caret (`TOOLTIP_CARETS`): a 12×7 triangle filled with the
 * bubble's surface and stroked with its border, drawn as its own path per side
 * rather than one path rotated — a rotated box keeps its unrotated layout
 * footprint and leaves a gap against the bubble.
 *
 * Each path is left OPEN on the edge touching the bubble, so only the two outer
 * edges carry the hairline. The caret overlaps the bubble's 1px border by that
 * one pixel, so the fill covers the border where the two join and they read as
 * one outline.
 */
import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ARROW_DEPTH, ARROW_SIZE } from './constants';

const CARETS = {
  /** The bubble sits ABOVE the trigger; the caret points down. */
  top: 'M0 0 L6 6 L12 0',
  /** The bubble sits BELOW the trigger; the caret points up. */
  bottom: 'M0 7 L6 1 L12 7',
} as const;

export function TooltipCaret({
  position,
  fill,
  stroke,
  style,
}: {
  position: 'top' | 'bottom';
  fill: string;
  stroke: string;
  style?: StyleProp<ViewStyle>;
}) {
  const caret = CARETS[position];
  return (
    <Svg
      width={ARROW_SIZE}
      height={ARROW_DEPTH}
      viewBox={`0 0 ${ARROW_SIZE} ${ARROW_DEPTH}`}
      pointerEvents="none"
      style={[{ overflow: 'visible' }, style]}
    >
      <Path d={caret} fill={fill} stroke={stroke} strokeWidth={1} />
    </Svg>
  );
}
