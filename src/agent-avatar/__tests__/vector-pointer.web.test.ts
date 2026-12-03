/** @jest-environment jsdom */
import { observeVectorPointer, vectorPointerGaze } from '../vector-pointer';

function pointer(target: Element, type: string, x: number, pointerType = 'mouse') {
  const event = new MouseEvent(type, { bubbles: type === 'pointermove', clientX: x, clientY: 24 });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  target.dispatchEvent(event);
}

it('tracks only the hovered row, sharing one listener with its entire group and yielding on exit', () => {
  const row = document.createElement('div');
  row.dataset.bloomAvatarPointerRegion = '';
  const group = row.appendChild(document.createElement('div'));
  group.dataset.bloomAvatarPointerGroup = '';
  const firstFace = group.appendChild(document.createElement('div'));
  const secondFace = group.appendChild(document.createElement('div'));
  const name = row.appendChild(document.createElement('span'));
  const anotherControl = document.createElement('button');
  const otherFace = anotherControl.appendChild(document.createElement('div'));
  const listeners = jest.spyOn(row, 'addEventListener');
  const first = observeVectorPointer(firstFace);
  const second = observeVectorPointer(secondFace);
  const other = observeVectorPointer(otherFace);
  try {
    expect(listeners.mock.calls.filter(([name]) => name === 'pointermove')).toHaveLength(1);
    pointer(name, 'pointermove', 180);
    expect(first.point).toEqual({ x: 180, y: 24 });
    expect(second.point).toBe(first.point);
    expect(other.point).toBeNull();
    first.release();
    pointer(row, 'pointermove', 255);
    expect(second.point?.x).toBe(255);
    pointer(row, 'pointerleave', 300);
    expect(second.point).toBeNull();
    pointer(anotherControl, 'pointerenter', 40);
    expect(other.point?.x).toBe(40);
    expect(second.point).toBeNull();
    pointer(anotherControl, 'pointermove', 41, 'touch');
    expect(other.point).toBeNull();
    pointer(anotherControl, 'pointermove', 42);
    window.dispatchEvent(new Event('blur'));
    expect(other.point).toBeNull();
  } finally {
    second.release();
    other.release();
    listeners.mockRestore();
  }
});

it('looks in the direction from each face to the same point and remains within its turn limits', () => {
  const left = { left: 10, top: 12, width: 24, height: 24 } as DOMRect;
  const right = { ...left, left: 70 };
  const point = { x: 44, y: 34 };
  expect(vectorPointerGaze(point, left, 0.6).yaw).toBeGreaterThan(0);
  expect(vectorPointerGaze(point, right, 0.6).yaw).toBeLessThan(0);
  const far = vectorPointerGaze({ x: 300, y: 400 }, left, 0.6);
  expect(far.yaw).toBeLessThan(0.6);
  expect(far.pitch).toBeLessThan(0.45);
});
