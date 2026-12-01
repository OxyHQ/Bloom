/**
 * `AppLayout`: Bloom's `AppShell` around the app's navigator. The shell draws
 * its navigation from the `TabPagerProvider` above it (the sidebar's rows and
 * selection, the drawer), the primary action is its sidebar's first row, and
 * the bottom bar is each platform's (`bar.*.tsx`). The shell's own options
 * (layout mode, panels, error boundaries) stay the app's: `.shell(navigator =>
 * options)` places the navigator in the panel it names. `.shellLayout`,
 * `.shellPresentation` and `.panels(...)` say the same in the language (see
 * shell-panels.ts), and `.destinations(...)` puts Bloom's pager above the shell.
 *
 * The app runs edge to edge on a device: the shell draws no safe-area frame,
 * because the pages own the device's edges. Each screen's `PageHeader` (or the
 * system navigation bar) keeps its controls below the status bar while its
 * paint and the scrolling content reach behind it; the bottom bar, the FAB and
 * the reveal drawer clear their own insets. A semantic `layout` would otherwise
 * frame the top and paint a band behind the status bar. An app that wants the
 * frame says so: `.shell(() => ({ safeArea: true }))`.
 */
import { AppShell } from '@oxy.so/bloom/app-shell';
import { useTabPagerActions } from '@oxy.so/bloom/tab-pager';
import { TabPagerProvider } from '@oxy.so/bloom/tab-pager/expo-router';

import { createElement, useState, type ReactNode } from 'react';

import { defineControls } from '../controls/draw';
import { sidebarProps } from '../chrome/sidebar-host';
import { toElement } from '../render';

import { defined } from '../chrome/defined';
import {
  isNode,
  type Child,
  type IconComponent,
  type Modifier,
  type Node,
  type Press,
  type ShellOptions,
} from '../node';
import { resolveSpace, type ShellDrawer, type SpaceToken } from '../tokens';
import { valuesOf } from '../platform/values';
import { destinationBar } from './bar';
import { drawNavigation } from './navigators';
import { PrimaryDestinationContext, type PrimaryDestination } from './primary';
import { destinationsOf, shellLayoutOf } from './shell-panels';
import { ExpandedPanelContext } from './shell-preference';
import { drawScreen } from './screen-host';

function primaryOf(node: Node): PrimaryDestination | null {
  for (let i = node.modifiers.length - 1; i >= 0; i--) {
    const modifier = node.modifiers[i] as Modifier;
    if (modifier.kind === 'primaryAction') {
      return { icon: modifier.icon, label: modifier.label, destination: modifier.destination };
    }
  }
  return null;
}

/**
 * How the shell draws what its `.navigationSidebar` holds (its footer, logo,
 * header) and runs a row's press: the environment's where the shell is a view
 * (`AppLayout { content }`), the root's in a route layout.
 */
interface ShellDraw {
  render: (child: Child) => ReactNode;
  press: (value: Press | undefined) => (() => void) | undefined;
}

const ROOT_DRAW: ShellDraw = {
  render: (child) => toElement(child),
  // A handler as it is (Bloom hands it the press event); a `navigate()` has no navigator here.
  press: (value) => (typeof value === 'function' ? (value as () => void) : undefined),
};

interface ShellHostProps {
  node: Node;
  draw?: ShellDraw;
}

/**
 * With destinations, Bloom's `TabPagerProvider` above the shell (the shell
 * draws its navigation from it); without, the app's own provider is above.
 */
export function AppLayoutHost({ node, draw }: ShellHostProps) {
  const destinations = destinationsOf(node);
  if (destinations.length === 0) return <ShellHost node={node} draw={draw} />;
  return (
    <TabPagerProvider
      destinations={destinations}
      onReselect={valuesOf(node).onReselect as ((name: string) => void) | undefined}
    >
      <ShellHost node={node} draw={draw} />
    </TabPagerProvider>
  );
}

