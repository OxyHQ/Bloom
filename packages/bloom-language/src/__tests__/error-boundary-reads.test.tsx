/**
 * An `ErrorBoundary` reads nothing where its tree starts: a boundary around content that reads
 * nothing (an `Embed` of a React row) costs the row no context read, and what it draws when it
 * catches reads the environment and the theme where it is drawn then (Mention's feed rows, each
 * in a `PostErrorBoundary`, paid two reads a row).
 */
import { createElement, type ReactElement, type ReactNode } from 'react';
import { act } from 'react-test-renderer';

import { ErrorBoundary } from '../controls/containers';
import { Button, Embed, Text, VStack } from '../primitives';
import { EnvContext, navigatorEnv } from '../env';
import { navigate as navigateTo } from '../router/nodes';
import { toElement } from '../render';
import { hosts, mount, only, quietRenderer } from './support/mount';
import { LIGHT } from './support/bloom-theme';

quietRenderer();

type Fiber = {
  child: Fiber | null;
  sibling: Fiber | null;
  dependencies?: { firstContext: { next: unknown } | null } | null;
};

/** The context reads of every fiber a mounted element makes. */
function contextReads(element: ReactElement): number {
  const r = mount(element);
  let reads = 0;
  const walk = (fiber: Fiber | null): void => {
    for (let f = fiber; f; f = f.sibling) {
      for (let d = f.dependencies?.firstContext ?? null; d; d = d.next as typeof d) reads += 1;
      walk(f.child);
    }
  };
  walk((r.root as unknown as { _fiber: Fiber })._fiber);
  return reads;
}

const row = () => createElement('Row', null, 'post');

describe('ErrorBoundary reads', () => {
  it('a boundary around an embedded row costs it no context read', () => {
    const bare = contextReads(toElement(Embed(row())));
    const bounded = contextReads(
      toElement(
        ErrorBoundary(Embed(row()))
          .resetKey('p1')
          .onError(() => {})
          .fallback(({ error }) => Text(error.message)),
      ),
    );
    expect(bounded).toBe(bare);
  });

  it('what it draws when it catches reads the theme and the navigator where it is drawn', () => {
    const navigate = jest.fn();
    const r = mount(
      toElement(
        ErrorBoundary(Embed(row())).fallback(({ error }) =>
          VStack(
            Text(error.message).foreground('muted'),
            Button(Text('Home')).onPress(navigateTo('/')),
          ),
        ),
      ),
    );
    const fallback = only(r, 'ErrorBoundary').props.fallback as (context: {
      error: Error;
      errorInfo: null;
      reset: () => void;
    }) => ReactNode;
    const caught = mount(
      createElement(
        EnvContext.Provider,
        { value: navigatorEnv(navigate) },
        fallback({ error: new Error('boom'), errorInfo: null, reset: () => {} }) as ReactElement,
      ),
    );
    const message = hosts(caught, 'Text').find((t) => t.props.children === 'boom');
    expect(message?.props.style.color).toBe(LIGHT.textSecondary);
    const press = caught.root.findAll((i) => typeof i.props.onPress === 'function')[0];
    act(() => press?.props.onPress());
    expect(navigate).toHaveBeenCalledWith('/', undefined);
  });

  it('a boundary in a tree that reads both draws what it caught in that tree', () => {
    const r = mount(
      toElement(
        VStack(
          ErrorBoundary(Embed(row())).fallback(({ error }) =>
            Text(error.message).foreground('muted'),
          ),
        ).foreground('muted'),
      ),
    );
    const fallback = only(r, 'ErrorBoundary').props.fallback as (context: {
      error: Error;
      errorInfo: null;
      reset: () => void;
    }) => ReactNode;
    const caught = mount(
      fallback({ error: new Error('boom'), errorInfo: null, reset: () => {} }) as ReactElement,
    );
    expect(hosts(caught, 'Text').find((t) => t.props.children === 'boom')).toBeDefined();
  });
});
