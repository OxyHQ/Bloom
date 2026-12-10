/** @jest-environment jsdom */
// `SortableChipRow` on the DOM: a drag past 6 px moves a chip to the one whose centre is nearest its own, the arrow keys move a
// focused chip by one, a disabled row does neither, and `.trailing` is drawn after the chips, not part of the order.

import {
  Button,
  Chip,
  m$disabled,
  m$onDragChange,
  m$onReorder,
  m$trailing,
  mount,
  SortableChip,
  SortableChipRow,
  Text,
} from '../index';
import { moveItem, nearestChipIndex } from '../sortable-chip-row';
import { STYLESHEET } from '../styles.generated';

let dispose: (() => void) | undefined;
let host: HTMLElement;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
});

/** A row of chips `a`, `b`, `c`, each 40 wide and 48 apart on one line (jsdom lays nothing out). */
function draw(disabled = false) {
  const reorders: string[][] = [];
  const drags: boolean[] = [];
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(
    (() => {
      let row = SortableChipRow(
        ...['a', 'b', 'c'].map((key) =>
          SortableChip(key, key.toUpperCase(), Chip(key.toUpperCase())),
        ),
      );
      row = m$onReorder(row, (keys: string[]) => reorders.push(keys));
      row = m$onDragChange(row, (on: boolean) => drags.push(on));
      row = m$trailing(row, Button(Text('Add')));
      return disabled ? m$disabled(row, true) : row;
    }) as never,
    host,
  );
  const row = host.querySelector('.bl-sortable-chip-row') as HTMLElement;
  row.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 20 }) as DOMRect;
  const chips = [...row.querySelectorAll<HTMLElement>('.bl-sortable-chip')];
  chips.forEach((chip, index) => {
    chip.getBoundingClientRect = () =>
      ({ left: index * 48, top: 0, width: 40, height: 20 }) as DOMRect;
  });
  return { row, chips, reorders, drags };
}

function pointer(target: EventTarget, type: string, x: number, y = 0) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: x,
    clientY: y,
  });
  Object.defineProperty(event, 'pointerId', { value: 1 });
  target.dispatchEvent(event);
  return event;
}

describe('SortableChipRow', () => {
  it('draws the chips in order, focusable, with the trailing views after them', () => {
    const { row, chips } = draw();
    expect(row.getAttribute('role')).toBe('group');
    expect(chips.map((c) => c.dataset.key)).toEqual(['a', 'b', 'c']);
    expect(chips.every((c) => c.tabIndex === 0)).toBe(true);
    expect(row.lastElementChild?.querySelector('button')?.textContent).toBe('Add');
  });

  it('moves the dragged chip to the one nearest the pointer, once the drag passes 6 px', () => {
    const { chips, reorders, drags } = draw();
    pointer(chips[0]!, 'pointerdown', 20, 10);
    pointer(globalThis, 'pointermove', 25, 10);
    expect(drags).toEqual([]);
    pointer(globalThis, 'pointermove', 116, 10);
    expect(drags).toEqual([true]);
    expect(chips[0]!.classList.contains('bl-sortable-chip-dragging')).toBe(true);
    expect(chips[0]!.style.transform).toBe('translate(96px, 0px)');
    pointer(globalThis, 'pointerup', 116, 10);
    expect(reorders).toEqual([['b', 'c', 'a']]);
    expect(drags).toEqual([true, false]);
    expect(chips[0]!.style.transform).toBe('');
  });

  it('leaves a press under the threshold to the chip', () => {
    const { chips, reorders, drags } = draw();
    pointer(chips[1]!, 'pointerdown', 70, 10);
    pointer(globalThis, 'pointermove', 73, 10);
    pointer(globalThis, 'pointerup', 73, 10);
    expect(reorders).toEqual([]);
    expect(drags).toEqual([]);
  });

  it('moves a focused chip one place with the arrow keys, and stops at the ends', () => {
    const { chips, reorders } = draw();
    chips[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    chips[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    chips[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(reorders).toEqual([
      ['a', 'c', 'b'],
      ['a', 'c', 'b'],
    ]);
  });

  it('does nothing while disabled, and its chips leave the tab order', () => {
    const { chips, reorders, drags } = draw(true);
    expect(chips.every((c) => c.tabIndex === -1)).toBe(true);
    chips[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    pointer(chips[0]!, 'pointerdown', 20, 10);
    pointer(globalThis, 'pointermove', 116, 10);
    pointer(globalThis, 'pointerup', 116, 10);
    expect(reorders).toEqual([]);
    expect(drags).toEqual([]);
  });

  it('keeps the list maths of every reorder surface', () => {
    const rects = [0, 48, 96].map((x) => ({ x, y: 0, width: 40, height: 20 }));
    expect(nearestChipIndex(rects, 120, 10)).toBe(2);
    expect(nearestChipIndex([], 0, 0)).toBe(0);
    expect(moveItem(['a', 'b', 'c'], 0, 9)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 5, 0)).toEqual(['a', 'b', 'c']);
  });

  it('has a part: a wrapping row 8 apart, centred on its line, the dragged chip 0.85 opaque', () => {
    const part = STYLESHEET.split('/*needs:bl-sortable-chip-row*/')[1]!.split('/*end*/')[0]!;
    expect(part).toContain('flex-wrap:wrap');
    expect(part).toContain('gap:8px');
    expect(part).toContain('align-items:center');
    expect(part).toContain('opacity:0.85');
  });
});
