import {
  AreaChartCard as BloomAreaChartCard,
  type AreaChartCardProps,
  BarListCard as BloomBarListCard,
  type BarListCardProps,
  ChartCardSurface as BloomChartCardSurface,
  type ChartCardSurfaceProps,
  ChartHeadline as BloomChartHeadline,
  type ChartHeadlineProps,
  type ChartStatTile,
  ChartStatTiles as BloomChartStatTiles,
  type ChartStatTilesProps,
  ContributionsCard as BloomContributionsCard,
  type ContributionsCardProps,
  HeatmapChartCard as BloomHeatmapChartCard,
  type HeatmapChartCardProps,
  LineChartCard as BloomLineChartCard,
  type LineChartCardProps,
  RadarChartCard as BloomRadarChartCard,
  type RadarChartCardProps,
  type SleepMetric,
  SleepScoreCard as BloomSleepScoreCard,
  type SleepScoreCardProps,
  Sparkline as BloomSparkline,
  type SparklineProps,
  StageBarsCard as BloomStageBarsCard,
  type StageBarsCardProps,
  StepsCard as BloomStepsCard,
  type StepsCardProps,
  type StepsPoint,
  TokensChartCard as BloomTokensChartCard,
  type TokensChartCardProps,
  type TokensPoint,
} from '@oxy.so/bloom/chart-cards';

import type { Bound } from '../binding';
import { type Child, Node, type ViewModifiers } from '../node';
import type {
  AreaVariant,
  CardRadius,
  ChartShape,
  ColorToken,
  InkToken,
  RadarLegend,
  RadarVariant,
  SparklineTone,
  SpaceToken,
} from '../tokens';
import { type ControlDraw, type ControlRenderer, defineControls } from './draw';
import { length, product } from './product';

/** Dashboard chart cards and the pieces they share. */
export type ChartCardKind =
  | 'areaChartCard'
  | 'barListCard'
  | 'chartCardSurface'
  | 'chartHeadline'
  | 'chartStatTiles'
  | 'contributionsCard'
  | 'heatmapChartCard'
  | 'lineChartCard'
  | 'radarChartCard'
  | 'sleepScoreCard'
  | 'sparkline'
  | 'stageBarsCard'
  | 'stepsCard'
  | 'tokensChartCard';

/** What every card leaves to the language: its box, its name and its test id. */
type Drawn = 'style' | 'testID' | 'accessibilityLabel';
/** A card's own colours, which are modifiers (roles). */
type Inks = 'color' | 'activeColor';

export type AreaChartCardOptions = Omit<
  AreaChartCardProps,
  Drawn | 'variant' | 'shape' | 'activeIndex' | 'onActiveIndexChange' | 'range' | 'onRangeChange'
>;
export type BarListCardOptions = Omit<BarListCardProps, Drawn | Inks | 'mono'>;
export type ChartCardSurfaceOptions = Omit<
  ChartCardSurfaceProps,
  Drawn | 'children' | 'gap' | 'height' | 'radius'
> & { readonly height?: SpaceToken | 'auto'; readonly radius?: CardRadius };
export type ChartHeadlineOptions = Omit<ChartHeadlineProps, Drawn | 'label'>;
export type ChartStatTilesOptions = Omit<
  ChartStatTilesProps,
  Drawn | 'items' | 'activeIndex' | 'onActiveChange'
>;
export type ContributionsCardOptions = Omit<
  ContributionsCardProps,
  Drawn | Inks | 'activeCell' | 'onActiveCellChange'
>;
export type HeatmapChartCardOptions = Omit<
  HeatmapChartCardProps,
  Drawn | Inks | 'range' | 'onRangeChange' | 'activeCell' | 'onActiveCellChange'
>;
export type LineChartCardOptions = Omit<
  LineChartCardProps,
  Drawn | Inks | 'shape' | 'activeIndex' | 'onActiveIndexChange'
>;
export type RadarChartCardOptions = Omit<
  RadarChartCardProps,
  Drawn | 'variant' | 'legend' | 'activeIndex' | 'onActiveIndexChange' | 'range' | 'onRangeChange'
>;
export type SleepScoreCardOptions = Omit<
  SleepScoreCardProps,
  Drawn | 'metrics' | 'height' | 'activeIndex' | 'onActiveIndexChange'
