import { createContext } from 'react';
import { BREAKPOINTS } from '../styles/breakpoints';
import { surfaceRevealCss } from '../surface/use-surface-presence';
import { breakpointPx } from './constants';
import {
  panelEnvelope,
  keepsCompactPages,
  resolvePanelAxis,
  eligiblePanels,
  DEFAULT_PANEL_WIDTH,
} from './panel-layout';
import type { AppShellPanelLayout } from './panel-layout-types';

/**
 * A panel painting the material fades through `--bloom-surface-presence` and its
 * content, never its own opacity: that would make it the material's backdrop
 * root and turn it flat for the whole fade.
 */
const PANEL_MATERIAL = '[data-bloom-panel-material]';

export const PanelCssContext = createContext<string | null>(null);
export const PanelResponsiveScopeContext = createContext<string | null>(null);
export const PanelCssLayoutContext = createContext<{
  layout: AppShellPanelLayout;
  gap: number;
} | null>(null);
export const panelSizeProperty = (scope: string, index: number) => `--${scope}-panel-size-${index}`;
export const panelGrowProperty = (scope: string, index: number) => `--${scope}-panel-grow-${index}`;
export const panelCssScope = (id: string) => `bloom-panels-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

/** Compile descriptor rules, never viewport measurements. The browser chooses each range. */
export function panelLayoutCss(
  scope: string,
  layout: AppShellPanelLayout,
  gap: number,
  widths: Readonly<Record<string, number>> = {},
  heights: Readonly<Record<string, number>> = {},
  fillWidth = false,
  responsiveScope = scope,
  fixedEnvelope = false,
) {
  const root = `[data-bloom-layout="${scope}"]`;
  const group = `[data-bloom-panel-group="${scope}"]`;
  const row = `${group} [data-bloom-panel-row="${scope}"]`;
  const item = (index: number) =>
    `${group} [data-bloom-panel-owner="${scope}"][data-bloom-panel-index="${index}"]`;
  const liveSize = (index: number, fallback: string) =>
    `var(${panelSizeProperty(scope, index)}, ${fallback})`;
  const deck = layout.mode === 'deck' || layout.mode === 'flow';
  const ordered = layout.transition === 'exit-before-enter';
  const geometryDelay = ordered ? 150 : 0;
  const fadeMs = ordered ? 150 : 380;
  const trailing = `${root} [data-bloom-deck-trailing="${scope}"]`;
  const geometryProperties = [
    'width',
    'height',
    'flex-basis',
    'flex-grow',
    'min-width',
    'min-height',
    'max-width',
    'max-height',
    'margin-inline-start',
    'margin-top',
  ];
  const geometryTransitions = geometryProperties
    .map((property) => `${property} 380ms cubic-bezier(.4,0,.2,1) ${geometryDelay}ms`)
    .join(',');
  const document = layout.flow === 'document' && !deck;
  const pageDeck = deck && layout.mode !== 'flow' && layout.horizontalScroll !== 'contained';
  const thresholds = new Set<number>([0]);
  for (const panel of layout.panels) {
    if (panel.hideBelow !== undefined) thresholds.add(breakpointPx(panel.hideBelow));
    if (panel.floating) thresholds.add(breakpointPx(panel.floating.below));
  }
  if (layout.collapseBelow !== undefined) thresholds.add(breakpointPx(layout.collapseBelow));
  if (typeof layout.axis === 'object')
    for (const name of Object.keys(BREAKPOINTS) as (keyof typeof BREAKPOINTS)[])
      if (layout.axis[name]) thresholds.add(BREAKPOINTS[name]);
  // Both envelope constraints interpolate as lengths. Switching max-width from
  // `none` to the reading width clamps an exiting workspace immediately, making
  // its surviving track shrink before it grows while outgoing tracks fade.
  const availableWidth =
    'max(0px, calc(100cqw - var(--bloom-nav-width, 0px) - var(--bloom-nav-gap, 0px) - var(--bloom-frame-start, 0px) - var(--bloom-frame-end, 0px)))';
  const readingWidth = fillWidth
    ? availableWidth
    : `min(var(--bloom-reading-envelope), ${availableWidth})`;
  let css = `${root} [data-bloom-reading-envelope="${scope}"]{width:${readingWidth}!important;flex-grow:0!important;flex-shrink:0!important;flex-basis:auto!important;max-width:${readingWidth}!important;interpolate-size:allow-keywords;transition:width 380ms cubic-bezier(.4,0,.2,1) ${geometryDelay}ms,max-width 380ms cubic-bezier(.4,0,.2,1) ${geometryDelay}ms}
