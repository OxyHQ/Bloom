import React from 'react';
import { Text, View } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import type { SharedValue } from 'react-native-reanimated';
import {
  FloatingSection,
  HeaderDockProvider,
  StickySection,
  useTopEdgeInset,
  useHeaderDockInset,
} from '../layout';
import { useHeaderDockContext } from '../layout/header-dock';
import { PageHeader } from '../page-header';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { SurfaceLevelProvider } from '../styles/surface-levels';
import { ScreenHostContext } from '../screen/context';
import { Screen } from '../screen';
import { resolvedStyle } from './support/rendered-style';

function Probe() {
  const dock = useHeaderDockContext()!;
  return (
    <View>
      <Text testID="height">{useTopEdgeInset()}</Text>
      <Text testID="list-inset">{useHeaderDockInset()}</Text>
      <Text testID="progress">{dock.progress.value}</Text>
    </View>
  );
}
const position = { value: 0 } as SharedValue<number>;
function frame(placement: 'inline' | 'overlap' = 'overlap', section = true) {
  return (
    <BloomThemeProvider fonts={false}>
      <SurfaceLevelProvider level={1} fill="#456789">
        <HeaderDockProvider scrollY={position}>
          <PageHeader
            testID="header"
            title={<Text>Profile</Text>}
            placement={placement}
            scrim="always"
            titleReveal="onDock"
          />
          {section && (
            <StickySection testID="tabs" offset={300}>
              <Text>Posts</Text>
            </StickySection>
          )}
          <FloatingSection testID="updates">
            <Text>New</Text>
          </FloatingSection>
          <Probe />
        </HeaderDockProvider>
      </SurfaceLevelProvider>
    </BloomThemeProvider>
  );
}
afterEach(() => {
  position.value = 0;
});
it('keeps overlay actions below the measured strip without adding that strip to the list inset', () => {
  const tree = render(frame());
  const top = () => resolvedStyle(tree.getByTestId('updates').props.style).top;
  const resize = (id: string, height: number) =>
    fireEvent(tree.getByTestId(id), 'layout', {
      nativeEvent: { layout: { height, width: 390, x: 0, y: 0 } },
    });
  resize('header', 88);
  expect(top()).toBe(96);
  resize('tabs', 38);
  expect(top()).toBe(134);
  expect(tree.getByTestId('list-inset').props.children).toBe(88);
  resize('tabs', 0);
  expect(top()).toBe(96);
  resize('tabs', 50);
  expect(top()).toBe(146);
  tree.rerender(frame('overlap', false));
  expect(top()).toBe(96);
});

it('keeps one claim while a native sticky clone and its cell share the edge', () => {
  const panel = (clone: boolean) => (
    <BloomThemeProvider fonts={false}>
      <HeaderDockProvider>
        <StickySection testID="cell" offset={24}>
          <Text>Tab</Text>
        </StickySection>
        {clone && (
          <StickySection testID="clone" offset={24}>
            <Text>Tab</Text>
          </StickySection>
        )}
        <FloatingSection inset={51} gap={4} testID="over">
          <Text>New</Text>
        </FloatingSection>
      </HeaderDockProvider>
    </BloomThemeProvider>
  );
  const tree = render(panel(true));
  const top = () => resolvedStyle(tree.getByTestId('over').props.style).top;
  for (const id of ['cell', 'clone'])
    fireEvent(tree.getByTestId(id), 'layout', {
      nativeEvent: { layout: { width: 370, height: 48, x: 0, y: 0 } },
    });
  expect(top()).toBe(103);
  tree.rerender(panel(false));
  expect(top()).toBe(103);
});

it('withdraws measured header height from flow and publishes it for native list offsets', () => {
  const tree = render(frame());
  fireEvent(tree.getByTestId('header'), 'layout', {
    nativeEvent: { layout: { height: 88, width: 390, x: 0, y: 0 } },
  });
  expect(resolvedStyle(tree.getByTestId('header').props.style).marginBottom).toBe(-88);
  expect(tree.getByTestId('height').props.children).toBe(88);
  expect(tree.getByTestId('list-inset').props.children).toBe(88);
  expect(resolvedStyle(tree.getByTestId('tabs').props.style).transform).toBeUndefined();
  expect(resolvedStyle(tree.getByTestId('tabs').props.style).position).toBeUndefined();
});
it('shares the exact surface paint and becomes opaque when the native overlay section docks', () => {
  const tree = render(frame());
  expect(
    tree.getByTestId('header-title-block', { includeHiddenElements: true }).props['aria-hidden'],
  ).toBe(true);
  position.value = 300;
  tree.rerender(frame());
  tree.rerender(frame());
  expect(tree.getByTestId('progress').props.children).toBe(1);
  const paint = resolvedStyle(tree.getByTestId('header-docked-fill').props.style);
  expect(paint).toMatchObject({ backgroundColor: '#456789', opacity: 1 });
  expect(tree.getByTestId('header-title-block').props['aria-hidden']).toBe(false);
  expect(resolvedStyle(tree.getByTestId('tabs').props.style).backgroundColor).toBe(
    paint.backgroundColor,
  );
  expect(resolvedStyle(tree.getByTestId('header-scrim').props.style).opacity).toBe(0);
  position.value = 0;
  tree.rerender(frame());
  tree.rerender(frame());
  expect(resolvedStyle(tree.getByTestId('header-docked-fill').props.style).opacity).toBe(0);
});
it('publishes inline header geometry but leaves its normal flow space intact', () => {
  const tree = render(frame('inline'));
  fireEvent(tree.getByTestId('header'), 'layout', {
    nativeEvent: { layout: { height: 72, width: 390, x: 0, y: 0 } },
  });
  expect(tree.getByTestId('height').props.children).toBe(72);
  expect(tree.getByTestId('list-inset').props.children).toBe(0);
  expect(resolvedStyle(tree.getByTestId('header').props.style).marginBottom).toBeUndefined();
  position.value = 230;
  tree.rerender(frame('inline'));
  expect(tree.getByTestId('progress').props.children).toBe(0);
});
it('releases and restores a mounted docking strip when its height crosses zero', () => {
  const tree = render(frame());
  position.value = 500;
  for (const height of [38, 1, 0, 0, 38]) {
    fireEvent(tree.getByTestId('tabs'), 'layout', {
      nativeEvent: { layout: { width: 390, height, x: 0, y: 300 } },
    });
    tree.rerender(frame());
    tree.rerender(frame());
    expect(tree.getByTestId('progress').props.children).toBe(height > 0 ? 1 : 0);
  }
});