> & {
  readonly height?: SpaceToken;
};
export type SparklineOptions = Omit<
  SparklineProps,
  Drawn | Inks | 'data' | 'tone' | 'width' | 'height' | 'shape' | 'fill'
> & { readonly width?: SpaceToken; readonly height?: SpaceToken };
export type StageBarsCardOptions = Omit<
  StageBarsCardProps,
  Drawn | 'mono' | 'activeIndex' | 'onActiveIndexChange' | 'range' | 'onRangeChange'
>;
export type StepsCardOptions = Omit<
  StepsCardProps,
  Drawn | Inks | 'data' | 'activeIndex' | 'onActiveIndexChange'
>;
export type TokensChartCardOptions = Omit<
  TokensChartCardProps,
  Drawn | Inks | 'data' | 'plotHeight' | 'activeIndex' | 'onActiveIndexChange'
> & { readonly plotHeight?: SpaceToken };

/** A card drawn in one colour role, and another while a point is active. */
interface Inked<Self> {
  /** The series' colour: a colour role (Bloom's chart colour by default). */
  tint(value: ColorToken): Self;
  /** The active point's colour. */
  activeTint(value: ColorToken): Self;
}

/** Bloom `AreaChartCard`: stacked, overlapping or percent areas over a range. */
export interface AreaChartCardView extends ViewModifiers<AreaChartCardView> {
  activeIndex(value: Bound<AreaChartCardProps, 'activeIndex'>): AreaChartCardView;
  range(value: Bound<AreaChartCardProps, 'range'>): AreaChartCardView;
  /** `stacked` (default), `overlap` or `percent`. */
  style(value: AreaVariant): AreaChartCardView;
  /** `curved` (default) or `sharp`. */
  shape(value: ChartShape): AreaChartCardView;
}
/** Bloom `BarListCard`: ranked bars with their values, in tabs. */
export interface BarListCardView extends ViewModifiers<BarListCardView> {
  tint(value: ColorToken): BarListCardView;
  /** One ink for every bar (mid grey on light, near-white on dark). */
  mono(value?: boolean): BarListCardView;
}
/** Bloom `ChartCardSurface`: the card every chart card is drawn on. */
export interface ChartCardSurfaceView extends ViewModifiers<ChartCardSurfaceView> {
  /** The space between its children (Bloom's 16 by default). */
  spacing(value: SpaceToken): ChartCardSurfaceView;
}
/** Bloom `ChartHeadline`: a chart's label, figure and change. */
export type ChartHeadlineView = ViewModifiers<ChartHeadlineView>;
/** Bloom `ChartStatTiles`: the readings under a chart. */
export interface ChartStatTilesView extends ViewModifiers<ChartStatTilesView> {
  /** The hovered or pressed tile's index (`null`: none): a binding, the pointer writing it. */
  activeIndex(value: Bound<ChartStatTilesProps, 'activeIndex'>): ChartStatTilesView;
}
/** Bloom `ContributionsCard`: a year of activity as a grid of cells. */
export interface ContributionsCardView extends ViewModifiers<ContributionsCardView> {
  activeCell(value: Bound<ContributionsCardProps, 'activeCell'>): ContributionsCardView;
  tint(value: ColorToken): ContributionsCardView;
}
/** Bloom `HeatmapChartCard`: values by row and column, in one colour's strengths. */
export interface HeatmapChartCardView
  extends ViewModifiers<HeatmapChartCardView>,
    Inked<HeatmapChartCardView> {
  range(value: Bound<HeatmapChartCardProps, 'range'>): HeatmapChartCardView;
  activeCell(value: Bound<HeatmapChartCardProps, 'activeCell'>): HeatmapChartCardView;
}
/** Bloom `LineChartCard`: a line over a range. */
export interface LineChartCardView
  extends ViewModifiers<LineChartCardView>,
    Inked<LineChartCardView> {
  activeIndex(value: Bound<LineChartCardProps, 'activeIndex'>): LineChartCardView;
  shape(value: ChartShape): LineChartCardView;
}
/** Bloom `RadarChartCard`: values around a polygon. */
export interface RadarChartCardView extends ViewModifiers<RadarChartCardView> {
  activeIndex(value: Bound<RadarChartCardProps, 'activeIndex'>): RadarChartCardView;
  range(value: Bound<RadarChartCardProps, 'range'>): RadarChartCardView;
  /** `filled` (default), `dots`, `lines` or `score`. */
  style(value: RadarVariant): RadarChartCardView;
  /** Its legend at the `bottom` (default), the `top`, or over the chart (`overlay`). */
  legend(value: RadarLegend): RadarChartCardView;
}
/** Bloom `SleepScoreCard`: a score from its metrics. */
export interface SleepScoreCardView extends ViewModifiers<SleepScoreCardView> {
  activeIndex(value: Bound<SleepScoreCardProps, 'activeIndex'>): SleepScoreCardView;
}
/** Bloom `Sparkline`: a small line of values. */
export interface SparklineView extends ViewModifiers<SparklineView> {
  /** `accent` (default), `positive`, `negative` or `neutral`. */
  tint(value: SparklineTone): SparklineView;
  /** `curved` (default) or `sharp`. */
  shape(value: ChartShape): SparklineView;
  /** The area under the line, filled. */
  filled(value?: boolean): SparklineView;
}
/** Bloom `StageBarsCard`: a funnel's stages as bars. */
export interface StageBarsCardView extends ViewModifiers<StageBarsCardView> {
  activeIndex(value: Bound<StageBarsCardProps, 'activeIndex'>): StageBarsCardView;
  range(value: Bound<StageBarsCardProps, 'range'>): StageBarsCardView;
  /** One ink for every stage. */
  mono(value?: boolean): StageBarsCardView;
}
/** Bloom `StepsCard`: a day's steps as bars. */
export interface StepsCardView extends ViewModifiers<StepsCardView>, Inked<StepsCardView> {
  activeIndex(value: Bound<StepsCardProps, 'activeIndex'>): StepsCardView;
}
/** Bloom `TokensChartCard`: tokens used over time. */
export interface TokensChartCardView
  extends ViewModifiers<TokensChartCardView>,
    Inked<TokensChartCardView> {
  activeIndex(value: Bound<TokensChartCardProps, 'activeIndex'>): TokensChartCardView;
}

