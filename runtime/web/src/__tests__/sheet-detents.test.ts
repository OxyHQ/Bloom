/** @jest-environment jsdom */
import { $r } from '../reactive';
import { installSheetDrag } from '../sheet-drag';
import { detentHeight, type PresentationDetent, sheetDetents } from '../sheet-detents';

const medium: PresentationDetent = { kind: 'medium', value: 0.5 };
const large: PresentationDetent = { kind: 'large', value: 1 };
const fraction = (value: number): PresentationDetent => ({ kind: 'fraction', value });
const height = (value: number): PresentationDetent => ({ kind: 'height', value });

test('a detent is a height in the window, at most the sheet’s room', () => {
  expect(detentHeight(medium, 800, 784)).toBe(400);
  expect(detentHeight(large, 800, 784)).toBe(784);
  expect(detentHeight(fraction(0.3), 800, 784)).toBe(240);
  expect(detentHeight(height(240), 800, 784)).toBe(240);
  expect(detentHeight(height(2000), 800, 784)).toBe(784);
});

/** A sheet's root 800 tall with 16 above its panel (jsdom lays nothing out). */
function sheet() {
  const root = document.body.appendChild(document.createElement('div'));
  root.style.paddingTop = '16px';
  Object.defineProperty(root, 'clientHeight', { value: 800 });
  const panel = root.appendChild(document.createElement('div'));
  const header = panel.appendChild(document.createElement('header'));
  const grip = header.appendChild(document.createElement('div'));
  const body = panel.appendChild(document.createElement('div'));
  body.className = 'bl-dialog-body';
  const row = body.appendChild(document.createElement('div'));
  return { root, panel, grip, body, row };
}

let clock = 0;
function touch(target: Element, type: string, y: number, at = (clock += 16)) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { touches: type === 'touchend' ? [] : [{ clientX: 0, clientY: y }] });
  Object.defineProperty(event, 'timeStamp', { value: at });
  return target.dispatchEvent(event);
}
/** A slow drag of `by` pixels (down is positive), in steps of 16 ms, released after a pause. */
function drag(target: Element, by: number, steps = 10) {
  touch(target, 'touchstart', 400);
  let claimed = false;
  for (let i = 1; i <= steps; i++)
    claimed = !touch(target, 'touchmove', 400 + (by * i) / steps) || claimed;
  touch(target, 'touchend', 400 + by, (clock += 200));
  return claimed;
}

test('a sheet rests at its detents, moves between them by a drag, and writes the one it settles on', () => {
  const { root, panel, grip, row } = sheet();
  let selection: PresentationDetent | undefined = medium;
  const written: PresentationDetent[] = [];
  const dismiss = jest.fn();
  const rests = sheetDetents(
    root,
    panel,
    () => [large, fraction(0.3), medium],
    () => ({
      selection: [
        $r(() => selection),
        (d: PresentationDetent) => {
          written.push(d);
          selection = d;
        },
      ] as const,
    }),
  );
  const dispose = installSheetDrag(panel, grip, () => false, dismiss, rests);
  try {
    rests.open();
    // Ascending, whatever order they were given in; it opens at the selection.
    expect(rests.heights()).toEqual([240, 400, 784]);
    expect(rests.index()).toBe(1);
    expect(root.style.getPropertyValue('--bl-sheet-track')).toBe('784px');
    expect(root.style.getPropertyValue('--bl-sheet-hidden')).toBe('384px');
    expect(panel.style.getPropertyValue('--bl-sheet-y')).toBe('384px');
    expect(root.classList.contains('bl-sheet-below-top')).toBe(true);

    // Below the tallest an upward drag on the content is the sheet's, and a slow one settles on the rest nearest it.
    expect(drag(row, -330)).toBe(true);
    expect(rests.index()).toBe(2);
    expect(written).toEqual([large]);
    expect(panel.style.getPropertyValue('--bl-sheet-y')).toBe('0px');
    expect(root.classList.contains('bl-sheet-below-top')).toBe(false);

    // At the tallest the content scrolls: an upward drag is not the sheet's.
    expect(drag(row, -100)).toBe(false);
    expect(rests.index()).toBe(2);

    // A short flick down goes on to the next rest that way: the release's speed counts, not only where it is.
    function flick(target: Element, by: number) {
      touch(target, 'touchstart', 400);
      touch(target, 'touchmove', 400 + Math.sign(by) * 10);
      touch(target, 'touchmove', 400 + by, (clock += 16));
      touch(target, 'touchend', 400 + by, (clock += 10));
    }
    flick(row, 60);
    expect(rests.index()).toBe(1);
    expect(written.at(-1)).toEqual(medium);
    flick(row, 60);
    expect(rests.index()).toBe(0);
    expect(written.at(-1)).toEqual(fraction(0.3));
    expect(dismiss).not.toHaveBeenCalled();

    // The app writing the selection moves it.
    selection = medium;
    rests.update();
    expect(rests.index()).toBe(1);

    // A slow drag below half the smallest closes it, and so does a flick down from the smallest.
    selection = fraction(0.3);
    rests.update();
    flick(row, 60);
    expect(dismiss).toHaveBeenCalledTimes(1);
    selection = medium;
    rests.update();
    // A drag well below the smallest closes it.
    drag(grip, 500);
    expect(dismiss).toHaveBeenCalledTimes(2);
  } finally {
    dispose();
    rests.dispose();
    root.remove();
  }
});

test('a sheet that may not be dismissed settles on its smallest detent instead', () => {
  const { root, panel, grip } = sheet();
  const dismiss = jest.fn();
  const rests = sheetDetents(
    root,
    panel,
    () => [height(300), large],
    () => undefined,
  );
  const dispose = installSheetDrag(panel, grip, () => true, dismiss, rests);
  try {
    rests.open();
    expect(rests.index()).toBe(0);
    drag(grip, 280);
    expect(dismiss).not.toHaveBeenCalled();
    expect(rests.index()).toBe(0);
    // The grip's press moves it to its next rest.
    grip.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    expect(rests.index()).toBe(1);
  } finally {
    dispose();
    rests.dispose();
    root.remove();
  }
});
