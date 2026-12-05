/**
 * The layout family's chrome nodes (Bloom `Toolbar`, `AutoHideBar`, `ResizeHandle`, `StickySection`), and their hosts. Its scrolls (`ScrollArea`, `ScrollSurface`) are drawn by the core renderer.
 *
 * The host registers here, beside the constructors (chrome-renderer.ts): it
 * loads with them, and an app that makes none of these nodes carries neither.
 */
import { defineControls } from '../controls/draw';
import {
  Node,
  type AutoHideBarView,
  type Child,
  type ResizeHandleView,
  type StickySectionView,
  type ToolbarView,
} from '../node';
import { chromeRenderer } from './chrome-renderer';
import { AutoHideBarHost, ResizeHandleHost, StickySectionHost, ToolbarHost } from './layout-hosts';

const NO_CHILDREN: readonly Child[] = [];

defineControls({
  toolbarView: chromeRenderer(ToolbarHost, true),
  autoHideBar: chromeRenderer(AutoHideBarHost, true),
  resizeHandle: chromeRenderer(ResizeHandleHost),
  stickySection: chromeRenderer(StickySectionHost, true),
});

/** A row of tools (Bloom `Toolbar`); `.trailing(...)` keeps actions in reach at its end. */
export function Toolbar(...tools: Child[]): ToolbarView {
  return new Node('toolbarView', null, tools);
}

/** A bar that steps aside to a strip while collapsed (Bloom `AutoHideBar`): `bar`, then its body. */
export function AutoHideBar(bar: Child, ...body: Child[]): AutoHideBarView {
  return new Node('autoHideBar', { bar }, body);
}

/**
 * The separator between two panes that resizes them (Bloom `ResizeHandle`):
 * `onResize` is told the distance along the resize axis from where the drag started.
 */
export function ResizeHandle(onResize: (distance: number) => void): ResizeHandleView {
  return new Node('resizeHandle', { onResize }, NO_CHILDREN);
}

/** A section that docks under the top toolbar as the page scrolls past it (Bloom `StickySection`). */
export function StickySection(...children: Child[]): StickySectionView {
  return new Node('stickySection', null, children);
}
