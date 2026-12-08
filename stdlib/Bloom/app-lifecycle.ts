// `AppLifecycle.bloom`'s externs (`extern module "./app-lifecycle"`): the page's visibility on the web
// (`document.visibilityState`, `visibilitychange`). Off the web (a test, Node, React Native without a
// document) the app is always in front and nothing changes.

type VisibleDocument = {
  visibilityState?: string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
};

function page(): VisibleDocument | undefined {
  const doc = (globalThis as { document?: VisibleDocument }).document;
  return doc && typeof doc.addEventListener === 'function' ? doc : undefined;
}

/** Whether the app is in front: its page is not hidden. */
export function appIsForeground(): boolean {
  return page()?.visibilityState !== 'hidden';
}

/** Calls `onChange` with each change of `appIsForeground()` from now on; returns the unsubscribe. */
export function observeAppForeground(onChange: (front: boolean) => void): () => void {
  const doc = page();
  if (!doc) return () => {};
  let front = appIsForeground();
  const changed = () => {
    const now = appIsForeground();
    if (now === front) return;
    front = now;
    onChange(now);
  };
  doc.addEventListener('visibilitychange', changed);
  return () => doc.removeEventListener('visibilitychange', changed);
}
