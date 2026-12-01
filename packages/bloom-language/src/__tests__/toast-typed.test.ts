// `toast(m, type: "error")` (the language's builtin) is Bloom's `toast.error(m)`: the call a TSX
// toast made, so an app's tests that mock Bloom's toast as an object of members keep working.
const error = jest.fn(() => 'e');
const plain = jest.fn(() => 'p');
jest.mock('@oxy.so/bloom/toast', () => ({
  toast: Object.assign((...args: unknown[]) => plain(...(args as [])), {
    error: (...args: unknown[]) => error(...(args as [])),
  }),
}));

import { toast } from '../toast';

test('a typed toast is the member of its type', () => {
  expect(toast('Failed', { type: 'error', duration: 3 })).toBe('e');
  expect(error).toHaveBeenCalledWith('Failed', { duration: 3 });
  expect(plain).not.toHaveBeenCalled();
});

test('an untyped or default toast is the plain call', () => {
  toast('Hi');
  toast('Hi', { type: 'default' });
  expect(plain).toHaveBeenCalledTimes(2);
  expect(plain).toHaveBeenLastCalledWith('Hi', { type: 'default' });
});
