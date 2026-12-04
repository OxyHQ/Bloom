/**
 * The navigation column's nodes (Bloom `Sidebar`), and its host.
 *
 * The host registers here, beside the constructors (chrome-renderer.ts): it
 * loads with them, and an app that makes none of these nodes carries neither.
 */
import { defineControls } from '../controls/draw';
import {
  Node,
  type Child,
  type IconComponent,
  type NavItemView,
  type SidebarModeView,
  type SidebarView,
  type TreeFolderView,
  type TreeItemView,
  type TreeSectionView,
} from '../node';
import { chromeRenderer } from './chrome-renderer';
import { SidebarHost } from './sidebar-host';

const NO_CHILDREN: readonly Child[] = [];

defineControls({ sidebar: chromeRenderer(SidebarHost) });

/** A sidebar row: a `NavItem`, a `SidebarMode`, a `TreeSection`, or a list of them. */
export type SidebarRow =
  | NavItemView
  | SidebarModeView
  | TreeSectionView
  | false
  | null
  | undefined
  | readonly SidebarRow[];

/** A tree's row: a `TreeFolder` or a `TreeItem` (a folder only directly in a section). */
export type TreeRow = TreeFolderView | TreeItemView | false | null | undefined | readonly TreeRow[];

/**
 * The app's navigation column (Bloom `Sidebar`): its destinations and its
 * tree, in order.
 *
 * ```ts
 * Sidebar(
 *   NavItem('Home', RiHome5Line).id('home').link('/'),
 *   NavItem('Settings', RiSettings3Line).id('settings').secondary(),
 *   TreeSection('Projects', TreeItem('Roadmap').id('roadmap').icon(RiFileLine)),
 * ).selection([current, setCurrent])
 * ```
 */
export function Sidebar(...rows: SidebarRow[]): SidebarView {
  return new Node('sidebar', null, rows as Child[]);
}

/** A sidebar destination: its label and glyph. */
export function NavItem(label: string, icon: IconComponent): NavItemView {
  return new Node('navItem', { label, icon }, NO_CHILDREN);
}

/** A mode of the sidebar's switcher under its top toolbar: its label and glyph. */
export function SidebarMode(label: string, icon: IconComponent): SidebarModeView {
  return new Node('sidebarMode', { label, icon }, NO_CHILDREN);
}

/** A section of the sidebar's tree, under its heading. */
export function TreeSection(label: string, ...rows: TreeRow[]): TreeSectionView {
  return new Node('treeSection', { label }, rows as Child[]);
}

/** A folder of a tree section: rows under a disclosure. */
export function TreeFolder(
  label: string,
  ...items: (TreeItemView | false | null | undefined | readonly TreeItemView[])[]
): TreeFolderView {
  return new Node('treeFolder', { label }, items as Child[]);
}

/** A row of the tree; its children are rows nested under it. */
export function TreeItem(
  label: string,
  ...items: (TreeItemView | false | null | undefined | readonly TreeItemView[])[]
): TreeItemView {
  return new Node('treeItem', { label }, items as Child[]);
}
