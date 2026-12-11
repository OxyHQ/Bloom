// `Notifications.bloom` on the web (`extern module "./push-notifications"`, not `./notifications`: a case-insensitive file system holds it
// and the module's own `Notifications.ts` as one file), and in Bun or Node for `bloom test`. The web has no push
// here yet (it needs a service worker and Web Push), so there is no token and no notification to open. The number on the app's
// icon is the Badging API (`navigator.setAppBadge`), which a browser has for an installed web app; nothing where it has not.

type BadgingNavigator = {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/** No token: no push on the web yet. */
export async function pushTokenNow(): Promise<string> {
  return '';
}

/** Nothing delivers a page's pushes yet. */
export function pushTokenService(): string {
  return '';
}

/** No token ever changes: the unsubscribe does nothing. */
export function observePushToken(_onChange: (token: string) => void): () => void {
  return () => {};
}

/** No notification is ever opened here: the unsubscribe does nothing. */
export function observePushOpens(
  _onOpen: (data: Readonly<Record<string, string>>) => void,
): () => void {
  return () => {};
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
