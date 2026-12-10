/**
 * @jest-environment jsdom
 *
 * `FileData.dataURL(of:)` on the web (`documentDataURL` in `stdlib/Bloom/document-picker.web.ts`): a file a picker or the camera gave
 * (a `blob:` URL) as a `data:` URL: its own bytes when nothing is asked, and with `maxSide` an image longer than that, drawn into a
 * canvas at that side and written as a JPEG at the given quality (jsdom has no canvas nor image decoder: replaced by what each does).
 */
import { documentDataURL } from '../../stdlib/Bloom/document-picker.web';

const global = globalThis as Record<string, unknown>;

function serve(blob: Blob) {
  global.fetch = jest.fn(async () => ({ blob: async () => blob }));
}

describe('FileData.dataURL', () => {
  afterEach(() => {
    delete global.createImageBitmap;
    jest.restoreAllMocks();
  });

  it("is the file's own bytes under its type when no side is asked", async () => {
    serve(new Blob(['hello'], { type: 'text/plain' }));
    expect(await documentDataURL('blob:x', '', 0, 85)).toBe('data:text/plain;base64,aGVsbG8=');
  });

  it("takes the MIME type the program gives over the blob's", async () => {
    serve(new Blob(['hello'], { type: '' }));
    expect(await documentDataURL('blob:x', 'text/csv', 0, 85)).toBe(
      'data:text/csv;base64,aGVsbG8=',
    );
  });

  it('draws an image longer than the side into a canvas at that side and writes a JPEG at the quality', async () => {
    serve(new Blob(['png'], { type: 'image/png' }));
    const close = jest.fn();
    const bitmapOf = jest.fn(async () => ({ width: 4000, height: 3000, close }));
    global.createImageBitmap = bitmapOf;
    const drawn: number[][] = [];
    const toDataURL = jest.fn(() => 'data:image/jpeg;base64,AAAA');
    jest.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag !== 'canvas') return Document.prototype.createElement.call(document, tag);
      const canvas = {
        width: 0,
        height: 0,
        toDataURL,
        getContext: () => ({
          fillStyle: '',
          fillRect: () => undefined,
          drawImage: (_: unknown, x: number, y: number, w: number, h: number) =>
            drawn.push([x, y, w, h]),
        }),
      };
      return canvas as unknown as HTMLElement;
    }) as typeof document.createElement);
    expect(await documentDataURL('blob:x', '', 2048, 85)).toBe('data:image/jpeg;base64,AAAA');
    expect(bitmapOf).toHaveBeenCalledWith(expect.anything(), { imageOrientation: 'from-image' });
    expect(drawn).toEqual([[0, 0, 2048, 1536]]);
    expect(toDataURL).toHaveBeenCalledWith('image/jpeg', 0.85);
    expect(close).toHaveBeenCalled();
  });

  it('leaves an image no longer than the side as it is', async () => {
    serve(new Blob(['png'], { type: 'image/png' }));
    global.createImageBitmap = jest.fn(async () => ({
      width: 800,
      height: 600,
      close: () => undefined,
    }));
    expect(await documentDataURL('blob:x', '', 2048, 85)).toBe('data:image/png;base64,cG5n');
  });
});
