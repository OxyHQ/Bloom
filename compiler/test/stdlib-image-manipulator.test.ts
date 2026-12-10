/**
 * @jest-environment jsdom
 *
 * `ImageManipulator` on the web (`stdlib/Bloom/image-manipulator.ts`): the geometry every platform shares, read from the cases the
 * Kotlin and Swift runtimes check too (`runtime/ios/Tests/BloomTests/Fixtures/image-geometry.txt`), and the drawing: the image decoded
 * upright, each action drawn into a canvas of its size, the last written as a blob at the quality, a `blob:` URL the app releases
 * (jsdom has no canvas nor image decoder: replaced by what each does).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  imageManipulate,
  imageRelease,
  imageSize,
  nextFrame,
} from '../../stdlib/Bloom/image-manipulator';

const global = globalThis as Record<string, unknown>;

const CASES = readFileSync(
  join(__dirname, '../../runtime/ios/Tests/BloomTests/Fixtures/image-geometry.txt'),
  'utf8',
)
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('#'));

describe('the geometry', () => {
  it.each(CASES)('%s', (line) => {
    const [action, size, expected] = line.split('|').map((part) => part.trim().split(/\s+/));
    const [kind, ...values] = action!.map(Number);
    let got: string;
    try {
      const frame = nextFrame(kind!, values, Number(size![0]), Number(size![1]));
      const parts = [frame.width, frame.height];
      if (frame.crop) parts.push(frame.crop.x, frame.crop.y, frame.crop.width, frame.crop.height);
      got = parts.join(' ');
    } catch {
      got = 'throws';
    }
    expect(got).toBe(expected!.join(' '));
  });
});

/** What a canvas was asked to do, in order. */
type Call = [string, ...unknown[]];

interface FakeCanvas {
  width: number;
  height: number;
  calls: Call[];
}

function fakeContext(canvas: FakeCanvas) {
  const record =
    (name: string) =>
    (...args: unknown[]) =>
      canvas.calls.push([name, ...args.map((a) => (typeof a === 'object' ? 'source' : a))]);
  return {
    set fillStyle(value: string) {
      canvas.calls.push(['fillStyle', value]);
    },
    fillRect: record('fillRect'),
    drawImage: record('drawImage'),
    translate: record('translate'),
    rotate: record('rotate'),
    scale: record('scale'),
  };
}

