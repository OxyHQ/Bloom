import { createElement } from 'react';
import TestRenderer, { act } from 'react-test-renderer';

import { type LiveValue, useLiveState } from '../live-state';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const consoleError = console.error;
beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('react-test-renderer is deprecated')) return;
    consoleError(...args);
  });
});

type Held = [number, (next: number | ((previous: number) => number)) => void, LiveValue<number>];

function mount(): { held: () => Held; renders: () => number } {
  let held!: Held;
  let renders = 0;
  function Probe() {
    held = useLiveState(() => 1);
    renders++;
    return null;
  }
  act(() => {
    TestRenderer.create(createElement(Probe));
  });
  return { held: () => held, renders: () => renders };
}

describe('useLiveState', () => {
  it('is the state, its setter and its live value', () => {
    const { held } = mount();
    const [value, , live] = held();
    expect(value).toBe(1);
    expect(live.current).toBe(1);
  });

  it('reads a write at once, before the render that shows it', () => {
    const { held } = mount();
    const [, set, live] = held();
    act(() => {
      set(5);
      expect(live.current).toBe(5);
      expect(held()[0]).toBe(1);
    });
    expect(held()[0]).toBe(5);
  });

  it('reads a write made after an await, where the render’s copy is stale', async () => {
    const { held } = mount();
    const [stale, set, live] = held();
    const seen: number[] = [];
    await act(async () => {
      set(2);
      await Promise.resolve();
      seen.push(stale, live.current);
    });
    expect(seen).toEqual([1, 2]);
  });

  it('applies updaters to the live value, in order', () => {
    const { held } = mount();
    const [, set, live] = held();
    act(() => {
      set((n) => n + 1);
      set((n) => n * 10);
    });
    expect(live.current).toBe(20);
    expect(held()[0]).toBe(20);
  });

  it('keeps one setter and one live value across renders', () => {
    const { held, renders } = mount();
    const [, set, live] = held();
    act(() => set(3));
    expect(renders()).toBe(2);
    expect(held()[1]).toBe(set);
    expect(held()[2]).toBe(live);
  });
});
