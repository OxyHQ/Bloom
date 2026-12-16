// Bloom's service worker (crates/bloomc/src/dom/service-worker.js, written as `sw.js` for an app with Web Push), run as a browser runs
// it, in a context of its own, over a fake registration, fake windows and a fake Cache Storage: how it replaces an earlier worker,
// what a push shows, where a click goes and what the page is told.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const KEY =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
const PLACEHOLDER = "const SETTINGS = { name: '', icon: null, key: '' }; // bloom:settings";
const template = readFileSync(
  new URL('../crates/bloomc/src/dom/service-worker.js', import.meta.url),
  'utf8',
);
assert.ok(template.includes(PLACEHOLDER), 'the worker keeps the settings line the build replaces');
const source = template.replace(
  PLACEHOLDER,
  `const SETTINGS = ${JSON.stringify({ icon: '/icons/icon-512.png', key: KEY, name: 'Gemies' })};`,
);
const SUBSCRIPTION = {
  endpoint: 'https://push.example/s/1',
  keys: { p256dh: 'BKey', auth: 'Auth' },
};

/** A window of the app: where it is, whether it is in front, and what the worker did to it. */
function page(url, { focused = false, visible = false, controlled = true } = {}) {
  const w = {
    url,
    focused,
    visibilityState: visible || focused ? 'visible' : 'hidden',
    controlled,
    messages: [],
    navigated: [],
    focusCalls: 0,
    focus: async () => {
      w.focusCalls += 1;
      return w;
    },
    // A message is a copy (`postMessage` clones it), in this realm.
    postMessage: (message) => w.messages.push(structuredClone(message)),
    navigate: async (to) => {
      w.navigated.push(to);
      return w;
    },
  };
  return w;
}

/** The worker, started in its own context with `caches` held and `windows` open. */
function worker({ caches = [], windows = [], scope = 'https://gemies.ai/' } = {}) {
  const listeners = {};
  const held = new Set(caches);
  const shown = [];
  const opened = [];
  const subscribed = [];
  const timers = [];
  const state = { skipped: false, claimed: false };
  const self = {
    addEventListener: (type, listener) => {
      listeners[type] = listener;
    },
    skipWaiting: async () => {
      state.skipped = true;
    },
    registration: {
      scope,
      showNotification: async (title, options) => {
        shown.push(structuredClone({ title, options }));
      },
      pushManager: {
        subscribe: async (options) => {
          subscribed.push(options);
          return { toJSON: () => SUBSCRIPTION };
        },
      },
    },
    clients: {
      matchAll: async (options = {}) =>
        windows.filter((w) => (options.includeUncontrolled ? true : w.controlled)),
      claim: async () => {
        state.claimed = true;
      },
      openWindow: async (url) => {
        opened.push(url);
        return page(url);
      },
    },
  };
  const context = vm.createContext({
    self,
    caches: { keys: async () => [...held], delete: async (name) => held.delete(name) },
    URL,
    atob,
    setTimeout: (run) => timers.push(run),
  });
  vm.runInContext(source, context);
  /** Fires `type` and returns what it waits for (`waitUntil`). */
  const fire = (type, event = {}) => {
    let waited = Promise.resolve();
    listeners[type]({
      ...event,
      waitUntil: (promise) => {
        waited = promise;
      },
    });
    return waited;
  };
  return { fire, held, shown, opened, subscribed, timers, state };
}

/** A push's payload as `PushEvent.data` carries it. */
function data(payload) {
  return {
    json: () => JSON.parse(payload),
    text: () => payload,
  };
}

/** A notification as a click hands it, which records that it was closed. */
function notification(payload) {
  const n = { data: payload, closed: false, close: () => (n.closed = true) };
  return n;
}

test('it replaces an earlier worker at once, deletes every cache, and reloads the windows that worker served', async () => {
  const served = page('https://gemies.ai/c/1');
  const fresh = page('https://gemies.ai/', { controlled: false });
  const sw = worker({ caches: ['oxy-sw-v1', 'workbox-precache-v2'], windows: [served, fresh] });
  await sw.fire('install');
  assert.equal(sw.state.skipped, true);
  await sw.fire('activate');
  assert.deepEqual([...sw.held], []);
  assert.equal(sw.state.claimed, true);
  assert.deepEqual(served.navigated, ['https://gemies.ai/c/1']);
  assert.deepEqual(fresh.navigated, []);
});

test('replacing a worker that kept no cache (its own last version) reloads nothing', async () => {
  const open = page('https://gemies.ai/c/1');
  const sw = worker({ windows: [open] });
  await sw.fire('activate');
  assert.equal(sw.state.claimed, true);
  assert.deepEqual(open.navigated, []);
});

