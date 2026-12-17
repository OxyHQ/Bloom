// The page's side of Bloom's service worker (`service-worker.ts`): the entry registers the build's worker at the app's base, asks it
// for the open of the click that opened the page, and hands each tapped notification to `Notifications.onOpen` (moving the window to
// the notification's route) and each replaced subscription to `onPushTokenChange`. The worker and the browser are fakes here.

const routes = { known: new Set(['/c/42']) };
const navigationAddress = jest.fn();
jest.mock('../navigator', () => ({
  navigationAddress: (href: string) => navigationAddress(href),
  routeKindOfHref: (href: string) => (routes.known.has(href) ? 'chat' : undefined),
}));

type Listener = (event: { data: unknown }) => void;

interface FakeContainer {
  listeners: Listener[];
  started: number;
  registered: { url: string; options: RegistrationOptions }[];
  posted: unknown[];
  send(message: unknown): void;
}

const page = globalThis as Record<string, unknown>;

/** The browser's service workers, the build's settings, and a fresh copy of the module. */
function start(settings: unknown = { worker: '/sw.js', scope: '/', key: 'K' }, secure = true) {
  const container: FakeContainer = {
    listeners: [],
    started: 0,
    registered: [],
    posted: [],
    send(message) {
      for (const listener of this.listeners) listener({ data: message });
    },
  };
  const active = { postMessage: (message: unknown) => container.posted.push(message) };
  const registration = { active };
  page.isSecureContext = secure;
  page.navigator = {
    serviceWorker: {
      addEventListener: (_: string, listener: Listener) => container.listeners.push(listener),
      startMessages: () => {
        container.started += 1;
      },
      register: async (url: string, options: RegistrationOptions) => {
        container.registered.push({ url, options });
        return registration;
      },
      ready: Promise.resolve(registration),
    },
  };
  page.__bloomApp = settings ? { webPush: settings } : {};
  let module!: typeof import('../service-worker');
  jest.isolateModules(() => {
    module = require('../service-worker');
  });
  return { container, module, registration };
}

afterEach(() => {
  delete page.navigator;
  delete page.isSecureContext;
  delete page.__bloomApp;
  navigationAddress.mockClear();
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('the entry registers the build’s worker at the base, past the HTTP cache, and asks it for a click’s open', async () => {
  const { container, module, registration } = start({
    worker: '/app/sw.js',
    scope: '/app/',
    key: 'K',
  });
  module.startServiceWorker();
  module.startServiceWorker();
  expect(container.registered).toEqual([
    { url: '/app/sw.js', options: { scope: '/app/', updateViaCache: 'none' } },
  ]);
  expect(container.started).toBe(1);
  expect(await module.serviceWorkerRegistration()).toBe(registration);
  expect(container.posted).toEqual([{ type: 'bloom:push-opens' }]);
  expect(module.webPushKey()).toBe('K');
});

test('nothing is registered without the build’s key or outside a secure page', async () => {
  for (const [settings, secure] of [
    [null, true],
    [{ worker: '/sw.js', scope: '/', key: 'K' }, false],
  ] as const) {
    const { container, module } = start(settings, secure);
    module.startServiceWorker();
    expect(container.registered).toEqual([]);
    expect(await module.serviceWorkerRegistration()).toBeUndefined();
  }
  expect(start(null).module.webPushKey()).toBe('');
});

test('a tapped notification moves the window to its route and reaches every observer', async () => {
  const { container, module } = start();
  module.startServiceWorker();
  const seen: unknown[] = [];
  const stop = module.observeWebPushOpens((data) => seen.push(data));
  container.send({ type: 'bloom:push-open', data: { path: '/c/42' }, href: '/c/42' });
  expect(navigationAddress).toHaveBeenCalledWith('/c/42');
  expect(seen).toEqual([{ path: '/c/42' }]);
  // An address the app has no route for is left alone: the observer still gets the data.
  container.send({ type: 'bloom:push-open', data: { path: '/nowhere' }, href: '/nowhere' });
  expect(navigationAddress).toHaveBeenCalledTimes(1);
  expect(seen).toHaveLength(2);
  // A window already at the address stays as it is.
  page.location = { pathname: '/c/42', search: '', hash: '' };
  container.send({ type: 'bloom:push-open', data: { path: '/c/42' }, href: '/c/42' });
  expect(navigationAddress).toHaveBeenCalledTimes(1);
  expect(seen).toHaveLength(3);
  delete page.location;
  stop();
  container.send({ type: 'bloom:push-open', data: { n: '3' }, href: null });
  expect(seen).toHaveLength(3);
});

test('an open that arrives before anything observes waits for the first observer', async () => {
  const { container, module } = start();
  module.startServiceWorker();
  container.send({ type: 'bloom:push-open', data: { path: '/c/7' }, href: null });
  const first: unknown[] = [];
  module.observeWebPushOpens((data) => first.push(data));
  await tick();
  expect(first).toEqual([{ path: '/c/7' }]);
  const second: unknown[] = [];
  module.observeWebPushOpens((data) => second.push(data));
  await tick();
  expect(second).toEqual([]);
});

test('a replaced subscription reaches its observers', () => {
  const { container, module } = start();
  module.startServiceWorker();
  const seen: unknown[] = [];
  module.observeWebPushSubscriptions((subscription) => seen.push(subscription));
  const subscription = { endpoint: 'https://push.example/2', keys: { p256dh: 'P', auth: 'A' } };
  container.send({ type: 'bloom:push-subscription', subscription });
  container.send({ type: 'something-else' });
  expect(seen).toEqual([subscription]);
});

test('a notification the page showed itself is opened as the worker’s are, before and after an observer', async () => {
  const { module } = start(null);
  module.notificationOpened({ path: '/c/42' }, '/c/42');
  expect(navigationAddress).toHaveBeenCalledWith('/c/42');
  const seen: unknown[] = [];
  module.observeWebPushOpens((data) => seen.push(data));
  await tick();
  expect(seen).toEqual([{ path: '/c/42' }]);
  module.notificationOpened({ n: '1' }, null);
  expect(seen).toEqual([{ path: '/c/42' }, { n: '1' }]);
  expect(navigationAddress).toHaveBeenCalledTimes(1);
});
