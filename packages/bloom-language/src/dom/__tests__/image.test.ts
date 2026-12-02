/**
 * @jest-environment jsdom
 */
// The DOM's Image against Bloom's on the web (`image/BloomImage.tsx`, react-native-web's `Image`):
// its box, its picture layer, the hidden `<img>` naming it, its fit and its ratio.
import { Image, m$aspectRatio, m$contentFit, m$corner, m$frame, VStack } from '../index';
import { $signal } from '../reactive';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const URI = 'https://example.com/a.png';

describe("Image: Bloom's BloomImage on the DOM", () => {
  test('a box, the picture its background layer, and a hidden <img> of the same source', () => {
    const e = Image(URI);
    const [layer, img] = [...e.children] as HTMLElement[];
    expect(e.className).toBe('bl-img');
    expect(layer?.className).toBe('bl-img-layer');
    expect(layer?.style.backgroundImage).toBe(`url("${URI}")`);
    expect(img?.tagName).toBe('IMG');
    expect((img as HTMLImageElement).src).toBe(URI);
    expect((img as HTMLImageElement).alt).toBe('');
    expect((img as HTMLImageElement).draggable).toBe(false);
    expect(e.hasAttribute('aria-label')).toBe(false);
  });

  test('alt names the box and the <img>; no source draws nothing', async () => {
    const [source, setSource] = $signal<string | null>(URI);
    const e = Image(source, 'A field');
    expect(e.getAttribute('aria-label')).toBe('A field');
    expect(e.querySelector('img')?.alt).toBe('A field');
    setSource(null);
    await flush();
    expect(e.querySelector('img')).toBeNull();
    expect((e.firstElementChild as HTMLElement).style.backgroundImage).toBe('');
  });

  test("each fit is react-native-web's resize mode, cover by default", () => {
    expect(Image(URI).dataset.fit).toBe('cover');
    const fits: [string, string][] = [
      ['cover', 'cover'],
      ['contain', 'contain'],
      ['fill', 'stretch'],
      ['none', 'center'],
      ['scale-down', 'center'],
    ];
    for (const [fit, mode] of fits) expect(m$contentFit(Image(URI), fit).dataset.fit).toBe(mode);
  });

  test('a ratio with no width or height of its own takes the column’s width; a framed one does not', async () => {
    const free = m$aspectRatio(Image(URI), 1.5);
    const framed = m$frame(m$aspectRatio(Image(URI), 1.5), { width: 120 });
    VStack(free, framed);
    await flush();
    expect(free.style.aspectRatio).toBe('1.5 / 1');
    expect(free.classList.contains('bl-img-stretch')).toBe(true);
    expect(framed.classList.contains('bl-img-stretch')).toBe(false);
    // Any other view's ratio is its box's.
    expect(m$aspectRatio(VStack(), 2).style.aspectRatio).toBe('2 / 1');
  });

  test('a corner written as a number is points', () => {
    expect(m$corner(Image(URI), '15').style.borderRadius).toBe('15px');
    expect(m$corner(Image(URI), 'md').style.borderRadius).toBe('12px');
  });
});
