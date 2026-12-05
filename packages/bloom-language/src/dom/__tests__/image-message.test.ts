/** @jest-environment jsdom */
// ImageMessage on the DOM: the geometry of `message-media/shared.ts` (the same as the Compose runtime's), the album's cells, and how a bubble
// sets the media's corners.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { albumLayout, albumRows, fitMedia } from '../chat';
import { ImageMessage, m$mediaFit, MessageBubble, mount } from '../index';

const host = () => {
  const e = document.createElement('div');
  document.body.appendChild(e);
  return e;
};

describe('the geometry', () => {
  it('fits a photo into 260 by 320 at its aspect ratio', () => {
    expect(fitMedia(1.4, 260, 320)).toEqual({ width: 260, height: 186 });
    expect(fitMedia(0.5, 260, 320)).toEqual({ width: 160, height: 320 });
    expect(fitMedia(Number.NaN, 260, 320)).toEqual({ width: 260, height: 260 });
  });

  it('packs an album in rows, the extra tiles in the last ones', () => {
    expect(albumRows(2)).toEqual([2]);
    expect(albumRows(3)).toEqual([1, 2]);
    expect(albumRows(7)).toEqual([2, 2, 3]);
    expect(albumRows(10)).toEqual([3, 3, 4]);
  });

  it('adds the cells up to the frame and rounds only its outer corners', () => {
    for (const count of [2, 3, 5, 10]) {
      const layout = albumLayout(count, 260);
      // Each row's cells and 2px gaps fill the width exactly; the rows and their gaps fill the height.
      const rows = new Map<number, typeof layout.cells>();
      for (const cell of layout.cells) rows.set(cell.top, [...(rows.get(cell.top) ?? []), cell]);
      let bottom = 0;
      for (const [, cells] of [...rows].sort((a, b) => a[0] - b[0])) {
        expect(cells.reduce((sum, c) => sum + c.width, 0) + 2 * (cells.length - 1)).toBe(260);
        bottom = cells[0]!.top + cells[0]!.height;
      }
      expect(bottom).toBe(layout.height);
    }
    const three = albumLayout(3, 260);
    expect(three.cells[0]!.corners).toEqual([true, true, false, false]);
    expect(three.cells[2]!.corners).toEqual([false, false, true, false]);
    expect(albumLayout(12, 260).overflow).toBe(2);
  });
});

describe('ImageMessage', () => {
  it('draws one photo, and an album with a +N on the last cell', () => {
    const h = host();
    mount((() => ImageMessage('data:image/png;base64,AA==')) as never, h);
    expect(h.querySelectorAll('.bl-media-single img')).toHaveLength(1);
    const album = host();
    mount(
      (() =>
        ImageMessage(
          Array.from({ length: 12 }, (_, i) => `data:image/png;base64,A${i}==`),
        )) as never,
      album,
    );
    expect(album.querySelectorAll('.bl-media-cell')).toHaveLength(10);
    expect(album.querySelector('.bl-media-cell:last-child .bl-media-more')?.textContent).toBe('+2');
  });

  it('takes its corners from the bubble it is in', () => {
    const h = host();
    mount(
      (() =>
        m$mediaFit(
          MessageBubble('outgoing', ImageMessage('data:image/png;base64,AA==')),
          'bleed',
        )) as never,
      h,
    );
    expect((h.querySelector('.bl-msg') as HTMLElement).dataset.mediaFit).toBe('bleed');
  });
});