it('clears the dock target when the section unmounts', () => {
  const tree = render(frame());
  position.value = 500;
  tree.rerender(frame());
  tree.rerender(frame());
  expect(tree.getByTestId('progress').props.children).toBe(1);
  tree.rerender(frame('overlap', false));
  tree.rerender(frame('overlap', false));
  expect(tree.getByTestId('progress').props.children).toBe(0);
});

it('updates native list clearance when placement changes without a height change', () => {
  const tree = render(frame('inline'));
  expect(tree.getByTestId('list-inset').props.children).toBe(0);
  tree.rerender(frame('overlap'));
  expect(tree.getByTestId('list-inset').props.children).toBeGreaterThan(0);
  tree.rerender(frame('inline'));
  expect(tree.getByTestId('list-inset').props.children).toBe(0);
});

it('restores the mounted original when a native list removes its sticky clone', () => {
  const clones = (clone: boolean) => (
    <BloomThemeProvider fonts={false}>
      <HeaderDockProvider scrollY={position}>
        <StickySection offset={300}>
          <Text>Original</Text>
        </StickySection>
        {clone && (
          <StickySection offset={300}>
            <Text>Sticky clone</Text>
          </StickySection>
        )}
        <Probe />
      </HeaderDockProvider>
    </BloomThemeProvider>
  );
  position.value = 400;
  const tree = render(clones(true));
  tree.rerender(clones(true));
  expect(tree.getByTestId('progress').props.children).toBe(1);
  tree.rerender(clones(false));
  tree.rerender(clones(false));
  expect(tree.getByTestId('progress').props.children).toBe(1);
  position.value = 0;
  tree.rerender(clones(false));
  expect(tree.getByTestId('progress').props.children).toBe(0);
});

it('uses the stable panel metrics above a route Screen instead of an inherited screen offset', () => {
  const hostScroll = { value: 320 } as SharedValue<number>;
  const metrics = {
    scrollY: hostScroll,
    contentHeight: { value: 1200 } as SharedValue<number>,
    viewportHeight: { value: 700 } as SharedValue<number>,
  };
  let observed: SharedValue<number> | undefined;
  function Read() {
    observed = useHeaderDockContext()?.scrollY;
    return null;
  }
  const ui = () => (
    <BloomThemeProvider fonts={false}>
      <Screen scroll="content">
        <ScreenHostContext.Provider value={{ active: true, kind: 'element', metrics }}>
          <HeaderDockProvider>
            <Screen
              scroll="content"
              header={<PageHeader testID="host-header" title="Profile" titleReveal="onDock" />}
            >
              <StickySection offset={300}>
                <Text>Tabs</Text>
              </StickySection>
              <Read />
            </Screen>
          </HeaderDockProvider>
        </ScreenHostContext.Provider>
      </Screen>
    </BloomThemeProvider>
  );
  const tree = render(ui());
  tree.rerender(ui());
  tree.rerender(ui());
  expect(observed).toBe(hostScroll);
  expect(resolvedStyle(tree.getByTestId('host-header-docked-fill').props.style).opacity).toBe(1);
});
it('publishes the height of a header its Screen lays over the content, for native list offsets', () => {
  const tree = render(
    <BloomThemeProvider fonts={false}>
      <HeaderDockProvider scrollY={position}>
        <Screen
          scroll="none"
          headerPlacement="overlay"
          header={<PageHeader testID="header" title={<Text>Profile</Text>} />}
        >
          <Probe />
        </Screen>
      </HeaderDockProvider>
    </BloomThemeProvider>,
  );
  fireEvent(tree.getByTestId('header'), 'layout', {
    nativeEvent: { layout: { height: 96, width: 390, x: 0, y: 0 } },
  });
  expect(tree.getByTestId('list-inset').props.children).toBe(96);
});
