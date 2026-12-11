// `WebContent` (WebContent.bloom) on the web (the DOM renderer): a sandboxed `<iframe>` of a third party's page and the
// origin-checked `postMessage` line between it and the app. No React: it builds the element itself, and the DOM runtime puts
// it where the view is. Nothing inline is written (no `srcdoc`, no inline script; the frame's few styles are set through
// the CSSOM, which a Content Security Policy without `'unsafe-inline'` allows), so a page whose CSP lists the provider in
// `frame-src` hosts it. Off a browser (a test, Node) there is no frame: the view is empty and nothing is posted.

import { $effect } from '@oxy.so/bloom-language/dom';

type Frame = {
  contentWindow: {
    postMessage(message: unknown, targetOrigin: string, transfer?: unknown[]): void;
  } | null;
};

/** What the runtime keeps of one channel: the frame it reaches, the page's origin, and what waits for the page to load. */
interface Channel {
  frame?: Frame;
  origin?: string;
  loaded: boolean;
  pending: string[];
}

export function webContentChannel(): Channel {
  return { loaded: false, pending: [] };
}

/** The browser features a page may use (`allow`), from the view's permissions; `top-navigation` is the sandbox's, not one. */
const FEATURES = new Set([
  'payment',
  'publickey-credentials-get',
  'clipboard-write',
  'fullscreen',
  'autoplay',
  'encrypted-media',
  'picture-in-picture',
]);

/** `https:` anywhere, `http:` for this machine only (development): the page's origin, or undefined for any other URL. */
export function contentOrigin(url: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  const local =
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === '[::1]';
  if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && local)) return parsed.origin;
  return undefined;
}

/**
 * The frame's sandbox: scripts, forms and popups (a provider's 3-D Secure window, which may leave the sandbox), and its
 * own origin only when that origin is not the app's (a same-origin frame with scripts could lift its own sandbox), or when
 * the app says the page is its own (`appPage`), which is trusted as the app is.
 */
export function sandboxOf(
  origin: string,
  pageOrigin: string | undefined,
  permissions: readonly string[],
  appPage = false,
): string {
  const tokens = ['allow-scripts', 'allow-forms', 'allow-popups', 'allow-popups-to-escape-sandbox'];
  if (origin !== pageOrigin || appPage) tokens.push('allow-same-origin');
  if (permissions.includes('top-navigation'))
    tokens.push('allow-top-navigation-by-user-activation');
  return tokens.join(' ');
}

/** The frame's `allow`: each feature for the page's origin only. */
export function allowOf(origin: string, permissions: readonly string[]): string {
  return permissions
    .filter((name) => FEATURES.has(name))
    .map((name) => `${name} ${origin}`)
    .join('; ');
}

/** A message as JSON text; what JSON cannot hold is `null`. */
function messageText(data: unknown): string {
  try {
    return data === undefined ? 'null' : (JSON.stringify(data) ?? 'null');
  } catch {
    return 'null';
  }
}

function send(channel: Channel, json: string): boolean {
  const target = channel.frame?.contentWindow;
  if (!target || !channel.origin) return false;
  try {
    target.postMessage(JSON.parse(json), channel.origin);
    return true;
  } catch {
    return false;
  }
}

export function webContentPost(channel: Channel, json: string): boolean {
  if (!channel.frame || !channel.origin) return false;
  if (!channel.loaded) {
    channel.pending.push(json);
    return true;
  }
  return send(channel, json);
}

export function webContentSurface(
  channel: Channel,
  url: string,
  origins: readonly string[],
  permissions: readonly string[],
  title: string,
  listens: boolean,
  appPage: boolean,
  // Android's `Referer` for the first load; a frame's is the page's own (`referrerpolicy` below).
  _referrer: string,
  onMessage: (origin: string, json: string) => void,
  onLoad: () => void,
): Node {
  const doc = (globalThis as { document?: Document }).document;
  const win = (globalThis as { window?: Window }).window;
  const origin = contentOrigin(url);
  const box = doc?.createElement('div');
  if (!doc || !box || !win) return doc?.createTextNode('') ?? ({} as Node);
  box.className = 'bl-web-content';
  box.style.display = 'flex';
  box.style.flexDirection = 'column';
  // The box fills the view's frame (`.frame(height:)` is set on the view around it), and the frame fills the box: without
  // the grow, the box took its content's height and the frame the browser's default 150 px.
  box.style.flex = '1 1 auto';
  box.style.alignSelf = 'stretch';
  box.style.width = '100%';
  box.style.minWidth = '0';
  box.style.minHeight = '0';
  // A URL that is not `https:` (nor this machine's `http:`) is never loaded: the box stays empty.
  if (!origin) return box;
  const pageOrigin = (() => {
    const own = win.location?.origin;
    return typeof own === 'string' && own !== 'null' ? own : undefined;
  })();
  const frame = doc.createElement('iframe');
  frame.setAttribute('sandbox', sandboxOf(origin, pageOrigin, permissions, appPage));
  const allow = allowOf(origin, permissions);
  if (allow) frame.setAttribute('allow', allow);
  frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  frame.setAttribute('loading', 'eager');
  if (title) frame.title = title;
  frame.style.display = 'block';
  frame.style.flex = '1 1 auto';
  frame.style.width = '100%';
  frame.style.height = '100%';
  frame.style.minHeight = '0';
  frame.style.border = '0';
  frame.style.colorScheme = 'normal';
  channel.frame = frame as unknown as Frame;
  channel.origin = origin;
  channel.loaded = false;
  const allowed = new Set(
    origins.length > 0 ? origins.map((o) => contentOrigin(o) ?? o) : [origin],
  );
  let port: MessagePort | undefined;
  const hear = (from: string, data: unknown) => {
    if (!allowed.has(from)) return;
    onMessage(from, messageText(data));
  };
  const onWindowMessage = (event: MessageEvent) => {
    // Only the frame itself: another window's message, or a frame inside it, is not this page's.
    if (event.source !== frame.contentWindow) return;
    hear(event.origin, event.data);
  };
  const onFrameLoad = () => {
    channel.loaded = true;
    // A port for a page written for Android's line too (the text `{"bloom":"connect"}`, `event.ports[0]`).
    if (listens && typeof MessageChannel === 'function') {
      port?.close();
      const line = new MessageChannel();
      port = line.port1;
      line.port1.onmessage = (event) => hear(origin, event.data);
      try {
        frame.contentWindow?.postMessage('{"bloom":"connect"}', origin, [line.port2]);
      } catch {}
    }
    const queued = channel.pending.splice(0);
    for (const json of queued) send(channel, json);
    onLoad();
  };
  frame.addEventListener('load', onFrameLoad);
  if (listens) win.addEventListener('message', onWindowMessage);
  // The view going away (its screen leaving, the URL changing) stops listening and lets the frame go.
  $effect(
    () => () => {
      frame.removeEventListener('load', onFrameLoad);
      win.removeEventListener('message', onWindowMessage);
      port?.close();
      if (channel.frame === (frame as unknown as Frame)) {
        channel.frame = undefined;
        channel.origin = undefined;
        channel.loaded = false;
        channel.pending.length = 0;
      }
    },
    () => [],
  );
  frame.src = url;
  box.appendChild(frame);
  return box;
}
