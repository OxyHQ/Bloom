/**
 * A `Sidebar` as Bloom's `Sidebar`, on every platform: its `NavItem` rows are
 * its `items` (the `.secondary()` ones its `secondaryItems`), its
 * `TreeSection`s its `tree`, and its modifiers its own props. Every row is the
 * plain data Bloom's sidebar reads; a row's press goes through the
 * environment's navigator when it is a `navigate()`.
 */
import type { ReactNode } from 'react';
import {
  Sidebar,
  type SidebarAccount,
  type SidebarLogo,
  type SidebarMode,
  type SidebarNavItem,
  type SidebarOnboardingCardProps,
  type SidebarPlan,
  type SidebarProps,
  type SidebarTeam,
  type SidebarTree,
  type SidebarTreeDrop,
  type SidebarTreeFolder,
  type SidebarTreeItem,
} from '@oxy.so/bloom/sidebar';

import type { Binding } from '../binding';
import type {
  Child,
  IconComponent,
  Node,
  Press,
  SidebarBottomToolbar,
  SidebarOnboarding,
  TreeDrop,
} from '../node';
import { nodesOf, valuesOf } from '../platform/values';
import type { NodeHostProps } from '../platform/host.types';
import type {
  ContentAlignment,
  ModePresentation,
  SidebarSize,
  SidebarSurface,
  SidebarVariant,
  TeamPlacement,
} from '../tokens';
import { defined } from './defined';

type Draw = NodeHostProps['render'];
type PressOf = NodeHostProps['press'];

function labelOf(node: Node): string {
  return (node.props as { label: string }).label;
}

/** A tree row's, folder's or section's `.expanded()` binding, as Bloom's `open` and its setter. */
function expandedOf(values: Readonly<Record<string, unknown>>) {
  const expanded = values.expanded as Binding<boolean> | undefined;
  return { open: expanded?.[0], onOpenChange: expanded?.[1] };
}
/** Controls at a row's end, as one element; none when the chain names none. */
function trailingOf(values: Record<string, unknown>, render: Draw): ReactNode | undefined {
  const trailing = values.trailing as readonly Child[] | undefined;
  return trailing && trailing.length > 0 ? render(trailing) : undefined;
}

function navItemOf(node: Node, press: PressOf): SidebarNavItem {
  const values = valuesOf(node);
  const { label, icon } = node.props as { label: string; icon: IconComponent };
  return defined({
    key: (values.id as string | undefined) ?? label,
    label,
    icon,
    activeIcon: values.activeIcon as IconComponent | undefined,
    href: values.link as string | undefined,
    badge: values.badge as string | number | undefined,
    shortcut: values.shortcut as string | undefined,
    onPress: press(values.onPress as Press | undefined),
    onLongPress: values.onLongPress as (() => void) | undefined,
  });
}

function treeItemOf(node: Node, render: Draw, press: PressOf): SidebarTreeItem {
  const values = valuesOf(node);
  const label = labelOf(node);
  const nested = nodesOf(node.children).filter((child) => child.kind === 'treeItem');
  return defined({
    key: (values.id as string | undefined) ?? label,
    label,
    icon: values.icon as IconComponent | undefined,
    description: values.subtitle as string | undefined,
    meta: values.meta as string | undefined,
    href: values.link as string | undefined,
    actions: trailingOf(values, render),
    disabled: values.disabled as boolean | undefined,
    ...expandedOf(values),
    emptyLabel: values.emptyLabel as string | undefined,
    onPress: press(values.onPress as Press | undefined),
    onLongPress: values.onLongPress as (() => void) | undefined,
    items: nested.length > 0 ? nested.map((item) => treeItemOf(item, render, press)) : undefined,
    draggable: values.draggable as boolean | undefined,
    droppable: values.droppable as boolean | undefined,
    dropBeside: values.dropBeside as boolean | undefined,
  });
}

function modeOf(node: Node): SidebarMode {
  const values = valuesOf(node);
  const { label, icon } = node.props as { label: string; icon: IconComponent };
  return defined({
    key: (values.id as string | undefined) ?? label,
    label,
    icon,
    shortcut: values.shortcut as string | undefined,
  });
}

/** Bloom's onboarding card from the language's: its leading view drawn. */
function onboardingOf(card: SidebarOnboarding, render: Draw): SidebarOnboardingCardProps {
  const { leading, ...rest } = card;
  return defined({ ...rest, leading: leading ? render(leading) : undefined });
}

/** A section's identity, as Bloom keys it: its key, else its label. */
function sectionId(section: SidebarTree): string {
  return section.key ?? section.label;
}

/** Bloom's drop, by id: what the language's `.onDrop` is told. */
function dropOf(drop: SidebarTreeDrop): TreeDrop {
  return defined({
    id: drop.item.key,
    from: sectionId(drop.from),
    target: drop.target?.key,
    position: drop.position,
    section: sectionId(drop.section),
  });
}

function folderOf(node: Node, render: Draw, press: PressOf): SidebarTreeFolder {
  const values = valuesOf(node);
  const label = labelOf(node);
  return defined({
    key: (values.id as string | undefined) ?? label,
    label,
    actions: trailingOf(values, render),
    ...expandedOf(values),
    items: nodesOf(node.children)
      .filter((child) => child.kind === 'treeItem')
      .map((item) => treeItemOf(item, render, press)),
  });
}

