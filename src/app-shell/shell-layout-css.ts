import { useLayoutEffect, useMemo, useState } from 'react';
import { BREAKPOINTS } from '../styles/breakpoints';
import type { SidebarMetrics } from '../sidebar/metrics';
import { resolveSidebarGeometry } from '../sidebar/geometry';
import { SIDEBAR_RAIL_WIDTH } from '../sidebar/SidebarRail';
import { breakpointPx } from './constants';
import { plainNavFlushes } from './layout';
import { panelEnvelope } from './panel-layout';
import { PANEL_LAYOUT_MS } from './panel-motion';
import type { AppShellPanelLayout } from './panel-layout-types';
import type { AppShellEngineProps } from './types';

type Options = Pick<
  AppShellEngineProps,
  | 'sidebar'
  | 'navFrom'
  | 'navExpandedFrom'
  | 'framedFrom'
  | 'presentation'
  | 'panels'
  | 'variant'
  | 'navigationAlign'
  | 'topBar'
  | 'topBarVisibility'
  | 'frameInset'
> & {
  metrics: SidebarMetrics;
  layout: AppShellPanelLayout;
  gap: number;
  gutter: number;
  navigationGap: number;
  /** Whether the shell set `navigationGap` itself (rather than inheriting the column gap). */
  navigationGapDeclared?: boolean;
  contentWidth: number;
  userCollapsed: boolean;
  /** `contentMaxWidth="none"`: the envelope fills the row, so there is nothing to centre. */
  fillWidth?: boolean;
};
export interface CssShellState {
  mode: 'panel' | 'rail' | 'drawer';
  collapsed: boolean;
  capacityCollapsed: boolean;
  framed: boolean;
  small: boolean;
  compact: boolean;
}

