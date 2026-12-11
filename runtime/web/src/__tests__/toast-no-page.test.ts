// `toast(…)` with no page to draw on (`bloom test`, a server's render): the call is told and returns its key, never throwing into the
// code that told it (a `Mutation`'s success message ran in an app's tests and failed the call it reported).

import { $toast } from '../toast';

it('returns a key and draws nothing without a document', () => {
  expect(typeof document).toBe('undefined');
  expect(() => $toast('Saved')).not.toThrow();
  expect($toast.error("Couldn't save", { id: 'save' })).toBe('save');
  expect(typeof $toast.success('Done')).toBe('number');
});
