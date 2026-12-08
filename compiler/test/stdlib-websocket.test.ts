/**
 * @jest-environment node
 *
 * `WebSocket` on the web and in Node (`stdlib/Bloom/socket-connection.ts`, over the platform's own `WebSocket`) against a
 * real server on the loopback that speaks RFC 6455 (handshake, masked client frames, text, binary, ping, close): each message,
 * the headers of a Node handshake, both sides' closing codes, a refused connection, a cancelled signal, a browser's refusal of
 * headers and a connection made again after one ended.
 */
import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';

import {
  type SocketHandle,
  socketClose,
  socketOpen,
  socketSend,
  socketSendBytes,
  socketState,
} from '../../stdlib/Bloom/socket-connection';

let server: Server;
let url: string;
const sockets = new Set<Socket>();

/** One frame: its opcode and unmasked payload, or none when the bytes do not hold a whole one yet. */
function frame(buffer: Buffer): { opcode: number; payload: Buffer; length: number } | undefined {
  if (buffer.length < 2) return undefined;
  let length = buffer[1]! & 0x7f;
  let at = 2;
  if (length === 126) {
    if (buffer.length < 4) return undefined;
    length = buffer.readUInt16BE(2);
    at = 4;
  }
  const masked = (buffer[1]! & 0x80) !== 0;
  const mask = masked ? buffer.subarray(at, at + 4) : undefined;
  if (masked) at += 4;
  if (buffer.length < at + length) return undefined;
  const payload = Buffer.from(buffer.subarray(at, at + length));
  if (mask) for (let i = 0; i < payload.length; i++) payload[i] = payload[i]! ^ mask[i % 4]!;
  return { opcode: buffer[0]! & 0x0f, payload, length: at + length };
}

const write = (socket: Socket, opcode: number, payload: Buffer) =>
  socket.write(Buffer.concat([Buffer.from([0x80 | opcode, payload.length]), payload]));

beforeAll(async () => {
  server = createServer();
  server.on('upgrade', (request: IncomingMessage, socket: Socket) => {
    sockets.add(socket);
    const accept = createHash('sha1')
      .update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    let pending = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      pending = Buffer.concat([pending, chunk]);
      for (let f = frame(pending); f; f = frame(pending)) {
        pending = pending.subarray(f.length);
        if (f.opcode === 1) {
          const text = f.payload.toString('utf8');
          if (text === 'headers')
            write(socket, 1, Buffer.from(`x-token=${String(request.headers['x-token'])}`));
          else if (text === 'bye')
            write(
              socket,
              8,
              Buffer.concat([Buffer.from([0x0f, 0xa1]), Buffer.from('server done')]),
            );
          else write(socket, 1, Buffer.from(`echo:${text}`));
        } else if (f.opcode === 2) write(socket, 2, Buffer.from(f.payload).reverse());
        else if (f.opcode === 9) write(socket, 10, f.payload);
        else if (f.opcode === 8) {
          write(socket, 8, f.payload);
          socket.end();
        }
      }
    });
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});

afterAll(() => {
  for (const socket of sockets) socket.destroy();
  return new Promise<void>((resolve) => server.close(() => resolve()));
});

/** A connection and the events it told, with a wait for one by its prefix. */
function open(headers: Record<string, string> = {}, signal?: AbortSignal) {
  const lines: string[] = [];
  const waiting: { prefix: string; done: () => void }[] = [];
  const log = (line: string) => {
    lines.push(line);
    for (const w of [...waiting]) if (line.startsWith(w.prefix)) w.done();
  };
  const handle: SocketHandle = socketOpen(
    url,
    headers,
    [],
    signal,
    () => log('open'),
    (text) => log(`text:${text}`),
    (bytes) => log(`bytes:${bytes.length}:${bytes[0]}`),
    (code, reason) => log(`close:${code}:${reason}`),
    () => log('error'),
  );
  const until = (prefix: string, ms = 5000) =>
    new Promise<boolean>((resolve) => {
      if (lines.some((l) => l.startsWith(prefix))) return resolve(true);
      const timer = setTimeout(() => resolve(false), ms);
      waiting.push({ prefix, done: () => (clearTimeout(timer), resolve(true)) });
    });
  return { handle, lines, until };
}

describe('socketOpen', () => {
  it('sends and receives text and binary, carries a Node handshake`s headers, and closes by its own code', async () => {
    const a = open({ 'x-token': 'secret' });
    expect(socketSend(a.handle, 'early')).toBe(false);
    expect(await a.until('open')).toBe(true);
    expect(socketState(a.handle)).toBe(1);
    expect(socketSend(a.handle, 'hello')).toBe(true);
    expect(await a.until('text:echo:hello')).toBe(true);
    socketSend(a.handle, 'headers');
    expect(await a.until('text:x-token=secret')).toBe(true);
    expect(socketSendBytes(a.handle, [250, 251, 252, 3])).toBe(true);
    expect(await a.until('bytes:4:3')).toBe(true);
    socketClose(a.handle, 1000, 'done');
    expect(await a.until('close:1000:done')).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(a.lines.filter((l) => l.startsWith('close:'))).toHaveLength(1);
    expect(socketState(a.handle)).toBe(3);
    expect(socketSend(a.handle, 'late')).toBe(false);
  });

  it('hears the server`s closing code and reason, and a connection made again is a new one', async () => {
    const a = open();
    await a.until('open');
    socketSend(a.handle, 'bye');
    expect(await a.until('close:4001:server done')).toBe(true);
    const b = open();
    await b.until('open');
    socketSend(b.handle, 'again');
    expect(await b.until('text:echo:again')).toBe(true);
    socketClose(b.handle, 1000, '');
    await b.until('close:');
  });

  it('closes a connection whose signal fires, and never connects one whose signal already has', async () => {
    const controller = new AbortController();
    const a = open({}, controller.signal);
    await a.until('open');
    controller.abort();
    expect(await a.until('close:1000:')).toBe(true);
    const aborted = new AbortController();
    aborted.abort();
    const b = open({}, aborted.signal);
    expect(await b.until('close:1000:cancelled')).toBe(true);
    expect(b.lines).not.toContain('open');
  });

  it('reports a refused connection as an error and then a closing with 1006', async () => {
    const dead = createServer();
    await new Promise<void>((resolve) => dead.listen(0, '127.0.0.1', resolve));
    const port = (dead.address() as AddressInfo).port;
    await new Promise<void>((resolve) => dead.close(() => resolve()));
    const lines: string[] = [];
    const finished = new Promise<void>((resolve) => {
      socketOpen(
        `ws://127.0.0.1:${port}/`,
        {},
        [],
        undefined,
        () => lines.push('open'),
        () => {},
        () => {},
        (code) => (lines.push(`close:${code}`), resolve()),
        () => lines.push('error'),
      );
    });
    await finished;
    expect(lines).toEqual(['error', 'close:1006']);
  });

  it('refuses headers in a browser by name instead of connecting without them', async () => {
    const globals = globalThis as unknown as { document?: unknown; window?: unknown };
    globals.document = {};
    globals.window = {};
    try {
      const lines: string[] = [];
      const done = new Promise<void>((resolve) => {
        socketOpen(
          url,
          { authorization: 'Bearer x' },
          [],
          undefined,
          () => lines.push('open'),
          () => {},
          () => {},
          (code) => (lines.push(`close:${code}`), resolve()),
          (message) => lines.push(`error:${message.includes('headers')}`),
        );
      });
      await done;
      expect(lines).toEqual(['error:true', 'close:1006']);
    } finally {
      delete globals.document;
      delete globals.window;
    }
  });
});
