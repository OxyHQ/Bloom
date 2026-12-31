/** @jest-environment jsdom */
// The strip uses ScrollArea's existing resize observer. Exercise its edge states without relying on layout in jsdom.
import { m$axis, m$scrollButtons, mount, ScrollArea, Text } from '../index';

test('only an overflowing horizontal row under a fine pointer pages, in the reading direction', () => {
  const matchMedia = window.matchMedia;
  const fine = Object.assign(new EventTarget(), { matches: false });
  window.matchMedia = ((query: string) =>
    query === '(pointer: fine)' ? fine : { matches: true }) as typeof matchMedia;
  const host = document.createElement('div');
  document.body.append(host);
  const dispose = mount(
    () => m$scrollButtons(m$axis(ScrollArea(Text('strip')), 'horizontal')),
    host,
  );
  try {
    const area = host.querySelector('.bl-scroll-area') as HTMLElement;
    const buttons = host.querySelector('.bl-scroll-buttons') as HTMLElement;
    const previous = buttons.firstElementChild as HTMLButtonElement;
    const next = buttons.lastElementChild as HTMLButtonElement;
    expect(previous.getAttribute('aria-label')).toBe('Previous item');
    expect(next.getAttribute('aria-label')).toBe('Next item');
    let width = 900;
    Object.defineProperties(area, {
      scrollWidth: { get: () => width },
      clientWidth: { value: 500 },
    });
    area.scrollBy = jest.fn();
    area.dispatchEvent(new Event('pointerenter'));
    expect(buttons.hidden).toBe(true);
    fine.matches = true;
    fine.dispatchEvent(new Event('change'));
    expect(buttons.hidden).toBe(false);
    expect(previous.tabIndex).toBe(-1);
    expect(next.tabIndex).toBe(0);
    previous.click();
    expect(area.scrollBy).not.toHaveBeenCalled();
    next.click();
    expect(area.scrollBy).toHaveBeenLastCalledWith({ left: 400, behavior: 'instant' });
    area.scrollLeft = 400;
    area.dispatchEvent(new Event('scroll'));
    expect(previous.tabIndex).toBe(0);
    expect(next.getAttribute('aria-disabled')).toBe('true');
    next.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowLeft' }));
    expect(area.scrollBy).toHaveBeenLastCalledWith({ left: -400, behavior: 'instant' });
    area.style.direction = 'rtl';
    area.scrollLeft = -400;
    area.dispatchEvent(new Event('scroll'));
    previous.click();
    expect(area.scrollBy).toHaveBeenLastCalledWith({ left: 400, behavior: 'instant' });
    width = 500;
    area.dispatchEvent(new Event('pointerenter'));
    expect(buttons.hidden).toBe(true);
  } finally {
    dispose();
    host.remove();
    window.matchMedia = matchMedia;
  }
});