${root} [data-bloom-shell-frame="${scope}"]{transition-delay:${geometryDelay}ms!important}
${root} [data-bloom-reading-content="${scope}"]{width:100%!important;flex-basis:100%!important;max-width:100%!important;flex-grow:1!important}
${row}{gap:0!important}
${group} [data-bloom-panel-owner="${scope}"][data-bloom-panel-index]{interpolate-size:allow-keywords;transition:${geometryTransitions},opacity ${ordered ? 150 : 380}ms cubic-bezier(.4,0,.2,1) var(--bloom-panel-fade-delay,0ms),scale 150ms ease var(--bloom-panel-fade-delay,0ms),display 380ms allow-discrete ${geometryDelay}ms;transition-behavior:allow-discrete}
${group} [data-bloom-panel-owner="${scope}"][data-bloom-panel-index]{--bloom-surface-presence-ms:${fadeMs}ms}
${group} [data-bloom-panel-owner="${scope}"][data-bloom-panel-index] ${PANEL_MATERIAL}>*{opacity:var(--bloom-surface-presence,1);transition:opacity var(--bloom-surface-presence-ms,${fadeMs}ms) cubic-bezier(.4,0,.2,1) var(--bloom-panel-fade-delay,0ms)}
${group}:not([data-bloom-panel-ready]) [data-bloom-panel-owner="${scope}"][data-bloom-panel-index],${root}:not(:has(${group}[data-bloom-panel-ready])) :is([data-bloom-reading-envelope="${scope}"],[data-bloom-shell-frame="${scope}"],[data-bloom-shell-nav="${scope}"]){transition:none!important}
${group}[data-bloom-panel-resizing] [data-bloom-panel-owner="${scope}"][data-bloom-panel-index],${root}:has(${group}[data-bloom-panel-resizing]) [data-bloom-reading-envelope="${scope}"]{transition:none!important}
${group}[data-bloom-panel-resizing]{user-select:none;cursor:col-resize}
${group}[data-bloom-panel-resizing="vertical"]{cursor:row-resize}
@media(prefers-reduced-motion:reduce){${root} [data-bloom-reading-envelope="${scope}"],${group} [data-bloom-panel-owner="${scope}"][data-bloom-panel-index],${group} [data-bloom-panel-owner="${scope}"][data-bloom-panel-index] ${PANEL_MATERIAL}>*{transition:none}${group} [data-bloom-panel-owner="${scope}"][data-bloom-panel-index]{--bloom-surface-presence-ms:0ms}}
`;
  if (pageDeck)
    css += `:root:has(${root}){container-type:scroll-state;container-name:bloom-document-scroll}\n`;
  const ranges = [...thresholds].sort((a, b) => a - b);
  for (let n = 0; n < ranges.length; n++) {
    const lower = ranges[n]!;
    const upper = ranges[n + 1];
    const query = `(min-width:${lower}px)${upper === undefined ? '' : ` and (width < ${upper}px)`}`;
    const axis = resolvePanelAxis(layout, lower);
    const vertical = axis === 'vertical';
    const eligible = eligiblePanels(layout, lower);
    const active =
      eligible.find((p) => p.id === (layout.expandedPanel ?? layout.activePanel)) ?? eligible[0];
    const forced =
      !!layout.expandedPanel ||
      (!deck && layout.collapseBelow !== undefined && lower < breakpointPx(layout.collapseBelow));
    const pageGroup = keepsCompactPages(layout, axis);
    const shown = forced ? eligible.filter((p) => p.id === active?.id) : eligible;
    const flexible = shown.some((p) =>
      vertical
        ? heights[p.id] === undefined && p.height === undefined
        : widths[p.id] === undefined && p.width === undefined,
    );
    const envelope = deck ? '100%' : `${panelEnvelope(layout, lower, gap)}px`;
    let rules = `${root} [data-bloom-reading-envelope="${scope}"]{--bloom-reading-envelope:${envelope}}\n${row}{flex-direction:${vertical ? 'column' : 'row'}!important;--bloom-panel-axis:${axis}}\n`;
    // The same CSS owner that positions tracks also paints their joined seam.
    // CSS_TRACK deliberately contains no measured geometry; React must not gate
    // this decoration on its placeholder gap, which stays zero on the web.
    rules += `${group} [data-bloom-panel-owner="${scope}"] > [data-bloom-panel-separator="${scope}"]{inset-block-start:${vertical ? 'calc(-1 * var(--bloom-panel-gap, 0px))' : '0'};inset-block-end:${vertical ? 'auto' : '0'};inset-inline-start:${vertical ? '0' : 'calc(-1 * var(--bloom-panel-gap, 0px))'};inset-inline-end:${vertical ? '0' : 'auto'};inline-size:${vertical ? 'auto' : 'var(--bloom-panel-gap, 0px)'};block-size:${vertical ? 'var(--bloom-panel-gap, 0px)' : 'auto'}}\n`;
    const hidden = (index: number) =>
      `${item(index)}{--bloom-panel-visible:0;--bloom-panel-gap:0px;--bloom-panel-fade-delay:0ms;scale:${ordered ? 0.98 : 1};flex:0 0 0px!important;display:none!important;width:${vertical ? '100%' : '0px'}!important;height:auto!important;max-width:none!important;max-height:none!important;min-width:0!important;min-height:0!important;--bloom-surface-presence:0;margin:0!important;contain:size;overflow:hidden!important;pointer-events:none!important}\n${item(index)} [data-bloom-panel-owner]{--bloom-surface-presence:0!important;--bloom-surface-presence-ms:${fadeMs}ms!important;--bloom-panel-fade-delay:0ms!important}\n${item(index)}:not(:has(${PANEL_MATERIAL})){opacity:0!important}\n`;
    for (let index = 0; index < layout.panels.length; index++) {
      const p = layout.panels[index]!;
      rules += `${item(index)}{--bloom-panel-floating:${p.floating && lower < breakpointPx(p.floating.below) ? 1 : 0}}\n`;
      const position = shown.findIndex((x) => x.id === p.id);
      const min = vertical ? p.minHeight : p.minWidth;
      const max = vertical ? p.maxHeight : p.maxWidth;
      if (pageGroup && !forced) {
        // Restore columns immediately after a page switch or a resize. A fixed
        // detail can still slide in and out, but the column's upper bound must
        // apply on the first split frame and its body must keep the same width.
        if (min !== undefined && min === max && !p.resizable) {
          rules += `${item(index)}{overflow:clip!important}${item(index)} > [data-bloom-panel-page]{min-width:min(${min}px,100cqw)!important}\n`;
          if (position >= 0)
            rules += `${item(index)}{transition-property:flex-basis,min-width,opacity}\n`;
        } else if (position >= 0) rules += `${item(index)}{transition:none}\n`;
      }
      if (position < 0) {
        rules += hidden(index);
        continue;
      }
      const dim = vertical ? (heights[p.id] ?? p.height) : (widths[p.id] ?? p.width);
      const natural = vertical && (document || layout.mode === 'flow');
      const soleSplit = !deck && !natural && shown.length === 1;
      // A percentage basis resolves to intrinsic content in an indefinite
      // document column, and to its viewport in a bounded column. Keeping this
      // basis across owner changes avoids an auto -> length interpolation that
      // briefly collapses the persistent pane to its minimum.
      const soleDocument = document && vertical && shown.length === 1 && dim === undefined;
      const basis =
        forced || soleSplit || soleDocument
          ? natural && !soleDocument
            ? 'auto'
            : '100%'
          : dim !== undefined
            ? `${dim}px`
            : natural
              ? 'auto'
              : deck
                ? `${DEFAULT_PANEL_WIDTH}px`
                : '0px';
      const grow =
        forced || soleSplit || soleDocument
          ? 1
          : natural
            ? 0
            : deck
              ? Math.max(0, p.span ?? 0)
              : fixedEnvelope && dim !== undefined && p.span === undefined
                ? 0
                : flexible && dim !== undefined
                  ? 0
                  : (p.span ?? 1);
      rules += `${item(index)}{--bloom-panel-alone-display:${shown.length === 1 ? 'flex' : 'none'};--bloom-panel-multiple-display:${shown.length === 1 ? 'none' : 'flex'};--bloom-panel-visible:1;--bloom-panel-gap:${position > 0 ? gap : 0}px;--bloom-surface-presence:1;--bloom-panel-fade-delay:${ordered ? 530 : 0}ms;scale:1;display:flex!important;flex:var(${panelGrowProperty(scope, index)}, ${grow}) ${deck || natural ? 0 : 1} ${liveSize(index, basis)}!important;width:${vertical ? '100%' : pageDeck ? (forced ? 'calc(var(--bloom-deck-viewport) - var(--bloom-frame-end))' : liveSize(index, `${dim ?? DEFAULT_PANEL_WIDTH}px`)) : dim !== undefined && !forced ? `${dim}px` : 'auto'}!important;height:auto!important;min-width:${vertical || forced ? 0 : (min ?? 0)}px!important;max-width:${vertical || forced ? '100%' : max === undefined ? (deck ? 'none' : '100%') : `${max}px`}!important;min-height:${vertical && !forced ? (min ?? 0) : 0}px!important;max-height:${vertical && !forced && max !== undefined ? `${max}px` : 'none'}!important;opacity:1!important;margin-inline-start:${!vertical && position > 0 ? gap : 0}px!important;margin-top:${vertical && position > 0 ? gap : 0}px!important}\n`;
      const entering = item(index).replace(
        group,
        `${group}[data-bloom-panel-ready]:not([data-bloom-panel-ordering])`,
      );
      rules += `@starting-style{${entering}{scale:${ordered ? 0.98 : 1};flex:0 0 0px!important;width:${vertical ? '100%' : '0px'}!important;min-width:0!important;min-height:0!important;--bloom-surface-presence:0;margin-inline-start:0!important;margin-top:0!important}${entering} [data-bloom-panel-owner]{--bloom-surface-presence:0!important}${entering}:not(:has(${PANEL_MATERIAL})){opacity:0!important}}\n`;
    }
    if (pageDeck && !vertical) {
      const trackWidths = shown.map((panel) =>
        Math.max(
          panel.minWidth ?? 0,
          Math.min(
            panel.maxWidth ?? Infinity,
            widths[panel.id] ?? panel.width ?? DEFAULT_PANEL_WIDTH,
          ),
        ),
      );
      const declaredWidth = trackWidths
        .map((value, index) => liveSize(layout.panels.indexOf(shown[index]!), `${value}px`))
        .concat(`${Math.max(0, shown.length - 1) * gap}px`)
        .join(' + ');
      const deckWidth = layout.expandedPanel
        ? 'var(--bloom-deck-viewport)'
        : `max(var(--bloom-deck-viewport), calc(${declaredWidth} + var(--bloom-frame-end)))`;
      rules += `${root} [data-bloom-shell-frame="${scope}"]{overflow:visible!important;padding-inline:0!important;--bloom-deck-viewport:calc(100cqw - var(--bloom-nav-width) - var(--bloom-nav-gap))}
