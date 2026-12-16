// The service worker of a Bloom web app with Web Push (`bloom.json`'s `config.vapidPublicKey`; `Notifications` in docs/bloom-stdlib.mdx). `bloom build web` and
// `bloom dev web` write it as `sw.js` at the app's base with the app's settings in the line marked `bloom:settings`; the runtime
// registers it (`runtime/web/src/service-worker.ts`). A classic script: every browser with Web Push runs one.
//
// - **Push**: each push is shown as a notification: the payload's `notification.title`/`body` and its `data` (FCM's shape), or a
//   flat `{ title, body, …data }` (every other key is data). Data values that are not strings arrive as their JSON.
// - **Click**: opens the app at the notification's `data.path` (a path of the app, `/c/42`; anything else opens the app's base).
//   A window of the app already open is brought to the front and moved there in place; else a new window opens at that address.
//   Either way the page's `Notifications.onOpen` gets the notification's data.
// - **Subscription change**: the browser replaced the subscription: subscribed again with the app's key and handed to every
//   open page (`Notifications.onPushTokenChange`).
// - **Replacing another worker**: a previous worker of this scope (an earlier app's offline cache) is replaced at once
//   (`skipWaiting`; activation hands its pages to this one) and every cache of the origin is deleted. This worker keeps none and
//   answers no request (no `fetch` handler: everything goes to the network), so it never serves an app shell; a page that a previous
//   worker served while it held caches is reloaded from the network.
const SETTINGS = { name: '', icon: null, key: '' }; // bloom:settings

/** How long a window opened by a click has to ask for its open (`bloom:push-opens`) before it is dropped. */
const CLAIM_WAIT_MS = 30_000;

/** A path of the app as a browser resolves it: `/`, not a second slash, then only URL characters (no backslash, space or control). */
const APP_PATH = /^\/(?!\/)[\w\-.~!$&'()*+,;=:@%/?#]*$/;

/** Opens a click started before a page asked for them, each with what settles its wait. */
const pending = [];

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.map((name) => caches.delete(name)));
      // The windows activation handed over: a previous worker's. With caches, it may have served them from one: reloaded.
      const served = names.length > 0 ? await self.clients.matchAll({ type: 'window' }) : [];
      await self.clients.claim();
      await Promise.all(served.map((client) => client.navigate(client.url).catch(() => null)));
    })(),
  );
});

self.addEventListener('push', (event) => {
  const { title, options } = shown(event.data);
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data ?? {};
  event.waitUntil(openApp(addressOf(data.path), data));
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      const next =
        event.newSubscription ??
        (SETTINGS.key
          ? await self.registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: keyBytes(SETTINGS.key),
            })
          : null);
      if (!next) return;
      const subscription = next.toJSON();
      for (const client of await windows())
        client.postMessage({ type: 'bloom:push-subscription', subscription });
    })(),
  );
});

// A page that starts asks for the opens of the click that opened it.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'bloom:push-opens' || !event.source) return;
  for (const open of pending.splice(0)) {
    event.source.postMessage({ type: 'bloom:push-open', data: open.data, href: null });
    open.settle();
  }
});

/** The notification a push shows: its title (the app's name when it has none), body, icon and data. */
function shown(message) {
  let payload;
  try {
    payload = message ? message.json() : {};
  } catch {
    payload = { body: message.text() };
  }
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload))
    payload = { body: String(payload) };
  const fcm = payload.notification !== null && typeof payload.notification === 'object';
  const said = fcm ? payload.notification : payload;
  const options = { body: text(said.body), data: strings(fcm ? payload.data : payload) };
  if (SETTINGS.icon) options.icon = SETTINGS.icon;
  if (text(said.tag)) options.tag = text(said.tag);
  return { title: text(said.title) || SETTINGS.name, options };
}

function text(value) {
  return typeof value === 'string' ? value : '';
}

/** A notification's data as the app reads it (`[String: String]`): strings as they are, anything else as its JSON. */
function strings(value) {
  const out = {};
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [key, item] of Object.entries(value)) {
    if (item === null || item === undefined) continue;
    out[key] = typeof item === 'string' ? item : JSON.stringify(item);
  }
  return out;
}

/** The address a click opens: `path` under the app's scope, else the scope itself. */
function addressOf(path) {
  const scope = self.registration.scope;
  if (typeof path !== 'string' || !APP_PATH.test(path)) return scope;
  const url = new URL(path.slice(1), scope);
  return url.href.startsWith(scope) ? url.href : scope;
}

/** The app's windows, the one in front first, then a visible one. */
async function windows() {
  const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const rank = (client) =>
    (client.focused ? 2 : 0) + (client.visibilityState === 'visible' ? 1 : 0);
  return all
    .filter((client) => client.url.startsWith(self.registration.scope))
    .sort((a, b) => rank(b) - rank(a));
}

/** Brings a window of the app to the front and moves it to `address`, or opens one there; its page gets `data`. */
async function openApp(address, data) {
  const [front] = await windows();
  if (front) {
    await front.focus().catch(() => null);
    const url = new URL(address);
    const href =
      address === self.registration.scope ? null : `${url.pathname}${url.search}${url.hash}`;
    front.postMessage({ type: 'bloom:push-open', data, href });
    return;
  }
  // The new page asks for its open once it starts: this click waits for it (keeping the worker alive), or gives up.
  const claimed = new Promise((resolve) => {
    const open = { data, settle: resolve };
    pending.push(open);
    setTimeout(() => {
      const at = pending.indexOf(open);
      if (at >= 0) pending.splice(at, 1);
      resolve();
    }, CLAIM_WAIT_MS);
  });
  await self.clients.openWindow(address).catch(() => null);
  await claimed;
}

/** A VAPID public key (base64url) as the bytes `subscribe` takes. */
function keyBytes(key) {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (key.length % 4)) % 4);
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}
