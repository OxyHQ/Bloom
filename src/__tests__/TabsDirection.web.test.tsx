/** @jest-environment jsdom */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ScrollEdgeMask } from '../layout/ScrollEdgeMask';
import * as Motion from '../motion/motion-value';
import { Tabs, TabsTrigger } from '../tabs';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { resolvedStyle } from './support/rendered-style';

jest.mock('react-native', () => {
  const native = jest.requireActual('react-native');
  return { ...native, Platform: { ...native.Platform, OS: 'web' } };
});

afterEach(() => {
  document.documentElement.dir = '';
  jest.restoreAllMocks();
});

// Six equal tabs. A direction change moves their measured x but leaves their
// size untouched, so there is no new ResizeObserver notification on the web.
function mount(value: string, fadeMode: 'mask' | 'overlay' = 'overlay') {
  document.documentElement.dir = 'rtl';
  const scrollTo = jest.fn();
  const change = jest.fn();
  const scene = (selected: string) => (
    <BloomThemeProvider mode="light" colorPreset="blue">
      <Tabs value={selected} onValueChange={change} testID="tabs" fadeMode={fadeMode}>
        {['0', '1', '2', '3', '4', '5'].map((id) => (
          <TabsTrigger key={id} label={id} value={id} testID={id} />
        ))}
      </Tabs>
    </BloomThemeProvider>
  );
  const tree = render(scene(value), {
    createNodeMock: (element) => {
      const props = element.props as {
        horizontal?: boolean;
        children?: React.ReactNode;
        testID?: string;
      };
      if (props.horizontal) return { scrollTo };
      // This strip is offset from the viewport. CSS is still painting the
      // underline at [10, 110] even though its motion values hold [510, 590].
      if (props.testID === 'tabs-indicator')
        return { getBoundingClientRect: () => ({ left: 380, width: 110 }) };
      if (props.testID === 'tabs-indicator-start')
        return { getBoundingClientRect: () => ({ left: 390 }) };
      const child = props.children;
      if (!React.isValidElement<{ testID?: string }>(child) || !child.props.testID) return null;
      const index = Number(child.props.testID);
      if (!Number.isInteger(index)) return null;
      return {
        measure: (report: (x: number, y: number, width: number) => void) => {
          const column = document.documentElement.dir === 'rtl' ? 5 - index : index;
          report(column * 100, 0, 100);
        },
      };
    },
  });
  const strip = tree.getByTestId('tabs');
  const layout = () => fireEvent(strip, 'layout', { nativeEvent: { layout: { width: 320 } } });
  const content = () => fireEvent(strip, 'contentSizeChange', 600, 40);
  const scroll = (x: number, width = 600) =>
    fireEvent.scroll(strip, {
      nativeEvent: {
        contentOffset: { x, y: 0 },
        layoutMeasurement: { width: 320, height: 40 },
        contentSize: { width, height: 40 },
      },
    });
  return {
    ...tree,
    scrollTo,
    change,
    layout,
    content,
    scroll,
    select: (next: string) => tree.rerender(scene(next)),
  };
}

it('retargets the web underline from the painted strip coordinates, not the last CSS target', async () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
  const animate = jest.spyOn(Motion, 'animateMotionValue');
  const bar = mount('5');
  await act(async () => {
    bar.layout();
  });
  bar.select('0');
  animate.mockClear();
  now.mockReturnValue(1016);
  bar.select('3');
  const travel = animate.mock.calls.flatMap(([, target, timing]) =>
    typeof timing === 'object' && 'curve' in timing
      ? [{ target, duration: timing.duration, early: timing.curve.points[5] }]
      : [],
  );
  // The new centre is 250, the painted one is 60. The right edge still leads.
  expect(travel.map((edge) => edge.target)).toEqual([210, 290]);
  expect(travel[0]?.duration).toBeCloseTo(269);
  expect(travel[0]?.early).toBe(0);
  expect(travel[1]?.early).toBeGreaterThan(0);
});

it('reveals a deep-linked last tab when its RTL content width arrives after layout', async () => {
  const bar = mount('5');
  await act(async () => {
    bar.layout();
  });
  expect(bar.scrollTo).not.toHaveBeenCalled();
  bar.content();
  expect(bar.scrollTo).toHaveBeenLastCalledWith({ x: -280, animated: false });
  expect(bar.getByTestId('tabs-fade-end').props.style.left).toBe(0);
  expect(bar.queryByTestId('tabs-fade-start')).toBeNull();
  bar.scroll(-90);
  expect(bar.getByTestId('tabs-fade-start').props.style.right).toBe(0);
  expect(bar.getByTestId('tabs-fade-end').props.style.left).toBe(0);
  // A spring can extend scrollWidth a few pixels past the measured content.
  bar.scroll(-280, 604);
  expect(bar.queryByTestId('tabs-fade-end')).toBeNull();
  expect(bar.getByTestId('tabs-fade-start').props.style.right).toBe(0);
});

it('fades the hidden side of a masked strip at either RTL scroll limit', () => {
  const bar = mount('0', 'mask');
  bar.content();
  bar.layout();
  const mask = () => bar.UNSAFE_getByType(ScrollEdgeMask).props;
  expect(mask()).toMatchObject({ start: true, end: false });
  bar.scroll(-280);
  expect(mask()).toMatchObject({ start: false, end: true });
});

it('remeasures the same selection after each direction change without activating it again', async () => {
  const bar = mount('3');
  bar.content();
  await act(async () => {
    bar.layout();
  });
  expect(bar.scrollTo).toHaveBeenLastCalledWith({ x: -190, animated: false });
  for (const dir of ['ltr', 'rtl']) {
    bar.scrollTo.mockClear();
    await act(async () => {
      document.documentElement.dir = dir;
    });
    expect(bar.scrollTo.mock.calls).toEqual([[{ x: dir === 'ltr' ? 190 : -190, animated: false }]]);
    // The scroll event paints the edge cues and lets the motion test host
    // read the values the strip just wrote.
    bar.scroll(dir === 'ltr' ? 190 : -190);
    expect(resolvedStyle(bar.getByTestId('tabs-indicator').props.style)).toMatchObject({
      width: dir === 'ltr' ? 390 : 290,
    });
    expect(resolvedStyle(bar.getByTestId('tabs-indicator-start').props.style)).toMatchObject({
      transform: [{ translateX: dir === 'ltr' ? 310 : 210 }],
    });
    await act(async () => {
      bar.scroll(0);
    });
  }
  expect(bar.change).not.toHaveBeenCalled();
});