${root} [data-bloom-reading-envelope="${scope}"]{width:${deckWidth}!important;min-width:0!important;max-width:${deckWidth}!important;flex:0 0 auto!important;padding-inline-start:0!important;padding-inline-end:var(--bloom-frame-end)!important}
${root} [data-bloom-reading-envelope="${scope}"]{min-width:0!important}
${root} [data-bloom-shell-nav="${scope}"]{position:sticky!important;inset-inline-start:0;top:0;z-index:200;background-color:inherit}
${root} [data-bloom-shell-nav="${scope}"]{isolation:isolate}
${root} [data-bloom-deck-trailing="${scope}"]{display:flex;position:absolute;inset-inline-end:var(--bloom-frame-end);top:50%;transform:translateY(-50%);z-index:210;width:64px;min-height:96px;padding:8px;align-items:center;justify-content:center;visibility:visible}
${root} [data-bloom-deck-trailing="${scope}"]>:not(.bloom-btn--surface){opacity:0;transition:opacity 150ms ease}
${root} [data-bloom-deck-trailing="${scope}"]:is(:hover,:focus-within)>:not(.bloom-btn--surface){opacity:1}
${surfaceRevealCss({ scope: trailing, shown: `${trailing}:hover, ${trailing}:focus-within` })}
@supports(animation-timeline:scroll(root inline)){
@keyframes ${scope}-deck-end{from{visibility:hidden}to{visibility:visible}}
${root} [data-bloom-deck-trailing="${scope}"]{position:fixed;inset-inline-end:0;animation:${scope}-deck-end steps(1,end) both;animation-timeline:scroll(root inline);animation-range:calc(100% - 1px) 100%}
}
@media(prefers-reduced-motion:reduce){${root} [data-bloom-deck-trailing="${scope}"]>*,${trailing} .bloom-btn--surface>*{transition:none}${trailing}{--bloom-surface-presence-ms:0ms}}

