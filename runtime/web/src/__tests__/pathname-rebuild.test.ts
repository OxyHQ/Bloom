/** @jest-environment jsdom */
// A region that reads the pathname and builds the page's stack (an app's shell drawn from the address) is built once for each change of the
// address, never for ever: disposing the stack it built before does not say `/` for a moment, which would build it again (Mention's
// `/watch`, its whole shell built again and again until the page froze).

import { $r, installRoutes, m$title, mount, Text, VStack } from '../index';
import { $pathname, navigationPush, navigationRoot } from '../navigator';

const table = {
  root: 'home',
  routes: {
    home: [],
    c: [{ label: 'id', type: 'String' }],
  },
  tabs: [],
};

const screen = (route: { kind: string; [label: string]: unknown }) =>
  m$title(VStack(Text(`${route.kind}:${String(route.id ?? '')}`)), route.kind);
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  installRoutes(table, {});
  document.body.innerHTML = '';
});

describe('the pathname', () => {
  it('builds a stack drawn from it once for each address, away from the root too', async () => {
    history.replaceState(null, '', '/c/7');
    const pathname = $pathname();
    let builds = 0;
    const dispose = mount(
      () =>
        VStack(
          $r(() => {
            builds += 1;
            // The shell reads the address (an immersive route, a full-screen one) while it builds the stack.
            const immersive = pathname() === '/videos';
            return VStack(
              Text(immersive ? 'immersive' : 'framed'),
              navigationRoot([], [], undefined, screen),
            );
          }),
        ),
      document.body,
    );
    try {
      await settle(20);
      expect(pathname()).toBe('/c/7');
      expect(document.body.textContent).toContain('c:7');
      // Built when mounted, and once more when the stack said the address it opened on.
      expect(builds).toBeLessThanOrEqual(2);
      const settled = builds;
      await settle(50);
      expect(builds).toBe(settled);
      // A push is one more address, and the shell is built for it, then rests.
      navigationPush({ kind: 'c', id: '8' });
      await settle(50);
      expect(pathname()).toBe('/c/8');
      expect(builds).toBeLessThanOrEqual(settled + 2);
    } finally {
      dispose();
    }
  });
});
