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

import type { Navigate, NavigateOptions } from '../dom/navigation';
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

interface ImperativeRouter {
  push(href: Href): void;
  replace(href: Href): void;
}

let expoRouter: ImperativeRouter | null | undefined;

/** expo-router's own `router`, asked for when a called `navigate(…)` first needs it (it is optional). */
function loadExpoRouter(): ImperativeRouter | null {
  if (expoRouter !== undefined) return expoRouter;
  try {
    expoRouter = (require('expo-router') as { router?: ImperativeRouter }).router ?? null;
  } catch {
    expoRouter = null;
  }
  return expoRouter;
}

// A called `navigate(…)()` goes through expo-router's own router (the app's, outside any panel),
// as `router.push` does in a TSX handler; a press goes through the view's navigator instead.
// Without expo-router it goes through the app's `setNavigator`, else nowhere (a warning).
const expoNavigate: Navigate = (href, params, options) => {
  const router = loadExpoRouter();
  const to = (params ? { pathname: href, params } : href) as Href;
  if (router !== null) {
    if (options?.replace) router.replace(to);
    else router.push(to);
  } else if (process.env.NODE_ENV !== 'production') {
    console.warn(
      `[Bloom language] navigate('${href}') was called with no router: expo-router is not installed.`,
    );
  }
};

/**
 * A place to go: a press modifier takes it like a handler, and the router
 * `layout()` or `screen()` drawing the view pushes it onto its navigator (a
 * deck panel's own, on the web). Called, it goes there now, through
 * expo-router's `router`.
 *
 * ```ts
 * PostRow({ id }).onPress(navigate('/p/[id]', { id }))
 * Button('Search').onPress(() => { save(query); navigate('/search', { q: query })(); })
 * ```
 */
export function navigate(
  href: Href,
  params?: Readonly<Record<string, string | number>>,
  options?: NavigateOptions,
  router?: Navigate,
): Navigation {
  return new Navigation(href as string, params, options, expoNavigate, router);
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
