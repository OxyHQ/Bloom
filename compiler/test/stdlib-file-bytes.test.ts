/**
 * @jest-environment node
 *
 * `FileBytes` and `FileWriter` on the web (`stdlib/Bloom/file-bytes.ts`): a file's bytes a slice at a time as base64, a file written a
 * slice at a time into a Blob, a resource fetched into a `blob:` URL (its headers, its progress, a refusal and an abort), a file saved
 * through `<a download>`; and `BlurHash.encode`'s pixels (`imagePixels` in `stdlib/Bloom/image-manipulator.ts`, the canvas replaced by
 * what it does: Node has none).
 */
import {
  base64Of,
  bytesOf,
  fileBytesFetch,
  fileBytesRead,
  fileBytesSave,
  fileBytesSize,
  fileWriterAppend,
  fileWriterCreate,
  fileWriterDiscard,
  fileWriterFinish,
} from '../../stdlib/Bloom/file-bytes';
import { imagePixels, scaledSize } from '../../stdlib/Bloom/image-manipulator';

const g = globalThis as Record<string, unknown>;

/** Bytes 0, 1, 2, … 255, 0, 1, … of `length`. */
function counting(length: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = i % 256;
  return out;
}

const blobs = new Map<string, Blob>();
const realFetch = globalThis.fetch;

beforeEach(() => {
  blobs.clear();
  // The page's `blob:` URLs, as the browser resolves them.
  g.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const blob = blobs.get(url);
    if (blob) return new Response(blob, { status: 200, headers: { 'content-type': blob.type } });
    return realFetch(url, init);
  });
  jest.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
    const url = `blob:test/${blobs.size + 1}`;
    blobs.set(url, blob as Blob);
    return url;
  });
});

afterEach(() => {
  g.fetch = realFetch;
  jest.restoreAllMocks();
});

describe('base64', () => {
  it('writes and reads standard base64 with padding, of any length', () => {
    for (const length of [0, 1, 2, 3, 4, 100_000]) {
      const bytes = counting(length);
      const text = base64Of(bytes);
      expect(text).toBe(Buffer.from(bytes).toString('base64'));
      expect(Array.from(bytesOf(text))).toEqual(Array.from(bytes));
    }
  });

  it('refuses what is not base64', () => {
    for (const text of ['AAE', 'AA=E', 'not base64!', 'AAEC\n', '-_-_']) {
      expect(() => bytesOf(text)).toThrow('not base64');
    }
  });
});

describe('FileBytes.read and size', () => {
  it('reads a slice at a time, fewer at the end and none past it', async () => {
    const url = URL.createObjectURL(new Blob([counting(10)]));
    expect(await fileBytesSize(url)).toBe(10);
    expect(await fileBytesRead(url, 0, 3)).toBe(base64Of(counting(3)));
    expect(await fileBytesRead(url, 8, 5)).toBe(base64Of(counting(10).subarray(8)));
    expect(await fileBytesRead(url, 10, 5)).toBe('');
    expect(await fileBytesRead(url, 0, 0)).toBe('');
  });

  it('reads a data: URL', async () => {
    expect(await fileBytesRead('data:application/octet-stream;base64,AAECAwQ=', 3, 2)).toBe('AwQ=');
  });

  it('throws when the file cannot be read', async () => {
    g.fetch = jest.fn(async () => new Response('', { status: 404 }));
    await expect(fileBytesRead('https://x.test/f', 0, 1)).rejects.toThrow('404');
  });
});

describe('FileWriter', () => {
  it('writes base64 slices into one file, its size and type filled', async () => {
    const id = await fileWriterCreate('sealed.bin', 'application/octet-stream');
    await fileWriterAppend(id, 'AAEC');
    await fileWriterAppend(id, 'AwQFBgc=');
    const [url, name, size, type] = await fileWriterFinish(id);
    expect([name, size, type]).toEqual(['sealed.bin', '8', 'application/octet-stream']);
    expect(await fileBytesRead(url as string, 0, 8)).toBe('AAECAwQFBgc=');
    await expect(fileWriterAppend(id, 'AAEC')).rejects.toThrow('finished or discarded');
  });

  it('joins large slices into the Blob as it goes, the bytes in order', async () => {
    const id = await fileWriterCreate('big.bin', 'video/mp4');
    const slice = counting(3 * 1024 * 1024);
    for (let i = 0; i < 4; i++) await fileWriterAppend(id, base64Of(slice));
    const [url, , size] = await fileWriterFinish(id);
    expect(size).toBe(String(4 * slice.length));
    const at = 3 * slice.length - 2;
    expect(await fileBytesRead(url as string, at, 4)).toBe(
      base64Of(Uint8Array.of(at % 256, (at + 1) % 256, 0, 1)),
    );
  });

  it('refuses what is not base64, and forgets a discarded file', async () => {
    const id = await fileWriterCreate('a.bin', '');
    await expect(fileWriterAppend(id, 'AAE')).rejects.toThrow('not base64');
    await fileWriterDiscard(id);
    await expect(fileWriterFinish(id)).rejects.toThrow('finished or discarded');
  });
});

