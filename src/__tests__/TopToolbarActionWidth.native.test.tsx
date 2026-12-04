import { act, renderHook } from '@testing-library/react-native';
import type { ComponentRef, PropsWithChildren } from 'react';
import { View } from 'react-native';
import { useTopToolbarActionWidth } from '../top-toolbar/action-space';
import { createToolbarActionsHost, ToolbarActionsHostContext } from '../top-toolbar/context';

it('coalesces Yoga row changes during expansion while panel resizes update immediately', async () => {
  jest.useFakeTimers();
  const previousFrame = global.requestAnimationFrame;
  const previousCancel = global.cancelAnimationFrame;
  global.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16) as unknown as number;
  global.cancelAnimationFrame = (id) => clearTimeout(id);
  let width = 80,
    rowStart = 220,
    titleWidth = 62;
  const host = createToolbarActionsHost();
  const box = (geometry: () => [number, number]) => {
    const measure = jest.fn((cb: (x: number, y: number, w: number, h: number) => void) => {
      const [x, w] = geometry();
      cb(x, 0, w, 36);
    });
    return { measure, node: { measureInWindow: measure } as unknown as ComponentRef<typeof View> };
  };
  const target = box(() => [rowStart, width]);
  host.geometry.actions.current = box(() => [rowStart, 360 - rowStart]).node;
  host.geometry.title.current = box(() => [18, titleWidth]).node;
  host.geometry.gap = 8;
  const ref = { current: target.node };
  const hook = renderHook(() => useTopToolbarActionWidth(ref), {
    wrapper: ({ children }: PropsWithChildren) => (
      <ToolbarActionsHostContext.Provider value={host}>
        {children}
      </ToolbarActionsHostContext.Provider>
    ),
  });
  async function tick(ms: number) {
    await act(async () => {
      jest.advanceTimersByTime(ms);
    });
  }
  try {
    await tick(24);
    expect(hook.result.current).toBe(212);
    for (let frame = 0; frame < 12; frame++) {
      width += 4;
      rowStart -= 4;
      host.invalidateLayout(true);
      await tick(16);
    }
    expect(target.measure).toHaveBeenCalledTimes(1);
    await tick(120);
    expect(target.measure).toHaveBeenCalledTimes(2);
    expect(hook.result.current).toBe(212);
    rowStart -= 64;
    titleWidth = 18;
    host.invalidateLayout();
    await tick(24);
    expect(hook.result.current).toBe(148);
  } finally {
    hook.unmount();
    global.requestAnimationFrame = previousFrame;
    global.cancelAnimationFrame = previousCancel;
    jest.useRealTimers();
  }
});
