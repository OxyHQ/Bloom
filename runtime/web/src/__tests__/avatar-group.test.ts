/** @jest-environment jsdom */
// `AvatarGroup` on the DOM: Bloom's geometry for the stack, the row, the conversation and the cluster layout, the faces
// that are characters and the ones that are pictures, the `+N`, and the gap round each silhouette.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import {
  AvatarGroup,
  m$initials,
  m$layout,
  m$max,
  m$motion,
  m$overflow,
  m$ringColor,
  m$size,
  m$spacing,
  m$total,
  mount,
} from '../index';
import { clusterLayout, conversationLayout } from '../avatar-group';
import { GlyphPerson } from '../glyphs';
// The React kit's `computeConversationLayout` for each count and size below (its layout, kept as data now the kit is gone).
import GOLDEN from './conversation-layout.golden.json';
// The kit's `computeClusterLayout` for one to eight bubbles.
import CLUSTER from './cluster-layout.golden.json';
import { setBavInflater } from '../agent-avatar-bav';

beforeAll(() => setBavInflater((bytes) => new Uint8Array(inflateRawSync(bytes))));
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};
const hosts: (() => void)[] = [];
function host(build: () => unknown) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const dispose = mount(build as never, el);
  hosts.push(() => (dispose(), el.remove()));
  return el;
}
afterEach(() => hosts.splice(0).forEach((f) => f()));

const GEMIES = [
  { id: 'pepe', preset: 'blue_beret', color: 'violet', name: 'Pepe' },
  { id: 'mira', preset: 'purple_heart', color: 'pink', name: 'Mira' },
  { id: 'luna', preset: 'gus', color: 'cyan', name: 'Luna' },
  { id: 'sol', preset: 'alfred', color: 'yellow', name: 'Sol' },
  { id: 'noa', preset: 'lime_frog', color: 'lime', name: 'Noa' },
];
// A conversation's face sits in a slot padded to its place in the group's one grid cell.
const box = (cell: Element) => {
  const slot = (cell.parentElement as HTMLElement).style;
  return {
    x: Number.parseFloat(slot.paddingInlineStart || '0'),
    y: Number.parseFloat(slot.paddingTop || '0'),
    d: Number.parseFloat((cell as HTMLElement).style.width),
  };
};

describe('conversation layout', () => {
  it.each([1, 2, 3, 4])(
    'is Bloom’s own for %i faces, at every size a row, a bar and a header use',
    (count) => {
      for (const size of [20, 24, 28, 32, 36, 40, 48, 72, 80]) {
        const ring = size >= 40 ? 2 : 1.5;
        expect(conversationLayout(count, size, ring)).toEqual(
          (GOLDEN as Record<string, unknown>)[`${count}/${size}`],
        );
      }
    },
  );

  it('puts three faces in a drawer row (36) 13 apart with a 1.5 ring: Codex measured 14 on its capture, box centres of asymmetric shapes', () => {
    const [top, left, right] = conversationLayout(3, 36, 1.5).map((b) => ({
      x: b.cx * 36,
      y: b.cy * 36,
    }));
    expect(right!.x - left!.x).toBe(13);
    expect(left!.y - top!.y).toBe(13);
  });

  it('puts three characters in a triangle, the first in front, at the measured pixels', async () => {
    const el = host(() => m$size(m$layout(AvatarGroup(GEMIES.slice(0, 3)), 'conversation'), 40));
    await settle();
    const cells = [...el.querySelectorAll('.bl-ag-cell')];
    expect(cells).toHaveLength(3);
    // 40 px, ring 2: a face is round(40 × 0.55) + 4 = 26, 14 of free room; the first is centred on top.
    expect(cells.map(box)).toEqual([
      { x: 7, y: 0, d: 26 },
      { x: 0, y: 14, d: 26 },
      { x: 14, y: 14, d: 26 },
    ]);
    expect(cells.map((c) => (c.parentElement as HTMLElement).style.zIndex)).toEqual([
      '3',
      '2',
      '1',
    ]);
    expect((el.firstElementChild as HTMLElement).style.width).toBe('40px');
  });

  it('draws two on a diagonal and four in a square, and truncates past four', async () => {
    const two = host(() => m$layout(m$size(AvatarGroup(GEMIES.slice(0, 2)), 40), 'conversation'));
    const four = host(() => m$layout(m$size(AvatarGroup(GEMIES), 40), 'conversation'));
    await settle();
    expect([...two.querySelectorAll('.bl-ag-cell')].map(box)).toEqual([
      { x: 0, y: 0, d: 29 },
      { x: 11, y: 11, d: 29 },
    ]);
    expect(four.querySelectorAll('.bl-ag-cell')).toHaveLength(4);
    expect(four.querySelector('.bl-ag-more')).toBeNull();
  });

  it('shows a +N in place of the fourth only when overflow is `count`', async () => {
    const el = host(() =>
      m$overflow(m$layout(m$size(AvatarGroup(GEMIES), 40), 'conversation'), 'count'),
    );
    await settle();
    expect(el.querySelectorAll('.bl-ag-cell')).toHaveLength(4);
    expect(el.querySelector('.bl-ag-more')?.textContent).toBe('+2');
    // Beside characters it is the number alone, not a chip.
    expect(el.querySelector('.bl-ag-plain')).not.toBeNull();
  });
});