describe('FileBytes.fetch', () => {
  it('sends the headers, streams the body into a blob: URL and says the bytes received', async () => {
    const sent: RequestInit[] = [];
    g.fetch = jest.fn(async (_url: string, init: RequestInit) => {
      sent.push(init);
      return new Response(new Blob([counting(5), counting(4)]), {
        status: 200,
        headers: { 'content-type': 'image/jpeg; charset=binary' },
      });
    });
    const heard: number[] = [];
    const [url, name, size, type] = await fileBytesFetch(
      'https://cdn.test/a',
      ['Authorization', 'Bearer t', 'X-Range', 'all'],
      'a.jpg',
      '',
      undefined,
      (n) => heard.push(n),
    );
    expect(sent[0]?.headers).toEqual({ Authorization: 'Bearer t', 'X-Range': 'all' });
    expect([name, size, type]).toEqual(['a.jpg', '9', 'image/jpeg']);
    expect(heard[0]).toBe(0);
    expect(heard.at(-1)).toBe(9);
    expect(blobs.get(url as string)?.type).toBe('image/jpeg');
  });

  it('keeps a large body in order as it joins it into the Blob', async () => {
    const chunk = counting(3 * 1024 * 1024);
    g.fetch = jest.fn(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              for (let i = 0; i < 4; i++) controller.enqueue(chunk.slice());
              controller.close();
            },
          }),
          { status: 200 },
        ),
    );
    const heard: number[] = [];
    const [url, , size] = await fileBytesFetch(
      'https://cdn.test/video',
      [],
      'v.mp4',
      'video/mp4',
      undefined,
      (n) => heard.push(n),
    );
    expect(size).toBe(String(4 * chunk.length));
    expect(heard).toEqual([0, 1, 2, 3, 4].map((n) => n * chunk.length));
    const at = 3 * chunk.length - 1;
    expect(await fileBytesRead(url as string, at, 2)).toBe(base64Of(Uint8Array.of(at % 256, 0)));
  });

  it('takes the given type over the answer', async () => {
    const [, , size, type] = await fileBytesFetch(
      'data:text/plain;base64,aGk=',
      [],
      'hi',
      'application/x-sealed',
      undefined,
      () => undefined,
    );
    expect([size, type]).toEqual(['2', 'application/x-sealed']);
  });

  it('throws on an answer outside 200 to 299, and on an abort', async () => {
    g.fetch = jest.fn(async () => new Response('gone', { status: 410 }));
    await expect(
      fileBytesFetch('https://cdn.test/a', [], 'a', '', undefined, () => undefined),
    ).rejects.toThrow('410');
    const stop = new AbortController();
    stop.abort();
    await expect(
      fileBytesFetch('https://cdn.test/a', [], 'a', '', stop.signal, () => undefined),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('FileBytes.save', () => {
  it('throws with no page to download from', async () => {
    await expect(fileBytesSave('blob:test/1', 'a.bin', '')).rejects.toThrow('nowhere to save');
  });

  it('clicks a download link over the URL', async () => {
    const clicked: string[] = [];
    const link = {
      href: '',
      download: '',
      style: { display: '' },
      click() {
        clicked.push(`${this.href} ${this.download}`);
      },
      remove: () => undefined,
    };
    g.document = { body: { appendChild: () => undefined }, createElement: () => link };
    try {
      await expect(fileBytesSave('blob:test/1', 'photo.jpg', 'image/jpeg')).resolves.toBe(true);
      expect(clicked).toEqual(['blob:test/1 photo.jpg']);
    } finally {
      delete g.document;
    }
  });
});

describe('BlurHash pixels', () => {
  it('scales the longer side down to the maximum, never up', () => {
    expect(scaledSize(4000, 3000, 32)).toEqual([32, 24]);
    expect(scaledSize(100, 1000, 32)).toEqual([3, 32]);
    expect(scaledSize(20, 10, 32)).toEqual([20, 10]);
  });

  it('draws the image upright at that size and gives its size, then four numbers a pixel', async () => {
    const close = jest.fn();
    g.createImageBitmap = jest.fn(async () => ({ width: 64, height: 32, close }));
    const drawn: number[][] = [];
    class FakeCanvas {
      constructor(
        readonly width: number,
        readonly height: number,
      ) {}
      getContext() {
        return {
          imageSmoothingEnabled: false,
          imageSmoothingQuality: 'low',
          drawImage: (_: unknown, x: number, y: number, w: number, h: number) =>
            drawn.push([x, y, w, h]),
          getImageData: (_x: number, _y: number, w: number, h: number) => ({
            data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => i % 256),
          }),
        };
      }
    }
    g.OffscreenCanvas = FakeCanvas;
    g.fetch = jest.fn(async () => new Response(new Blob(['png']), { status: 200 }));
    try {
      const out = await imagePixels('blob:photo', 32);
      expect(out.slice(0, 2)).toEqual([32, 16]);
      expect(out.length).toBe(2 + 32 * 16 * 4);
      expect(out.slice(2, 6)).toEqual([0, 1, 2, 3]);
      expect(drawn).toEqual([[0, 0, 32, 16]]);
      expect(g.createImageBitmap).toHaveBeenCalledWith(expect.anything(), {
        imageOrientation: 'from-image',
      });
      expect(close).toHaveBeenCalled();
    } finally {
      delete g.createImageBitmap;
      delete g.OffscreenCanvas;
    }
  });
});
