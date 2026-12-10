/** @jest-environment jsdom */
// `if let post = state.shown { Details(post: post) }` on the DOM, as bloomc emits it: the branch's value a computation, the name read through
// `$unwrapped`. When `shown` becomes none the arm goes, and what still runs in it (here a cleanup, as a task's cancellation or an
// `.onDisappear` is) read the name as `undefined` (`$t0()!`), so a child typed as holding a post crashed on `post.id` (Mention's watch page
// rail, which a keyed list stood in for). The name now keeps the value the arm was drawn with.

import { $derive, $observed, $r, $switch, $unwrapped, Observable, Text, mount } from '../index';
import { onCleanup } from '../reactive';

const flush = () => Promise.resolve();

interface Post {
  readonly id: string;
  readonly title: string;
}

class Holder extends Observable {
  shown: Post | undefined = undefined;
}

const seen: string[] = [];

// What bloomc emits for `struct Details: View { let post: Post … }` with a cleanup that reads `post`.
const Details = (props: { readonly post: Post }) => {
  onCleanup(() => seen.push(`left ${props.post.id}`));
  return Text($r(() => props.post.title));
};

describe('if let', () => {
  test('a leaving arm reads the value it was drawn with, and a drawn arm follows the value', async () => {
    const state = new Holder();
    const root = document.createElement('div');
    document.body.appendChild(root);
    const dispose = mount(() => {
      const state$observed = $observed(() => state, ['shown']);
      const $t0 = $derive(() => state$observed().shown);
      const $t0$ = $unwrapped($t0);
      return $switch(
        () => ($t0() != null ? 0 : 1),
        [
          () =>
            Details({
              get post() {
                return $t0$();
              },
            }),
        ],
      );
    }, root);
    expect(root.textContent).toBe('');
    state.$set('shown', { id: 'p1', title: 'First' });
    await flush();
    expect(root.textContent).toBe('First');
    state.$set('shown', { id: 'p2', title: 'Second' });
    await flush();
    expect(root.textContent).toBe('Second');
    state.$set('shown', undefined);
    await flush();
    expect(root.textContent).toBe('');
    expect(seen).toEqual(['left p2']);
    dispose();
    root.remove();
  });

  test('outside any computation the name is the value, then the last one once it is none', () => {
    let value: string | undefined = 'a';
    const name = $unwrapped($r(() => value));
    expect(name()).toBe('a');
    value = undefined;
    expect(name()).toBe('a');
    value = 'b';
    expect(name()).toBe('b');
  });
});