/** Descriptor compilation only: container queries resolve the live shell width. */
export function shellLayoutCss(scope: string, options: Options) {
  const { sidebar, metrics, layout, gap, gutter, navigationGap, navigationGapDeclared } = options;
  const root = `[data-bloom-layout="${scope}"]`;
  const frame = `${root} [data-bloom-shell-frame="${scope}"]`;
  const hasNav = sidebar != null && options.variant !== 'focus';
  const automatic =
    options.navFrom === undefined &&
    options.navExpandedFrom === undefined &&
    sidebar?.variant === undefined;
  const panelFrom = options.navExpandedFrom ?? (automatic ? 'lg' : undefined);
  const navFrom =
    options.navFrom ??
    (automatic ? 'md' : panelFrom !== undefined || sidebar?.variant === 'rail' ? 'sm' : 'lg');
  const geometry = resolveSidebarGeometry(
    metrics,
    sidebar?.surface ?? 'card',
    !!sidebar?.primaryAction,
    sidebar?.content != null,
  );
  const railWidth =
    sidebar?.railWidth === undefined || !Number.isFinite(sidebar.railWidth)
      ? SIDEBAR_RAIL_WIDTH
      : Math.max(64, sidebar.railWidth);
  const thresholds = new Set([0, BREAKPOINTS.sm, breakpointPx(navFrom), BREAKPOINTS.md]);
  if (panelFrom !== undefined) thresholds.add(breakpointPx(panelFrom));
  if (options.framedFrom !== undefined) thresholds.add(breakpointPx(options.framedFrom));
  for (const panel of layout.panels) {
    if (panel.hideBelow !== undefined) thresholds.add(breakpointPx(panel.hideBelow));
    if (panel.floating) thresholds.add(breakpointPx(panel.floating.below));
  }
  if (typeof layout.axis === 'object')
    for (const key of Object.keys(BREAKPOINTS) as (keyof typeof BREAKPOINTS)[])
      if (layout.axis[key]) thresholds.add(BREAKPOINTS[key]);
  const ranges = [...thresholds].sort((a, b) => a - b);
  let css = `${frame}{padding-block-start:var(--bloom-frame-top)!important;padding-block-end:var(--bloom-frame-bottom)!important;padding-inline-start:var(--bloom-frame-alignment, var(--bloom-frame-start))!important;padding-inline-end:var(--bloom-frame-end)!important;gap:var(--bloom-nav-gap)!important;transition:padding-inline-start ${PANEL_LAYOUT_MS}ms cubic-bezier(.4,0,.2,1)}
${root} [data-bloom-reading-envelope="${scope}"]{padding-block-start:var(--bloom-body-gutter-top)!important;padding-block-end:var(--bloom-body-gutter-bottom)!important}
${root} [data-bloom-shell-nav="${scope}"]{display:var(--bloom-nav-display)!important;width:var(--bloom-nav-width)!important;flex-shrink:0;transition:width ${PANEL_LAYOUT_MS}ms cubic-bezier(.4,0,.2,1)}
${root} [data-bloom-shell-nav="${scope}"] [data-bloom-shell-nav-mode="panel"]{display:var(--bloom-panel-nav-display)!important}
${root} [data-bloom-shell-nav="${scope}"] [data-bloom-shell-nav-mode="rail"]{display:var(--bloom-rail-nav-display)!important}
${root} [data-bloom-shell-nav="${scope}"] [data-bloom-shell-nav-mode] > *{width:100%!important}
@media(prefers-reduced-motion:reduce){${frame},${root} [data-bloom-shell-nav="${scope}"]{transition:none}}
${root} [data-bloom-dock-moving] :is([data-bloom-shell-nav="${scope}"],[data-bloom-shell-frame="${scope}"],[data-bloom-reading-envelope="${scope}"]),${root} [data-bloom-dock-moving][data-bloom-shell-frame="${scope}"]{transition:none!important}
`;
  for (let index = 0; index < ranges.length; index++) {
    const width = ranges[index]!;
    const upper = ranges[index + 1];
    const inFlow = hasNav && width >= breakpointPx(navFrom);
    const mode = !inFlow
      ? 'drawer'
      : panelFrom !== undefined
        ? width >= breakpointPx(panelFrom)
          ? 'panel'
          : 'rail'
        : (sidebar?.variant ?? 'panel');
    const framed =
      options.presentation !== 'continuous' &&
      !!options.panels &&
      options.variant !== 'canvas' &&
      (options.framedFrom !== undefined
        ? width >= breakpointPx(options.framedFrom)
        : hasNav
          ? inFlow
          : width >= BREAKPOINTS.md);
    const topBarShown =
      options.topBar != null && (options.topBarVisibility === 'always' || !inFlow);
    const aligned =
      mode !== 'rail' &&
      options.navigationAlign === 'content' &&
      (options.variant === 'feed' || options.variant === 'focus');
    const panelRegion = !!options.panels && options.variant !== 'canvas';
    const plain =
      plainNavFlushes(aligned, panelRegion) && sidebar?.surface === 'plain' && !topBarShown;
    const flush = inFlow && (mode === 'rail' || sidebar?.surface === 'docked' || plain);
    const flushTop =
      flush && !(panelRegion && framed && plain && mode === 'panel' && sidebar?.alignTopToPanels);
    const outer = framed || (inFlow && (!flush || mode === 'rail')) ? gutter : 0;
    const edge = (name: 'top' | 'bottom' | 'start' | 'end') => {
      const declared = options.frameInset?.[name];
      return options.panels && outer > 0 && declared !== undefined && Number.isFinite(declared)
        ? Math.max(0, declared)
        : outer;
    };
    // A plain sidebar has no panel to space the region from: its rows carry their own inset, so
    // unless the shell declares a `navigationGap` the region beside it starts at its edge.
    const rowGap = !inFlow
      ? 0
      : mode === 'rail' && !navigationGapDeclared
        ? 0
        : sidebar?.surface === 'docked'
          ? outer
          : plain && !navigationGapDeclared
            ? 0
            : navigationGap;
    // A docked navigation's slot carries the row gap and closes from its own
    // width (plus that gap) down to what a flush one leaves of the frame.
    const docked = inFlow && sidebar?.dock != null;
    const hiddenExtent = flush && framed ? edge('start') : 0;
    const navGeometry = (collapsed: boolean) => {
      const own = !inFlow
        ? 0
        : mode === 'rail'
          ? railWidth
          : collapsed
            ? geometry.collapsedWidth
            : metrics.expanded;
      return docked
        ? `--bloom-nav-content-width:${own}px;--bloom-nav-width:calc(${hiddenExtent}px + ${own + rowGap - hiddenExtent}px * var(--bloom-nav-dock, 1));--bloom-nav-gap:0px;`
        : `--bloom-nav-content-width:${own}px;--bloom-nav-width:${own}px;--bloom-nav-gap:${rowGap}px;`;
    };
    const force = sidebar?.collapsed ?? (options.userCollapsed ? true : undefined);
    const baseCollapsed = force ?? false;
    // A centered flex row loses all free space as soon as Deck overflows it.
    // Express that alignment as a length so the browser can interpolate the
    // same frame in both directions, including RTL, without measured FLIP boxes.
    const alignmentEnvelope =
      layout.mode === 'deck' || layout.mode === 'flow'
        ? '100cqw'
        : `${panelEnvelope(layout, width, gap)}px`;
    const alignment =
      aligned && !options.fillWidth
        ? `max(var(--bloom-frame-start), calc((100cqw - var(--bloom-nav-width) - var(--bloom-nav-gap) - ${alignmentEnvelope} - var(--bloom-frame-end) + var(--bloom-frame-start)) / 2))`
        : 'var(--bloom-frame-start)';
    const state = (collapsed: boolean, capacity: boolean) =>
      `${frame}{--bloom-nav-mode:${mode};--bloom-nav-collapsed:${collapsed ? 1 : 0};--bloom-nav-capacity:${capacity ? 1 : 0};--bloom-framed:${framed ? 1 : 0};--bloom-small:${width >= BREAKPOINTS.sm ? 1 : 0};--bloom-compact:${(hasNav ? !inFlow : width < BREAKPOINTS.md) ? 1 : 0};--bloom-drawer-trigger-display:${hasNav && !inFlow ? 'flex' : 'none'};--bloom-nav-display:${inFlow ? 'flex' : 'none'};--bloom-panel-nav-display:${mode === 'panel' ? 'flex' : 'none'};--bloom-rail-nav-display:${mode === 'rail' ? 'flex' : 'none'};${navGeometry(collapsed)}--bloom-frame-top:${flushTop ? 0 : edge('top')}px;--bloom-frame-bottom:${flush ? 0 : edge('bottom')}px;--bloom-frame-start:${flush ? 0 : edge('start')}px;--bloom-frame-end:${edge('end')}px;--bloom-body-gutter-top:${flushTop ? edge('top') : 0}px;--bloom-body-gutter-bottom:${flush ? edge('bottom') : 0}px; --bloom-frame-alignment:${alignment};justify-content:flex-start!important}`;
    const query = `(min-width:${width}px)${upper === undefined ? '' : ` and (width < ${upper}px)`}`;
    let rules = state(baseCollapsed, false);
    rules += `${root} [data-bloom-shell-bar="${scope}"][data-bloom-shell-bar-visibility="compact"]{display:${inFlow ? 'none' : 'flex'}!important}\n`;
    if (!framed)
      rules += `${root} [data-bloom-reading-envelope="${scope}"]{--bloom-reading-envelope:100%!important}
${root} [data-bloom-panel-group="${scope}"] [data-bloom-panel-mask],${root} [data-bloom-panel-group="${scope}"] [data-bloom-panel-border]{display:none!important}
${root} [data-bloom-panel-group="${scope}"] [data-bloom-panel],${root} [data-bloom-panel-group="${scope}"] [data-bloom-panel-content]{border-radius:0!important;--bloom-panel-sticky-top:0px!important}`;
    if (mode === 'panel') {
      const preferred =
        layout.mode === 'deck' || layout.mode === 'flow'
          ? options.contentWidth
          : panelEnvelope(layout, width, gap);
      const required = metrics.expanded + preferred + navigationGap + gutter * 2;
      rules += `@container ${scope} (width < ${required}px){${state(force ?? true, true)}}`;
    }
    css += `@container ${scope} ${query}{${rules}}\n`;
  }
  return css;
}

