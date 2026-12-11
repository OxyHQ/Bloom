/** @jest-environment jsdom */
// `GroupedSectionIcon` on the DOM: a grouped row's decorative badge, the tone's fill on a 28 disc with the glyph at 16, as Android's.

import { GroupedSectionIcon, m$tint } from '../index';

describe('GroupedSectionIcon', () => {
  it('is a decorative disc in the primary by default, in the tone it is tinted', () => {
    const badge = GroupedSectionIcon('settings');
    expect(badge.classList.contains('bl-grouped-icon')).toBe(true);
    expect(badge.classList.contains('bl-grouped-icon-primary')).toBe(true);
    expect(badge.getAttribute('aria-hidden')).toBe('true');
    m$tint(badge, 'success');
    expect(badge.classList.contains('bl-grouped-icon-success')).toBe(true);
    expect(badge.classList.contains('bl-grouped-icon-primary')).toBe(false);
  });
});