function sectionOf(node: Node, render: Draw, press: PressOf): SidebarTree {
  const values = valuesOf(node);
  const rows = nodesOf(node.children);
  const items = rows.filter((row) => row.kind === 'treeItem');
  const folders = rows.filter((row) => row.kind === 'treeFolder');
  return defined({
    key: values.id as string | undefined,
    label: labelOf(node),
    actions: trailingOf(values, render),
    items: items.length > 0 ? items.map((item) => treeItemOf(item, render, press)) : undefined,
    folders:
      folders.length > 0 ? folders.map((folder) => folderOf(folder, render, press)) : undefined,
    collapsible: values.collapsible as boolean | undefined,
    ...expandedOf(values),
    loading: values.loading as boolean | undefined,
    error: values.error as string | undefined,
    emptyLabel: values.emptyLabel as string | undefined,
    droppable: values.droppable as boolean | undefined,
  });
}

/**
 * A sidebar's selection as Bloom takes it: one id over its destinations and
 * its tree rows, written by a pressed tree row and by a destination that links
 * (`onNavigate`, which then takes over the link's own push). None bound draws
 * none of them.
 */
export function selectionOf(
  selection: Binding<string> | undefined,
): Pick<SidebarProps, 'selected' | 'selectedTreeItem' | 'onNavigate' | 'onTreeItemPress'> {
  if (selection === undefined) return {};
  const [id, set] = selection;
  return {
    selected: id,
    selectedTreeItem: id,
    onNavigate: (item: SidebarNavItem) => set(item.key),
    onTreeItemPress: (item: SidebarTreeItem) => set(item.key),
  };
}

/** Every prop Bloom's sidebar takes from the node, none it left out. */
export function sidebarProps(node: Node, render: Draw, press: PressOf): SidebarProps {
  const values = valuesOf(node);
  const rows = nodesOf(node.children);
  const nav = rows.filter((row) => row.kind === 'navItem');
  const primary = nav.filter((row) => valuesOf(row).secondary !== true);
  const secondary = nav.filter((row) => valuesOf(row).secondary === true);
  const sections = rows.filter((row) => row.kind === 'treeSection');
  const modes = rows.filter((row) => row.kind === 'sidebarMode');
  const onboarding = values.onboarding as SidebarOnboarding | undefined;
  const onDrop = values.onDrop as ((drop: TreeDrop) => void) | undefined;
  const query = values.query as Binding<string> | undefined;
  const selection = values.selection as Binding<string> | undefined;
  const topToolbar = values.topToolbar as Node | false | undefined;
  const toolbar = values.toolbar as readonly Child[] | undefined;
  let bottomToolbar: Child;
  let action: SidebarProps['primaryAction'];
  for (const modifier of node.modifiers) {
    if (modifier.kind === 'bottomToolbar') bottomToolbar = modifier.content;
    else if (modifier.kind === 'primaryAction') {
      const onPress = press(modifier.action as Press);
      if (onPress) action = { icon: modifier.icon, label: modifier.label, onPress };
    }
  }
  // `.bottomToolbar { collapsed in … }`: drawn again when the sidebar folds or unfolds.
  const collapsedBottomToolbar = values.collapsedBottomToolbar as SidebarBottomToolbar | undefined;
  return defined({
    items: primary.length > 0 ? primary.map((row) => navItemOf(row, press)) : undefined,
    secondaryItems:
      secondary.length > 0 ? secondary.map((row) => navItemOf(row, press)) : undefined,
    tree:
      sections.length > 0
        ? sections.map((section) => sectionOf(section, render, press))
        : undefined,
    ...selectionOf(selection),
    topToolbar:
      topToolbar === undefined ? undefined : topToolbar === false ? false : render(topToolbar),
    toolbar: toolbar && toolbar.length > 0 ? render(toolbar) : undefined,
    bottomToolbar: collapsedBottomToolbar
      ? ({ collapsed }: { collapsed: boolean }) => render(collapsedBottomToolbar(collapsed))
      : bottomToolbar
        ? render(bottomToolbar)
        : undefined,
    contentAlignment: values.contentAlignment as ContentAlignment | undefined,
    variant: values.variant as SidebarVariant | undefined,
    surface: values.surface as SidebarSurface | undefined,
    size: values.size as SidebarSize | undefined,
    collapsed: (values.collapsed as Binding<boolean> | undefined)?.[0],
    onCollapsedChange: (values.collapsed as Binding<boolean> | undefined)?.[1],
    showSearch: values.searchable as boolean | undefined,
    showThemeToggle: values.themeToggle as boolean | undefined,
    logo: values.logo as SidebarLogo | undefined,
    primaryAction: action,
    account: values.account as SidebarAccount | undefined,
    accessibilityLabel: values.label as string | undefined,
    testID: values.testID as string | undefined,
    modes: modes.length > 0 ? modes.map(modeOf) : undefined,
    mode: (values.mode as Binding<string> | undefined)?.[0],
    onModeChange: (values.mode as Binding<string> | undefined)?.[1],
    modesPresentation: values.modePresentation as ModePresentation | undefined,
    modesLabel: values.modesLabel as string | undefined,
    team: values.team as SidebarTeam | undefined,
    teamPlacement: values.teamPlacement as TeamPlacement | undefined,
    plan: values.plan as SidebarPlan | undefined,
    onboarding: onboarding ? onboardingOf(onboarding, render) : undefined,
    searchQuery: query?.[0],
    onSearchQueryChange: query?.[1],
    onTreeItemDrop: onDrop ? (drop: SidebarTreeDrop) => onDrop(dropOf(drop)) : undefined,
  });
}

export function SidebarHost({ node, render, press }: NodeHostProps) {
  return <Sidebar {...sidebarProps(node, render, press)} />;
}
