/** @jest-environment jsdom */

// A route the stack lists in `sheets:` on the web: a screen of the stack in place of the one under it (kept, out of sight), at its own
// address, with Back, as Expo Router's web stack draws a `presentation: 'modal'` screen (its web `NativeStackView` shows the screen in front
// only; a transparent modal alone keeps the one under it in sight). Android and iOS present it as their sheet. Accounts' device details
// (`/devices/[deviceId]`, a modal in the original's devices stack) is one.

import { installRoutes, mount, Text, VStack } from '../index';
import { navigationBack, navigationPush, navigationRoot } from '../navigator';
import { traversed } from './traversal';

const inSight = (node: Element | null | undefined): string => {
  if (!node) return '';
  const copy = node.cloneNode(true) as Element;
  for (const covered of copy.querySelectorAll('[hidden]')) covered.remove();
  return copy.textContent ?? '';
};

const table = {
  root: 'devices',
  paths: { devices: '/', deviceDetail: '/devices/:deviceId' },
  routes: { devices: [], deviceDetail: [{ label: 'deviceId', type: 'String' }] },
  tabs: [],
};

type Route = { kind: string; deviceId?: string };

let built: Record<string, number>;
const screen = (route: Route) => {
  built[route.kind] = (built[route.kind] ?? 0) + 1;
  return VStack(Text(route.kind === 'devices' ? 'the devices' : `device ${route.deviceId}`));
};
const shown = () => inSight(document.querySelector('.bl-navigation-stack'));

beforeEach(() => {
  installRoutes(table as never, {});
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
  built = {};
});

it('draws a sheet route as the screen in front at its address, the one under it kept out of sight, and Back returns to it', async () => {
  const sheets: Route[] = [{ kind: 'deviceDetail', deviceId: '' }];
  const dispose = mount(() => navigationRoot([], sheets, undefined, screen), document.body);
  try {
    await traversed(0);
    expect(shown()).toContain('the devices');
    navigationPush({ kind: 'deviceDetail', deviceId: 'pixel' });
    await traversed(0);
    expect(location.pathname).toBe('/devices/pixel');
    expect(shown()).toContain('device pixel');
    expect(shown()).not.toContain('the devices');
    // The list is kept, not drawn away: Back shows it as it was left.
    expect(document.body.textContent).toContain('the devices');
    navigationBack();
    await traversed(30);
    expect(location.pathname).toBe('/');
    expect(shown()).toContain('the devices');
    expect(built.devices).toBe(1);
  } finally {
    dispose();
  }
});