${root} [data-bloom-shell-nav="${scope}"]::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:var(--bloom-nav-overlay-surface);border-inline-end:1px solid var(--bloom-nav-overlay-border);opacity:0}
@supports(animation-timeline:scroll(root inline)){
@keyframes ${scope}-nav-overlap{from{opacity:0}to{opacity:1}}
@container bloom-document-scroll (scroll-state(scrollable:inline-start) or scroll-state(scrollable:inline-end)){
${root} [data-bloom-shell-nav="${scope}"]::before{animation:${scope}-nav-overlap linear both;animation-timeline:scroll(root inline);animation-range:0px max(1px,var(--bloom-frame-end))}
}
@media(prefers-reduced-motion:reduce){${root} [data-bloom-shell-nav="${scope}"]::before{animation-timing-function:steps(1,end)}}
}
${root} [data-bloom-shell-viewport-chrome="${scope}"]{position:fixed!important}
${group}{container-type:normal!important;width:100%!important;min-width:0!important}
${row}{width:100%!important;min-width:0!important}
`;
    }
    // Slide the track boundary, never reflow the page through a sliver. The
    // group is the nearest query container, even inside a narrow desktop panel.
    // Leave hidden pages laid out at zero track width so scroll offsets survive.
    // An incoming track takes any unoccupied room immediately if its predecessor
    // was removed rather than hidden (e.g. Back from a conditional detail).
    const pages =
      pageGroup && active
        ? `${group} [data-bloom-panel-owner="${scope}"][data-bloom-panel-index]{display:flex!important;overflow:clip!important}
