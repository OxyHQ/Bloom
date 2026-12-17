/**
 * @jest-environment jsdom
 *
 * `HTTPClient.upload` and `.uploadFiles` on the web (`requestUpload` and `requestUploadFiles` in `stdlib/Bloom/runtime.ts`): a `multipart/form-data`
 * request over `XMLHttpRequest`, whose upload events are its progress. jsdom's XMLHttpRequest does no network, so it is replaced by one that records what it was given and answers on demand.
 */
import { requestUpload, requestUploadFiles } from '../../stdlib/Bloom/runtime';

const g = globalThis as Record<string, unknown>;

class FakeXHR {
  static last: FakeXHR;
  method = '';
  url = '';
  headers: Record<string, string> = {};
  timeout = 0;
  body: FormData | undefined;
  status = 0;
  responseText = '';
  upload: {
    onprogress?: (event: { lengthComputable: boolean; loaded: number; total: number }) => void;
  } = {};
  onload?: () => void;
  onerror?: () => void;
  ontimeout?: () => void;
  onabort?: () => void;
  aborted = false;
  constructor() {
    FakeXHR.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: FormData) {
    this.body = body;
  }
  abort() {
    this.aborted = true;
    this.onabort?.();
  }
  getAllResponseHeaders() {
    return 'Content-Type: application/json\r\nX-Request-Id: 7\r\n';
  }
}

describe('requestUpload', () => {
  beforeEach(() => {
    g.XMLHttpRequest = FakeXHR;
    g.fetch = jest.fn(async () => ({
      blob: async () => new Blob(['clip'], { type: 'audio/webm' }),
    }));
  });

  const go = (signal?: AbortSignal, progress: (share: number) => void = () => undefined) =>
    requestUpload(
      'POST',
      'https://api.test/v1/audio/transcriptions',
      { Authorization: 'Bearer abc', 'content-type': 'x' },
      { language: 'es' },
      'file',
      'blob:clip',
      'dictation.m4a',
      'audio/mp4',
      signal,
      5000,
      progress,
    );
  const sent = async (run: Promise<unknown>) => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    return FakeXHR.last;
  };

  it("sends the fields and the file as one form, with the client's headers and no content-type of its own", async () => {
    const shares: number[] = [];
    const run = go(undefined, (share) => shares.push(share));
    const xhr = await sent(run);
    expect(xhr.method).toBe('POST');
    expect(xhr.url).toBe('https://api.test/v1/audio/transcriptions');
    expect(xhr.headers).toEqual({ Authorization: 'Bearer abc' });
    expect(xhr.timeout).toBe(5000);
    expect(xhr.body?.get('language')).toBe('es');
    const file = xhr.body?.get('file') as File;
    expect([file.name, file.type, file.size]).toEqual(['dictation.m4a', 'audio/mp4', 4]);
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 2, total: 4 });
    xhr.status = 200;
    xhr.responseText = '{"text":"hola"}';
    xhr.onload?.();
    expect(await run).toEqual({
      status: 200,
      text: '{"text":"hola"}',
      headers: { 'content-type': 'application/json', 'x-request-id': '7' },
    });
    expect(shares).toEqual([0, 0.5, 1]);
  });

  it('is aborted by its signal, and fails on a network error or a timeout', async () => {
    const controller = new AbortController();
    const aborted = go(controller.signal);
    const xhr = await sent(aborted);
    controller.abort();
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
    expect(xhr.aborted).toBe(true);
    const failing = go();
    (await sent(failing)).onerror?.();
    await expect(failing).rejects.toThrow('network error');
    const slow = go();
    (await sent(slow)).ontimeout?.();
    await expect(slow).rejects.toThrow('timeout');
  });

  it('sends several files as one form, each its own part in order, after the fields', async () => {
    g.fetch = jest.fn(async (url: string) => ({
      blob: async () => new Blob([url === 'blob:one' ? 'first' : 'second!'], { type: 'image/png' }),
    }));
    const shares: number[] = [];
    const run = requestUploadFiles(
      'POST',
      'https://api.test/api/images/upload-multiple',
      { Authorization: 'Bearer abc', 'Content-Type': 'application/json' },
      { folder: 'properties' },
      ['images', 'images'],
      ['blob:one', 'blob:two'],
      ['image0.jpg', 'image1.jpg'],
      ['image/jpeg', 'image/jpeg'],
      undefined,
      5000,
      (share) => shares.push(share),
    );
    const xhr = await sent(run);
    expect(xhr.headers).toEqual({ Authorization: 'Bearer abc' });
    expect(xhr.body?.get('folder')).toBe('properties');
    const files = (xhr.body?.getAll('images') ?? []) as File[];
    expect(files.map((file) => [file.name, file.type, file.size])).toEqual([
      ['image0.jpg', 'image/jpeg', 5],
      ['image1.jpg', 'image/jpeg', 7],
    ]);
    expect([...(xhr.body?.keys() ?? [])]).toEqual(['folder', 'images', 'images']);
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 3, total: 12 });
    xhr.status = 201;
    xhr.responseText = '{"success":true}';
    xhr.onload?.();
    expect((await run).status).toBe(201);
    expect(shares).toEqual([0, 0.25, 1]);
  });

  it('sends each file under its own field when the fields differ', async () => {
    const run = requestUploadFiles(
      'PUT',
      'https://api.test/up',
      {},
      {},
      ['cover', 'clip'],
      ['blob:a', 'blob:b'],
      ['a.jpg', 'b.m4a'],
      ['', 'audio/mp4'],
      undefined,
      0,
      () => undefined,
    );
    const xhr = await sent(run);
    expect(xhr.method).toBe('PUT');
    expect((xhr.body?.get('cover') as File).name).toBe('a.jpg');
    expect((xhr.body?.get('clip') as File).type).toBe('audio/mp4');
    xhr.status = 200;
    xhr.onload?.();
    await run;
  });
});
