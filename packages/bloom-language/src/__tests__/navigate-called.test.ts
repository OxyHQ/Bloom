// `navigate(…)()` on React (§9): called in a handler, it goes through expo-router's own `router`,
// as `router.push` does in a TSX handler; an app's `setNavigator` comes first.
const push = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => push(...args) } }));

import { setNavigator } from '../dom/navigation';
import { Navigation } from '../node';
import { navigate } from '../router/nodes';

afterEach(() => {
  push.mockClear();
  setNavigator(undefined);
});

test('a called navigate pushes through expo-router', () => {
  const to = navigate('/t/[name]', { name: 'bloom' });
  expect(to).toBeInstanceOf(Navigation);
  expect(push).not.toHaveBeenCalled();
  to();
  expect(push).toHaveBeenCalledWith({ pathname: '/t/[name]', params: { name: 'bloom' } });
  navigate('/')();
  expect(push).toHaveBeenLastCalledWith('/');
});

test("an app's own router comes first", () => {
  const app = jest.fn();
  setNavigator(app);
  navigate('/x', { id: 1 })();
  expect(app).toHaveBeenCalledWith('/x', { id: 1 });
  expect(push).not.toHaveBeenCalled();
});
