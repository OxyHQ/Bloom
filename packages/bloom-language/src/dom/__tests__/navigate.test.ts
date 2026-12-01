/**
 * @jest-environment jsdom
 */
// `navigate(…)` on the DOM: the URL the React router would push for a route and its params.
import { routeHref } from '../navigate';

describe('routeHref', () => {
  test('a route with no params is itself', () => {
    expect(routeHref('/t/eurovision')).toBe('/t/eurovision');
  });

  test('a [segment] is its param, encoded; the rest are the query', () => {
    expect(routeHref('/p/[id]', { id: 'a b', tab: 'replies' })).toBe('/p/a%20b?tab=replies');
  });

  test('a [...rest] segment is each of its list', () => {
    expect(routeHref('/docs/[...path]', { path: ['guide', 'start'] })).toBe('/docs/guide/start');
  });

  test('a (group) is no part of the path; a query written in the route stays', () => {
    expect(routeHref('/(app)/settings?from=menu', { section: 2 })).toBe(
      '/settings?from=menu&section=2',
    );
    expect(routeHref('/(app)')).toBe('/');
  });

  test('an undefined param is left out', () => {
    expect(routeHref('/search', { q: undefined, page: 1 })).toBe('/search?page=1');
  });

  test("a query's own `?` is part of it", () => {
    expect(routeHref('/search?q=what?', { page: 2 })).toBe('/search?q=what%3F&page=2');
  });

  test('a #fragment stays last', () => {
    expect(routeHref('/p/[id]#replies', { id: 7, tab: 'all' })).toBe('/p/7?tab=all#replies');
    expect(routeHref('/docs?v=2#top')).toBe('/docs?v=2#top');
  });
});
