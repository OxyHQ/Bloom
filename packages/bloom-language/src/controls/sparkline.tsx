// `Sparkline` is a family of its own, apart from the chart cards: a trend row draws it on an
// app's first page, and `@oxy.so/bloom/chart-cards` (every card) stays in the chunk that draws
// the cards. Its only import from Bloom is the sparkline's own subpath.
import {
  Sparkline as BloomSparkline,
  type SparklineProps,
} from '@oxy.so/bloom/chart-cards/sparkline';

import { Node, type ViewModifiers } from '../node';
import type { ChartShape, SparklineTone, SpaceToken } from '../tokens';
import { type ControlRenderer, defineControls } from './draw';
import { product } from './product';

/** A small line of values. */
export type SparklineKind = 'sparkline';

export type SparklineOptions = Omit<
  SparklineProps,
  | 'style'
  | 'testID'
  | 'accessibilityLabel'
  | 'color'
  | 'activeColor'
  | 'data'
  | 'tone'
  | 'width'
  | 'height'
  | 'shape'
  | 'fill'
> & { readonly width?: SpaceToken; readonly height?: SpaceToken };

/** Bloom `Sparkline`: a small line of values. */
export interface SparklineView extends ViewModifiers<SparklineView> {
  /** `accent` (default), `positive`, `negative` or `neutral`. */
  tint(value: SparklineTone): SparklineView;
  /** `curved` (default) or `sharp`. */
  shape(value: ChartShape): SparklineView;
  /** The area under the line, filled. */
  filled(value?: boolean): SparklineView;
}

export function Sparkline(data: readonly number[], options: SparklineOptions = {}): SparklineView {
  return new Node('sparkline', { data, options }, []);
}

const SPARKLINES: Record<SparklineKind, ControlRenderer> = {
  sparkline: product(BloomSparkline, {
    lengths: ['width', 'height'],
    own: (d) => ({
      tone: d.own('tint')?.value,
      shape: d.own('shape')?.value,
      fill: d.own('filled')?.value,
    }),
  }),
};
defineControls(SPARKLINES);
