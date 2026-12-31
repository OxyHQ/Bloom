/** @jest-environment jsdom */
// `.onLayout` on the DOM: the frame the runtime measured, handed over as React Native's `LayoutChangeEvent`, once per change.
import { $nodes } from '../core';
import { $r } from '../reactive';
import { m$onLayout, m$onToolbarRoom, mount, Text } from '../index';

test('hands the view’s frame over after each layout that changes it, in the next frame, never inside the observer', () => {
  let report: ((width: number, height: number) => void) | undefined;
  const frames: FrameRequestCallback[] = [];
  const raf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = ((f: FrameRequestCallback) => frames.push(f)) as never;
  const frame = () => {
    for (const f of frames.splice(0)) f(0);
  };
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      report = (width, height) =>
        callback(
          [{ borderBoxSize: [{ inlineSize: width, blockSize: height }] } as never],
          this as never,
        );
    }
    observe() {}
    disconnect() {}
  };
  const seen: number[] = [];
  const host = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    (() =>
      m$onLayout(Text('Where should I start?'), (e) =>
        seen.push(e.nativeEvent.layout.width),
      )) as never,
    host,
  );
  report?.(171.5, 20);
  // Nothing is told inside the observer's callback, where a write would be a ResizeObserver loop.
  expect(seen).toEqual([]);
  frame();
  report?.(171.5, 20);
  frame();
  // Two layouts before a frame: the last is told.
  report?.(120, 20);
  report?.(96, 20);
  frame();
  expect(seen).toEqual([171.5, 96]);
  dispose();
  host.remove();
  globalThis.requestAnimationFrame = raf;
});

test('the event is the frame too: `.onLayout { size in size.width }`', () => {
  let report: ((width: number, height: number) => void) | undefined;
  const frames: FrameRequestCallback[] = [];
  const raf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = ((f: FrameRequestCallback) => frames.push(f)) as never;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      report = (width, height) =>
        callback(
          [{ borderBoxSize: [{ inlineSize: width, blockSize: height }] } as never],
          this as never,
        );
    }
    observe() {}
    disconnect() {}
  };
  const seen: number[][] = [];
  const host = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    (() =>
      m$onLayout(Text('Canvas'), (e) =>
        seen.push([e.width, e.height, e.nativeEvent.layout.width]),
      )) as never,
    host,
  );
  report?.(360, 640);
  for (const f of frames.splice(0)) f(0);
  expect(seen).toEqual([[360, 640, 360]]);
  dispose();
  host.remove();
  globalThis.requestAnimationFrame = raf;
});

test('a layout observer measures the actual column for a content slot, and keeps its children', () => {
  const prior = globalThis.ResizeObserver;
  const observed = new Set<Element>();
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe(element: Element) {
      expect(element).toBeInstanceOf(Element);
      observed.add(element);
    }
    disconnect() {
      observed.clear();
    }
  };
  const host = document.body.appendChild(document.createElement('div'));
  try {
    const stop = mount(
      () => m$onLayout($nodes($r(() => [Text('Waterfront'), Text('Ferry Building')])), () => {}),
      host,
    );
    expect(Array.from(observed)).toEqual([host.firstElementChild]);
    expect(host.textContent).toBe('WaterfrontFerry Building');
    stop();
    expect(observed.size).toBe(0);
  } finally {
    host.remove();
    globalThis.ResizeObserver = prior;
  }
});

test('a toolbar action’s room is its width and the room between the actions and what leads, less the gap', async () => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  const row = document.body.appendChild(document.createElement('div'));
  row.className = 'bl-top-toolbar-row';
  row.style.columnGap = '8px';
  const leading = row.appendChild(document.createElement('div'));
  leading.className = 'bl-top-toolbar-leading';
  const trailing = row.appendChild(document.createElement('div'));
  trailing.className = 'bl-top-toolbar-trailing';
  const box = (n: HTMLElement, left: number, width: number) => {
    Object.defineProperty(n, 'offsetWidth', { value: width, configurable: true });
    n.getBoundingClientRect = () => ({ left, right: left + width, width }) as DOMRect;
  };
  box(row, 0, 412);
  box(leading, 16, 96);
  box(trailing, 230, 166);
  const seen: (number | undefined)[] = [];
  const dispose = mount(
    (() => {
      const action = m$onToolbarRoom(Text('Ask Alia'), (w) => seen.push(w));
      box(action as HTMLElement, 230, 78);
      return action;
    }) as never,
    trailing,
  );
  await Promise.resolve();
  await Promise.resolve();
  // 78 of its own, 230 - 112 between the actions and the leading views, less the 8 of the gap.
  expect(seen).toEqual([188]);
  dispose();
  row.remove();
});

