// `ParentWindow.bloom` on the web (`extern module "./parent-window"`): the window that frames this page. Only messages whose
// source is the parent window and whose origin is listed are read; posts go to one exact origin, never `*`. In Bun or Node
// (`bloom test`) there is no window: nothing is framed.

type MessageEventLike = { source: unknown; origin: string; data: unknown };
type WindowLike = {
  parent?: { postMessage(message: unknown, origin: string): void };
  addEventListener(type: 'message', listener: (event: MessageEventLike) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEventLike) => void): void;
};

function page(): WindowLike | undefined {
  const w = (globalThis as { window?: WindowLike }).window;
  return w && typeof w.addEventListener === 'function' ? w : undefined;
}

export function parentWindowFramed(): boolean {
  const w = page();
  return !!w && !!w.parent && (w.parent as unknown) !== (w as unknown);
}

export function parentWindowListen(
  allowed: readonly string[],
  onMessage: (origin: string, text: string) => void,
): () => void {
  const w = page();
  if (!w || !parentWindowFramed()) return () => {};
  const listener = (event: MessageEventLike) => {
    if (event.source !== w.parent || !allowed.includes(event.origin)) return;
    let text: string;
    if (typeof event.data === 'string') text = event.data;
    else {
      try {
        text = JSON.stringify(event.data);
      } catch {
        return;
      }
    }
    onMessage(event.origin, text);
  };
  w.addEventListener('message', listener);
  return () => w.removeEventListener('message', listener);
}

export function parentWindowPost(origin: string, text: string): boolean {
  const w = page();
  if (!w || !parentWindowFramed() || !origin || origin === '*') return false;
  w.parent?.postMessage(text, origin);
  return true;
}
