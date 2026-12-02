/**
 * `routeParams()`: a route's props read from its URL's params (bloomc writes it for a route
 * file's screen with `let`s): a String as written (`""` absent), an optional or defaulted Int,
 * Double or Bool only when valid, a repeated key's first value, and the route's own props first.
 */
import { createElement, type ReactNode } from 'react';
import { act, create } from 'react-test-renderer';

let params: Record<string, string | string[] | undefined> = {};
jest.mock('@oxy.so/bloom/panel-routing/expo-router', () => ({
  useLocalSearchParams: () => params,
}));

import { routeParam, routeParams } from '../router/route-params';

describe('routeParams', () => {
  it('reads each kind', () => {
    expect(routeParam('string', 'p1')).toBe('p1');
    expect(routeParam('string', undefined)).toBe('');
    expect(routeParam('string', ['a', 'b'])).toBe('a');
    expect(routeParam('string?', undefined)).toBeUndefined();
    expect(routeParam('int?', '12')).toBe(12);
    expect(routeParam('int?', '-3')).toBe(-3);
    for (const bad of ['1.5', 'x', '', ' ', '9007199254740993', undefined])
      expect([bad, routeParam('int?', bad)]).toEqual([bad, undefined]);
    expect(routeParam('number?', '1.5')).toBe(1.5);
    expect(routeParam('number?', 'NaN')).toBeUndefined();
    expect(routeParam('bool?', 'true')).toBe(true);
    expect(routeParam('bool?', 'false')).toBe(false);
    expect(routeParam('bool?', '1')).toBeUndefined();
  });

  it('gives the route its params, leaving out the absent ones, its own props first', () => {
    const seen: Record<string, unknown>[] = [];
    function Watch(props: Record<string, unknown>): ReactNode {
      seen.push(props);
      return null;
    }
    const Route = routeParams(Watch, { id: 'string', mediaIndex: 'int?', thread: 'string?' });
    params = { id: 'p1', mediaIndex: 'x' };
    act(() => {
      create(createElement(Route));
    });
    expect(seen[seen.length - 1]).toEqual({ id: 'p1' });
    params = { id: ['p2', 'p3'], mediaIndex: '4', thread: 't' };
    act(() => {
      create(createElement(Route, { thread: 'own' }));
    });
    expect(seen[seen.length - 1]).toEqual({ id: 'p2', mediaIndex: 4, thread: 'own' });
    expect(Route.displayName).toBe('RouteParams(Watch)');
  });
});
