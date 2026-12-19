/**
 * @jest-environment jsdom
 *
 * `PhotoLibrary.save` (stdlib/Bloom/Media.bloom) on the web: a file of the page's own origin downloads by a link; another origin's address
 * is fetched first and downloaded from a `blob:` copy (a browser ignores `download` on another origin's link); bytes the app holds
 * download as a `blob:` of their MIME type. A failed fetch saves nothing.
 */
import { mediaSave, mediaSaveBytes } from '../../stdlib/Bloom/photo-picker';

let clicked: { href: string; download: string }[] = [];
let blobs: Blob[] = [];

beforeEach(() => {
  clicked = [];
  blobs = [];
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    clicked.push({ href: this.getAttribute('href') ?? '', download: this.download });
  };
  (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b: Blob) => {
    blobs.push(b);
    return `blob:${blobs.length}`;
  };
  (URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = () => {};
});

it('downloads a file of the page itself by its link', async () => {
  expect(await mediaSave('blob:local-1', 'story.jpg', 'image/jpeg')).toBe(true);
  expect(clicked).toEqual([{ href: 'blob:local-1', download: 'story.jpg' }]);
});

it("fetches another origin's image and downloads the page's copy", async () => {
  const fetched: string[] = [];
  (globalThis as { fetch: unknown }).fetch = async (url: string) => {
    fetched.push(url);
    return { ok: true, blob: async () => new Blob(['jpeg'], { type: 'image/jpeg' }) };
  };
  expect(await mediaSave('https://cdn.example/a.jpg', 'a.jpg', 'image/jpeg')).toBe(true);
  expect(fetched).toEqual(['https://cdn.example/a.jpg']);
  expect(clicked).toEqual([{ href: 'blob:1', download: 'a.jpg' }]);
  expect(blobs[0].type).toBe('image/jpeg');
});

it('saves nothing when the remote image cannot be read', async () => {
  (globalThis as { fetch: unknown }).fetch = async () => ({ ok: false });
  expect(await mediaSave('https://cdn.example/gone.jpg', 'gone.jpg', 'image/jpeg')).toBe(false);
  expect(clicked).toEqual([]);
});

it('downloads bytes the app holds as a file of their type', async () => {
  expect(await mediaSaveBytes([137, 80, 78, 71], 'drawing.png', 'image/png')).toBe(true);
  expect(clicked).toEqual([{ href: 'blob:1', download: 'drawing.png' }]);
  expect(blobs[0].type).toBe('image/png');
  expect(blobs[0].size).toBe(4);
});