describe('cluster layout', () => {
  it('packs each count as the kit did', () => {
    for (let count = 1; count <= 8; count++) {
      const kit = (CLUSTER as Record<string, { cx: number; cy: number; d: number }[]>)[`${count}`]!;
      clusterLayout(count).forEach((b, i) => {
        expect(b.cx).toBeCloseTo(kit[i]!.cx, 9);
        expect(b.cy).toBeCloseTo(kit[i]!.cy, 9);
        expect(b.d).toBeCloseTo(kit[i]!.d, 9);
      });
    }
  });

  it('draws two pictures on a diagonal in a 36 square with a 1 ring, the first in front', async () => {
    const el = host(() =>
      m$layout(
        m$size(
          AvatarGroup([
            { id: 'a', uri: 'a.png' },
            { id: 'b', uri: 'b.png' },
          ]),
          36,
        ),
        'cluster',
      ),
    );
    await settle();
    const slots = [...el.querySelectorAll<HTMLElement>('.bl-ag-slot')];
    const at = slots.map((s) => [
      parseFloat(s.style.paddingInlineStart),
      parseFloat(s.style.paddingTop),
    ]);
    [
      [1.08, 11.88],
      [11.88, 1.08],
    ].forEach(([x, y], i) => {
      expect(at[i]![0]).toBeCloseTo(x!, 6);
      expect(at[i]![1]).toBeCloseTo(y!, 6);
    });
    expect(slots.map((s) => s.style.zIndex)).toEqual(['2', '1']);
    expect(el.querySelector<HTMLElement>('.bl-ag-cell')?.style.border).toBe(
      '1px solid var(--background)',
    );
  });
});

describe('stack and row', () => {
  it('overlaps a stack by a third of its size with a ring inside its size, the first on top', async () => {
    const el = host(() =>
      m$size(
        AvatarGroup([
          { id: 'a', name: 'Ada' },
          { id: 'b', name: 'Bo' },
          { id: 'c', name: 'Cy' },
        ]),
        32,
      ),
    );
    await settle();
    const cells = [...el.querySelectorAll('.bl-ag-cell')] as HTMLElement[];
    expect(cells.map((c) => c.style.width)).toEqual(['32px', '32px', '32px']);
    // round(32 / 3) = 11, and both 1 px rings: the next face sits 13 px back. The faces are in the
    // flow: the group's columns are the step (32 - 13), the last column the face's own width, and
    // no face has a margin.
    expect(el.querySelector<HTMLElement>('.bl-avatar-group')!.style.gridTemplateColumns).toBe(
      'repeat(2, 19px) 32px',
    );
    expect(cells.map((c) => c.style.marginInlineStart)).toEqual(['', '', '']);
    expect(cells.map((c) => c.style.zIndex)).toEqual(['3', '2', '1']);
    expect(cells[0]!.style.border).toContain('1px solid');
  });

  it('draws no ring in a stack whose ring is `.transparent`: 18 faces overlapping by 6, as a facepile over a picture', async () => {
    const el = host(() =>
      m$ringColor(
        m$max(
          m$size(
            AvatarGroup([
              { id: 'a', uri: 'a.jpg' },
              { id: 'b', uri: 'b.jpg' },
              { id: 'c', uri: 'c.jpg' },
            ]),
            18,
          ),
          3,
        ),
        'transparent',
      ),
    );
    await settle();
    const cells = [...el.querySelectorAll('.bl-ag-cell')] as HTMLElement[];
    // The face is the whole cell, with no border round it; round(18 / 3) = 6 under the next, no ring to absorb.
    expect(cells.map((c) => c.style.width)).toEqual(['18px', '18px', '18px']);
    expect(cells.map((c) => c.style.border)).toEqual(['', '', '']);
    expect(el.querySelector<HTMLElement>('.bl-avatar-group')!.style.gridTemplateColumns).toBe(
      'repeat(2, 12px) 18px',
    );
    expect(cells.map((c) => c.style.zIndex)).toEqual(['3', '2', '1']);
  });

  it('puts a row’s faces a third of their size apart, or `.spacing`, with no ring', async () => {
    const people = [{ id: 'a' }, { id: 'b' }];
    const a = host(() => m$layout(m$size(AvatarGroup(people), 32), 'row'));
    const b = host(() => m$spacing(m$layout(m$size(AvatarGroup(people), 32), 'row'), 4));
    await settle();
    const gap = (el: Element) => el.querySelector<HTMLElement>('.bl-avatar-group')!.style.gap;
    expect(gap(a)).toBe('11px');
    expect(gap(b)).toBe('4px');
    expect((a.querySelector('.bl-ag-cell') as HTMLElement).style.border).toBe('');
  });

  it('caps at `max` and counts to `total` in a +N chip with white digits at 36 % of the size', async () => {
    const members = Array.from({ length: 7 }, (_, i) => ({ id: String(i) }));
    const el = host(() => m$total(m$max(m$size(AvatarGroup(members), 40), 3), 20));
    await settle();
    expect(el.querySelectorAll('.bl-ag-cell:not(.bl-ag-more)')).toHaveLength(3);
    const more = el.querySelector('.bl-ag-more') as HTMLElement;
    expect(more.textContent).toBe('+17');
    expect(more.style.fontSize).toBe('14px');
    expect(more.getAttribute('aria-label')).toBe('17 more');
  });

  it('draws initials for a member with no picture, its own or its name’s', async () => {
    const el = host(() =>
      m$initials(
        AvatarGroup([
          { id: 'a', name: 'Ada' },
          { id: 'b', initials: 'BO' },
        ]),
      ),
    );
    await settle();
    expect(el.textContent).toBe('ABO');
  });

  // A member is Bloom's `Avatar`: with no picture and no letter (no name, or `.initials` off), the person glyph, as alone.
  it('draws the person glyph for a member with no picture and no letter', async () => {
    const el = host(() =>
      AvatarGroup([
        { id: 'a', name: 'Ada' },
        { id: 'b', uri: 'https://example.com/b.png' },
      ]),
    );
    await settle();
    const empty = el.querySelectorAll('.bl-avatar-empty');
    expect(empty).toHaveLength(1);
    expect(empty[0]?.querySelector('path')?.getAttribute('d')).toBe(GlyphPerson);
    expect(el.querySelectorAll('img')).toHaveLength(1);
  });
});

