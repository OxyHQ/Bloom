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

import { createElement, useContext, useState } from 'react';

import { defineControls } from '../controls/draw';

import { defined } from '../chrome/defined';
import { EnvContext } from '../env';
import { isNode, type Child, type Modifier, type Node, type ShellOptions } from '../node';
import { resolveSpace, type ShellDrawer, type SpaceToken } from '../tokens';
import { valuesOf } from '../platform/values';
import { pressOf } from '../render';
import { destinationBar } from './bar';
import { drawNavigation } from './navigators';
import { PrimaryDestinationContext, primaryPress, type PrimaryDestination } from './primary';
import { destinationsOf, shellLayoutOf, sidebarOf } from './shell-panels';
import { ExpandedPanelContext } from './shell-preference';
import { drawScreen } from './screen-host';

function primaryOf(node: Node): PrimaryDestination | null {
  for (let i = node.modifiers.length - 1; i >= 0; i--) {
    const modifier = node.modifiers[i] as Modifier;
    if (modifier.kind === 'primaryAction') {
      const { icon, label, action } = modifier;
      return { icon, label, action: action as PrimaryDestination['action'] };
    }
  }
  return null;
}

/**
 * With destinations, Bloom's `TabPagerProvider` above the shell (the shell
 * draws its navigation from it); without, the app's own provider is above.
 */
export function AppLayoutHost({ node }: { node: Node }) {
  const destinations = destinationsOf(node);
  if (destinations.length === 0) return <ShellHost node={node} />;
  return (
    <TabPagerProvider
      destinations={destinations}
      onReselect={valuesOf(node).onReselect as ((name: string) => void) | undefined}
    >
      <ShellHost node={node} />
    </TabPagerProvider>
  );
}

function ShellHost({ node }: { node: Node }) {
  return primaryOf(node) ? <PagedShell node={node} /> : <Shell node={node} />;
}

/** A shell with a primary action, which selects a destination of the pager above. */
function PagedShell({ node }: { node: Node }) {
  // The actions alone: the shell's whole tree re-rendered on every navigation
  // when this read the page in front, which only the bar draws.
  const pager = useTabPagerActions();
  return <Shell node={node} select={pager.selectDestination} />;
}

// A shell view's `AppLayout` (its page as content) draws where the view is placed: registered with
// the router's entry (`layout()`), so the nodes alone (`router/nodes.ts`) load no navigator.
defineControls({
  appLayout: (draw) => createElement(AppLayoutHost, { key: draw.key, node: draw.node }),
});

const NAVIGATORS: ReadonlySet<string> = new Set(['appLayout', 'navStack', 'tabView']);

function Shell({ node, select }: { node: Node; select?: (name: string) => void }) {
  const values = valuesOf(node);
  const env = useContext(EnvContext);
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
  const sidebar = sidebarOf(node, (press) => pressOf(press, env));
  const shell = {
    ...options,
    ...semantic,
    ...defined({
      panelLayout,
      sidebar,
      drawer: values.drawer as ShellDrawer | undefined,
      gutter: gutter === undefined ? undefined : resolveSpace(gutter),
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

function primaryAction(primary: PrimaryDestination, select: (name: string) => void) {
  return {
    icon: primary.icon,
    accessibilityLabel: primary.label,
    onPress: primaryPress(primary, select),
  };
}