function ShellHost({ node, draw }: ShellHostProps) {
  return primaryOf(node) ? (
    <PagedShell node={node} draw={draw} />
  ) : (
    <Shell node={node} draw={draw} />
  );
}

/** A shell with a primary action, which selects a destination of the pager above. */
function PagedShell({ node, draw }: ShellHostProps) {
  // The actions alone: the shell's whole tree re-rendered on every navigation
  // when this read the page in front, which only the bar draws.
  const pager = useTabPagerActions();
  return <Shell node={node} draw={draw} select={pager.selectDestination} />;
}

// A shell view's `AppLayout` (its page as content) draws where the view is placed: registered with
// the router's entry (`layout()`), so the nodes alone (`router/nodes.ts`) load no navigator.
defineControls({
  appLayout: (draw) =>
    createElement(AppLayoutHost, {
      key: draw.key,
      node: draw.node,
      draw: { render: draw.render, press: draw.press },
    }),
});

const NAVIGATORS: ReadonlySet<string> = new Set(['appLayout', 'navStack', 'tabView']);

function Shell({
  node,
  draw = ROOT_DRAW,
  select,
}: ShellHostProps & { select?: (name: string) => void }) {
  const values = valuesOf(node);
  // `.navigationSidebar(Sidebar()…)`: the shell's sidebar, its rows still the destinations'.
  const sidebarNode = values.navigationSidebar as Node | undefined;
  const sidebar = sidebarNode ? sidebarProps(sidebarNode, draw.render, draw.press) : undefined;
  const primary = primaryOf(node);
  const child = (node.props as { navigator: Child }).navigator;
  // A shell view's page (`AppLayout { content }`) is drawn as a screen, Back the app's own; the
  // panel it fills the row with is the screen's to say (`.expandedPanel`).
  const page = !(isNode(child) && NAVIGATORS.has(child.kind));
  const [expanded, setExpanded] = useState<string | undefined>(undefined);
  const back = values.onBack as (() => void) | undefined;
  const navigator = page ? drawScreen(child, { throughViews: true, back }) : drawNavigation(child);
  const options = (values.shell as ShellOptions | undefined)?.(navigator);
  const semantic = shellLayoutOf(node, navigator, options);
  // The navigator is a panel's content when the shell has panels, the shell's child otherwise.
  const placed = options !== undefined || semantic.panelLayout !== undefined;
  const gap = values.panelGap as SpaceToken | undefined;
  const panelLayout =
    semantic.panelLayout === undefined
      ? undefined
      : {
          ...semantic.panelLayout,
          ...defined({
            expandedPanel: expanded,
            gap: gap === undefined ? undefined : resolveSpace(gap),
          }),
        };
  const gutter = values.gutter as SpaceToken | undefined;
  const shell = {
    ...options,
    ...semantic,
    ...defined({
      sidebar: sidebar === undefined ? undefined : { ...options?.sidebar, ...sidebar },
      panelLayout,
      drawer: values.drawer as ShellDrawer | undefined,
      gutter: gutter === undefined ? undefined : resolveSpace(gutter),
      reserveBottomBarSpace: values.reserveBottomBarSpace as boolean | undefined,
    }),
  };
  return (
    <ExpandedPanelContext.Provider value={page ? setExpanded : null}>
      <PrimaryDestinationContext.Provider value={primary}>
        <AppShell
          {...shell}
          safeArea={shell?.safeArea ?? false}
          testID={(values.testID as string | undefined) ?? shell?.testID}
          primaryAction={primary && select ? primaryAction(primary, select) : undefined}
          bottomBar={destinationBar(values.bottomBar !== false, primary)}
        >
          {placed ? undefined : navigator}
        </AppShell>
      </PrimaryDestinationContext.Provider>
    </ExpandedPanelContext.Provider>
  );
}

function primaryAction(
  primary: PrimaryDestination,
  select: (name: string) => void,
): { icon: IconComponent; accessibilityLabel: string; onPress: () => void } {
  return {
    icon: primary.icon,
    accessibilityLabel: primary.label,
    onPress: () => select(primary.destination),
  };
}
