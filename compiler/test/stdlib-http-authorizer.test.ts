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
  AuthSession$$init: (
    token: string,
    renewed: string,
    refreshes: boolean,
  ) => {
    token: string;
    delay: number;
    refreshed: number;
    asked: string[];
  };
  authGet: (base: string, session: unknown, path: string) => Promise<string>;
  authDirect: (base: string, session: unknown, path: string) => Promise<boolean>;
  authPost: (base: string, session: unknown, path: string) => Promise<string>;
  authStream: (base: string, session: unknown, path: string) => Promise<string>;
  authPlain: (base: string, path: string) => Promise<string>;
  authBurst: (base: string, session: unknown, paths: string[]) => Promise<string[]>;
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
        // `/slow401` answers its 401 late: after a refresh begun by a faster request has finished.
        const wait = request.url === '/slow401' ? 300 : 0;
        return void setTimeout(() => {
          response.writeHead(401);
          response.end('{"error":"expired"}');
        }, wait);
      }
      if (request.url === '/redirect') {
        response.writeHead(307, { Location: '/destination' });
        return void response.end();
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
  it('only follows redirects by default', async () => {
    const session = m.AuthSession$$init('fresh', 'fresh', true);
    expect(await m.authGet(base, session, 'redirect')).toBe('200 ok GET');
    expect(seen.map((s) => s.url)).toEqual(['/redirect', '/destination']);
  });

  it.each(['stale', 'fresh'])(
    'keeps a direct request at its endpoint with a %s bearer',
    async (token) => {
      const session = m.AuthSession$$init(token, 'fresh', true);
      expect(await m.authDirect(base, session, 'redirect')).toBe(false);
      expect(seen).toHaveLength(token === 'stale' ? 2 : 1);
      for (const request of seen) {
        expect(request.url).toBe('/redirect');
        expect(request.body).toBe('private');
      }
      expect(await m.authDirect(base, session, 'ok')).toBe(true);
    },
  );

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

  describe('one refresh at a time', () => {
    const many = (n: number, path = 'a') => Array.from({ length: n }, () => path);

    it('runs the hook once for requests that get a 401 together, and each sends again once', async () => {
      const session = m.AuthSession$$init('stale', 'fresh', true);
      session.delay = 150;
      const answers = await m.authBurst(base, session, many(8));
      expect(answers).toEqual(many(8, '200 ok GET'));
      expect(session.refreshed).toBe(1);
      // Each sent twice: refused with the stale token, then accepted with the refreshed one.
      expect(seen.filter((s) => s.auth === 'Bearer stale')).toHaveLength(8);
      expect(seen.filter((s) => s.auth === 'Bearer fresh')).toHaveLength(8);
    });

    it('shares a refresh that answers false: every request is its 401, one hook run', async () => {
      const session = m.AuthSession$$init('stale', 'fresh', false);
      session.delay = 150;
      const answers = await m.authBurst(base, session, many(6));
      expect(answers).toEqual(many(6, '401 {"error":"expired"}'));
      expect(session.refreshed).toBe(1);
      expect(seen).toHaveLength(6);
    });

    it('returns the second 401 of every retried request as it is, with no further refresh', async () => {
      const session = m.AuthSession$$init('stale', 'fresh', true);
      session.delay = 100;
      const answers = await m.authBurst(base, session, many(5, 'always401'));
      expect(answers).toEqual(many(5, '401 {"error":"expired"}'));
      expect(session.refreshed).toBe(1);
      expect(seen).toHaveLength(10);
    });

    it('does not refresh again for a 401 that comes after a refresh its request preceded', async () => {
      const session = m.AuthSession$$init('stale', 'fresh', true);
      session.delay = 30;
      // `slow401` was sent with the stale token, but its 401 comes after `a`'s refresh finished.
      const answers = await m.authBurst(base, session, ['a', 'slow401']);
      expect(answers).toEqual(['200 ok GET', '200 ok GET']);
      expect(session.refreshed).toBe(1);
    });

    it('starts another refresh for a later 401 when the last one failed', async () => {
      const session = m.AuthSession$$init('stale', 'fresh', false);
      await m.authGet(base, session, 'a');
      await m.authGet(base, session, 'a');
      expect(session.refreshed).toBe(2);
    });
  });
});
