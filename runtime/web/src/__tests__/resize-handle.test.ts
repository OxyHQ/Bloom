/** @jest-environment jsdom */
// `ResizeHandle`: the separator between two panes (the kit's `ResizeHandle` contract): a drag tells the distance from where it started, the arrow keys
// nudge it 16 along its axis, it is a named separator, and its look follows `.style` and `.thickness`.

import {
  m$axis,
  m$label,
  m$onNudge,
  m$onResizeEnd,
  m$onResizeStart,
  m$style,
  m$thickness,
  mount,
  ResizeHandle,
} from '../index';

let dispose: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host.firstElementChild as HTMLElement;
}

const pointer = (type: string, clientX: number, clientY = 0) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { button: 0, isPrimary: true, pointerId: 1, clientX, clientY });
  return event;
};

const key = (name: string) => new KeyboardEvent('keydown', { key: name, cancelable: true });

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
  document.documentElement.dir = '';
});

describe('ResizeHandle', () => {
  it('is a named separator, vertical by default, with the grip and no keyboard stop without a nudge', () => {
    const handle = draw(() => ResizeHandle(() => {}));
    expect(handle.getAttribute('role')).toBe('separator');
    expect(handle.getAttribute('aria-orientation')).toBe('vertical');
    expect(handle.getAttribute('aria-label')).toBe('Resize panels');
    expect(handle.dataset.style).toBe('grip');
    expect(handle.querySelectorAll('.bl-grip > .bl-grip-line')).toHaveLength(3);
    expect(handle.hasAttribute('tabindex')).toBe(false);
    expect(handle.style.getPropertyValue('--bl-resize-thickness')).toBe('20px');
  });

  it('tells the distance from where the drag started, the start and the end', () => {
    const events: string[] = [];
    const handle = draw(() =>
      m$onResizeEnd(
        m$onResizeStart(
          ResizeHandle((distance) => events.push(`resize ${distance}`)),
          () => events.push('start'),
        ),
        () => events.push('end'),
      ),
    );
    handle.dispatchEvent(pointer('pointerdown', 100));
    expect(handle.hasAttribute('data-dragging')).toBe(true);
    handle.dispatchEvent(pointer('pointermove', 130));
    handle.dispatchEvent(pointer('pointermove', 80));
    handle.dispatchEvent(pointer('pointerup', 90));
    expect(events).toEqual(['start', 'resize 30', 'resize -20', 'resize -10', 'end']);
    expect(handle.hasAttribute('data-dragging')).toBe(false);
  });

  it('takes no secondary button, and a cancelled drag ends without another distance', () => {
    const events: string[] = [];
    const handle = draw(() =>
      m$onResizeEnd(
        ResizeHandle((distance) => events.push(`resize ${distance}`)),
        () => events.push('end'),
      ),
    );
    const right = pointer('pointerdown', 100);
    Object.assign(right, { button: 2 });
    handle.dispatchEvent(right);
    handle.dispatchEvent(pointer('pointermove', 150));
    expect(events).toEqual([]);
    handle.dispatchEvent(pointer('pointerdown', 100));
    handle.dispatchEvent(pointer('pointermove', 120));
    handle.dispatchEvent(pointer('pointercancel', 160));
    expect(events).toEqual(['resize 20', 'end']);
  });

  it('nudges 16 with Left and Right, and along a horizontal axis with Up and Down, measuring heights', () => {
    const nudges: number[] = [];
    const handle = draw(() =>
      m$onNudge(
        ResizeHandle(() => {}),
        (d: number) => nudges.push(d),
      ),
    );
    expect(handle.tabIndex).toBe(0);
    handle.dispatchEvent(key('ArrowLeft'));
    handle.dispatchEvent(key('ArrowRight'));
    handle.dispatchEvent(key('ArrowDown'));
    expect(nudges).toEqual([-16, 16]);
    dispose?.();
    host.remove();

    const rows: number[] = [];
    const across: number[] = [];
    const row = draw(() =>
      m$onNudge(
        m$axis(
          ResizeHandle((d) => rows.push(d)),
          'horizontal',
        ),
        (d: number) => across.push(d),
      ),
    );
    expect(row.getAttribute('aria-orientation')).toBe('horizontal');
    row.dispatchEvent(key('ArrowDown'));
    row.dispatchEvent(key('ArrowUp'));
    row.dispatchEvent(key('ArrowRight'));
    expect(across).toEqual([16, -16]);
    row.dispatchEvent(pointer('pointerdown', 0, 20));
    row.dispatchEvent(pointer('pointermove', 80, 65));
    expect(rows).toEqual([45]);
  });

  it('reverses a drag and a nudge in a right-to-left page, so a positive distance widens the pane before it', () => {
    document.documentElement.dir = 'rtl';
    const distances: number[] = [];
    const nudges: number[] = [];
    const handle = draw(() =>
      m$onNudge(
        ResizeHandle((d) => distances.push(d)),
        (d: number) => nudges.push(d),
      ),
    );
    handle.style.direction = 'rtl';
    handle.dispatchEvent(pointer('pointerdown', 100));
    handle.dispatchEvent(pointer('pointermove', 70));
    handle.dispatchEvent(key('ArrowLeft'));
    expect(distances).toEqual([30]);
    handle.dispatchEvent(pointer('pointerup', 70));
    handle.dispatchEvent(key('ArrowLeft'));
    expect(nudges).toEqual([16]);
  });

  it('draws the pill on a strip of the room and 2 of each pane, a thickness the app gives, and its name', () => {
    const handle = draw(() =>
      m$label(
        m$style(
          ResizeHandle(() => {}),
          'pill',
        ),
        'Resize applications',
      ),
    );
    expect(handle.dataset.style).toBe('pill');
    expect(handle.querySelector('.bl-resize-pill')).not.toBeNull();
    expect(handle.style.getPropertyValue('--bl-resize-thickness')).toBe('calc(100% + 4px)');
    expect(handle.getAttribute('aria-label')).toBe('Resize applications');
    dispose?.();
    host.remove();
    const thick = draw(() =>
      m$thickness(
        ResizeHandle(() => {}),
        '14',
      ),
    );
    expect(thick.style.getPropertyValue('--bl-resize-thickness')).toBe('14px');
  });
});
