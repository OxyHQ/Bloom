/** @jest-environment jsdom */
import { installSheetDrag } from '../sheet-drag';

test('a sheet owns a downward drag at the top and leaves controls, scrolling and cancellation intact', () => {
  const panel = document.body.appendChild(document.createElement('section'));
  // The grabber is the top of the sheet's toolbar, which is the handle with it.
  const header = panel.appendChild(document.createElement('header'));
  const grip = header.appendChild(document.createElement('div'));
  const scroller = panel.appendChild(document.createElement('div'));
  const input = scroller.appendChild(document.createElement('input'));
  const button = scroller.appendChild(document.createElement('button'));
  const dismiss = jest.fn();
  const activate = jest.fn();
  let disabled = false;
  Object.defineProperty(panel, 'offsetHeight', { value: 400 });
  const dispose = installSheetDrag(panel, grip, () => disabled, dismiss);
  button.addEventListener('click', activate);

  function touch(target: Element, type: string, y: number, x = 0) {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { touches: type === 'touchend' ? [] : [{ clientX: x, clientY: y }] });
    return target.dispatchEvent(event);
  }
  function slide(target: Element, y: number, x = 0) {
    touch(target, 'touchstart', 0);
    return touch(target, 'touchmove', y, x);
  }
  try {
    expect(slide(input, 180)).toBe(true);
    expect(slide(scroller, 20, 100)).toBe(true);
    scroller.scrollTop = 30;
    expect(slide(button, 180)).toBe(true);
    scroller.scrollTop = 0;
    expect(slide(button, 180)).toBe(false);
    expect(panel.style.translate).toBe('0 180px');
    touch(button, 'touchcancel', 180);
    expect(panel.style.translate).toBe('');
    expect(dismiss).not.toHaveBeenCalled();
    expect(slide(button, 180)).toBe(false);
    touch(button, 'touchend', 180);
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(activate).not.toHaveBeenCalled();
    disabled = true;
    expect(slide(grip, 200)).toBe(true);
    dispose();
    disabled = false;
    expect(slide(grip, 200)).toBe(true);
  } finally {
    dispose();
    panel.remove();
  }
});