export function useCssShellLayout(
  scope: string | null,
  options: Options,
): (CssShellState & { css: string }) | null {
  const [state, setState] = useState<CssShellState>({
    mode: 'panel',
    collapsed: false,
    capacityCollapsed: false,
    framed: true,
    small: true,
    compact: false,
  });
  // AppShell builds fresh panel and sidebar descriptors around their changing React children.
  // Only geometry affects this sheet. Keep the render trees (and their callbacks) out of its key.
  const { sidebar, frameInset, metrics, layout, topBar, ...dimensions } = options;
  const geometry =
    scope &&
    JSON.stringify([
      dimensions,
      sidebar != null,
      sidebar?.variant,
      sidebar?.surface,
      sidebar?.railWidth,
      sidebar?.collapsed,
      sidebar?.alignTopToPanels,
      sidebar?.dock != null,
      !!sidebar?.primaryAction,
      sidebar?.content != null,
      metrics.expanded,
      metrics.collapsedPaddingX,
      metrics.row.square,
      topBar != null,
      frameInset?.top,
      frameInset?.bottom,
      frameInset?.start,
      frameInset?.end,
      layout.mode,
      layout.axis,
      layout.panels.map((panel) => [
        panel.id,
        panel.width,
        panel.minWidth,
        panel.maxWidth,
        panel.visible,
        panel.hideBelow,
        panel.floating?.below,
      ]),
    ]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: geometry is the render-independent shellLayoutCss input.
  const css = useMemo(() => (scope ? shellLayoutCss(scope, options) : ''), [scope, geometry]);
  useLayoutEffect(() => {
    if (!scope || typeof document === 'undefined') return;
    const root = document.querySelector<HTMLElement>(`[data-bloom-layout="${scope}"]`);
    if (!root) return;
    const read = () => {
      const frame = root.querySelector<HTMLElement>(`[data-bloom-shell-frame="${scope}"]`);
      if (!frame) return;
      const style = getComputedStyle(frame);
      const value = (key: string) => style.getPropertyValue(key).trim();
      const mode = value('--bloom-nav-mode');
      if (mode !== 'panel' && mode !== 'rail' && mode !== 'drawer') return;
      const next: CssShellState = {
        mode,
        collapsed: value('--bloom-nav-collapsed') === '1',
        capacityCollapsed: value('--bloom-nav-capacity') === '1',
        framed: value('--bloom-framed') === '1',
        small: value('--bloom-small') === '1',
        compact: value('--bloom-compact') === '1',
      };
      setState((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(root);
    return () => observer.disconnect();
  }, [scope, css]);
  return scope ? { ...state, css } : null;
}