export function AreaChartCard(options: AreaChartCardOptions = {}): AreaChartCardView {
  return new Node('areaChartCard', { options }, []);
}
export function BarListCard(options: BarListCardOptions = {}): BarListCardView {
  return new Node('barListCard', { options }, []);
}
/** Bloom `ChartCardSurface` around `content` (a list of views, keyed by `.id()`, is its children). */
export function ChartCardSurface(
  content: Child,
  options: ChartCardSurfaceOptions = {},
): ChartCardSurfaceView {
  return new Node('chartCardSurface', { options }, [content]);
}
export function ChartHeadline(
  label: string,
  options: ChartHeadlineOptions = {},
): ChartHeadlineView {
  return new Node('chartHeadline', { label, options }, []);
}
export function ChartStatTiles(
  items: readonly ChartStatTile[],
  options: ChartStatTilesOptions = {},
): ChartStatTilesView {
  return new Node('chartStatTiles', { items, options }, []);
}
export function ContributionsCard(options: ContributionsCardOptions = {}): ContributionsCardView {
  return new Node('contributionsCard', { options }, []);
}
export function HeatmapChartCard(options: HeatmapChartCardOptions = {}): HeatmapChartCardView {
  return new Node('heatmapChartCard', { options }, []);
}
export function LineChartCard(options: LineChartCardOptions = {}): LineChartCardView {
  return new Node('lineChartCard', { options }, []);
}
export function RadarChartCard(options: RadarChartCardOptions = {}): RadarChartCardView {
  return new Node('radarChartCard', { options }, []);
}
export function SleepScoreCard(
  metrics: readonly SleepMetric[],
  options: SleepScoreCardOptions = {},
): SleepScoreCardView {
  return new Node('sleepScoreCard', { metrics, options }, []);
}
export function Sparkline(data: readonly number[], options: SparklineOptions = {}): SparklineView {
  return new Node('sparkline', { data, options }, []);
}
export function StageBarsCard(options: StageBarsCardOptions = {}): StageBarsCardView {
  return new Node('stageBarsCard', { options }, []);
}
export function StepsCard(
  data: readonly StepsPoint[],
  options: StepsCardOptions = {},
): StepsCardView {
  return new Node('stepsCard', { data, options }, []);
}
export function TokensChartCard(
  data: readonly TokensPoint[],
  options: TokensChartCardOptions = {},
): TokensChartCardView {
  return new Node('tokensChartCard', { data, options }, []);
}

