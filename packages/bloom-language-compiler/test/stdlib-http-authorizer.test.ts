/**
 * @jest-environment node
 *
 * `HTTPClient.authorizing` and `.whenUnauthorized` (`stdlib/Bloom/HTTP.bloom`) on the web, over a real
 * server: the `Authorization` value is asked for on every request (a refreshed token reaches the next one),
 * a 401 asks the hook once and sends the request again, and the answer of the second send is the result.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

// Required, not imported: see bloom.cost.test.tsx.
const m = require('./packages/format-app/Sources/App/HttpAuth.bloom') as {
  AuthSession$$init: (token: string, renewed: string, refreshes: boolean) => {
    token: string;
    refreshed: number;
    asked: string[];
  };
  authGet: (base: string, session: unknown, path: string) => Promise<string>;
  authPost: (base: string, session: unknown, path: string) => Promise<string>;
  authStream: (base: string, session: unknown, path: string) => Promise<string>;
  authPlain: (base: string, path: string) => Promise<string>;
  authEquality: (base: string, session: unknown) => boolean[];
};

type Seen = { url: string; auth: string | undefined; app: string | undefined; body: string };
let server: Server;
let base: string;
let seen: Seen[] = [];

/** A bearer the server accepts: only `Bearer fresh`. */
const accepts = (auth: string | undefined) => auth === 'Bearer fresh';

beforeAll(async () => {
  server = createServer((request: IncomingMessage, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (c: Buffer) => chunks.push(c));
    request.on('end', () => {
      const auth = request.headers.authorization;
      seen.push({
        url: request.url ?? '',
        auth,
        app: request.headers['x-app'] as string | undefined,
        body: Buffer.concat(chunks).toString(),
      });
      if (request.url === '/plain') return void response.end(`auth=${auth}`);
      if (request.url === '/always401' || !accepts(auth)) {
        response.writeHead(401);
        return void response.end('{"error":"expired"}');
      }
      response.writeHead(200);
      response.end(
        request.url === '/stream'
          ? 'one\ntwo'
          : request.url === '/p'
            ? '{"ok":"POST"}'
            : `ok ${request.method}`,
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => {
  seen = [];
});

describe('HTTPClient authorizer', () => {
  it('asks for the Authorization value on every request, over a stale static header', async () => {
    const session = m.AuthSession$$init('fresh', 'fresh', true);
    expect(await m.authGet(base, session, 'a')).toBe('200 ok GET');
    expect(seen[0]?.auth).toBe('Bearer fresh');
    expect(seen[0]?.app).toBe('mention');
    expect(session.asked).toEqual(['GET']);
    // A token rotated elsewhere reaches the very next request, no 401 needed.
    session.token = 'fresh';
    expect(await m.authGet(base, session, 'b')).toBe('200 ok GET');
    expect(session.asked).toEqual(['GET', 'GET']);
    expect(session.refreshed).toBe(0);
  });

  it('leaves the request as the client has it when the authorizer answers none', async () => {
    const session = m.AuthSession$$init('', 'fresh', false);
    expect(await m.authGet(base, session, 'a')).toBe('401 {"error":"expired"}');
    expect(seen[0]?.auth).toBe('Bearer static');
  });

  it('a client with no authorizer is unchanged', async () => {
    expect(await m.authPlain(base, 'plain')).toBe('auth=Bearer static');
  });

  it('refreshes once on a 401 and sends the request again with the new token', async () => {
    const session = m.AuthSession$$init('stale', 'fresh', true);
    expect(await m.authGet(base, session, 'a')).toBe('200 ok GET');
    expect(session.refreshed).toBe(1);
    expect(seen.map((s) => s.auth)).toEqual(['Bearer stale', 'Bearer fresh']);
    // The next request already has the refreshed token: no more refreshing.
    expect(await m.authGet(base, session, 'a')).toBe('200 ok GET');
    expect(session.refreshed).toBe(1);
  });

  it('sends a JSON body again as it was', async () => {
    const session = m.AuthSession$$init('stale', 'fresh', true);
    expect(await m.authPost(base, session, 'p')).toBe('200 POST');
    expect(seen.map((s) => s.body)).toEqual(['{"a":1}', '{"a":1}']);
  });

  it('is the 401 when the hook answers false, with no second request', async () => {
    const session = m.AuthSession$$init('stale', 'fresh', false);
    expect(await m.authGet(base, session, 'a')).toBe('401 {"error":"expired"}');
    expect(session.refreshed).toBe(1);
    expect(seen).toHaveLength(1);
  });

  it('retries only once: a second 401 is the result', async () => {
    const session = m.AuthSession$$init('stale', 'fresh', true);
    expect(await m.authGet(base, session, 'always401')).toBe('401 {"error":"expired"}');
    expect(session.refreshed).toBe(1);
    expect(seen).toHaveLength(2);
  });

  it('retries a streamed GET whose first answer was a 401 (no chunk had come)', async () => {
    const session = m.AuthSession$$init('stale', 'fresh', true);
    expect(await m.authStream(base, session, 'stream')).toBe('one\ntwo');
    expect(session.refreshed).toBe(1);
  });

  it('compares by what authorizes it: a copy that keeps it is equal, another authorizer is not', () => {
    const session = m.AuthSession$$init('x', 'y', true);
    expect(m.authEquality(base, session)).toEqual([true, false, false, true]);
  });
});
