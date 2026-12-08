/** @jest-environment jsdom */
import { registerGlassSource, sheetGlassMotion } from '../glass-presentation';

test('the same inert decoration accompanies the sheet and returns to its own button', () => {
  const control = document.body.appendChild(document.createElement('button'));
  const light = control.appendChild(document.createElement('span'));
  light.className = 'bl-button-decoration';
  light.inert = true;
  light.setAttribute('aria-hidden', 'true');
  const root = document.body.appendChild(document.createElement('section'));
  const panel = root.appendChild(document.createElement('div'));
  const namespace = { id: 'ask', namespace: {} };
  registerGlassSource(control, namespace);
  const motion = sheetGlassMotion();
  const animation = () => ({
    playState: 'running',
    finished: new Promise<void>(() => {}),
    reverse: jest.fn(),
    cancel: jest.fn(),
  });
  const glass = animation();
  const glow = animation();
  panel.animate = jest.fn().mockReturnValue(glass);
  light.animate = jest.fn().mockReturnValue(glow);
  light.showPopover = jest.fn();
  light.hidePopover = jest.fn();
  jest
    .spyOn(control, 'getBoundingClientRect')
    .mockReturnValue({ left: 8, top: 20, width: 96, height: 36 } as DOMRect);
  jest
    .spyOn(panel, 'getBoundingClientRect')
    .mockReturnValue({ left: 12, top: 120, width: 360, height: 400 } as DOMRect);
  try {
    motion.play(panel, namespace, 'matchedGeometry', true);
    expect(light.showPopover).toHaveBeenCalledTimes(1);
    expect(light.getAttribute('popover')).toBe('manual');
    expect(light.inert).toBe(true);
    expect(light.parentElement).toBe(control);
    motion.play(panel, namespace, 'matchedGeometry', false);
    motion.play(panel, namespace, 'matchedGeometry', true);
    expect(glass.reverse).toHaveBeenCalledTimes(2);
    expect(glow.reverse).toHaveBeenCalledTimes(2);
    expect(light.animate).toHaveBeenCalledTimes(1);
    motion.release();
    expect(light.hidePopover).toHaveBeenCalledTimes(1);
    expect(light.hasAttribute('popover')).toBe(false);
    expect(control.firstElementChild).toBe(light);
    expect(control.classList.contains('bl-sheet-glass-origin')).toBe(false);
  } finally {
    motion.release();
    root.remove();
    control.remove();
  }
});
