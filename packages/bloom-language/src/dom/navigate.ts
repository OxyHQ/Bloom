// `navigate(href, params)` on the DOM (ADR 0004): a place to go is a document's. The page the DOM
// draws is the only route it knows (every other route of the app is still its React document), so
// a press goes there as a link does in the same tab: `location.assign`, never the React router.

import { type NavigateOptions, navigateTo } from './navigation';

/** What a press goes to: the route, and its params. */
type Place = readonly [
  href: string,
  params?: Readonly<Record<string, unknown>>,
  options?: NavigateOptions,
];

/**
 * `href` with `params` as Expo Router writes the URL a route pushes: each `[name]` segment is its
 * param (`[...name]`, a list, each segment of it), a `(group)` segment is no part of the path, and
 * the params left over are the query.
 */
export function routeHref(href: string, params?: Readonly<Record<string, unknown>>): string {
  const left = new Map(Object.entries(params ?? {}).filter(([, v]) => v !== undefined));
  // `path?query#hash`: the first `?` starts the query (a later one is part of it), and a fragment
  // stays last.
  const hashAt = href.indexOf('#');
  const hash = hashAt === -1 ? '' : href.slice(hashAt);
  const beforeHash = hashAt === -1 ? href : href.slice(0, hashAt);
  const queryAt = beforeHash.indexOf('?');
  const path = queryAt === -1 ? beforeHash : beforeHash.slice(0, queryAt);
  const query = queryAt === -1 ? '' : beforeHash.slice(queryAt + 1);
  const segments = path.split('/').flatMap((segment) => {
    if (/^\(.+\)$/.test(segment)) return [];
    const dynamic = segment.match(/^\[(\.\.\.)?([^\]]+)\]$/);
    if (dynamic === null) return [segment];
    const name = dynamic[2]!;
    const value = left.get(name);
    left.delete(name);
    if (value === undefined) return [segment];
    const values = dynamic[1] && Array.isArray(value) ? value : [value];
    return values.map((v) => encodeURIComponent(String(v)));
  });
  const search = new URLSearchParams(query);
  for (const [name, value] of left) search.append(name, String(value));
  const rest = search.toString();
  return `${segments.join('/') || '/'}${rest ? `?${rest}` : ''}${hash}`;
}

/**
 * `navigate(href, params)`: a press handler that goes to the place in this tab. `place` is read
 * when it is pressed, so a place built from state goes where the state is then.
 */
export function $navigate(place: () => Place): () => void {
  return () => {
    const [href, params, options] = place();
    // Through the router a host page set (`setNavigator`: a React app hosting DOM views), else
    // this tab's location.
    navigateTo(href, params as Readonly<Record<string, string | number>> | undefined, options);
  };
}