/** The node's own `.foreground()` (the last one chained), not one handed down from above. */
function ownForeground(d: ControlDraw): InkToken | undefined {
  for (let i = d.node.modifiers.length - 1; i >= 0; i--) {
    const modifier = d.node.modifiers[i];
    if (modifier?.kind === 'foreground') return modifier.value;
  }
  return undefined;
}

/** A card's own colours, painted from their roles. */
const inks = (d: ControlDraw) => ({
  color: d.own('tint')?.value as ColorToken | undefined,
  activeColor: d.own('activeTint')?.value,
});

const CHART_CARDS: Record<ChartCardKind, ControlRenderer> = {
  areaChartCard: product(BloomAreaChartCard, {
    bindings: {
      activeIndex: ['activeIndex', 'onActiveIndexChange'],
      range: ['range', 'onRangeChange'],
    },
    own: (d) => ({ variant: d.own('style')?.value, shape: d.own('shape')?.value }),
  }),
  barListCard: product(BloomBarListCard, {
    colors: inks,
    own: (d) => ({ mono: d.own('mono')?.value }),
  }),
  chartCardSurface: product(BloomChartCardSurface, {
    radii: ['radius'],
    own: (d) => {
      const { height } = (d.node.props as { options: ChartCardSurfaceOptions }).options;
      return {
        height: height === 'auto' ? height : length(height),
        gap: length(d.own('spacing')?.value as SpaceToken | undefined),
      };
    },
  }),
  chartHeadline: product(BloomChartHeadline),
  chartStatTiles: product(BloomChartStatTiles, {
    bindings: { activeIndex: ['activeIndex', 'onActiveChange'] },
  }),
  contributionsCard: product(BloomContributionsCard, {
    bindings: { activeCell: ['activeCell', 'onActiveCellChange'] },
    colors: inks,
  }),
  heatmapChartCard: product(BloomHeatmapChartCard, {
    bindings: {
      range: ['range', 'onRangeChange'],
      activeCell: ['activeCell', 'onActiveCellChange'],
    },
    colors: inks,
  }),
  lineChartCard: product(BloomLineChartCard, {
    bindings: { activeIndex: ['activeIndex', 'onActiveIndexChange'] },
    own: (d) => ({ shape: d.own('shape')?.value }),
    colors: inks,
  }),
  radarChartCard: product(BloomRadarChartCard, {
    bindings: {
      activeIndex: ['activeIndex', 'onActiveIndexChange'],
      range: ['range', 'onRangeChange'],
    },
    own: (d) => ({ variant: d.own('style')?.value, legend: d.own('legend')?.value }),
  }),
  sleepScoreCard: product(BloomSleepScoreCard, {
    bindings: { activeIndex: ['activeIndex', 'onActiveIndexChange'] },
    lengths: ['height'],
  }),
  sparkline: product(BloomSparkline, {
    lengths: ['width', 'height'],
    // `.foreground(role)` paints the line (a chart's mark, as SwiftUI's `.foregroundStyle`): its
    // own, not one handed down, and over `.tint`'s tone.
    colors: (d) => ({ color: ownForeground(d) }),
    own: (d) => ({
      tone: d.own('tint')?.value,
      shape: d.own('shape')?.value,
      fill: d.own('filled')?.value,
    }),
  }),
  stageBarsCard: product(BloomStageBarsCard, {
    bindings: {
      activeIndex: ['activeIndex', 'onActiveIndexChange'],
      range: ['range', 'onRangeChange'],
    },
    own: (d) => ({ mono: d.own('mono')?.value }),
  }),
  stepsCard: product(BloomStepsCard, {
    bindings: { activeIndex: ['activeIndex', 'onActiveIndexChange'] },
    colors: inks,
  }),
  tokensChartCard: product(BloomTokensChartCard, {
    bindings: { activeIndex: ['activeIndex', 'onActiveIndexChange'] },
    lengths: ['plotHeight'],
    colors: inks,
  }),
};
defineControls(CHART_CARDS);
