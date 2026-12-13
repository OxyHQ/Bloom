/** @jest-environment jsdom */
// A picture's colour is the engine's (`seed-from-image.ts`): the same ranked seeds the Kotlin and Swift engines answer for the same pixels
// (`runtime/theme-engine/test/goldens/native-ambient-golden.jsonl`), so an image themes a view alike on every platform.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hexFromArgb } from '../paint-engine/theme/color-engine/color-utils';
import {
  recipeOfColor,
  seedHexFromImagePixels,
  seedsFromImagePixels,
  seedsFromRgbBytes,
} from '../paint-engine/solve';

interface Golden {
  id: string;
  input: { kind: string; pixels?: string; rgb?: string; channels?: 3 | 4 };
  output: unknown;
}

const goldens: Golden[] = readFileSync(
  join(
    __dirname,
    '..',
    '..',
    '..',
    'theme-engine',
    'test',
    'goldens',
    'native-ambient-golden.jsonl',
  ),
  'utf8',
)
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line) as Golden);

const argb = (hex: string) =>
  (hex.match(/.{8}/g) ?? []).map((word) => Number.parseInt(word, 16) >>> 0);
const bytes = (hex: string) =>
  Uint8Array.from((hex.match(/.{2}/g) ?? []).map((b) => Number.parseInt(b, 16)));

test('an image’s seeds are the native engines’, pixel for pixel', () => {
  const cases = goldens.filter((g) => g.input.kind === 'seedsFromImagePixels');
  expect(cases.length).toBeGreaterThan(0);
  for (const { input, output } of cases) {
    const pixels = argb(input.pixels ?? '');
    expect({
      seeds: seedsFromImagePixels(pixels).map(hexFromArgb),
      desired1: seedsFromImagePixels(pixels, { desired: 1 }).map(hexFromArgb),
      unfiltered: seedsFromImagePixels(pixels, { desired: 6, filter: false }).map(hexFromArgb),
    }).toEqual(output);
  }
  for (const { input, output } of goldens.filter((g) => g.input.kind === 'seedsFromRgbBytes'))
    expect(seedsFromRgbBytes(bytes(input.rgb ?? ''), input.channels).map(hexFromArgb)).toEqual(
      output,
    );
});

test('an image’s colour is a seed like any other: its palette is cached and sent by that seed', () => {
  const [first] = goldens.filter((g) => g.input.kind === 'seedsFromImagePixels');
  const seed = seedHexFromImagePixels(argb(first?.input.pixels ?? ''));
  expect(seed).toMatch(/^#[0-9a-f]{6}$/);
  expect(recipeOfColor(seed)).toEqual({ seed });
});

describe('.imageSeed(url)', () => {
  const at = globalThis as {
    __bloomImagePixels?: (address: string) => Promise<number[] | undefined>;
  };
  const pixels = argb(
    goldens.find((g) => g.id === 'seedsFromImagePixels/argb')?.input.pixels ?? '',
  );
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const scopeCss = (view: Element) =>
    Array.from(document.head.querySelectorAll('style[data-bloom-scope-style]'))
      .find(
        (s) => s.getAttribute('data-bloom-scope-style') === view.getAttribute('data-bloom-scope'),
      )
      ?.textContent?.replaceAll(view.getAttribute('data-bloom-scope') ?? '', 'SCOPE');

  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '<div id="root"></div>';
    localStorage.clear();
    jest.resetModules();
  });
  afterEach(() => {
    delete at.__bloomImagePixels;
  });

  test('draws the view in its picture’s colour, as `.seed` of that colour does, and keeps it for the next load', async () => {
    let reads = 0;
    const read = async () => {
      reads++;
      return pixels;
    };
    at.__bloomImagePixels = read;
    const api = require('../index') as typeof import('../index');
    const view = api.m$imageSeed(api.VStack(api.Text('pictured')), 'https://cloud.example/a.webp');
    for (let i = 0; i < 5; i++) await settle();
    const seed = seedHexFromImagePixels(pixels);
    const bySeed = api.m$seed(api.VStack(api.Text('seed')), seed);
    expect(view.getAttribute('data-bloom-scope')).toMatch(/^scope-/);
    expect(scopeCss(view)).toBe(scopeCss(bySeed));
    // The next load has it on the view's first frame, without reading the picture again.
    expect(JSON.parse(localStorage.getItem('bloom.image-seeds') ?? '{}')).toEqual({
      'https://cloud.example/a.webp': seed,
    });
    jest.resetModules();
    const again = require('../index') as typeof import('../index');
    const next = again.m$imageSeed(
      again.VStack(again.Text('again')),
      'https://cloud.example/a.webp',
    );
    expect(next.getAttribute('data-bloom-scope')).toMatch(/^scope-/);
    expect(reads).toBe(1);
  });

  test('a picture that cannot be read keeps the colour around the view', async () => {
    at.__bloomImagePixels = async () => undefined;
    const api = require('../index') as typeof import('../index');
    const view = api.m$imageSeed(api.VStack(api.Text('none')), 'https://other.example/b.png');
    for (let i = 0; i < 5; i++) await settle();
    expect(view.hasAttribute('data-bloom-scope')).toBe(false);
  });
});