describe('drawing', () => {
  let canvases: FakeCanvas[];
  let written: { type?: string; quality?: number }[];

  beforeEach(() => {
    canvases = [];
    written = [];
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      blob: async () => new Blob(['jpeg'], { type: 'image/jpeg' }),
    }));
    global.createImageBitmap = jest.fn(async () => ({ width: 400, height: 300, close: jest.fn() }));
    global.OffscreenCanvas = class {
      width: number;
      height: number;
      calls: Call[] = [];
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
        canvases.push(this);
      }
      getContext() {
        return fakeContext(this);
      }
      async convertToBlob(options: { type?: string; quality?: number }) {
        written.push(options);
        return new Blob(['out'], { type: options.type });
      }
    };
    URL.createObjectURL = jest.fn(() => 'blob:out');
    URL.revokeObjectURL = jest.fn();
  });

  afterEach(() => {
    delete global.createImageBitmap;
    delete global.OffscreenCanvas;
    jest.restoreAllMocks();
  });

  it('decodes upright, draws each action at its size and writes the last at the quality', async () => {
    const out = await imageManipulate(
      'blob:in',
      [1, 50, 0, 300, 300, 2, 128, 128, -1, -1, 4, 90, -1, -1, -1, 5, 1, -1, -1, -1],
      'jpeg',
      0.85,
    );
    expect(global.createImageBitmap).toHaveBeenCalledWith(expect.anything(), {
      imageOrientation: 'from-image',
    });
    expect(canvases.map((c) => [c.width, c.height])).toEqual([
      [300, 300],
      [128, 128],
      [128, 128],
      [128, 128],
      [128, 128],
    ]);
    expect(canvases[0]!.calls).toEqual([['drawImage', 'source', 50, 0, 300, 300, 0, 0, 300, 300]]);
    expect(canvases[1]!.calls).toEqual([['drawImage', 'source', 0, 0, 128, 128]]);
    expect(canvases[2]!.calls).toEqual([
      ['translate', 64, 64],
      ['rotate', Math.PI / 2],
      ['drawImage', 'source', -64, -64, 128, 128],
    ]);
    expect(canvases[3]!.calls).toEqual([
      ['translate', 128, 0],
      ['scale', -1, 1],
      ['drawImage', 'source', 0, 0, 128, 128],
    ]);
    // A JPEG is laid on white.
    expect(canvases[4]!.calls).toEqual([
      ['fillStyle', '#fff'],
      ['fillRect', 0, 0, 128, 128],
      ['drawImage', 'source', 0, 0, 128, 128],
    ]);
    expect(written).toEqual([{ type: 'image/jpeg', quality: 0.85 }]);
    expect(out[0]).toBe('blob:out');
    expect(out[1]).toMatch(/^image-.+\.jpg$/);
    expect(out.slice(2)).toEqual(['128', '128', '3', 'image/jpeg']);
  });

  it('keeps a PNG clear, and names the type the browser wrote', async () => {
    const out = await imageManipulate('blob:in', [], 'png', 1);
    expect(canvases[0]!.calls).toEqual([['drawImage', 'source', 0, 0, 400, 300]]);
    expect(written).toEqual([{ type: 'image/png', quality: 1 }]);
    expect(out[1]).toMatch(/\.png$/);
    expect(out.slice(2)).toEqual(['400', '300', '3', 'image/png']);
  });

  it('draws into a <canvas> and writes through toBlob where there is no OffscreenCanvas, a JPEG where WebP cannot be', async () => {
    delete global.OffscreenCanvas;
    const toBlob = jest.fn((done: (blob: Blob) => void, type: string) =>
      // A browser that cannot write WebP writes a PNG.
      done(new Blob(['png!'], { type: type === 'image/webp' ? 'image/png' : type })),
    );
    jest.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag !== 'canvas') return Document.prototype.createElement.call(document, tag);
      const canvas: FakeCanvas & Record<string, unknown> = {
        width: 0,
        height: 0,
        calls: [],
        toBlob,
      };
      canvas.getContext = () => fakeContext(canvas);
      canvases.push(canvas);
      return canvas as unknown as HTMLElement;
    }) as typeof document.createElement);
    const out = await imageManipulate('blob:in', [3, 200, -1, -1, -1], 'webp', 0.5);
    // The fitted image, the one written, and (the browser wrote a PNG for the WebP) a JPEG on white.
    expect(canvases.map((c) => [c.width, c.height])).toEqual([
      [200, 150],
      [200, 150],
      [200, 150],
    ]);
    expect(toBlob.mock.calls.map((call) => call.slice(1))).toEqual([
      ['image/webp', 0.5],
      ['image/jpeg', 0.5],
    ]);
    expect(canvases[2]!.calls.slice(0, 2)).toEqual([
      ['fillStyle', '#fff'],
      ['fillRect', 0, 0, 200, 150],
    ]);
    expect(out.slice(2)).toEqual(['200', '150', '4', 'image/jpeg']);
    expect(out[1]).toMatch(/\.jpg$/);
  });

  it('throws on a crop outside the image', async () => {
    await expect(imageManipulate('blob:in', [1, 900, 0, 10, 10], 'jpeg', 0.9)).rejects.toThrow(
      'outside the image',
    );
  });

  it('reads the size upright', async () => {
    expect(await imageSize('blob:in')).toEqual([400, 300]);
  });

  it('releases only a blob: URL', () => {
    imageRelease('blob:out');
    imageRelease('https://example.com/a.jpg');
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:out');
  });
});
