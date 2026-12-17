// `Notifications.bloom`'s local notifications on the web (`extern module "./local-notifications"`), and in Bun or Node for
// `bloom test`. A page cannot schedule a notification: the browser shows one only from a running page or worker (a push wakes the
// worker; nothing wakes it at a time), and the Notification Triggers API that would have done it was abandoned. So a notification
// due now is shown at once, and nothing else is scheduled: `localNotificationSchedule` gives `""` for one due later, and the pending
// list is always empty.
//
// One due now is shown once the person allowed notifications (`Notification.permission`; asking is
// `Permissions.request(.notifications)`, never here): through the app's service worker where it has one (`registration.showNotification`,
// whose click the worker routes to `Notifications.onOpen`, as a push's), else with the page's own `Notification` (which a browser
// may refuse, as Chrome on Android does: then nothing is shown), whose click brings the page to the front and hands its data over
// the same way (`notificationOpened`). `bloom test` has no `Notification`: nothing is shown.

import { notificationOpened, serviceWorkerRegistration } from '@oxy.so/bloom-language/dom';

/** A path of the app as a browser resolves it, the worker's rule: `/`, not a second slash, then only URL characters. */
const APP_PATH = /^\/(?!\/)[\w\-.~!$&'()*+,;=:@%/?#]*$/;

type PageNotification = {
  onclick: ((event: Event) => void) | null;
  close(): void;
};

type NotificationGlobal = {
  permission?: string;
  new (title: string, options?: NotificationOptions): PageNotification;
};

function notificationGlobal(): NotificationGlobal | undefined {
  return (globalThis as { Notification?: NotificationGlobal }).Notification;
}

function newId(): string {
  const crypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  return (
    crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  );
}

/** Where a click on a notification the page showed moves the window: its data's `path` under the page's base, else nowhere. */
function hrefOf(path: string | undefined): string | null {
  if (typeof path !== 'string' || !APP_PATH.test(path)) return null;
  const base = (globalThis as { document?: { baseURI?: string } }).document?.baseURI;
  if (!base) return null;
  try {
    const url = new URL(path.slice(1), base);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

/**
 * Shows a notification due now (`atMs` 0 or past) and gives its id; `""` for one due later (the web schedules nothing), without
 * the person's permission, or when the browser refuses.
 */
export async function localNotificationSchedule(
  title: string,
  body: string,
  data: Readonly<Record<string, string>>,
  atMs: number,
  everySeconds: number,
): Promise<string> {
  if (everySeconds > 0 || atMs > Date.now()) return '';
  const Notification = notificationGlobal();
  if (Notification?.permission !== 'granted') return '';
  const id = newId();
  const options: NotificationOptions = { body, data: { ...data }, tag: id };
  try {
    const registration = await serviceWorkerRegistration();
    if (registration) {
      await registration.showNotification(title, options);
      return id;
    }
    const shown = new Notification(title, options);
    shown.onclick = (event) => {
      event.preventDefault?.();
      (globalThis as { focus?: () => void }).focus?.();
      shown.close();
      notificationOpened({ ...data }, hrefOf(data.path));
    };
    return id;
  } catch {
    return '';
  }
}

/** None: the web keeps no notification for later. */
export async function localNotificationsPending(): Promise<string[]> {
  return [];
}

/** Nothing to cancel: the web keeps no notification for later. */
export async function localNotificationCancel(_id: string): Promise<void> {}

/** Nothing to cancel: the web keeps no notification for later. */
export async function localNotificationsCancelAll(): Promise<void> {}
