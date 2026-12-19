/** @jest-environment jsdom */
// `Divider(label)` on the DOM: the label on the line between two lines, as Android's `Divider(label)` draws it; a bare `Divider()` stays the hairline.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Divider, HStack, m$axis, mount, Text } from '../index';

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

  it('takes its own axis over its stack’s: `.axis(.vertical)` across a column, `.horizontal` along a row', () => {
    expect(m$axis(Divider(), 'vertical').dataset.axis).toBe('vertical');
    const host = document.createElement('div');
    document.body.appendChild(host);
    mount((() => HStack(m$axis(Divider(), 'horizontal'))) as never, host);
    expect((host.querySelector('.bl-divider') as HTMLElement).dataset.axis).toBe('horizontal');
    const css = readFileSync(join(__dirname, '../nodes.css'), 'utf8');
    expect(css).toMatch(/\.bl-divider\[data-axis="vertical"\] \{\s*height: auto;\s*width: 1px;/);
    expect(css).toMatch(/\.bl-divider\[data-axis="horizontal"\] \{\s*height: 1px;\s*width: auto;/);
    host.remove();
  });
});
