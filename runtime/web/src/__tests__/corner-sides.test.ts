/** @jest-environment jsdom */

import { $signal, m$corner, Text } from '../index';

describe('.corner by side', () => {
  it('rounds every corner, then the corners a later side names over it', () => {
    const e = m$corner(m$corner(Text('x'), 'xl'), 'xs', 'top-trailing') as HTMLElement;
    expect(e.style.borderRadius).toBe('20px');
    expect(e.style.getPropertyValue('border-start-end-radius')).toBe('4px');
    expect(e.style.getPropertyValue('border-start-start-radius')).toBe('20px');
    expect(e.style.getPropertyValue('border-end-end-radius')).toBe('20px');
    expect(e.style.getPropertyValue('border-end-start-radius')).toBe('20px');
  });

  it('follows a side that changes (a bubble moving in its run) and keeps the other corners', async () => {
    const [side, setSide] = $signal('trailing');
    const e = m$corner(m$corner(Text('x'), 'xl'), 'xsPlus', side) as HTMLElement;
    expect(e.style.getPropertyValue('border-start-end-radius')).toBe('6px');
    expect(e.style.getPropertyValue('border-end-end-radius')).toBe('6px');
    expect(e.style.getPropertyValue('border-start-start-radius')).toBe('20px');
    setSide('bottom-trailing');
    await Promise.resolve();
    expect(e.style.getPropertyValue('border-start-end-radius')).toBe('20px');
    expect(e.style.getPropertyValue('border-end-end-radius')).toBe('6px');
  });

  it('keeps a lone corner as it was', () => {
    const e = m$corner(Text('x'), 'lg') as HTMLElement;
    expect(e.style.borderRadius).toBe('16px');
    expect(e.style.getPropertyValue('border-start-end-radius')).toBe('');
  });
});
