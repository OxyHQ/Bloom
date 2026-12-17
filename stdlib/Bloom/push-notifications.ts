// `Notifications.bloom` on the web (`extern module "./push-notifications"`, not `./notifications`: a case-insensitive file system holds it
// and the module's own `Notifications.ts` as one file), and in Bun or Node for `bloom test`. Web Push, where the app names a key
// (`bloom.json`'s `config.vapidPublicKey`) and the browser has service workers and the Push API: the build writes the worker and the
// runtime registers it (`service-worker.ts` of the DOM runtime). The token is the subscription as JSON (`PushSubscription.toJSON()`:
// `{"endpoint":…,"keys":{"p256dh":…,"auth":…}}`), what a Web Push server keeps. `bloom test` has no service worker: no token, no
// opens. The number on the app's icon is the Badging API (`navigator.setAppBadge`), which a browser has for an installed web app;
// nothing where it has not.

import {
  observeWebPushOpens,
  observeWebPushSubscriptions,
  serviceWorkerRegistration,
  type WebPushSubscriptionJSON,
  webPushKey,
} from '@oxy.so/bloom-language/dom';

type BadgingNavigator = {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/** Whether this page can have a Web Push subscription: a key, service workers and the Push API. */
function webPush(): boolean {
  const page = globalThis as { navigator?: { serviceWorker?: unknown }; PushManager?: unknown };
  return webPushKey() !== '' && !!page.navigator?.serviceWorker && page.PushManager !== undefined;
}

/** A base64url key as bytes. */
function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (key.length % 4)) % 4);
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

function sameKey(held: ArrayBuffer | null | undefined, key: Uint8Array): boolean {
  if (!held) return true;
  const bytes = new Uint8Array(held);
  return bytes.length === key.length && bytes.every((byte, at) => byte === key[at]);
}

/** The token of a subscription: its JSON, with only what a server sends to. */
function tokenOf(subscription: WebPushSubscriptionJSON): string {
  const { endpoint, keys } = subscription;
  if (!endpoint || !keys?.p256dh || !keys.auth) return '';
  return JSON.stringify({ endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } });
}

/**
 * The page's subscription, made with the app's key when it has none, `""` without one: no push here, the person has not allowed
 * notifications (asking is `Permissions.request(.notifications)`; this never asks), or the browser refused. A subscription made
 * with another key (the server's key was rotated) is replaced: a push signed with the new one never reaches it.
 */
export async function pushTokenNow(): Promise<string> {
  if (
    !webPush() ||
    (globalThis as { Notification?: { permission?: string } }).Notification?.permission !==
      'granted'
  )
    return '';
  const registration = await serviceWorkerRegistration();
  if (!registration) return '';
  try {
    const key = keyBytes(webPushKey());
    let subscription = await registration.pushManager.getSubscription();
    if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
    return tokenOf(subscription.toJSON());
  } catch {
    return '';
  }
}

/** Who delivers this page's pushes: "webpush" where it can have them, else "". */
export function pushTokenService(): string {
  return webPush() ? 'webpush' : '';
}

/** Each subscription the browser replaced (the worker subscribed again). */
export function observePushToken(onChange: (token: string) => void): () => void {
  return observeWebPushSubscriptions((subscription) => {
    const token = tokenOf(subscription);
    if (token) onChange(token);
  });
}

/** The data of each notification tapped, one tapped before anything observed for the first observer. */
export function observePushOpens(
  onOpen: (data: Readonly<Record<string, string>>) => void,
): () => void {
  return observeWebPushOpens(onOpen);
}

/**
 * The pushes that arrive while the page is in front: none reach the page before they are shown, as the service worker shows each
 * push it gets (`service-worker.ts`) and asks the page nothing. `bloom test` has no pushes.
 */
export function observePushArrivals(
  _decide: (data: Readonly<Record<string, string>>) => boolean,
): () => void {
  return () => {};
}

/** A Web Push token's parts (`endpoint`, `p256dh`, `auth`), none of them for anything else. */
export function webPushParts(token: string): Record<string, string> {
  try {
    const { endpoint, keys } = JSON.parse(token) as WebPushSubscriptionJSON;
    if (
      typeof endpoint !== 'string' ||
      typeof keys?.p256dh !== 'string' ||
      typeof keys.auth !== 'string'
    )
      return {};
    return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
  } catch {
    return {};
  }
}

/** The installed app's icon badge, where the browser draws one; 0 clears it. */
export async function setAppBadge(count: number): Promise<void> {
  const nav = (globalThis as { navigator?: BadgingNavigator }).navigator;
  try {
    if (count > 0) await nav?.setAppBadge?.(count);
    else await nav?.clearAppBadge?.();
  } catch {
    // A browser may refuse (not installed, a document not in front): a badge is never worth an error.
  }
}
