/** @jest-environment jsdom */
// `Rating` on the DOM: the value, the count and one name; `stars` fills five stars to the value.

import { Rating, m$count, m$fillValue, m$size, m$style, mount } from '../index';

let dispose: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host.querySelector('.bl-rating') as HTMLElement;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
});

describe('Rating', () => {
  it('draws the value and the count under one name, and New for none', () => {
    const row = draw(() => m$count(Rating(4.923), '1.2k'));
    expect(row.querySelector('.bl-rating-value')?.textContent).toBe('4.92');
    expect(row.querySelector('.bl-rating-count')?.textContent).toBe('(1.2k)');
    expect(row.getAttribute('role')).toBe('img');
    expect(row.getAttribute('aria-label')).toBe('Rated 4.92 out of 5, 1.2k reviews');
    dispose?.();
    host.remove();
    const unrated = draw(() => m$count(Rating(null), 3));
    expect(unrated.querySelector('.bl-rating-value')?.textContent).toBe('New');
    expect((unrated.querySelector('.bl-rating-count') as HTMLElement).hidden).toBe(true);
  });

  it('fills five stars to the value, a localised string or fillValue', () => {
    const row = draw(() => m$size(m$fillValue(m$style(Rating('3,5'), 'stars'), 3.5), 'sm'));
    const fills = [...row.querySelectorAll<HTMLElement>('.bl-rating-star')].map((star) =>
      star.style.getPropertyValue('--bl-rating-fill'),
    );
    expect(fills).toEqual(['100%', '100%', '100%', '50%', '0%']);
    expect((row.querySelector('.bl-rating-star-one') as HTMLElement).hidden).toBe(true);
    expect(row.classList.contains('bl-rating-sm')).toBe(true);
    expect(row.querySelector('.bl-rating-value')?.textContent).toBe('3,5');
  });
});
