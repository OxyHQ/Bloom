/**
 * @jest-environment jsdom
 *
 * `PhotoPicker.pick(source:)` (stdlib/Bloom/Media.bloom) on the web: the library is a file input for pictures and videos; the camera is
 * the same input asking for the camera facing away (`capture="environment"`), for a photo or a video, one file, which a phone's browser
 * opens its camera for. Each file is given as its four strings; closing the dialog gives none.
 */
import { mediaCapture, mediaPick } from '../../stdlib/Bloom/photo-picker';

/** The input the next pick appends, answered with `files` (none: the dialog closed). */
function answer(files: File[] | null): Promise<HTMLInputElement> {
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      const input = document.body.querySelector('input[type=file]') as HTMLInputElement | null;
      if (!input) return;
      observer.disconnect();
      resolve(input);
      queueMicrotask(() => {
        if (files) {
          Object.defineProperty(input, 'files', { value: files });
          input.dispatchEvent(new Event('change'));
        } else {
          input.dispatchEvent(new Event('cancel'));
        }
      });
    });
    observer.observe(document.body, { childList: true });
  });
}

beforeAll(() => {
  (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b: Blob) =>
    `blob:${(b as File).name}`;
  HTMLInputElement.prototype.click = () => {};
});

it('asks the camera for a photo, and gives the one it took', async () => {
  const input = answer([new File(['x'], 'shot.jpg', { type: 'image/jpeg' })]);
  const picked = mediaCapture(false);
  const asked = await input;
  expect(asked.accept).toBe('image/*');
  expect(asked.getAttribute('capture')).toBe('environment');
  expect(asked.multiple).toBe(false);
  expect(await picked).toEqual(['blob:shot.jpg', 'shot.jpg', '1', 'image/jpeg']);
  expect(document.body.querySelector('input')).toBeNull();
});

it('asks the camera for a video, and gives none when the dialog closes', async () => {
  const input = answer(null);
  const picked = mediaCapture(true);
  expect((await input).accept).toBe('video/*');
  expect(await picked).toEqual([]);
});

it('keeps the library a picker of pictures and videos, with no camera', async () => {
  const input = answer([]);
  const picked = mediaPick(3);
  const asked = await input;
  expect(asked.accept).toBe('image/*,video/*');
  expect(asked.hasAttribute('capture')).toBe(false);
  expect(asked.multiple).toBe(true);
  expect(await picked).toEqual([]);
});
