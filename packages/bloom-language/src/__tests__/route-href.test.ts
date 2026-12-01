import { routeHref } from '../router/href';

test('a route whose params fill its segments is the path, as a TSX push wrote it', () => {
  expect(routeHref('/p/[id]', { id: 'p-th' })).toBe('/p/p-th');
  expect(routeHref('/[username]', { username: '@acme' })).toBe('/@acme');
  expect(routeHref('/c/[username]/shop/[item]', { username: 'ann', item: 7 })).toBe(
    '/c/ann/shop/7',
  );
  expect(routeHref('/settings')).toBe('/settings');
  // A replacement pattern in a value is the value.
  expect(routeHref('/p/[id]', { id: 'a$&b' })).toBe('/p/a$&b');
  expect(routeHref('/p/[id]', { id: '$1' })).toBe('/p/$1');
});

test("anything else is expo-router's { pathname, params }", () => {
  // A query param (not a segment of the route).
  expect(routeHref('/search', { q: 'bloom' })).toEqual({
    pathname: '/search',
    params: { q: 'bloom' },
  });
  expect(routeHref('/p/[id]', { id: '1', tab: 'quotes' })).toEqual({
    pathname: '/p/[id]',
    params: { id: '1', tab: 'quotes' },
  });
  // A value expo-router would escape, and a segment left unfilled.
  expect(routeHref('/p/[id]', { id: 'a/b' })).toEqual({
    pathname: '/p/[id]',
    params: { id: 'a/b' },
  });
  expect(routeHref('/t/[name]', { name: 'a b' })).toEqual({
    pathname: '/t/[name]',
    params: { name: 'a b' },
  });
  expect(routeHref('/u/[a]/[b]', { a: 'x' })).toEqual({
    pathname: '/u/[a]/[b]',
    params: { a: 'x' },
  });
  expect(routeHref('/p/[id]', { id: undefined })).toEqual({
    pathname: '/p/[id]',
    params: { id: undefined },
  });
});
