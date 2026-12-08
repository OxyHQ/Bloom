// The dev page's live channel (`bloom dev web`): the server's events, the error overlay and what
// the person is doing across a reload. Loaded before the app, by the page.

import { applyUpdate } from '@oxy.so/bloom-language/dom/dev';
import { openInEditor } from './info.js';
import { capture, type Place, reinstate } from './place.js';

interface Problem {
  file: string;
  line: number;
  column: number;
  code: string;
  message: string;
  frame: string;
}

type Message =
  | { type: 'hello'; session: string; rev: number; problems: Problem[] }
  | { type: 'update'; rev: number; modules: string[]; ms: number }
  | { type: 'reload'; rev: number; reason: string }
  | { type: 'error'; rev: number; problems: Problem[] };

const KEY = 'bloom-dev:kept';

// ---- the person's place, across a reload ---------------------------------------------------------

const rootElement = () => document.getElementById('root');

function keepPlace(): void {
  const base = rootElement();
  if (!base) return;
  try {
    sessionStorage.setItem(
      KEY,
      JSON.stringify({ url: location.href, x: scrollX, y: scrollY, place: capture(base, true) }),
    );
  } catch {
    // Private mode: the page comes back where its address says.
  }
}

function restorePlace(): void {
  let kept: { url: string; x: number; y: number; place: Place };
  try {
    const text = sessionStorage.getItem(KEY);
    if (!text) return;
    sessionStorage.removeItem(KEY);
    kept = JSON.parse(text);
  } catch {
    return;
  }
  if (kept.url !== location.href) return;
  let tries = 0;
  const apply = () => {
    const base = rootElement();
    if (!base?.firstChild && tries < 40) {
      tries += 1;
      requestAnimationFrame(apply);
      return;
    }
    if (!base) return;
    scrollTo(kept.x, kept.y);
    reinstate(base, kept.place);
  };
  requestAnimationFrame(apply);
  // Late layout (fonts, images, a list's rows): once more.
  setTimeout(() => requestAnimationFrame(apply), 250);
}

function reload(reason: string): void {
  console.info(`[bloom] reloading: ${reason}`);
  keepPlace();
  location.reload();
}

// ---- the error overlay ---------------------------------------------------------------------------

let overlay: HTMLElement | null = null;

const style = (e: HTMLElement, css: Record<string, string>) => Object.assign(e.style, css);

function showProblems(heading: string, problems: Problem[]): void {
  hideProblems();
  const box = document.createElement('div');
  box.id = 'bloom-dev-overlay';
  box.setAttribute('role', 'alertdialog');
  style(box, {
    position: 'fixed',
    inset: '0',
    zIndex: '2147483647',
    overflow: 'auto',
    background: 'rgba(20, 8, 10, 0.94)',
    color: '#ffe9e9',
    font: '14px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace',
    padding: '32px max(16px, calc((100vw - 880px) / 2))',
  });
  const title = document.createElement('div');
  title.textContent = heading;
  style(title, { font: '600 20px system-ui, sans-serif', color: '#ff8a8a', marginBottom: '4px' });
  const note = document.createElement('div');
  note.textContent =
    'The page keeps its last good build. Fix the error and save: this closes by itself.';
  style(note, { font: '14px system-ui, sans-serif', opacity: '0.75', marginBottom: '20px' });
  box.append(title, note);
  for (const p of problems) {
    const block = document.createElement('div');
    style(block, { marginBottom: '20px' });
    const where = document.createElement('a');
    const origin = `${p.file}:${p.line}:${p.column}`;
    where.textContent = `${origin}  ${p.code}`;
    where.href = '#';
    style(where, {
      color: '#ffd37a',
      textDecoration: 'underline',
      cursor: 'pointer',
      display: 'block',
    });
    where.addEventListener('click', (event) => {
      event.preventDefault();
      void openInEditor(origin);
    });
    const message = document.createElement('div');
    message.textContent = p.message;
    style(message, { fontWeight: '600', margin: '2px 0 6px' });
    const frame = document.createElement('pre');
    frame.textContent = p.frame;
    style(frame, { margin: '0', whiteSpace: 'pre-wrap', color: '#ffc4c4', opacity: '0.9' });
    block.append(where, message, frame);
    box.append(block);
  }
  document.body.append(box);
  overlay = box;
}

