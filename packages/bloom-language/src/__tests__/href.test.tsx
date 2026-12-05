/**
 * `push(href:)` and `replace(href:)` (the router's `push`, `replace`): a path moves through the
 * router the outermost `layout()` registers (Bloom's panel-aware `useRouter()`), a web URL opens
 * outside the app, and a move before any layout is mounted says so.
 */
import { createElement } from 'react';
import { Linking } from 'react-native';
import { act } from 'react-test-renderer';

import { mount, quietRenderer } from './support/mount';
import { router } from './support/bloom-router';
import { Embed, Text } from '../primitives';
import { layout, push, replace } from '../router';

// The test's React Native stand-in has no `Linking`: the one the router opens a web URL with.
jest.mock('react-native', () => ({
  ...jest.requireActual('react-native'),
  Linking: { openURL: jest.fn(() => Promise.resolve(true)) },
}));
jest.mock('../router/stack', () => jest.requireActual('../router/stack.web.tsx'));
jest.mock('../router/tabs', () => jest.requireActual('../router/tabs.tsx'));
jest.mock('../router/bar', () => jest.requireActual('../router/bar.tsx'));
jest.mock('../router/screen-top-toolbar', () =>
  jest.requireActual('../router/screen-top-toolbar.tsx'),
);
jest.mock('../platform/top-toolbar-host', () =>
  jest.requireActual('../platform/top-toolbar-host.tsx'),
);

quietRenderer();

const moves = router as typeof router & { replace: jest.Mock };

beforeEach(() => {
  moves.push.mockClear();
  moves.replace = jest.fn();
});

describe('push(href:) and replace(href:)', () => {
  it('moves through the outermost layout’s router', () => {
    const Inner = layout(() => Text('inner'));
    const Outer = layout(() => Embed(createElement(Inner)));
    const r = mount(createElement(Outer));
    push('/post/42');
    replace('/login');
    expect(moves.push).toHaveBeenCalledWith('/post/42');
    expect(moves.replace).toHaveBeenCalledWith('/login');
    act(() => r.unmount());
    // Its layout gone, a move has no router to go through.
    expect(() => push('/post/42')).toThrow('before a layout() is mounted');
  });

  it('opens a web URL outside the app', () => {
    const open = Linking.openURL as jest.Mock;
    push('https://mention.org/about');
    replace('http://example.com');
    expect(open.mock.calls).toEqual([['https://mention.org/about'], ['http://example.com']]);
    expect(moves.push).not.toHaveBeenCalled();
  });
});