test('it answers no request: a page is always the network’s', () => {
  assert.doesNotMatch(source, /addEventListener\(\s*['"]fetch['"]/);
  assert.doesNotMatch(source, /caches\.(open|match)|cache\.put/);
});

test('a push shows its title and body, with its data as strings', async () => {
  const sw = worker();
  const flat = {
    title: 'Done',
    body: 'Your gemie answered',
    conversationId: 'c1',
    path: '/c/c1',
    count: 2,
    gone: null,
  };
  await sw.fire('push', { data: data(JSON.stringify(flat)) });
  assert.deepEqual(sw.shown[0], {
    title: 'Done',
    options: {
      body: 'Your gemie answered',
      icon: '/icons/icon-512.png',
      data: {
        title: 'Done',
        body: 'Your gemie answered',
        conversationId: 'c1',
        path: '/c/c1',
        count: '2',
      },
    },
  });
  // FCM's shape: the notification and the data apart.
  const fcm = {
    notification: { title: 'Ana', body: 'Hola', tag: 'chat-1' },
    data: { path: '/c/9', nested: { a: 1 } },
  };
  await sw.fire('push', { data: data(JSON.stringify(fcm)) });
  assert.deepEqual(sw.shown[1], {
    title: 'Ana',
    options: {
      body: 'Hola',
      icon: '/icons/icon-512.png',
      tag: 'chat-1',
      data: { path: '/c/9', nested: '{"a":1}' },
    },
  });
  // No title is the app's name; a payload that is not JSON is the body.
  await sw.fire('push', { data: data('plain words') });
  assert.equal(sw.shown[2].title, 'Gemies');
  assert.equal(sw.shown[2].options.body, 'plain words');
  await sw.fire('push', {});
  assert.equal(sw.shown[3].title, 'Gemies');
});

test('a click brings the window in front to the notification’s path and hands the page its data', async () => {
  const hidden = page('https://gemies.ai/settings');
  const front = page('https://gemies.ai/', { focused: true });
  const elsewhere = page('https://other.example/', { focused: true });
  const sw = worker({ windows: [hidden, elsewhere, front] });
  const tapped = notification({ path: '/c/42?from=push#end', conversationId: '42' });
  await sw.fire('notificationclick', { notification: tapped });
  assert.equal(tapped.closed, true);
  assert.equal(front.focusCalls, 1);
  assert.deepEqual(front.messages, [
    {
      type: 'bloom:push-open',
      data: { path: '/c/42?from=push#end', conversationId: '42' },
      href: '/c/42?from=push#end',
    },
  ]);
  assert.deepEqual(hidden.messages, []);
  assert.deepEqual(elsewhere.messages, []);
  assert.deepEqual(sw.opened, []);
});

test('a path that is not one of the app’s opens the app where it is, never another site', async () => {
  for (const path of [
    '//evil.example/x',
    '/\\evil.example',
    'https://evil.example/',
    '/\tx',
    42,
    undefined,
  ]) {
    const open = page('https://gemies.ai/', { focused: true });
    const sw = worker({ windows: [open] });
    await sw.fire('notificationclick', { notification: notification({ path }) });
    assert.equal(open.messages[0].href, null, String(path));
  }
  // Under a base, a path is the app's: inside its scope, and `..` cannot leave it.
  const nested = worker({ scope: 'https://example.com/app/' });
  nested.fire('notificationclick', { notification: notification({ path: '/c/1' }) });
  nested.fire('notificationclick', { notification: notification({ path: '/../admin' }) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(nested.opened, ['https://example.com/app/c/1', 'https://example.com/app/']);
});

test('with no window open, a click opens one at the path and waits for its page to ask for the open', async () => {
  const sw = worker();
  let settled = false;
  const click = sw
    .fire('notificationclick', { notification: notification({ path: '/c/7', kind: 'reply' }) })
    .then(() => {
      settled = true;
    });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(sw.opened, ['https://gemies.ai/c/7']);
  assert.equal(settled, false);
  const started = page('https://gemies.ai/c/7');
  sw.fire('message', { data: { type: 'bloom:push-opens' }, source: started });
  await click;
  assert.deepEqual(started.messages, [
    { type: 'bloom:push-open', data: { path: '/c/7', kind: 'reply' }, href: null },
  ]);
  // Asked again (another page), there is nothing left.
  const later = page('https://gemies.ai/');
  sw.fire('message', { data: { type: 'bloom:push-opens' }, source: later });
  assert.deepEqual(later.messages, []);
});

test('an open no page asks for is dropped after its wait', async () => {
  const sw = worker();
  const click = sw.fire('notificationclick', { notification: notification({ path: '/c/7' }) });
  await new Promise((resolve) => setImmediate(resolve));
  for (const run of sw.timers) run();
  await click;
  const late = page('https://gemies.ai/');
  sw.fire('message', { data: { type: 'bloom:push-opens' }, source: late });
  assert.deepEqual(late.messages, []);
});

test('a replaced subscription is made again with the app’s key and handed to every window', async () => {
  const open = page('https://gemies.ai/');
  const sw = worker({ windows: [open] });
  await sw.fire('pushsubscriptionchange', {});
  assert.equal(sw.subscribed.length, 1);
  assert.equal(sw.subscribed[0].userVisibleOnly, true);
  const key = Array.from(sw.subscribed[0].applicationServerKey);
  assert.equal(key.length, 65);
  assert.equal(key[0], 4);
  assert.deepEqual(open.messages, [
    { type: 'bloom:push-subscription', subscription: SUBSCRIPTION },
  ]);
  // The browser's own new subscription is handed on as it is.
  const given = { toJSON: () => ({ ...SUBSCRIPTION, endpoint: 'https://push.example/s/2' }) };
  await sw.fire('pushsubscriptionchange', { newSubscription: given });
  assert.equal(sw.subscribed.length, 1);
  assert.equal(open.messages[1].subscription.endpoint, 'https://push.example/s/2');
});
