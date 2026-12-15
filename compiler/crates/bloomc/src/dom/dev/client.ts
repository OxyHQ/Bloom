// The dev page's live channel (`bloom dev web`): the server's events, the problems (`logbox.ts`) and
// what the person is doing across a reload. Loaded before the app, by the page.

import { applyUpdate } from '@oxy.so/bloom-language/dom/dev';
import { openInEditor } from './info.js';
import { createLogBox, type Entry, type Problem, type Source, type StackLine } from './logbox.js';
import { capture, type Place, reinstate } from './place.js';

type Message =
  | {
      type: 'hello';
      session: string;
      rev: number;
      problems: Problem[];
      warnings?: Problem[];
      files?: number;
    }
  | {
      type: 'update';
      rev: number;
      modules: string[];
      views?: string[];
      ms: number;
      warnings?: Problem[];
      files?: number;
    }
  | { type: 'reload'; rev: number; reason: string }
  | { type: 'error'; rev: number; problems: Problem[]; warnings?: Problem[]; files?: number };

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

// ---- the problems: a pill in a corner, a list on demand (`logbox.ts`) ----------------------------

/** A line of the page's stack at its source, as the server reads it back (`/@dev/origin`). */
async function resolve(line: StackLine): Promise<Source | null> {
  if (!line.module) return null;
  const query = `m=${encodeURIComponent(line.module)}&l=${line.line}&c=${line.column}`;
  const response = await fetch(`/@dev/origin?${query}`);
  return response.ok ? ((await response.json()) as Source) : null;
}

// The page's errors go to the terminal too, as Metro's do: one line each plus its stack
// (`/@dev/log`, which the server prints); the same one again only at 10, 100, 1000… repeats.
const toTerminal = (entry: Entry) => {
  const count = entry.count > 1 ? ` (×${entry.count})` : '';
  const stack = entry.stack.map(
    (l) => `    at ${l.name ? `${l.name} ` : ''}(${l.url}:${l.line}:${l.column})`,
  );
  const text = [`${entry.title}${count}: ${entry.message}`, ...stack].join('\n');
  void fetch(`/@dev/log?${encodeURIComponent(text.slice(0, 4000))}`).catch(() => {});
};

const box = createLogBox({
  openInEditor,
  resolve,
  copy: async (text) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
  },
  onNew: (entry) => {
    // A log stays in the browser's console; the terminal hears the problems.
    if (entry.kind !== 'compile' && entry.level !== 'info') toTerminal(entry);
  },
  reload: () => reload('the problems panel asked'),
});

/** Whether the app drew anything: not when its first module failed (the boot guard's line is not the app). */
const appRuns = (): boolean => {
  const base = rootElement();
  const first = base?.firstElementChild;
  return !!first && !(first.tagName === 'P' && first.getAttribute('role') === 'alert');
};

/** When the app could not start at all, the list opens by itself on a wider window (there is nothing else to see); on a phone the pill pulses, and a tap opens it. */
function openWhenBroken(): void {
  const check = () => {
    if (!appRuns() && box.entries().some((e) => e.level === 'error')) box.announce();
  };
  if (document.readyState === 'complete') setTimeout(check, 150);
  else addEventListener('load', () => setTimeout(check, 150), { once: true });
}

// ---- the live channel ----------------------------------------------------------------------------

let session: string | null = null;
/** The dev server restarted while the build fails: the page keeps what it runs until a build compiles. */
let stale = false;
let queue: Promise<void> = Promise.resolve();

async function update(message: Extract<Message, { type: 'update' }>): Promise<void> {
  const started = performance.now();
  try {
    await Promise.all(message.modules.map((url) => import(url)));
    const applied = applyUpdate(message.views);
    if (!applied.ok) {
      reload(applied.reason);
      return;
    }
    // The save compiled and is applied: what the old code said goes with it.
    box.setCompile([], message.warnings ?? []);
    box.clearPage();
    const ms = Math.round(performance.now() - started);
    box.setBuild({
      label: 'Updated',
      time: Date.now(),
      files: message.files,
      ms: message.ms + ms,
      errors: 0,
    });
    box.say(
      `Updated ${applied.rebuilt} view${applied.rebuilt === 1 ? '' : 's'} · ${message.ms + ms} ms`,
    );
    console.info(
      `[bloom] updated ${applied.rebuilt} view(s): server ${message.ms} ms, page ${ms} ms`,
    );
    document.documentElement.dataset.bloomRev = String(message.rev);
  } catch (error) {
    consoleError('[bloom] the update could not be applied', error);
    box.report('update', 'error', error, 'The update could not be applied');
  }
}

function handle(message: Message): void {
  switch (message.type) {
    case 'hello':
      if (session !== null && session !== message.session) {
        if (message.problems.length === 0) {
          reload('the dev server restarted');
          return;
        }
        // A restart whose build fails: the page keeps running its last good build, under the problems.
        stale = true;
      }
      session = message.session;
      box.setCompile(message.problems, message.warnings ?? []);
      box.setBuild({
        label: message.problems.length ? 'Build failed' : 'Built',
        time: Date.now(),
        files: message.files,
        errors: message.problems.length,
      });
      if (message.problems.length) openWhenBroken();
      return;
    case 'update':
      if (stale) {
        queue = queue.then(() => reload('the dev server restarted'));
        return;
      }
      queue = queue.then(() => update(message));
      return;
    case 'reload':
      queue = queue.then(() => reload(message.reason));
      return;
    case 'error':
      box.setCompile(message.problems, message.warnings ?? []);
      box.setBuild({
        label: 'Build failed',
        time: Date.now(),
        files: message.files,
        errors: message.problems.length,
      });
      openWhenBroken();
      return;
  }
}

addEventListener('error', (event) => {
  box.report('runtime', 'error', event.error ?? event.message);
  openWhenBroken();
});
addEventListener('unhandledrejection', (event) => box.report('rejection', 'error', event.reason));
const consoleError = console.error.bind(console);
const consoleWarn = console.warn.bind(console);
console.error = (...args: unknown[]) => {
  consoleError(...args);
  box.report('console', 'error', args);
};
console.warn = (...args: unknown[]) => {
  consoleWarn(...args);
  box.report('console', 'warning', args);
};
// The page's logs, under Logs (the dev tools' own `[bloom]` lines are not the app's).
for (const name of ['log', 'info', 'debug'] as const) {
  const original = console[name].bind(console);
  console[name] = (...args: unknown[]) => {
    original(...args);
    if (typeof args[0] === 'string' && args[0].startsWith('[bloom]')) return;
    box.report('console', 'info', args, `console.${name}`);
  };
}
// What an `ErrorBoundary` caught: the app goes on, its fallback drawn (`error-boundary.ts`).
(globalThis as { __bloomDevReport?: (error: unknown) => void }).__bloomDevReport = (error) =>
  box.report('boundary', 'error', error);

restorePlace();
const source = new EventSource('/@dev/events');
source.onmessage = (message) => handle(JSON.parse(message.data) as Message);

// In an editor's live preview (a frame), what the editor asks of the page (`preview.ts`).
if (window.parent !== window) void import('/@dev/preview.js');

// The inspector (Alt+Shift+I; Alt+click opens a node's source), once the page has drawn.
addEventListener('load', () => {
  setTimeout(() => void import('/@dev/inspector.js'), 0);
});
