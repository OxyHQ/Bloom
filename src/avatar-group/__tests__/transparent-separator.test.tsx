import { renderToStaticMarkup } from 'react-dom/server';
import type { AvatarGroupMaskCell } from '../mask-geometry';
import { renderAvatarGroupMasks } from '../AvatarGroupMasks.web';

it('cuts each layer with only the live outlines of the layers in front', () => {
  const cells: AvatarGroupMaskCell[] = [0, 1, 2].map((index) => ({
    silhouetteId: `shape-${index}`,
    maskId: `mask-${index}`,
    x: index * 12,
    y: index * 4,
    diameter: 40,
    inner: 36,
  }));
  const markup = renderToStaticMarkup(renderAvatarGroupMasks(cells, 2));
  expect(markup).not.toContain('id="mask-0"');
  const first = markup.split('</mask>')[0];
  const second = markup.split('</mask>')[1];
  expect(first).toContain('href="#shape-0"');
  expect(first).toContain('translate(-20 46)');
  expect(first).not.toContain('href="#shape-1"');
  expect(second).toContain('href="#shape-0"');
  expect(second).toContain('href="#shape-1"');
  expect(second).not.toContain('href="#shape-2"');
  expect(markup).toContain('mask-type:luminance');
  expect(markup).toContain('stroke-width="24"');
});

it('uses the actual round photo boundary and leaves the animated outlines live in a mixed group', () => {
  const cells: AvatarGroupMaskCell[] = [
    { maskId: 'photo', x: 0, y: 0, diameter: 40, inner: 36 },
    { silhouetteId: 'gemie', maskId: 'gemie-mask', x: 16, y: 8, diameter: 40, inner: 36 },
    { maskId: 'initial', x: 24, y: 16, diameter: 40, inner: 36 },
  ];
  const markup = renderToStaticMarkup(renderAvatarGroupMasks(cells, 2));
  const [first, second] = markup.split('</mask>');
  expect(first).toContain('<circle cx="64" cy="130" r="120" fill="black"');
  expect(first).not.toContain('href=');
  expect(second).toContain('<circle cx="-6" cy="2" r="20" fill="black"');
  expect(second).toContain('href="#gemie"');
});
