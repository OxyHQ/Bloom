import { createElement, type ReactElement, useEffect } from 'react';
import TestRenderer, { act, type ReactTestRenderer } from 'react-test-renderer';

import { LIGHT, PaintContext } from './support/bloom-theme';
import { EmptyView, HStack, Text, VStack } from '../primitives';
import { toElement } from '../render';
import { view } from '../view';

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

describe('EmptyView', () => {
  it('draws nothing', () => {
    expect(mount(toElement(EmptyView())).toJSON()).toBeNull();
    expect(mount(toElement(EmptyView().id('a'))).toJSON()).toBeNull();
  });

  it('takes no room and no spacing in a stack', () => {
    const drawn = (stack: typeof VStack) =>
      mount(
        toElement(stack(Text('a'), EmptyView(), Text('b'), EmptyView().id('c')).spacing('md')),
      ).toJSON();
    const without = (stack: typeof VStack) =>
      mount(toElement(stack(Text('a'), Text('b')).spacing('md'))).toJSON();
    expect(drawn(VStack)).toEqual(without(VStack));
    expect(drawn(HStack)).toEqual(without(HStack));
  });

  it('is the body of a view that only runs effects', () => {
    const ran: string[] = [];
    const Milestone = view(function Milestone({ name }: { name: string }) {
      useEffect(() => {
        ran.push(`up ${name}`);
        return () => {
          ran.push(`down ${name}`);
        };
      }, [name]);
      return EmptyView();
    });
    const renderer = mount(toElement(VStack(Text('a'), Milestone({ name: 'home' }))));
    expect(renderer.toJSON()).toEqual(mount(toElement(VStack(Text('a')))).toJSON());
    expect(ran).toEqual(['up home']);
    act(() => renderer.unmount());
    expect(ran).toEqual(['up home', 'down home']);
  });
});