describe('characters in a group', () => {
  it('draws each as a character with a halo of the ring colour, named by the member', async () => {
    const el = host(() =>
      m$ringColor(m$layout(m$size(AvatarGroup(GEMIES.slice(0, 2)), 40), 'conversation'), 'card'),
    );
    await settle();
    const faces = [...el.querySelectorAll('.bl-agent-avatar')] as HTMLElement[];
    expect(faces.map((f) => f.getAttribute('aria-label'))).toEqual(['Pepe', 'Mira']);
    const halo = faces[0]!.querySelector('path[data-halo]') as SVGPathElement;
    expect(halo.style.fill).toBe('var(--card)');
    expect(halo.getAttribute('d')!.length).toBeGreaterThan(100);
    // 2 px of ring over a 216-unit window drawn 25 px wide: the stroke is twice the gap, in window units.
    expect(Number(halo.getAttribute('stroke-width'))).toBeCloseTo((2 * 2 * 216) / 25, 1);
    // The body is painted with the member's colour.
    expect(faces[1]!.querySelector('svg > path:not([data-halo])')!.getAttribute('fill')).toBe(
      '#fa70ab',
    );
  });

  it('keeps a member that names no known preset a picture', async () => {
    const el = host(() => AvatarGroup([{ id: 'x', preset: 'nobody', name: 'X' }]));
    await settle();
    expect(el.querySelector('.bl-agent-avatar')).toBeNull();
    expect(el.querySelector('.bl-avatar')).not.toBeNull();
  });

  it('holds its characters still with `.motion(.never)`', async () => {
    const el = host(() => m$motion(AvatarGroup(GEMIES.slice(0, 2)), 'never'));
    await settle();
    expect(el.querySelectorAll('.bl-agent-avatar').length).toBe(2);
  });
});

describe('a big group is not cut by the toolbar', () => {
  it('has no overflow clip of its own, and neither has the title visual (the title block grows with it)', async () => {
    const css = readFileSync(join(__dirname, '../nodes.css'), 'utf8');
    const rule = (selector: string) => {
      const at = css.indexOf(`${selector} {`);
      return css.slice(at, css.indexOf('}', at));
    };
    expect(rule('.bl-avatar-group')).not.toMatch(/overflow/);
    expect(
      rule(
        ".bl-avatar-group[data-layout='conversation'],\n.bl-avatar-group[data-layout='cluster']",
      ),
    ).not.toMatch(/overflow/);
    expect(rule('.bl-top-toolbar-visual')).not.toMatch(/overflow/);
    expect(rule('.bl-top-toolbar-row')).not.toMatch(/overflow|(?<!min-)(?<!max-)height:/);
  });
});
