/**
 * The navigation nodes: what a route file's `layout()` draws, as data.
 *
 * expo-router's files stay the URL map (deep links, `+native-intent`, typed
 * routes, universal links and the web fallback are untouched); these say what
 * a layout file renders. Each platform draws them with its own navigator (see
 * `stack.*.tsx`, `tabs.*.tsx`, `bar.*.tsx`). The navigators themselves (`AppLayout`, `Stack`,
 * `TabView`) are navigator-nodes.ts's.
 */
import type { Href } from 'expo-router';

import {
  Navigation,
  Node,
  type Child,
  type DestinationView,
  type PanelId,
  type PanelView,
  type RouteView,
} from '../node';

const NO_CHILDREN: readonly Child[] = [];

/** A stack's route presented as a sheet over the one under it (iOS); pushed elsewhere. */
export function Sheet(name: string): RouteView {
  return new Node('route', { name, presentation: 'sheet' }, NO_CHILDREN);
}

/**
 * A place to go: a press modifier takes it like a handler, and the router
 * `layout()` or `screen()` drawing the view pushes it onto its navigator (a
 * deck panel's own, on the web).
 *
 * ```ts
 * PostRow({ id }).onPress(navigate('/p/[id]', { id }))
 * ```
 */
export function navigate(
  href: Href,
  params?: Readonly<Record<string, string | number>>,
): Navigation {
  return new Navigation(href as string, params);
}

/**
 * A panel of the app's shell. Without content it holds the layout's
 * navigator; with it, that view beside the navigator (a detail, an inspector).
 *
 * ```ts
 * AppLayout(Stack()).panels(
 *   Panel('main'),
 *   Panel('details', Details()).panelRole('inspector').presented([open, setOpen]).label('Details'),
 * )
 * ```
 */
export function Panel(id: PanelId | (string & {}), content?: Child): PanelView {
  // A panel's widths take points as well as space tokens (`.width(620)`), which a view's don't.
  return new Node('panel', { id, content }, NO_CHILDREN) as unknown as PanelView;
}

/**
 * One of the app's destinations, by its route's name and its address: what
 * the pager, the bottom bar and the sidebar read (Bloom's `AppDestination`).
 */
export function Destination(name: string, href: Href): DestinationView {
  return new Node('destination', { name, href: href as string }, NO_CHILDREN);
}
