/**
 * @jest-environment node
 *
 * The local-model relay's HTTP on the web (`stdlib/Bloom/runtime.ts`): `requestBytes` (`HTTPClient.streamBytes`) against a real
 * localhost server that writes slowly hands the status and headers over first, then the body as bytes while the request is open, a
 * status outside 200-299 streamed like any other, and an abort ends it; `requestReachable` (`HTTPClient.reachable`) is true for a
 * server that answers anything and false for a port where nothing listens.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { requestBytes, requestReachable } from '../../stdlib/Bloom/runtime';

let server: Server;
let base: string;
let leftEndless: Promise<void>;
let leave: () => void;

beforeAll(async () => {
  leftEndless = new Promise((resolve) => {
    leave = resolve;
  });
  server = createServer((request, response) => {
    if (request.url === '/v1/chat/completions') {
      let posted = '';
      request.on('data', (part: Buffer) => {
        posted += part.toString('utf8');
      });
      request.on('end', () => {
        response.writeHead(200, { 'content-type': 'text/event-stream', 'x-posted': posted });
        const bytes = Buffer.from('data: café\n\n', 'utf8');
        const cut = bytes.indexOf(0xc3) + 1;
        response.write(bytes.subarray(0, cut));
        setTimeout(() => response.end(bytes.subarray(cut)), 200);
      });
    } else if (request.url === '/v1/missing') {
      response.writeHead(404, { 'content-type': 'application/json' });
      response.end('{"error":"model not found"}');
    } else if (request.url === '/forbidden') {
      response.writeHead(403);
      response.end();
    } else {
      response.writeHead(200);
      const tick = setInterval(() => response.write('tick\n'), 50);
      request.on('close', () => {
        clearInterval(tick);
        leave();
      });
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('requestBytes', () => {
  it('hands the head over first, then the body as bytes while the request is open', async () => {
    const events: { at: number; kind: string; status?: number; bytes?: number[] }[] = [];
    const started = Date.now();
    const reply = await requestBytes(
      'POST',
      `${base}/v1/chat/completions`,
      { 'content-type': 'application/json' },
      '{"stream":true}',
      undefined,
      5000,
      (status, headers) =>
        events.push({ at: Date.now() - started, kind: `head ${headers['x-posted']}`, status }),
      (bytes) => events.push({ at: Date.now() - started, kind: 'chunk', bytes }),
    );
    expect(reply.status).toBe(200);
    expect(reply.text).toBe('');
    expect(events[0]).toMatchObject({ kind: 'head {"stream":true}', status: 200 });
    const chunks = events.filter((event) => event.kind === 'chunk');
    // Bytes, not text: the cut inside `é` arrives as it was written, and the chunks together are the body.
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(Buffer.from(chunks.flatMap((chunk) => chunk.bytes ?? [])).toString('utf8')).toBe(
      'data: café\n\n',
    );
    expect(chunks[0].at).toBeLessThan(chunks[chunks.length - 1].at);
    expect(chunks[0].bytes?.[chunks[0].bytes.length - 1]).toBe(0xc3);
  });

  it('streams a status outside 200-299 like any other', async () => {
    const heads: number[] = [];
    const body: number[] = [];
    const reply = await requestBytes(
      'GET',
      `${base}/v1/missing`,
      {},
      undefined,
      undefined,
      5000,
      (status) => heads.push(status),
      (bytes) => body.push(...bytes),
    );
    expect(reply.status).toBe(404);
    expect(heads).toEqual([404]);
    expect(Buffer.from(body).toString('utf8')).toBe('{"error":"model not found"}');
  });

  it('an abort ends the body', async () => {
    const controller = new AbortController();
    let chunks = 0;
    const call = requestBytes(
      'GET',
      `${base}/endless`,
      {},
      undefined,
      controller.signal,
      5000,
      () => {},
      () => {
        chunks += 1;
        if (chunks === 2) controller.abort();
      },
    );
    await expect(call).rejects.toThrow();
    await leftEndless;
  });
});

describe('requestReachable', () => {
  it('is true for a server that answers anything, a refusal too', async () => {
    await expect(requestReachable(`${base}/forbidden`, undefined, 5000)).resolves.toBe(true);
    await expect(requestReachable(`${base}/v1/missing`, undefined, 5000)).resolves.toBe(true);
  });

  it('is false where nothing listens', async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const port = (closed.address() as AddressInfo).port;
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    await expect(
      requestReachable(`http://127.0.0.1:${port}/v1/models`, undefined, 5000),
    ).resolves.toBe(false);
  });

  it('a cancellation throws', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      requestReachable(`${base}/forbidden`, controller.signal, 5000),
    ).rejects.toBeDefined();
  });
});
