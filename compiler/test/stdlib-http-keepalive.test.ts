/**
 * @jest-environment node
 *
 * `HTTPClient.beacon` on the web (`stdlib/Bloom/runtime.ts`'s `requestKeepalive`): one `fetch` with `keepalive`, its headers and
 * body as given, whose failure, rejected or thrown, is dropped.
 */
import { requestKeepalive } from '../../stdlib/Bloom/runtime';

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('requestKeepalive', () => {
  it('sends one keepalive fetch with the headers and the body', () => {
    const calls: [string, RequestInit][] = [];
    globalThis.fetch = ((url: string, init: RequestInit) => {
      calls.push([url, init]);
      return Promise.resolve(new Response('{}'));
    }) as typeof fetch;
    requestKeepalive(
      'POST',
      'https://api.example.com/feed/mtn/interactions',
      { authorization: 'Bearer t', 'content-type': 'application/json' },
      '{"interactions":[]}',
    );
    expect(calls).toEqual([
      [
        'https://api.example.com/feed/mtn/interactions',
        {
          method: 'POST',
          headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
          body: '{"interactions":[]}',
          keepalive: true,
        },
      ],
    ]);
  });

  it('drops a failure, rejected or thrown', async () => {
    globalThis.fetch = (() =>
      Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof fetch;
    expect(() =>
      requestKeepalive('POST', 'https://api.example.com/x', {}, undefined),
    ).not.toThrow();
    globalThis.fetch = (() => {
      throw new TypeError('refused');
    }) as unknown as typeof fetch;
    expect(() =>
      requestKeepalive('POST', 'https://api.example.com/x', {}, undefined),
    ).not.toThrow();
    await Promise.resolve();
  });
});
