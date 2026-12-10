/** @jest-environment jsdom */
// `HTTPClient.download` on the web (`requestDownload`, stdlib/Bloom/runtime.ts): a 2xx body becomes a file the browser downloads (a
// `blob:` URL clicked under the given name and type, never read as text); any other status is the body as text and nothing is saved.

import { TextDecoder, TextEncoder } from 'node:util';
import { requestDownload } from '../../../../stdlib/Bloom/runtime';

/** A blob's bytes (jsdom's `Blob` has no `arrayBuffer`). */
function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

const g = globalThis as Record<string, unknown>;

function answer(status: number, bytes: Uint8Array, type = 'application/pdf') {
  return {
    status,
    headers: new Headers({ 'content-type': type }),
    blob: async () => new Blob([bytes], { type }),
    text: async () => new TextDecoder().decode(bytes),
  };
}

let clicked: { href: string; download: string }[] = [];
let made: Blob[] = [];

beforeEach(() => {
  clicked = [];
  made = [];
  (URL as unknown as Record<string, unknown>).createObjectURL = (blob: Blob) => {
    made.push(blob);
    return `blob:made-${made.length}`;
  };
  (URL as unknown as Record<string, unknown>).revokeObjectURL = () => {};
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    clicked.push({ href: this.getAttribute('href') ?? '', download: this.download });
  };
});

test('a 2xx body is downloaded under its name, typed as asked, with the request’s headers', async () => {
  const bytes = Uint8Array.of(0x25, 0x50, 0x44, 0x46, 0xff, 0x00);
  const fetchMock = jest.fn(async () => answer(200, bytes, 'application/octet-stream'));
  g.fetch = fetchMock;
  const reply = await requestDownload(
    'GET',
    'https://api.example/v1/quotes/qt_1/pdf',
    { authorization: 'Bearer t' },
    undefined,
    undefined,
    0,
    'Q-0001.pdf',
    'application/pdf',
  );
  expect(reply.status).toBe(200);
  expect(reply.text).toBe('saved');
  expect(fetchMock).toHaveBeenCalledWith(
    'https://api.example/v1/quotes/qt_1/pdf',
    expect.objectContaining({ method: 'GET', headers: { authorization: 'Bearer t' } }),
  );
  expect(clicked).toEqual([{ href: 'blob:made-1', download: 'Q-0001.pdf' }]);
  expect(made[0].type).toBe('application/pdf');
  // The bytes are the response's own, byte for byte (no text decoding on the way).
  expect(await bytesOf(made[0])).toEqual(bytes);
  expect(document.querySelectorAll('a').length).toBe(0);
});

test('with no type asked, the response’s own type is kept', async () => {
  g.fetch = jest.fn(async () => answer(200, Uint8Array.of(1, 2, 3), 'text/csv'));
  await requestDownload(
    'GET',
    'https://api.example/r.csv',
    {},
    undefined,
    undefined,
    0,
    'r.csv',
    '',
  );
  expect(made[0].type).toBe('text/csv');
});

test('any other status saves nothing and hands the body back as text', async () => {
  g.fetch = jest.fn(async () =>
    answer(
      404,
      new TextEncoder().encode('{"error":{"code":"resource_missing"}}'),
      'application/json',
    ),
  );
  const reply = await requestDownload(
    'GET',
    'https://api.example/x',
    {},
    undefined,
    undefined,
    0,
    'x.pdf',
    'application/pdf',
  );
  expect(reply.status).toBe(404);
  expect(reply.text).toBe('{"error":{"code":"resource_missing"}}');
  expect(clicked).toEqual([]);
  expect(made).toEqual([]);
});
