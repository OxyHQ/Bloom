/**
 * @jest-environment jsdom
 *
 * A large upload's pieces on the web: `FileDigest.sha256` (`stdlib/Bloom/file-digest.ts`, an incremental SHA-256 over a file's slices),
 * `HTTPClient.putFileRange` (`requestPutRange` in `stdlib/Bloom/runtime.ts`, one part PUT over `XMLHttpRequest` with nothing of the
 * caller's) and `VideoProbe.metadata` (`stdlib/Bloom/video-probe.ts`, a detached `<video>` reading only the metadata).
 */
import { Blob as NodeBlob } from 'node:buffer';
import { createHash } from 'node:crypto';
import { Sha256, fileSha256 } from '../../stdlib/Bloom/file-digest';
import { requestPutRange } from '../../stdlib/Bloom/runtime';
import { videoMetadata } from '../../stdlib/Bloom/video-probe';

const g = globalThis as Record<string, unknown>;

/** Bytes 0, 1, 2, … 255, 0, 1, … of `length`. */
function counting(length: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = i % 256;
  return out;
}

const reference = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

describe('Sha256', () => {
  it.each([0, 3, 55, 56, 63, 64, 65, 1000, 70_001])(
    'hashes %i bytes as FIPS 180-4 does, whatever the updates',
    (length) => {
      const bytes = counting(length);
      for (const step of [1, 13, 64, 4096]) {
        const hash = new Sha256();
        for (let at = 0; at < bytes.length; at += step) hash.update(bytes.subarray(at, at + step));
        expect(hash.digestHex()).toBe(reference(bytes));
      }
    },
  );

  it('knows the published vector of "abc"', () => {
    const hash = new Sha256();
    hash.update(Uint8Array.of(0x61, 0x62, 0x63));
    expect(hash.digestHex()).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('fileSha256', () => {
  const bytes = counting(9 * 1024 * 1024 + 5);
  beforeEach(() => {
    g.fetch = jest.fn(async () => ({ blob: async () => new NodeBlob([bytes]) }));
  });

  it('reads the file a slice at a time and answers its hash, saying the bytes read', async () => {
    const read: number[] = [];
    await expect(fileSha256('blob:video', undefined, (n) => read.push(n))).resolves.toBe(
      reference(bytes),
    );
    expect(read).toEqual([0, 4 * 1024 * 1024, 8 * 1024 * 1024, bytes.length]);
  });

  it('stops once the signal is aborted', async () => {
    const stop = new AbortController();
    stop.abort();
    await expect(fileSha256('blob:video', stop.signal, () => undefined)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

class FakeXHR {
  static last: FakeXHR;
  method = '';
  url = '';
  headers: Record<string, string> = {};
  withCredentials = true;
  timeout = 0;
  body: NodeBlob | undefined;
  status = 0;
  responseText = '';
  upload: { onprogress?: (event: { loaded: number }) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  ontimeout?: () => void;
  onabort?: () => void;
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
  send(body: NodeBlob) {
    this.body = body;
  }
  abort() {
    this.onabort?.();
  }
}

describe('requestPutRange', () => {
  beforeEach(() => {
    g.XMLHttpRequest = FakeXHR;
    g.fetch = jest.fn(async () => ({ blob: async () => new NodeBlob(['0123456789']) }));
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('PUTs only the range, with no header and no credentials, and answers the status', async () => {
    const sent: number[] = [];
    const run = requestPutRange(
      'https://bucket.test/part?sig=1',
      'blob:v',
      2,
      7,
      undefined,
      5000,
      (n) => sent.push(n),
    );
    await settle();
    const xhr = FakeXHR.last;
    expect([xhr.method, xhr.url, xhr.withCredentials, xhr.headers, xhr.timeout]).toEqual([
      'PUT',
      'https://bucket.test/part?sig=1',
      false,
      {},
      5000,
    ]);
    expect(await xhr.body?.text()).toBe('23456');
    xhr.upload.onprogress?.({ loaded: 3 });
    xhr.status = 200;
    xhr.onload?.();
    await expect(run).resolves.toEqual({ status: 200, text: '', headers: {} });
    expect(sent).toEqual([3, 5]);
  });

  it("answers a refusal's status rather than throwing: a 403 is an expired URL", async () => {
    const run = requestPutRange(
      'https://bucket.test/part',
      'blob:v',
      0,
      4,
      undefined,
      0,
      () => undefined,
    );
    await settle();
    FakeXHR.last.status = 403;
    FakeXHR.last.responseText = '<Error>Expired</Error>';
    FakeXHR.last.onload?.();
    await expect(run).resolves.toMatchObject({ status: 403 });
  });

  it('throws on a network failure and on an abort', async () => {
    const failing = requestPutRange(
      'https://bucket.test/part',
      'blob:v',
      0,
      4,
      undefined,
      0,
      () => undefined,
    );
    await settle();
    FakeXHR.last.onerror?.();
    await expect(failing).rejects.toThrow('network error');
    const stop = new AbortController();
    const stopped = requestPutRange(
      'https://bucket.test/part',
      'blob:v',
      0,
      4,
      stop.signal,
      0,
      () => undefined,
    );
    await settle();
    stop.abort();
    await expect(stopped).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('videoMetadata', () => {
  /** The `<video>` the probe makes (jsdom loads no media, so its metadata is given by hand). */
  function probing(): HTMLVideoElement[] {
    const made: HTMLVideoElement[] = [];
    const create = document.createElement.bind(document);
    jest.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const element = create(tag);
      if (tag === 'video') made.push(element as HTMLVideoElement);
      return element;
    });
    return made;
  }
  afterEach(() => jest.restoreAllMocks());

  it('answers the frame and the length once the metadata loads, reading only the metadata', async () => {
    const made = probing();
    const run = videoMetadata('blob:v', 1000);
    const video = made[0] as HTMLVideoElement;
    expect([video.preload, video.muted, video.getAttribute('src')]).toEqual([
      'metadata',
      true,
      'blob:v',
    ]);
    Object.defineProperty(video, 'videoWidth', { value: 1080 });
    Object.defineProperty(video, 'videoHeight', { value: 1920 });
    Object.defineProperty(video, 'duration', { value: 42.5 });
    video.onloadedmetadata?.(new Event('loadedmetadata'));
    await expect(run).resolves.toEqual([1080, 1920, 42.5]);
    expect(video.getAttribute('src')).toBeNull();
  });

  it('answers nothing for a file it cannot open, and after the timeout', async () => {
    const made = probing();
    const failing = videoMetadata('blob:bad', 1000);
    (made[0] as HTMLVideoElement).onerror?.(new Event('error'));
    await expect(failing).resolves.toEqual([]);
    jest.useFakeTimers();
    const slow = videoMetadata('blob:slow', 500);
    jest.advanceTimersByTime(500);
    await expect(slow).resolves.toEqual([]);
    jest.useRealTimers();
  });
});
