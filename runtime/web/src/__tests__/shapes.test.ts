/** @jest-environment jsdom */
// Bloom's silhouettes (`shapes.ts`): the one table every runtime draws from. The language's `ShapeName` set, the outline each name
// resolves to, the mask that cuts an avatar to it, the `Shape` node, and the native runtimes' copies (`scripts/shapes/bake.ts`),
// which must be what the bake renders today.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderKotlin, renderSwift } from '../../scripts/shapes/tables';
import { SHAPE_PATHS, SHAPE_VIEW_BOX, SQUIRCLE_PATH, shapeMask, shapeOutline } from '../shapes';
import {
  Avatar,
  AvatarGroup,
  m$fill,
  m$image,
  m$shape,
  m$size,
  m$stroke,
  mount,
  Shape,
} from '../index';

const repo = join(__dirname, '../../../..');
const spec = JSON.parse(readFileSync(join(repo, 'compiler/spec/language.json'), 'utf8')) as {
  tokens?: Record<string, unknown>;
};

/** The spec's `shapeName` set, wherever its token table keeps it. */
function shapeNames(): string[] {
  const find = (node: unknown): string[] | undefined => {
    if (!node || typeof node !== 'object') return undefined;
    const record = node as Record<string, unknown>;
    if (Array.isArray(record.shapeName)) return record.shapeName as string[];
    for (const value of Object.values(record)) {
      const hit = find(value);
      if (hit) return hit;
    }
    return undefined;
  };
  return find(spec) ?? [];
}

describe('the silhouettes', () => {
  it('are every name of the language, the circle and the squircle included', () => {
    const names = shapeNames();
    expect(names.length).toBeGreaterThan(30);
    expect(['circle', 'squircle', ...Object.keys(SHAPE_PATHS)].sort()).toEqual([...names].sort());
  });

  it('resolve to a closed path in their square, the circle to none', () => {
    expect(shapeOutline('circle')).toBeNull();
    expect(shapeOutline(undefined)).toBeNull();
    expect(shapeOutline('squircle')).toEqual({ d: SQUIRCLE_PATH, viewBox: 1 });
    expect(shapeOutline('heart')).toEqual({ d: SHAPE_PATHS.heart, viewBox: SHAPE_VIEW_BOX });
    for (const d of Object.values(SHAPE_PATHS)) {
      expect(d.startsWith('M')).toBe(true);
      expect(d.endsWith('Z')).toBe(true);
    }
  });

  it('never resolves a key of the object prototype, nor an unknown name (which draws the circle)', () => {
    expect(shapeOutline('constructor')).toBeNull();
    expect(shapeOutline('toString')).toBeNull();
    expect(shapeOutline('not-a-shape')).toBeNull();
  });

  it('cut a box with a mask of the outline stretched to it', () => {
    const mask = shapeMask('4-sided-cookie')!;
    expect(mask.startsWith('url("data:image/svg+xml,')).toBe(true);
    const svg = decodeURIComponent(mask.slice('url("data:image/svg+xml,'.length, -2));
    expect(svg).toContain('viewBox="0 0 100 100"');
    expect(svg).toContain('preserveAspectRatio="none"');
    expect(svg).toContain(SHAPE_PATHS['4-sided-cookie']);
    expect(shapeMask('circle')).toBeNull();
  });
});

describe('the nodes that draw them', () => {
  it("cut an avatar's disc (its picture, initials or fill) to its silhouette, and give the circle back its round corner", () => {
    const root = document.createElement('div');
    mount(() => m$shape(Avatar('https://example.com/a.png'), 'heart'), root);
    const avatar = root.querySelector<HTMLElement>('.bl-avatar')!;
    const disc = avatar.querySelector<HTMLElement>('.bl-avatar-disc')!;
    expect(avatar.classList.contains('bl-avatar-shaped')).toBe(true);
    expect(disc.getAttribute('style')).toContain('mask');
    const round = document.createElement('div');
    mount(() => m$shape(Avatar('https://example.com/a.png'), 'circle'), round);
    expect(round.querySelector('.bl-avatar')!.classList.contains('bl-avatar-shaped')).toBe(false);
    expect(
      round.querySelector<HTMLElement>('.bl-avatar-disc')!.getAttribute('style') ?? '',
    ).not.toContain('mask');
  });

  it("give each face of a group its silhouette, its ring inside the outline instead of a circle's border", () => {
    const root = document.createElement('div');
    mount(
      () =>
        m$shape(
          AvatarGroup([
            { id: 'a', uri: 'https://example.com/a.png' },
            { id: 'b', uri: 'https://example.com/b.png' },
          ]),
          'squircle',
        ),
      root,
    );
    const cells = root.querySelectorAll<HTMLElement>('.bl-ag-shaped');
    expect(cells).toHaveLength(2);
    expect(cells[0]!.style.border).toBe('');
    const ring = cells[0]!.querySelector('svg.bl-ag-ring')!;
    const stroke = ring.querySelector('path[stroke]')!;
    expect(stroke.getAttribute('d')).toBe(SQUIRCLE_PATH);
    expect(stroke.getAttribute('clip-path')).toMatch(/^url\(#bl-ag-ring\d+\)$/);
  });

  it('draw a Shape filled, stroked inside its outline, or holding a picture cut to it', () => {
    const root = document.createElement('div');
    mount(() => m$fill(m$size(Shape('heart'), 'xl'), 'primary'), root);
    const svg = root.querySelector('.bl-shape > svg')!;
    expect(svg.getAttribute('width')).toBe('20');
    expect(svg.getAttribute('viewBox')).toBe('0 0 100 100');
    const fill = svg.querySelector('path[fill]')!;
    expect(fill.getAttribute('d')).toBe(SHAPE_PATHS.heart);
    expect(fill.getAttribute('fill')).toBe('var(--primary)');

    const stroked = document.createElement('div');
    mount(() => m$stroke(m$size(Shape('soft-burst'), 40), 'primary', 'thick'), stroked);
    const border = stroked.querySelector('path[stroke]')!;
    // Twice the width in the outline's units (2 × 2 px × 100 / 40), clipped by the outline itself.
    expect(border.getAttribute('stroke-width')).toBe('10');
    expect(border.getAttribute('clip-path')).toMatch(/^url\(#bl-shape\d+-clip\)$/);
    expect((stroked.querySelector('path[fill="currentColor"]') as SVGElement).style.display).toBe(
      'none',
    );

    const pictured = document.createElement('div');
    mount(() => m$image(Shape('squircle'), 'https://example.com/p.png', 'Portrait'), pictured);
    const image = pictured.querySelector('image')!;
    expect(image.getAttribute('href')).toBe('https://example.com/p.png');
    expect(image.getAttribute('preserveAspectRatio')).toBe('xMidYMid slice');
    expect(pictured.querySelector('.bl-shape')!.getAttribute('aria-label')).toBe('Portrait');
  });
});

describe("the native runtimes' copies", () => {
  it("are what the bake renders from these tables and the spinner's frames (run `bun runtime/web/scripts/shapes/bake.ts`)", () => {
    const kotlin = readFileSync(
      join(repo, 'runtime/android/so/oxy/bloom/ui/ShapeTables.generated.kt'),
      'utf8',
    );
    const swift = readFileSync(
      join(repo, 'runtime/ios/Sources/BloomUI/Generated/ShapeTables.generated.swift'),
      'utf8',
    );
    expect(kotlin === renderKotlin()).toBe(true);
    expect(swift === renderSwift()).toBe(true);
  });
});