test.each(['ltr', 'rtl'])(
  'an overflowing first row reports only the space inside the toolbar (%s)',
  async (dir) => {
    const row = document.body.appendChild(document.createElement('div'));
    row.className = 'bl-top-toolbar-row';
    row.style.cssText = `direction: ${dir}; column-gap: 8px; padding: 0 16px`;
    const box = (n: HTMLElement, start: number, width: number) => {
      const left = 120 + (dir === 'rtl' ? 412 - start - width : start);
      Object.defineProperty(n, 'offsetWidth', { value: width, configurable: true });
      n.getBoundingClientRect = () => ({ left, right: left + width, width }) as DOMRect;
    };
    const leading = row.appendChild(document.createElement('div'));
    leading.className = 'bl-top-toolbar-leading';
    const trailing = row.appendChild(document.createElement('div'));
    trailing.className = 'bl-top-toolbar-trailing';
    box(row, 0, 412);
    box(leading, 16, 44);
    const title = row.insertBefore(document.createElement('div'), trailing);
    title.className = 'bl-top-toolbar-title';
    title.style.padding = '0 4px';
    // Even an empty title keeps its insets and a gap on each side.
    box(title, 68, 8);
    box(trailing, 84, 552);
    const seen: (number | undefined)[] = [];
    const dispose = mount(
      (() => {
        const action = m$onToolbarRoom(Text('Reply'), (w) => seen.push(w));
        box(action as HTMLElement, 84, 552);
        return action;
      }) as never,
      trailing,
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(seen).toEqual([312]);
    dispose();
    row.remove();
  },
);

test('a toolbar action’s room ends at the title’s visual: a mark in the middle is never covered', async () => {
  const row = document.body.appendChild(document.createElement('div'));
  row.className = 'bl-top-toolbar-row';
  row.style.columnGap = '8px';
  const leading = row.appendChild(document.createElement('div'));
  leading.className = 'bl-top-toolbar-leading';
  const title = row.appendChild(document.createElement('div'));
  title.className = 'bl-top-toolbar-title';
  const visual = title.appendChild(document.createElement('div'));
  visual.className = 'bl-top-toolbar-visual';
  const trailing = row.appendChild(document.createElement('div'));
  trailing.className = 'bl-top-toolbar-trailing';
  const box = (n: HTMLElement, left: number, width: number) => {
    Object.defineProperty(n, 'offsetWidth', { value: width, configurable: true });
    n.getBoundingClientRect = () => ({ left, right: left + width, width }) as DOMRect;
  };
  box(row, 0, 412);
  box(leading, 16, 96);
  box(visual, 192, 28);
  box(trailing, 240, 156);
  const seen: (number | undefined)[] = [];
  const dispose = mount(
    (() => {
      const action = m$onToolbarRoom(Text('Ask Alia'), (w) => seen.push(w));
      box(action as HTMLElement, 240, 104);
      return action;
    }) as never,
    trailing,
  );
  await Promise.resolve();
  await Promise.resolve();
  // 104 of its own, 240 - 220 between the actions and the mark, less the 8 of the gap.
  expect(seen).toEqual([116]);
  dispose();
  row.remove();
});

test('a flexible toolbar caption reads its grid slot, never its animated button', async () => {
  let measure = () => {};
  const watched: Element[] = [];
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    constructor(callback: () => void) {
      measure = callback;
    }
    observe(target: Element) {
      watched.push(target);
    }
    disconnect() {}
  };
  const toolbar = document.body.appendChild(document.createElement('header'));
  toolbar.dataset.titleAlign = 'center';
  const row = toolbar.appendChild(document.createElement('div'));
  row.className = 'bl-top-toolbar-row';
  const trailing = row.appendChild(document.createElement('div'));
  trailing.className = 'bl-top-toolbar-trailing';
  const slot = trailing.appendChild(document.createElement('div'));
  slot.className = 'bl-v';
  const button = slot.appendChild(document.createElement('button'));
  button.className = 'bl-button';
  let width = 282;
  slot.getBoundingClientRect = () => ({ width }) as DOMRect;
  const seen: (number | undefined)[] = [];
  const dispose = mount(
    (() => m$onToolbarRoom(Text('Phrase'), (w) => seen.push(w))) as never,
    button,
  );
  await Promise.resolve();
  await Promise.resolve();
  expect(watched).toEqual([slot]);
  expect(slot.hasAttribute('data-toolbar-flexible')).toBe(true);
  button.style.width = '214px';
  width = 122;
  measure();
  button.style.width = '95px';
  measure();
  // A fixed neighbour comes and goes without resizing the panel.
  width = 70;
  measure();
  width = 122;
  measure();
  expect(seen).toEqual([282, 122, 70, 122]);
  dispose();
  expect(slot.hasAttribute('data-toolbar-flexible')).toBe(false);
  toolbar.remove();
});

test('a toolbar action’s room is never measured against itself: its observer watches what leads and the other actions, not the action nor their group', async () => {
  const watched: Element[] = [];
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe(target: Element) {
      watched.push(target);
    }
    disconnect() {}
  };
  const row = document.body.appendChild(document.createElement('div'));
  row.className = 'bl-top-toolbar-row';
  const leading = row.appendChild(document.createElement('div'));
  leading.className = 'bl-top-toolbar-leading';
  const trailing = row.appendChild(document.createElement('div'));
  trailing.className = 'bl-top-toolbar-trailing';
  const other = trailing.appendChild(document.createElement('button'));
  let action: Element | undefined;
  const dispose = mount(
    (() => {
      action = m$onToolbarRoom(Text('Ask Alia'), () => {});
      return action;
    }) as never,
    trailing,
  );
  await Promise.resolve();
  await Promise.resolve();
  // The app grows the action to the room it is told: watching it, or the group it widens, would answer that growth in the frame it was written.
  expect(watched).toEqual(expect.arrayContaining([row, leading, other]));
  expect(watched).not.toContain(action);
  expect(watched).not.toContain(trailing);
  dispose();
  row.remove();
});
