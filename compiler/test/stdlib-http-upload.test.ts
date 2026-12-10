/**
 * @jest-environment jsdom
 *
 * `HTTPClient.upload` on the web (`requestUpload` in `stdlib/Bloom/runtime.ts`): a `multipart/form-data` request over `XMLHttpRequest`, whose upload events
 * are its progress. jsdom's XMLHttpRequest does no network, so it is replaced by one that records what it was given and answers on demand.
 */
import { requestUpload } from '../../stdlib/Bloom/runtime';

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
});
