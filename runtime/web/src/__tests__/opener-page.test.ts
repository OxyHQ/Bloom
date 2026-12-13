/** @jest-environment jsdom */
// `OpenerPage` on the DOM (`stdlib/Bloom/browser-window.ts`): a page opened as a popup answers the window that opened it once, at
// exactly the origin given (never `*`, never an opaque `null` origin), and closes its own window; a page with no opener has none.

import {
  openerAnswer,
  pageCloseWindow,
  pageHasOpener,
} from '../../../../stdlib/Bloom/browser-window';

test('a page no window opened has no opener and answers nobody', () => {
  expect(pageHasOpener()).toBe(false);
  expect(openerAnswer('{"code":"c"}', 'https://app.example')).toBe(false);
});

describe('opened as a popup', () => {
  const posted: [unknown, string][] = [];
  const opener = {
    closed: false,
    postMessage: (data: unknown, origin: string) => {
      posted.push([data, origin]);
    },
  };
  beforeAll(() => {
    Object.defineProperty(window, 'opener', { configurable: true, value: opener });
  });
  afterAll(() => {
    Object.defineProperty(window, 'opener', { configurable: true, value: null });
  });

  test('an opener that closed is none', () => {
    opener.closed = true;
    expect(pageHasOpener()).toBe(false);
    expect(openerAnswer('{"code":"c"}', 'https://app.example')).toBe(false);
    opener.closed = false;
    expect(pageHasOpener()).toBe(true);
  });

  test('never to *, null, an opaque origin or text', () => {
    expect(openerAnswer('{"code":"c"}', '*')).toBe(false);
    expect(openerAnswer('{"code":"c"}', 'null')).toBe(false);
    expect(openerAnswer('{"code":"c"}', 'data:text/html,x')).toBe(false);
    expect(openerAnswer('{"code":"c"}', 'app.example')).toBe(false);
    expect(posted).toEqual([]);
  });

  test('one answer, at exactly the origin given', () => {
    expect(openerAnswer('{"code":"c","state":"s"}', 'https://app.example/callback')).toBe(true);
    expect(openerAnswer('{"code":"again"}', 'https://app.example')).toBe(false);
    expect(posted).toEqual([[{ code: 'c', state: 's' }, 'https://app.example']]);
  });

  test('closes its own window', () => {
    const close = jest.spyOn(window, 'close').mockImplementation(() => {});
    pageCloseWindow();
    expect(close).toHaveBeenCalledTimes(1);
    close.mockRestore();
  });
});
