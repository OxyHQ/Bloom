import { createElement, type ReactElement } from 'react';
import TestRenderer, { act, type ReactTestRenderer } from 'react-test-renderer';

import { LIGHT, PaintContext } from './support/bloom-theme';
import { HStack, Text, VStack } from '../primitives';
import { toElement } from '../render';

// `.link(href)` on a stack, on the web: an anchor (react-native-web draws a host with `href` as
// `<a>`), the address in a new tab when it leaves the app. Its own `.onPress()` takes a plain click
// (the anchor's navigation prevented, as Expo Router's `<Link asChild>`); a modified click is the
// browser's.

jest.mock('react-native', () => ({
  ...jest.requireActual('react-native'),
  Platform: { OS: 'web', select: <T,>(spec: { web?: T; default?: T }) => spec.web ?? spec.default },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const consoleError = console.error;
beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('react-test-renderer is deprecated')) return;
    consoleError(...args);
  });
});

function mount(element: ReactElement): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(createElement(PaintContext.Provider, { value: LIGHT }, element));
  });
  return renderer;
}

const pressHost = (r: ReactTestRenderer) =>
  r.root.findAll((n) => (n.type as unknown) === 'Pressable')[0];

describe('a stack that is a link (web)', () => {
  it('is an anchor: an address of the app in place, one outside in a new tab', () => {
    const inApp = pressHost(mount(toElement(VStack(Text('Followers')).link('/@nate/followers'))));
    expect(inApp?.props).toMatchObject({ href: '/@nate/followers', accessibilityRole: 'link' });
    expect(inApp?.props.hrefAttrs).toBeUndefined();
    const outside = pressHost(mount(toElement(VStack(Text('Site')).link('https://oxy.so'))));
    expect(outside?.props.hrefAttrs).toEqual({ target: '_blank', rel: 'noopener noreferrer' });
  });

  it('runs its own press on a plain click, the anchor’s navigation prevented', () => {
    const onPress = jest.fn();
    const host = pressHost(
      mount(toElement(HStack(Text('Following')).link('/@nate/following').onPress(onPress))),
    );
    const preventDefault = jest.fn();
    act(() => host?.props.onPress({ preventDefault, nativeEvent: { button: 0 } }));
    expect(preventDefault).toHaveBeenCalled();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('runs its own press on Enter, the anchor’s navigation prevented', () => {
    const onPress = jest.fn();
    const host = pressHost(
      mount(toElement(HStack(Text('Following')).link('/@nate/following').onPress(onPress))),
    );
    const preventDefault = jest.fn();
    act(() => host?.props.onPress({ preventDefault, nativeEvent: { key: 'Enter' } }));
    expect(preventDefault).toHaveBeenCalled();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('keeps a role of its own', () => {
    const host = pressHost(mount(toElement(VStack(Text('a')).link('/a').role('button'))));
    expect(host?.props.accessibilityRole).toBe('button');
    expect(host?.props.href).toBe('/a');
  });

  it('leaves a modified click to the browser (a new tab, a window)', () => {
    const onPress = jest.fn();
    const host = pressHost(
      mount(toElement(HStack(Text('Following')).link('/@nate/following').onPress(onPress))),
    );
    const preventDefault = jest.fn();
    for (const nativeEvent of [
      { metaKey: true },
      { ctrlKey: true },
      { shiftKey: true },
      { button: 1 },
    ])
      act(() => host?.props.onPress({ preventDefault, nativeEvent }));
    expect(preventDefault).not.toHaveBeenCalled();
    expect(onPress).not.toHaveBeenCalled();
  });

  it('without a press of its own, the anchor opens it', () => {
    const host = pressHost(mount(toElement(VStack(Text('a')).link('/a'))));
    const preventDefault = jest.fn();
    const stopPropagation = jest.fn();
    act(() => host?.props.onPress({ preventDefault, stopPropagation }));
    expect(preventDefault).not.toHaveBeenCalled();
  });
});
