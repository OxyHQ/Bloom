/** @jest-environment jsdom */
// `Divider(label)` on the DOM: the label on the line between two lines, as Android's `Divider(label)` draws it; a bare `Divider()` stays the hairline.

import { Divider, Text } from '../index';

describe('Divider', () => {
  it('draws its label on the line, between two lines, and a bare one stays a hairline', () => {
    const labelled = Divider(Text('or continue with'));
    expect(labelled.getAttribute('role')).toBe('separator');
    expect(labelled.classList.contains('bl-divider-labelled')).toBe(true);
    expect([...labelled.children].map((c) => c.className)).toEqual([
      'bl-divider-line',
      'bl-divider-label',
      'bl-divider-line',
    ]);
    expect(labelled.querySelector('.bl-divider-label')?.textContent).toBe('or continue with');
    const bare = Divider();
    expect(bare.classList.contains('bl-divider-labelled')).toBe(false);
    expect(bare.children.length).toBe(0);
  });
});
