/**
 * @jest-environment node
 *
 * `HTTPClient.stream` on the web (`stdlib/Bloom/runtime.ts`'s `requestStream`, over `fetch`'s body
 * stream) against a real server that writes slowly: the chunks reach the closure while the request is
 * open, a character split across two writes is whole, a status outside 200-299 is read whole with no
 * chunk, and an abort ends the body.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { requestStream } from '../../stdlib/Bloom/runtime';

let server: Server;
let base: string;
let leftEndless: Promise<void>;
let leave: () => void;

beforeAll(async () => {
  leftEndless = new Promise((resolve) => {
    leave = resolve;
  });
  server = createServer((request, response) => {
    if (request.url === '/slow') {
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      const bytes = Buffer.from('data: café\n\ndata: two\n', 'utf8');
      const cut = bytes.indexOf(0xc3) + 1;
      response.write(bytes.subarray(0, cut));
      setTimeout(() => response.write(bytes.subarray(cut)), 200);
      setTimeout(() => response.end('data: three'), 400);
    } else if (request.url === '/missing') {
      response.writeHead(404);
      response.end('{"error":"nope"}');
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

describe('requestStream', () => {
  it('hands each chunk over while the request is open, a character never split', async () => {
    const arrivals: { at: number; text: string }[] = [];
    const started = Date.now();
    const reply = await requestStream(
      'GET',
      `${base}/slow`,
      {},
      undefined,
      undefined,
      5000,
      (text) => arrivals.push({ at: Date.now() - started, text }),
    );
    expect(reply.status).toBe(200);
    expect(reply.text).toBe('');
    expect(arrivals.map((a) => a.text).join('')).toBe('data: café\n\ndata: two\ndata: three');
    expect(arrivals.some((a) => a.text.includes('�'))).toBe(false);
    expect(arrivals.length).toBeGreaterThan(1);
    // The first write is handed over alone, before the next one is sent 200 ms later (not timed against a fixed bound: the whole
    // suite in parallel delays it), its split character held back for the rest.
    expect(arrivals[0]?.text).toBe('data: caf');
  });

  it('reads the body of a failing status whole and calls no chunk', async () => {
    const chunks: string[] = [];
    const reply = await requestStream(
      'GET',
      `${base}/missing`,
      {},
      undefined,
      undefined,
      5000,
      (t) => chunks.push(t),
    );
    expect(reply).toMatchObject({ status: 404, text: '{"error":"nope"}' });
    expect(chunks).toEqual([]);
  });

  it('ends the body when the signal aborts, and the server sees the client leave', async () => {
    const controller = new AbortController();
    let started!: () => void;
    const first = new Promise<void>((resolve) => {
      started = resolve;
    });
    const call = requestStream(
      'GET',
      `${base}/endless`,
      {},
      undefined,
      controller.signal,
      5000,
      () => started(),
    );
    await first;
    controller.abort();
    await expect(call).rejects.toBeDefined();
    await leftEndless;
  });
});