${group} [data-bloom-panel-owner="${scope}"] > [data-bloom-panel-page]{width:100cqw}
${item(layout.panels.indexOf(active))}{transition-property:flex-basis}\n`
        : '';
    if (forced) rules += pages;
    // Insufficient split capacity selects the same active track, entirely in CSS.
    const minimum =
      eligible.reduce((sum, p) => sum + (vertical ? (p.minHeight ?? 0) : (p.minWidth ?? 0)), 0) +
      Math.max(0, eligible.length - 1) * gap;
    if (!deck && !forced && !(vertical && document) && minimum > 0) {
      rules += `@container ${scope}-group (${vertical ? 'height' : 'width'} < ${minimum}px){`;
      layout.panels.forEach((p, index) => {
        rules +=
          p.id === active?.id
            ? `${item(index)}{--bloom-panel-alone-display:flex;--bloom-panel-multiple-display:none;--bloom-panel-visible:1;--bloom-panel-gap:0px;display:flex!important;flex:1 1 0px!important;min-width:0!important;min-height:0!important;max-width:100%!important;max-height:none!important;margin:0!important;opacity:1!important;--bloom-surface-presence:1}`
            : hidden(index) +
              (p.floating?.whenConstrained ? `${item(index)}{--bloom-panel-floating:1}` : '');
      });
      rules += `${pages}}\n`;
    }
    css += `@container ${responsiveScope} ${query}{${rules}}\n`;
  }
  return css;
}
