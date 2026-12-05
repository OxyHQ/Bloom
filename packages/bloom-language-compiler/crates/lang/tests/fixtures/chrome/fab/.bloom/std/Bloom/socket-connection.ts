// `WebSocket` (WebSocket.bloom) on the web, in Node and in React Native: the platform's own `WebSocket`, one
// connection per `socketOpen`, its events handed to the program's closures. Pure: no React, React Native or
// Expo, so a library that talks to a server runs on Node.
//
// A browser's `WebSocket` cannot send headers: a handshake that carries any there is refused by name (an
// `onError`, then `onClose(1006, …)`) instead of connecting without them, because a credential that silently
// does not arrive is a bug found in production. Node's and React Native's send them.

/** A connection: its socket, and whether it has already told the program it closed. */
export interface SocketHandle {
  socket: WebSocket | undefined;
  closed: boolean;
}

/** `WebSocket.readyState`. */
const CONNECTING = 0;
const OPEN = 1;

const inBrowser = (): boolean =>
  typeof (globalThis as { document?: unknown }).document !== 'undefined' &&
  typeof (globalThis as { window?: unknown }).window !== 'undefined';

/** Opens `url`; every event reaches its closure once, `onClose` last and only once. */
export function socketOpen(
  url: string,
  headers: Readonly<Record<string, string>>,
  protocols: readonly string[],
  signal: AbortSignal | undefined,
  onOpen: () => void,
  onText: (text: string) => void,
  onBinary: (bytes: number[]) => void,
  onClose: (code: number, reason: string) => void,
  onError: (message: string) => void,
): SocketHandle {
  const handle: SocketHandle = { socket: undefined, closed: false };
  const finish = (code: number, reason: string) => {
    if (handle.closed) return;
    handle.closed = true;
    signal?.removeEventListener('abort', leave);
    onClose(code, reason);
  };
  const leave = () => {
    if (handle.closed) return;
    const { socket } = handle;
    if (socket && socket.readyState <= OPEN) socket.close(1000, 'cancelled');
    else finish(1000, 'cancelled');
  };
  if (signal?.aborted) {
    queueMicrotask(() => finish(1000, 'cancelled'));
    return handle;
  }
  const named = Object.keys(headers).length > 0;
  if (named && inBrowser()) {
    const message =
      "a browser's WebSocket cannot send headers: carry the credential in the URL or a subprotocol";
    queueMicrotask(() => {
      onError(message);
      finish(1006, message);
    });
    return handle;
  }
  let socket: WebSocket;
  try {
    // Node's (undici) and React Native's take `{ protocols, headers }`; a browser's takes the protocols.
    socket = named
      ? new (WebSocket as unknown as new (u: string, o: unknown) => WebSocket)(url, {
          protocols: [...protocols],
          headers,
        })
      : new WebSocket(url, [...protocols]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    queueMicrotask(() => {
      onError(message);
      finish(1006, message);
    });
    return handle;
  }
  socket.binaryType = 'arraybuffer';
  handle.socket = socket;
  socket.addEventListener('open', () => {
    if (!handle.closed) onOpen();
  });
  socket.addEventListener('message', (event) => {
    if (handle.closed) return;
    const data = (event as MessageEvent).data as unknown;
    if (typeof data === 'string') onText(data);
    else if (data instanceof ArrayBuffer) onBinary(Array.from(new Uint8Array(data)));
    else if (ArrayBuffer.isView(data)) {
      onBinary(Array.from(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)));
    }
  });
  socket.addEventListener('error', (event) => {
    if (handle.closed) return;
    const detail = (event as { message?: string }).message;
    onError(detail && detail !== '' ? detail : 'the connection failed');
  });
  socket.addEventListener('close', (event) => {
    finish((event as CloseEvent).code, (event as CloseEvent).reason);
  });
  signal?.addEventListener('abort', leave, { once: true });
  return handle;
}

/** Sends a text message; whether the connection was open to take it. */
export function socketSend(handle: SocketHandle, text: string): boolean {
  if (handle.closed || handle.socket?.readyState !== OPEN) return false;
  handle.socket.send(text);
  return true;
}

/** Sends a binary message (each number a byte); whether the connection was open to take it. */
export function socketSendBytes(handle: SocketHandle, bytes: readonly number[]): boolean {
  if (handle.closed || handle.socket?.readyState !== OPEN) return false;
  handle.socket.send(Uint8Array.from(bytes));
  return true;
}

/** Starts the closing handshake; the program hears `onClose` when it ends. A connection not yet open is abandoned. */
export function socketClose(handle: SocketHandle, code: number, reason: string): void {
  const { socket } = handle;
  if (handle.closed || !socket) return;
  if (socket.readyState === CONNECTING || socket.readyState === OPEN) socket.close(code, reason);
}

/** 0 connecting, 1 open, 2 closing, 3 closed (`WebSocket.readyState`). */
export function socketState(handle: SocketHandle): number {
  if (handle.closed) return 3;
  return handle.socket?.readyState ?? 3;
}
