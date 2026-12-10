// The dev page inside an editor's live preview (the VS Code extension's, a webview that frames
// the page): loaded by `client.ts` only when the page is in a frame. It speaks with the frame's
// parent through `postMessage` (`{ bloomPreview: … }`), once the parent has said hello:
//
// - the parent sets the colour scheme (`scheme`), the locale (`locale`), outlines the nodes a
//   line of a file drew (`highlight`, from the editor's cursor), mounts one view of a file by
//   itself (`mount`, `unmount`) and toggles the inspector (`inspect`);
// - the page tells it where it is (`ready`, `route`, on each navigation) and which line to open
//   (`reveal`): the inspector's click and Alt+click send it here instead of opening an editor URL.

import { mount } from '@oxy.so/bloom-language/dom';
import { locate } from './info.js';

type FromParent =
  | { type: 'hello' }
  | { type: 'scheme'; scheme: 'light' | 'dark' | 'auto' }
  | { type: 'locale'; locale: string }
  | { type: 'highlight'; file: string; line: number }
  | { type: 'mount'; module: string; view: string }
  | { type: 'unmount' }
  | { type: 'inspect' };

let parentOrigin: string | undefined;

const post = (message: Record<string, unknown>) => {
  if (parentOrigin) window.parent.postMessage({ bloomPreview: message }, parentOrigin);
};

/** The inspector's "open in the editor" (`info.ts`), once a preview's editor said hello: it asks that editor. */
const reveal = async (origin: string) => {
  const at = await locate(origin);
  post({ type: 'reveal', file: at.file, line: Number(at.line), column: Number(at.column) });
};

// ---- where the page is ---------------------------------------------------------------------------

let lastRoute = '';
const sendRoute = () => {
  const route = location.pathname + location.search;
  if (route === lastRoute) return;
  lastRoute = route;
  post({ type: 'route', route });
};
for (const name of ['pushState', 'replaceState'] as const) {
  const original = history[name].bind(history);
  history[name] = (...args: Parameters<History['pushState']>) => {
    original(...args);
    queueMicrotask(sendRoute);
  };
}
addEventListener('popstate', sendRoute);

// ---- scheme and locale -----------------------------------------------------------------------------

function setScheme(scheme: 'light' | 'dark' | 'auto'): void {
  const html = document.documentElement;
  if (scheme === 'auto') {
    html.style.colorScheme = '';
    html.removeAttribute('data-bloom-scheme');
  } else {
    html.style.colorScheme = scheme;
    html.setAttribute('data-bloom-scheme', scheme);
  }
}

/** The page's own copy of a module (the URL it imported), so its state is the page's. */
function pageModule(fragment: string): string | undefined {
  const urls = performance
    .getEntriesByType('resource')
    .map((entry) => entry.name)
    .concat(
      [...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]')].map(
        (l) => l.href,
      ),
    );
  return urls.reverse().find((url) => url.includes(fragment));
}

async function setLocale(locale: string): Promise<void> {
  const url = pageModule('/.bloom/std/Bloom/runtime');
  if (!url) return;
  const runtime = (await import(url)) as {
    setPreferredLocale?: (locale: string) => void;
  };
  runtime.setPreferredLocale?.(locale);
}

// ---- the nodes a line drew -------------------------------------------------------------------------

const outlines: HTMLElement[] = [];

function clearOutlines(): void {
  for (const outline of outlines.splice(0)) outline.remove();
}

/**
 * Outlines the nodes `file`'s line `line` drew (1-based; `data-bloom-src` is `file:line:column`),
 * else the nearest line above it that drew one: the node a cursor inside a modifier chain is in.
 */
function highlight(file: string, line: number): void {
  clearOutlines();
  const nodes = [...document.querySelectorAll<HTMLElement>('[data-bloom-src]')];
  let best = -1;
  const matches: HTMLElement[] = [];
  for (const node of nodes) {
    const [at, lineText] =
      /^(.*):(\d+):\d+$/.exec(node.getAttribute('data-bloom-src') ?? '')?.slice(1) ?? [];
    if (at !== file) continue;
    const drawn = Number(lineText);
    if (drawn > line || drawn < best) continue;
    if (drawn > best) {
      best = drawn;
      matches.length = 0;
    }
    matches.push(node);
  }
  for (const node of matches.slice(0, 20)) {
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    const outline = document.createElement('div');
    outline.setAttribute('data-bloom-preview-outline', '');
    Object.assign(outline.style, {
      position: 'fixed',
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      outline: '2px solid #3b82f6',
      background: 'rgba(59,130,246,.12)',
      borderRadius: '4px',
      pointerEvents: 'none',
      zIndex: '2147483646',
    });
    document.body.append(outline);
    outlines.push(outline);
  }
  matches[0]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  post({ type: 'highlighted', count: matches.length });
}
addEventListener('scroll', clearOutlines, true);

// ---- one view by itself ----------------------------------------------------------------------------

let unmountView: (() => void) | undefined;

function unmount(): void {
  unmountView?.();
  unmountView = undefined;
  document.getElementById('bloom-preview-root')?.remove();
  const app = document.getElementById('root');
  if (app) app.style.display = '';
}

async function mountView(module: string, view: string): Promise<void> {
  try {
    const exports = (await import(`/@m/${module}?preview=${Date.now()}`)) as Record<
      string,
      unknown
    >;
    const drawn = exports[`${view}$dom`] ?? exports[view];
    if (typeof drawn !== 'function') throw new Error(`${module} exports no view ${view}`);
    unmount();
    const app = document.getElementById('root');
    if (app) app.style.display = 'none';
    const host = document.createElement('div');
    host.id = 'bloom-preview-root';
    (app?.parentElement ?? document.body).append(host);
    unmountView = mount(drawn as (props: unknown) => Node, host, {});
    post({ type: 'mounted', view });
  } catch (error) {
    post({ type: 'mounted', view, error: String((error as Error)?.message ?? error) });
  }
}

// ---- the parent's messages -------------------------------------------------------------------------

addEventListener('message', (event) => {
  if (event.source !== window.parent) return;
  const message = (event.data as { bloomPreview?: FromParent } | null)?.bloomPreview;
  if (!message) return;
  if (message.type === 'hello') {
    parentOrigin = event.origin;
    (globalThis as { __bloomPreview?: typeof reveal }).__bloomPreview = reveal;
    lastRoute = '';
    post({ type: 'ready' });
    sendRoute();
    return;
  }
  if (!parentOrigin) return;
  switch (message.type) {
    case 'scheme':
      setScheme(message.scheme);
      break;
    case 'locale':
      void setLocale(message.locale);
      break;
    case 'highlight':
      highlight(message.file, message.line);
      break;
    case 'mount':
      void mountView(message.module, message.view);
      break;
    case 'unmount':
      unmount();
      break;
    case 'inspect':
      dispatchEvent(
        new KeyboardEvent('keydown', { key: 'I', code: 'KeyI', altKey: true, shiftKey: true }),
      );
      break;
  }
});
