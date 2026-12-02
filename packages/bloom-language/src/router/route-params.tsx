/**
 * `routeParams()`: a route file's screen or layout whose props are its URL's params
 * (`app/p/[id].bloom`'s `let id: String`), read through Bloom's panel-aware
 * `useLocalSearchParams` (a deck panel's own params on the web, expo-router's elsewhere), as
 * `useNavigator` reads its router. bloomc writes `export default routeParams(Screen, kinds)`.
 *
 * - `string`: the param as written; `""` when the URL holds none (what a TSX route read).
 * - `string?`, `int?`, `number?`, `bool?`: the value only when the URL holds a valid one, else
 *   the prop is left out (an optional is `none`; a default stays its default).
 * - A repeated query key (`?tag=a&tag=b`) is its first value.
 *
 * Props given to the route itself (a parent rendering it) win over its URL's.
 */
import { createElement, type ComponentType, type ReactNode } from 'react';
import { useLocalSearchParams } from '@oxy.so/bloom/panel-routing/expo-router';

/** How a prop is read from its URL. */
export type RouteParamKind = 'string' | 'string?' | 'int?' | 'number?' | 'bool?';

type Raw = string | string[] | undefined;

/** A param's value as `kind` reads it; `undefined` when the URL holds no valid one. */
export function routeParam(kind: RouteParamKind, raw: Raw): string | number | boolean | undefined {
  const text = Array.isArray(raw) ? raw[0] : raw;
  switch (kind) {
    case 'string':
      return text ?? '';
    case 'string?':
      return text;
    case 'int?': {
      if (text === undefined || !/^-?\d+$/.test(text.trim())) return undefined;
      const value = Number(text);
      return Number.isSafeInteger(value) ? value : undefined;
    }
    case 'number?': {
      if (text === undefined || text.trim() === '') return undefined;
      const value = Number(text);
      return Number.isFinite(value) ? value : undefined;
    }
    case 'bool?':
      return text === 'true' ? true : text === 'false' ? false : undefined;
  }
}

/** `Route` with each prop of `kinds` read from its URL. */
export function routeParams<P extends object>(
  Route: ComponentType<P>,
  kinds: Readonly<Record<string, RouteParamKind>>,
): ComponentType<Partial<P>> {
  function RouteFromParams(props: Partial<P>): ReactNode {
    const params = useLocalSearchParams() as Readonly<Record<string, Raw>>;
    const read: Record<string, unknown> = {};
    for (const key of Object.keys(kinds)) {
      const value = routeParam(kinds[key] as RouteParamKind, params[key]);
      if (value !== undefined) read[key] = value;
    }
    return createElement(Route, { ...read, ...props } as P);
  }
  RouteFromParams.displayName = `RouteParams(${Route.displayName ?? Route.name ?? 'Route'})`;
  return RouteFromParams;
}
