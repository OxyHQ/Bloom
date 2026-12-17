// The page's side of a Bloom web app's service worker (the build's `sw.js`, `compiler/crates/bloomc/src/dom/service-worker.js`), which
// an app has when its `bloom.json` names a Web Push key (`config.vapidPublicKey`): the build writes the worker and its address into
// `__bloomApp.webPush`, and the entry starts it here before the app mounts.
//
// - Registers the worker at the app's base, past the HTTP cache (`updateViaCache: 'none'`): a previous worker of the same scope
//   (an earlier app's) is replaced by it on this visit.
// - A notification the person taps reaches the page as a message: the window in front moves to its address (a route of the app)
//   and its data goes to `Notifications.onOpen`; one tapped while nothing observes waits for the first observer. A window the
//   click opened asks the worker for its open once it starts. A notification the page showed itself, with no worker
//   (`stdlib/Bloom/local-notifications.ts`), is handed over the same way (`notificationOpened`).
// - A subscription the browser replaced reaches `Notifications.onPushTokenChange`.

import { navigationAddress, routeKindOfHref } from './navigator';

/** What the build writes into `__bloomApp.webPush`. */
interface WebPushSettings {
  /** The worker's address (`<base>sw.js`). */
  readonly worker: string;
  /** Its scope: the app's base. */
  readonly scope: string;
  /** The VAPID public key, base64url. */
  readonly key: string;
}

/** A Web Push subscription as `PushSubscription.toJSON()` gives it. */
export interface WebPushSubscriptionJSON {
  readonly endpoint?: string;
  readonly keys?: Readonly<Record<string, string>>;
}

type Data = Readonly<Record<string, string>>;

type WorkerMessage =
  | { type: 'bloom:push-open'; data?: Data; href?: string | null }
  | { type: 'bloom:push-subscription'; subscription?: WebPushSubscriptionJSON };

let registration: Promise<ServiceWorkerRegistration | undefined> | undefined;
const openObservers = new Set<(data: Data) => void>();
const subscriptionObservers = new Set<(subscription: WebPushSubscriptionJSON) => void>();
/** Opens that arrived before anything observed them, for the first observer. */
let waiting: Data[] = [];

function settings(): WebPushSettings | undefined {
  return (globalThis as { __bloomApp?: { webPush?: WebPushSettings } }).__bloomApp?.webPush;
}

function container(): ServiceWorkerContainer | undefined {
  const page = globalThis as { navigator?: Navigator; isSecureContext?: boolean };
  return page.isSecureContext ? page.navigator?.serviceWorker : undefined;
}

/** The app's VAPID public key, `""` when the build names none. */
export function webPushKey(): string {
  return settings()?.key ?? '';
}

/** Registers the app's worker and listens to it: the entry calls it once, before the app mounts. Nothing where there is no worker. */
export function startServiceWorker(): void {
  const config = settings();
  const workers = container();
  if (registration || !config || !workers) return;
  workers.addEventListener('message', received);
  // Messages the worker sent before now (a click that opened this window) are delivered from here on.
  workers.startMessages?.();
  registration = workers
    .register(config.worker, { scope: config.scope, updateViaCache: 'none' })
    .then(async () => {
      const ready = await workers.ready;
      ready.active?.postMessage({ type: 'bloom:push-opens' });
      return ready;
    })
    .catch(() => undefined);
}

/** The worker's registration once it is active, `undefined` where the app has none (no key, no service workers, not secure). */
export function serviceWorkerRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  return registration ?? Promise.resolve(undefined);
}

function received(event: MessageEvent): void {
  const message = event.data as WorkerMessage | null;
  if (message?.type === 'bloom:push-open') {
    notificationOpened(message.data ?? {}, message.href ?? null);
  } else if (message?.type === 'bloom:push-subscription' && message.subscription) {
    for (const observer of [...subscriptionObservers]) observer(message.subscription);
  }
}

/**
 * A notification the person tapped, the worker's or one the page showed itself (`Notifications.schedule(…, trigger: .now)` without
 * a worker): the window moves to `href` (a path of the page, as `location.pathname` reads) when the app has a route there and is not
 * on it already, and its data goes to `Notifications.onOpen`, or waits for the first observer.
 */
export function notificationOpened(data: Data, href: string | null): void {
  const at = globalThis.location;
  const here = at ? `${at.pathname}${at.search}${at.hash}` : '';
  if (href && href !== here && routeKindOfHref(href) !== undefined) navigationAddress(href);
  if (openObservers.size === 0) waiting.push(data);
  else for (const observer of [...openObservers]) observer(data);
}

/** Calls `onOpen` with the data of each notification tapped, those tapped before it observed first. Returns the call that stops it. */
export function observeWebPushOpens(onOpen: (data: Data) => void): () => void {
  openObservers.add(onOpen);
  const held = waiting;
  waiting = [];
  if (held.length > 0)
    queueMicrotask(() => {
      for (const data of held) onOpen(data);
    });
  return () => openObservers.delete(onOpen);
}

/** Calls `onChange` with each subscription the browser replaced. Returns the call that stops it. */
export function observeWebPushSubscriptions(
  onChange: (subscription: WebPushSubscriptionJSON) => void,
): () => void {
  subscriptionObservers.add(onChange);
  return () => subscriptionObservers.delete(onChange);
}
