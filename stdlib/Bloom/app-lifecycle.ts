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

// `NetworkStatus`: the Network Information API where the browser has it (`navigator.connection`, Chrome on Android), else nothing known.

type NetworkInformationLike = {
  type?: string;
  saveData?: boolean;
  addEventListener?(type: 'change', listener: () => void): void;
  removeEventListener?(type: 'change', listener: () => void): void;
};

function connection(): NetworkInformationLike | undefined {
  return (globalThis as { navigator?: { connection?: NetworkInformationLike } }).navigator
    ?.connection;
}

const KINDS = new Set(['wifi', 'cellular', 'ethernet']);

/** The link's kind: `wifi`, `cellular` or `ethernet` as the browser says it, `offline` for its `none`, else `unknown`. */
export function networkKindName(): string {
  const type = connection()?.type;
  if (type === 'none') return 'offline';
  return type !== undefined && KINDS.has(type) ? type : 'unknown';
}

/** Whether data costs the person: a cellular link, or the browser asked to save data (Save-Data). */
export function networkIsMetered(): boolean {
  const info = connection();
  return info?.type === 'cellular' || info?.saveData === true;
}

/** Calls `onChange` at each change of the connection from now on; returns the unsubscribe (nothing where the browser has no API). */
export function observeNetwork(onChange: () => void): () => void {
  const info = connection();
  if (!info?.addEventListener) return () => {};
  const changed = () => onChange();
  info.addEventListener('change', changed);
  return () => info.removeEventListener?.('change', changed);
}
