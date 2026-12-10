/** @jest-environment jsdom */
// A model reached through another model's member (oxy's `account.phase`, which reads `self.backend.session.isAuthResolved`): the view's
// `$observed` of `account` cannot see `session`, so bloomc emits that read as `session.$get(field)`, which subscribes the computation it runs
// in. Without it the account button stayed on its skeleton once the session had resolved.

import { $observed, $r, Observable, Text, mount } from '../index';

const flush = () => Promise.resolve();

class Session extends Observable {
  isAuthResolved = false;
  userId: string | undefined = undefined;
}

class Backend {
  readonly session = new Session();
}

class Account extends Observable {
  loaded: string | undefined = undefined;
  readonly backend = new Backend();
}

// What bloomc emits for `account.session` and `account.phase`.
const Account$session = (self: Account): Session => self.backend.session;
const Account$phase = (self: Account): string => {
  if (!Account$session(self).$get('isAuthResolved')) return 'resolving';
  const id = Account$session(self).$get('userId');
  return id === undefined ? 'signedOut' : `signedIn:${id}`;
};

describe('Observable.$get', () => {
  test('a field read through another model draws again when it changes, signed in or out', async () => {
    for (const userId of ['u1', undefined]) {
      const account = new Account();
      const root = document.createElement('div');
      document.body.appendChild(root);
      const dispose = mount(() => {
        // A member of another file reads every field of `account`; none of them changes here.
        const observed = $observed(() => account, ['backend', 'loaded']);
        return Text($r(() => Account$phase(observed())));
      }, root);
      expect(root.textContent).toBe('resolving');
      const session = account.backend.session;
      session.$set('userId', userId);
      session.$set('isAuthResolved', true);
      await flush();
      expect(root.textContent).toBe(userId ? `signedIn:${userId}` : 'signedOut');
      dispose();
      root.remove();
    }
  });

  test('outside a computation it is a plain read, and the view stops listening once gone', async () => {
    const session = new Session();
    expect(session.$get('isAuthResolved')).toBe(false);
    let runs = 0;
    const root = document.createElement('div');
    const dispose = mount(
      () =>
        Text(
          $r(() => {
            runs += 1;
            return String(session.$get('isAuthResolved'));
          }),
        ),
      root,
    );
    expect(runs).toBe(1);
    session.$set('userId', 'u');
    await flush();
    expect(runs).toBe(1);
    session.$set('isAuthResolved', true);
    await flush();
    expect(root.textContent).toBe('true');
    expect(runs).toBe(2);
    dispose();
    session.$set('isAuthResolved', false);
    await flush();
    expect(runs).toBe(2);
  });
});
