import type { ReactElement } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import { EdgeScrim as BloomEdgeScrim } from '@oxy.so/bloom/page-header';

import { Node, type ViewModifiers } from '../node';
import type { ColorToken, ScrimEdge } from '../tokens';
import { type ControlRenderer, defineControls } from '../controls/draw';

/** A colour fading to nothing from one edge (Bloom `EdgeScrim`). */
export type EdgeScrimKind = 'edgeScrim';

/** Bloom `EdgeScrim`: a colour solid at one edge, fading to nothing at the other. */
export interface EdgeScrimView extends ViewModifiers<EdgeScrimView> {
  /** The colour it fades from: the surface it is drawn on (`surfaceFill`) by default. */
  color(value: ColorToken): EdgeScrimView;
}

/**
 * Bloom `EdgeScrim`: its colour solid at `edge` (`.top` or `.bottom`), fading to nothing at
 * the other along Bloom's smoothstep ramp, across the width it is given and over the height
 * its `.frame(height:)` sets. The colour is the fill of the surface it is drawn on unless
 * `.color(…)` names one. It takes no presses: what is under it stays pressable.
 */
export function EdgeScrim(edge: ScrimEdge): EdgeScrimView {
  return new Node('edgeScrim', { edge }, []);
}

/** It stretches across its stack, as a column of React Native does; a width its frame sets wins. */
const STRETCH: ViewStyle = { alignSelf: 'stretch' };

/** Bloom's scrim over the whole of its box, which takes the view's frame, as an app writes it. */
function ScrimBox({
  edge,
  color,
  style,
  testID,
}: {
  edge: ScrimEdge;
  color: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}): ReactElement {
  return (
    <View pointerEvents="none" testID={testID} style={[STRETCH, style]}>
      <BloomEdgeScrim edge={edge} color={color} />
    </View>
  );
}

const EDGE_SCRIMS: Record<EdgeScrimKind, ControlRenderer> = {
  edgeScrim: (d) => {
    const { edge } = d.node.props as { edge: ScrimEdge };
    const color = (d.own('color')?.value as ColorToken | undefined) ?? 'surfaceFill';
    return d.painted(ScrimBox, { key: d.key, edge, testID: d.testID }, { color });
  },
};
defineControls(EDGE_SCRIMS);
