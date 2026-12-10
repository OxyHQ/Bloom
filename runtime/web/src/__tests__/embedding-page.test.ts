/** @jest-environment jsdom */
// `Browser.open(_:target: .sameTab)` and `EmbeddingPage` on the DOM (`stdlib/Bloom/browser-window.ts`): the same tab takes a web
// address and never a script; a framed page posts to its parent at exactly the origin given (never `*`) and hears only the
// parent window, only from the origins it names.

import {
  browserNavigate,
  embedderNext,
  embedderPost,
  pageIsFramed,
} from '../../../../stdlib/Bloom/browser-window';

test('a page that is not framed has no embedding page', async () => {
  expect(pageIsFramed()).toBe(false);
  expect(embedderPost('{"type":"ready"}', 'https://merchant.example')).toBe(false);
  await expect(embedderNext(['https://merchant.example'], undefined)).resolves.toBe('');
});

test('the same tab never runs a script', () => {
  expect(browserNavigate('javascript:alert(1)')).toBe(false);
  expect(browserNavigate('data:text/html,x')).toBe(false);
});

describe('framed', () => {
  const posted: [unknown, string][] = [];
  const parent = {
    postMessage: (data: unknown, origin: string) => {
      posted.push([data, origin]);
    },
  };
  beforeAll(() => {
    Object.defineProperty(window, 'parent', { configurable: true, value: parent });
  });

  test('posts go to exactly the origin given, and never to *', () => {
    expect(pageIsFramed()).toBe(true);
    expect(embedderPost('{"type":"ready"}', 'https://merchant.example/shop')).toBe(true);
    expect(embedderPost('{"type":"ready"}', '*')).toBe(false);
    expect(posted).toEqual([[{ type: 'ready' }, 'https://merchant.example']]);
  });

  test('only the parent window’s messages from a named origin are read', async () => {
    const waiting = embedderNext(['https://merchant.example'], undefined);
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        origin: 'https://merchant.example',
        data: 'self',
      }),
    );
    window.dispatchEvent(
      new MessageEvent('message', {
        source: parent as unknown as Window,
        origin: 'https://evil.example',
        data: 'no',
      }),
    );
    window.dispatchEvent(
      new MessageEvent('message', {
        source: parent as unknown as Window,
        origin: 'https://merchant.example',
        data: { type: 'restyle', theme: 'dark' },
      }),
    );
    await expect(waiting).resolves.toBe(
      '{"origin":"https://merchant.example","data":{"type":"restyle","theme":"dark"}}',
    );
  });

  test('a read is cancelled by its signal', async () => {
    const abort = new AbortController();
    const waiting = embedderNext(['https://merchant.example'], abort.signal);
    abort.abort();
    await expect(waiting).rejects.toMatchObject({ name: 'CancellationError' });
  });
});
