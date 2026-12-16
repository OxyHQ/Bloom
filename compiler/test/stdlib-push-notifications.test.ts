/**
 * `Notifications` on the web (`stdlib/Bloom/push-notifications.ts`): the Web Push subscription the token is, over a mocked `PushManager`.
 * No token without the build's key, the Push API or the person's permission (it never asks); a page with none subscribes with the
 * app's key; one made with another key (a rotated server key) is replaced; the token is the subscription's JSON, which `webPushParts`
 * reads back. The worker's registration is the DOM runtime's (`service-worker.ts`), mocked here.
 */
const registration: { current: unknown } = { current: undefined };
const subscriptionObservers: ((subscription: unknown) => void)[] = [];
let key = '';
jest.mock('@oxy.so/bloom-language/dom', () => ({
  serviceWorkerRegistration: async () => registration.current,
  webPushKey: () => key,
  observeWebPushOpens: () => () => {},
  observeWebPushSubscriptions: (onChange: (subscription: unknown) => void) => {
    subscriptionObservers.push(onChange);
    return () => {};
  },
}));

import {
  observePushToken,
  pushTokenNow,
  pushTokenService,
  webPushParts,
} from '../../stdlib/Bloom/push-notifications';

const KEY =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
const g = globalThis as Record<string, unknown>;

function bytes(base64url: string): number[] {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  return [...Buffer.from(base64, 'base64')];
}

/** A subscription as the browser gives it: made with `serverKey`, which records being dropped. */
function subscription(endpoint: string, serverKey: number[]) {
  const made = {
    unsubscribed: false,
    options: { applicationServerKey: new Uint8Array(serverKey).buffer },
    toJSON: () => ({
      endpoint,
      expirationTime: null,
      keys: { p256dh: `P-${endpoint}`, auth: `A-${endpoint}` },
    }),
    unsubscribe: async () => {
      made.unsubscribed = true;
      return true;
    },
  };
  return made;
}

let held: ReturnType<typeof subscription> | null;
let subscribed: { userVisibleOnly: boolean; applicationServerKey: Uint8Array }[];

beforeEach(() => {
  key = KEY;
  held = null;
  subscribed = [];
  g.PushManager = function PushManager() {};
  g.Notification = { permission: 'granted' };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { serviceWorker: {} },
  });
  registration.current = {
    pushManager: {
      getSubscription: async () => held,
      subscribe: async (options: {
        userVisibleOnly: boolean;
        applicationServerKey: Uint8Array;
      }) => {
        subscribed.push(options);
        held = subscription('https://push.example/new', [...options.applicationServerKey]);
        return held;
      },
    },
  };
});

afterEach(() => {
  delete g.PushManager;
  delete g.Notification;
});

test('a page with no subscription subscribes with the app’s key; the token is the subscription’s JSON', async () => {
  expect(pushTokenService()).toBe('webpush');
  const token = await pushTokenNow();
  expect(subscribed).toHaveLength(1);
  expect(subscribed[0]?.userVisibleOnly).toBe(true);
  expect([...(subscribed[0]?.applicationServerKey ?? [])]).toEqual(bytes(KEY));
  expect(JSON.parse(token)).toEqual({
    endpoint: 'https://push.example/new',
    keys: { p256dh: 'P-https://push.example/new', auth: 'A-https://push.example/new' },
  });
  expect(webPushParts(token)).toEqual({
    endpoint: 'https://push.example/new',
    p256dh: 'P-https://push.example/new',
    auth: 'A-https://push.example/new',
  });
});

test('a subscription made with the app’s key is kept; one made with another key is replaced', async () => {
  held = subscription('https://push.example/kept', bytes(KEY));
  expect(JSON.parse(await pushTokenNow()).endpoint).toBe('https://push.example/kept');
  expect(subscribed).toHaveLength(0);
  const rotated = subscription(
    'https://push.example/old',
    bytes(KEY).map((b, at) => (at === 1 ? b ^ 1 : b)),
  );
  held = rotated;
  expect(JSON.parse(await pushTokenNow()).endpoint).toBe('https://push.example/new');
  expect(rotated.unsubscribed).toBe(true);
  expect(subscribed).toHaveLength(1);
});

test('no token without permission, the key, the Push API or a worker; and it never asks', async () => {
  g.Notification = { permission: 'default', requestPermission: jest.fn() };
  expect(await pushTokenNow()).toBe('');
  expect(
    (g.Notification as { requestPermission: jest.Mock }).requestPermission,
  ).not.toHaveBeenCalled();
  g.Notification = { permission: 'granted' };
  registration.current = undefined;
  expect(await pushTokenNow()).toBe('');
  key = '';
  expect(pushTokenService()).toBe('');
  expect(await pushTokenNow()).toBe('');
  key = KEY;
  delete g.PushManager;
  expect(pushTokenService()).toBe('');
  expect(subscribed).toHaveLength(0);
});

test('a browser that refuses to subscribe gives no token', async () => {
  (
    registration.current as { pushManager: { subscribe: () => Promise<never> } }
  ).pushManager.subscribe = async () => {
    throw new Error('AbortError');
  };
  expect(await pushTokenNow()).toBe('');
});

test('a replaced subscription is a new token', () => {
  const seen: string[] = [];
  observePushToken((token) => seen.push(token));
  for (const observer of subscriptionObservers) {
    observer({ endpoint: 'https://push.example/2', keys: { p256dh: 'P2', auth: 'A2' } });
    observer({ endpoint: 'https://push.example/3' });
  }
  expect(seen.map((token) => webPushParts(token))).toEqual([
    { endpoint: 'https://push.example/2', p256dh: 'P2', auth: 'A2' },
  ]);
});

test('webPushParts reads only a Web Push token', () => {
  expect(webPushParts('fcm-token')).toEqual({});
  expect(webPushParts('{"endpoint":"e"}')).toEqual({});
  expect(webPushParts('{"endpoint":"e","keys":{"p256dh":"p","auth":"a"}}')).toEqual({
    endpoint: 'e',
    p256dh: 'p',
    auth: 'a',
  });
});
