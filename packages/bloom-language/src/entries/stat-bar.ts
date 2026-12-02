/**
 * `@oxy.so/bloom-language/stat-bar`: meters, progress bars and sparklines, the small
 * graphics a row draws inline. `Sparkline` imports Bloom's sparkline alone, never the chart
 * cards (`/chart-cards`), so a trend row on an app's first page carries no card.
 */
export {
  Meter,
  MeterRing,
  ProgressBar,
  ProgressRing,
  SplitBar,
  StatBar,
} from '../controls/stat-bar';
export type { MeterReveal, MeterRingView, MeterView, StatBarView } from '../controls/stat-bar';
export { Sparkline } from '../controls/sparkline';
export type { SparklineOptions, SparklineView } from '../controls/sparkline';