function hideProblems(): void {
  overlay?.remove();
  overlay = null;
}

// ---- a line of status ----------------------------------------------------------------------------

let toast: HTMLElement | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

function say(text: string): void {
  if (!document.body) return;
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'bloom-dev-status';
    toast.setAttribute('role', 'status');
    style(toast, {
      position: 'fixed',
      right: '12px',
      bottom: '12px',
      zIndex: '2147483645',
      padding: '4px 10px',
      borderRadius: '999px',
      background: 'rgba(24, 24, 27, 0.86)',
      color: '#fff',
      font: '12px system-ui, sans-serif',
      pointerEvents: 'none',
      transition: 'opacity 200ms',
    });
    document.body.append(toast);
  }
  toast.textContent = text;
  toast.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (toast) toast.style.opacity = '0';
  }, 1800);
}

// ---- the live channel ----------------------------------------------------------------------------

let session: string | null = null;
let queue: Promise<void> = Promise.resolve();

async function update(message: Extract<Message, { type: 'update' }>): Promise<void> {
  const started = performance.now();
  try {
    await Promise.all(message.modules.map((url) => import(url)));
    const applied = applyUpdate();
    if (!applied.ok) {
      reload(applied.reason);
      return;
    }
    hideProblems();
    const ms = Math.round(performance.now() - started);
    say(
      `Updated ${applied.rebuilt} view${applied.rebuilt === 1 ? '' : 's'} · ${message.ms + ms} ms`,
    );
    console.info(
      `[bloom] updated ${applied.rebuilt} view(s): server ${message.ms} ms, page ${ms} ms`,
    );
    document.documentElement.dataset.bloomRev = String(message.rev);
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    console.error('[bloom] the update could not be applied', error);
    showProblems('The update could not be applied', [
      {
        file: '(page)',
        line: 0,
        column: 0,
        code: 'runtime',
        message: text,
        frame: error instanceof Error ? (error.stack ?? '') : '',
      },
    ]);
  }
}

function handle(message: Message): void {
  switch (message.type) {
    case 'hello':
      if (session !== null && session !== message.session) {
        reload('the dev server restarted');
        return;
      }
      session = message.session;
      if (message.problems.length) showProblems('Bloom: compile errors', message.problems);
      else hideProblems();
      return;
    case 'update':
      queue = queue.then(() => update(message));
      return;
    case 'reload':
      queue = queue.then(() => reload(message.reason));
      return;
    case 'error':
      showProblems('Bloom: compile errors', message.problems);
      return;
  }
}

// The page's errors go to the terminal too, as Metro's do: an uncaught exception, an unhandled rejection, a `console.error`; one line
// each plus its stack (`/@dev/log`, which the server prints).
const toTerminal = (kind: string, value: unknown) => {
  const text = value instanceof Error ? `${value.message}\n${value.stack ?? ''}` : String(value);
  void fetch(`/@dev/log?${encodeURIComponent(`${kind}: ${text}`.slice(0, 4000))}`).catch(() => {});
};
addEventListener('error', (event) => toTerminal('error', event.error ?? event.message));
addEventListener('unhandledrejection', (event) => toTerminal('unhandled rejection', event.reason));
const consoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  consoleError(...args);
  toTerminal(
    'console.error',
    args.map((a) => (a instanceof Error ? (a.stack ?? a.message) : String(a))).join(' '),
  );
};

restorePlace();
const source = new EventSource('/@dev/events');
source.onmessage = (message) => handle(JSON.parse(message.data) as Message);

// In an editor's live preview (a frame), what the editor asks of the page (`preview.ts`).
if (window.parent !== window) void import('/@dev/preview.js');

// The inspector (Alt+Shift+I; Alt+click opens a node's source), once the page has drawn.
addEventListener('load', () => {
  setTimeout(() => void import('/@dev/inspector.js'), 0);
});
