import { createElement, type ReactElement } from 'react';
import TestRenderer, { act, type ReactTestRenderer } from 'react-test-renderer';

import { LIGHT, PaintContext } from './support/bloom-theme';
import { opened } from './support/bloom-hooks';
import { HStack, Text, VStack } from '../primitives';
import { toElement } from '../render';

// `.link(href)` on a stack, natively: the stack's press host, announced as a link, drawn as it is.
// Alone, a tap opens the address outside the app; its own `.onPress()` replaces the opening.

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

describe('a stack that is a link (native)', () => {
  it('opens its address outside the app on a tap, announced as a link, with no ink', () => {
    const r = mount(
      toElement(VStack(Text('Followers'), Text('12')).link('https://mention.org/@nate/followers')),
    );
    const host = pressHost(r);
    expect(host?.props.accessibilityRole).toBe('link');
    expect(host?.props.href).toBeUndefined();
    const stopPropagation = jest.fn();
    act(() => host?.props.onPress({ stopPropagation }));
    expect(opened).toContain('https://mention.org/@nate/followers');
    // Drawn as it is: its texts keep their own ink.
    const texts = r.root.findAll((n) => (n.type as unknown) === 'Text');
    for (const text of texts) expect(text.props.style?.textDecorationLine).toBeUndefined();
  });

  it('runs its own press in place of the opening', () => {
    const onPress = jest.fn();
    const before = opened.length;
    const r = mount(toElement(HStack(Text('Following')).link('/@nate/following').onPress(onPress)));
    act(() => pressHost(r)?.props.onPress({}));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(opened).toHaveLength(before);
  });

  it('is no link with none: a stack that takes no presses', () => {
    const r = mount(toElement(VStack(Text('Joined')).link(undefined)));
    expect(pressHost(r)).toBeUndefined();
  });

  it('a role of its own wins over the link', () => {
    const r = mount(toElement(VStack(Text('a')).link('/a').role('button')));
    expect(pressHost(r)?.props.accessibilityRole).toBe('button');
  });

  it('a disabled link takes no press', () => {
    const r = mount(toElement(VStack(Text('a')).link('/a').disabled(true)));
    const host = pressHost(r);
    expect(host?.props.disabled).toBe(true);
    expect(host?.props.onPress).toBeUndefined();
  });
});
