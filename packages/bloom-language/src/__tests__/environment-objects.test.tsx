import { createElement, type ReactElement } from 'react';
import TestRenderer, { act, type ReactTestRenderer } from 'react-test-renderer';

import { LIGHT, PaintContext } from './support/bloom-theme';
import { Embed, Text, VStack } from '../primitives';
import { toElement } from '../render';
import { view } from '../view';
import { defineEnvironment, EnvironmentKey, useEnvironment } from '../environment';
import type { Child } from '../node';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const consoleError = console.error;
beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('react-test-renderer is deprecated')) return;
    consoleError(...args);
  });
});

function wrap(element: ReactElement): ReactElement {
  return createElement(PaintContext.Provider, { value: LIGHT }, element);
}

function mount(element: ReactElement): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(wrap(element));
  });
  return renderer;
}

/** An app's actions, an object (Mention's `MentionSettingsActions`). */
interface Settings {
  readonly page: string;
  readonly open: (page: string) => void;
}

const SettingsKey = new EnvironmentKey<Settings | undefined>('settings', undefined);
const Flag = defineEnvironment('flag', 'off');

const Reader = view(function Reader() {
  return Text(useEnvironment(SettingsKey)?.page ?? 'none');
});

function ReactReader(): ReactElement {
  return createElement('Read', { page: useEnvironment(SettingsKey)?.page ?? 'none' });
}

function settings(page: string): Settings {
  return { page, open: () => {} };
}

function texts(renderer: ReactTestRenderer): string[] {
  return renderer.root
    .findAll(
      (node) => typeof node.type === 'string' && node.children.every((c) => typeof c === 'string'),
    )
    .flatMap((node) => node.children as string[]);
}

describe('an environment value that is an object', () => {
  it('is told apart by identity: each provider’s object is read', () => {
    const tree = (value: Settings): ReactElement =>
      toElement(VStack(Reader()).environment(SettingsKey, value));
    const renderer = mount(tree(settings('language')));
    expect(texts(renderer)).toContain('language');
    act(() => renderer.update(wrap(tree(settings('privacy')))));
    expect(texts(renderer)).toContain('privacy');
    expect(texts(renderer)).not.toContain('language');
  });

  it('is read by two siblings with two objects', () => {
    const renderer = mount(
      toElement(
        VStack(
          VStack(Reader()).environment(SettingsKey, settings('a')),
          VStack(Reader()).environment(SettingsKey, settings('b')),
        ),
      ),
    );
    expect(texts(renderer)).toEqual(expect.arrayContaining(['a', 'b']));
  });

  it('reaches plain React inside an Embed', () => {
    const renderer = mount(
      toElement(Embed(createElement(ReactReader)).environment(SettingsKey, settings('feed'))),
    );
    expect(renderer.root.findByType('Read' as never).props.page).toBe('feed');
  });

  it('reaches a language root inside an Embed', () => {
    const inner: Child = Reader();
    const renderer = mount(
      toElement(Embed(toElement(inner)).environment(SettingsKey, settings('inline'))),
    );
    expect(texts(renderer)).toContain('inline');
  });

  it('keeps a plain value keyed by its text', () => {
    const FlagReader = view(function FlagReader() {
      return Text(useEnvironment(Flag));
    });
    const renderer = mount(toElement(VStack(FlagReader()).environment(Flag, 'on')));
    expect(texts(renderer)).toContain('on');
  });
});
