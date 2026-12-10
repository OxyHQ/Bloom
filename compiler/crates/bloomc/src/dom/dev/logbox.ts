// The dev page's problems (`bloom dev web`), as a panel in a corner that never covers the app: a
// small pill with the counts alone (errors red, warnings yellow; no message, no toast, and out of
// the way while the app shows a menu, a popover, a sheet or a dialog); a click, or Alt+Shift+E,
// opens the list (a sheet on a phone, a card on a wider window); Esc puts it away.
//
// What it lists: the compiler's errors and warnings (code, message, `file:line:column`, the frame
// with its caret, the help and the docs link), the page's uncaught errors and unhandled
// rejections (their stack read back to the `.bloom` lines by `/@dev/origin`), what an
// `ErrorBoundary` caught, an update that could not be applied, and the console (`console.error`,
// `console.warn`, and `console.log`/`info`/`debug` under Logs). The same message again is a count,
// so a loop never floods it. Each entry copies (Markdown, ready for an issue or a chat), opens its
// source in the editor and is dismissed; Copy all, Clear, Dismiss all, filters with their counts, a
// search, a pause for the console, the build's status and the keyboard (↑/↓, Enter, c, Esc). The
// compiler's entries leave when the next save compiles, the page's errors when that save is applied.
//
// Its own UI: a shadow root with its own styles (the app's CSS does not reach it), in the top layer
// (a manual popover) where the browser has one. Only the dev server serves it.

import { keys } from './keys.js';

export interface Problem {
  file: string;
  line: number;
  column: number;
  code: string;
  severity?: string;
  message: string;
  frame: string;
  help?: string;
  docs?: string;
}

export type Kind = 'compile' | 'runtime' | 'rejection' | 'boundary' | 'console' | 'update';
/** `info` is a console log: listed under Logs, never counted on the pill. */
export type Level = 'error' | 'warning' | 'info';
export type Filter = 'all' | 'errors' | 'warnings' | 'logs';

/** Where a line of a stack was written, as `/@dev/origin` reads it back. */
export interface Source {
  file: string;
  line: number;
  column: number;
  frame: string;
}

export interface StackLine {
  name: string;
  url: string;
  line: number;
  column: number;
  /** The module's id (`Sources/Shell/Home.bloom`), when the line is one of the page's modules. */
  module: string | null;
  source?: Source | null;
}

export interface Entry {
  readonly key: string;
  readonly kind: Kind;
  readonly level: Level;
  readonly title: string;
  readonly message: string;
  readonly code: string;
  /** `file:line:column` relative to the project, what the editor opens. */
  origin: string;
  frame: string;
  readonly help: string;
  readonly docs: string;
  readonly stack: StackLine[];
  count: number;
  /** The order it last happened in. */
  at: number;
  /** When it last happened (`Date.now()`). */
  time: number;
  /** Its stack is shown. */
  open: boolean;
}

/** The last build, for the line at the top of the panel. */
export interface Build {
  label: string;
  time: number;
  /** The app's `.bloom` modules. */
  files?: number;
  ms?: number;
  errors: number;
}

export interface Hooks {
  openInEditor(origin: string): void | Promise<void>;
  /** A stack line at its source; `null` when it is not one of the project's. */
  resolve?(line: StackLine): Promise<Source | null>;
  copy?(text: string): Promise<void>;
  /** Told once per new entry, and again at 10, 100, 1000… repeats (the terminal's copy). */
  onNew?(entry: Entry): void;
  reload?(): void;
}

export interface LogBox {
  readonly host: HTMLElement;
  readonly expanded: boolean;
  /** The console is not being listed (the Pause button). */
  readonly paused: boolean;
  /** The compiler's problems now: they replace the last ones. */
  setCompile(errors: Problem[], warnings: Problem[]): void;
  setBuild(build: Build): void;
  /** A problem of the page's own; a console one is dropped while paused. */
  report(kind: Exclude<Kind, 'compile'>, level: Level, value: unknown, title?: string): void;
  /** The page's errors and warnings go: the code that made them was replaced. Logs stay. */
  clearPage(): void;
  /** Every entry of the page's, logs too. */
  clear(): void;
  dismiss(key: string): void;
  /** The page's entries the filter shows. */
  dismissAll(): void;
  setFilter(filter: Filter): void;
  setQuery(query: string): void;
  setPaused(paused: boolean): void;
  expand(focus?: boolean): void;
  /** Opens the list on a wider window; on a phone it only pulses the pill: the sheet would take the page. */
  announce(): void;
  collapse(): void;
  toggle(): void;
  entries(): Entry[];
  /** The entries the filter and the search show. */
  shown(): Entry[];
  /** Every entry as Markdown: what Copy all copies. */
  markdown(): string;
  /** A line of status (`Updated 2 views · 31 ms`) said to assistive technology; nothing is drawn over the page for it. */
  say(text: string): void;
  /** Draws what changed now, instead of at the next frame. */
  flush(): void;
  destroy(): void;
}

/** The page's own errors and warnings kept at most, and its logs: the oldest goes first. */
const MAX_PROBLEMS = 50;
const MAX_LOGS = 100;
/** The stack lines of an entry read back to their source. */
const MAX_RESOLVED = 12;
/** Below this width the list is a sheet at the bottom; above it a card in the corner. */
const PHONE = 640;
const STORE = 'bloom-dev:logbox';

// ---- what an entry says ------------------------------------------------------------------------

const format = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.message || value.name;
  if (value === undefined) return 'undefined';
  try {
    const text = JSON.stringify(value);
    return text === undefined
      ? String(value)
      : text.length > 2000
        ? `${text.slice(0, 2000)}…`
        : text;
  } catch {
    return String(value);
  }
};

/** A console call's words: `%s`, `%d`, `%i`, `%f`, `%o`, `%O` and `%c` as the console reads them. */
export function consoleText(args: readonly unknown[]): string {
  const rest = [...args];
  let head = '';
  if (typeof rest[0] === 'string' && /%[sdifoOc]/.test(rest[0])) {
    const pattern = rest.shift() as string;
    head = pattern.replace(/%([sdifoOc%])/g, (all, letter: string) => {
      if (letter === '%') return '%';
      if (rest.length === 0) return all;
      const value = rest.shift();
      if (letter === 'c') return '';
      if (letter === 'd' || letter === 'i') return String(Number.parseInt(String(value), 10));
      if (letter === 'f') return String(Number(value));
      return format(value);
    });
  }
  return [head, ...rest.map(format)].filter((part) => part !== '').join(' ');
}

/** `url:line:column` read from its end (no backtracking regex: a stack line is any text a page throws). */
function stackLocation(text: string): { url: string; line: number; column: number } | null {
  const last = text.lastIndexOf(':');
  const prev = last > 0 ? text.lastIndexOf(':', last - 1) : -1;
  if (prev <= 0) return null;
  const line = text.slice(prev + 1, last);
  const column = text.slice(last + 1);
  if (!/^\d+$/.test(line) || !/^\d+$/.test(column)) return null;
  return { url: text.slice(0, prev), line: Number(line), column: Number(column) };
}

/** A V8 line (`at name (url:1:2)`, `at url:1:2`) or a Firefox and Safari one (`name@url:1:2`). */
function stackLine(
  raw: string,
): { name: string; url: string; line: number; column: number } | null {
  const text = raw.trim();
  if (text.startsWith('at ')) {
    const rest = text.slice(3).trimStart();
    const open = rest.indexOf(' (');
    if (open >= 0 && rest.endsWith(')')) {
      const at = stackLocation(rest.slice(open + 2, -1));
      return at && { name: rest.slice(0, open).trim(), ...at };
    }
    const at = stackLocation(rest.endsWith(')') ? rest.slice(0, -1) : rest);
    return at && { name: '', ...at };
  }
  const sign = text.indexOf('@');
  if (sign < 0) return null;
  const at = stackLocation(text.slice(sign + 1));
  return at && { name: text.slice(0, sign).trim(), ...at };
}

/** What comes before a URL's query or fragment. */
const beforeQuery = (path: string): string => {
  const cut = path.search(/[?#]/);
  return cut < 0 ? path : path.slice(0, cut);
};

/** The lines of a V8, Firefox or Safari stack. */
export function parseStack(stack: string, origin = globalThis.location?.origin ?? ''): StackLine[] {
  const lines: StackLine[] = [];
  for (const text of stack.split('\n')) {
    const parsed = stackLine(text);
    if (!parsed || parsed.url === '') continue;
    const { name, url, line, column } = parsed;
    let module: string | null = null;
    const path = url.startsWith(origin) ? url.slice(origin.length) : url;
    if (path.startsWith('/@m/')) {
      try {
        module = decodeURIComponent(beforeQuery(path.slice(4)));
      } catch {
        module = beforeQuery(path.slice(4));
      }
    }
    lines.push({ name, url, line, column, module });
  }
  return lines;
}

/** A line of Bloom's runtime or tools (or the browser's), not of the project: a framework frame. */
export const isFramework = (line: StackLine): boolean => {
  const module = line.module;
  return (
    module === null ||
    module.startsWith('@rt/') ||
    module.startsWith('@dev/') ||
    module.startsWith('.bloom/dom/') ||
    module === 'entry.ts'
  );
};

/** The compiler's frame without what the entry shows on its own: the heading, the `-->`, the help and the docs. */
export function codeOnly(frame: string): string {
  const lines = frame.split('\n');
  if (/^(error|warning)\[/.test(lines[0] ?? '')) lines.shift();
  const kept = lines.filter(
    (l) =>
      !l.trimStart().startsWith('-->') &&
      !l.startsWith('help: ') &&
      !l.trimStart().startsWith('= docs: '),
  );
  const blank = (l: string | undefined) => l !== undefined && /^\s*\|?\s*$/.test(l);
  while (blank(kept[0])) kept.shift();
  while (blank(kept[kept.length - 1])) kept.pop();
  return kept.join('\n');
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const clock = (time: number) => {
  const d = new Date(time);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};

const KIND_TITLE: Record<Kind, string> = {
  compile: 'Compile error',
  runtime: 'Uncaught error',
  rejection: 'Unhandled rejection',
  boundary: 'Caught by an ErrorBoundary',
  console: 'console.error',
  update: 'The update could not be applied',
};

const where = (l: StackLine) =>
  l.source
    ? `${l.source.file}:${l.source.line}:${l.source.column}`
    : l.module
      ? `${l.module} (generated ${l.line}:${l.column})`
      : `${l.url}:${l.line}:${l.column}`;

const fence = (text: string) => {
  const ticks = text.includes('```') ? '````' : '```';
  return `${ticks}\n${text}\n${ticks}`;
};

/** An entry as Markdown: the message, the place, the code frame, the help and the stack, ready for an issue or a chat. */
export function entryMarkdown(entry: Entry): string {
  const count = entry.count > 1 ? ` (×${entry.count})` : '';
  const parts = [
    `### ${entry.title}${entry.code ? ` [${entry.code}]` : ''}${count}`,
    entry.message.includes('\n') ? fence(entry.message) : entry.message,
  ];
  if (entry.origin) parts.push(`at \`${entry.origin}\``);
  if (entry.frame) parts.push(fence(entry.frame));
  if (entry.help) parts.push(`help: ${entry.help}`);
  if (entry.docs) parts.push(`docs: ${entry.docs}`);
  if (entry.stack.length)
    parts.push(
      fence(entry.stack.map((l) => `at ${l.name ? `${l.name} ` : ''}(${where(l)})`).join('\n')),
    );
  return parts.join('\n\n');
}

/** Kept for callers of the earlier name. */
export const entryText = entryMarkdown;

const matches = (entry: Entry, filter: Filter, query: string): boolean => {
  if (filter === 'errors' && entry.level !== 'error') return false;
  if (filter === 'warnings' && entry.level !== 'warning') return false;
  if (filter === 'logs' && entry.kind !== 'console') return false;
  if (!query) return true;
  const q = query.toLowerCase();
  return [entry.title, entry.message, entry.code, entry.origin, entry.help].some((t) =>
    t.toLowerCase().includes(q),
  );
};

// ---- how it looks ------------------------------------------------------------------------------

const DARK = `
  --bg: #1c1c1f; --fg: #f4f4f5; --muted: #a1a1aa; --card: #27272b; --line: rgba(255, 255, 255, 0.1);
  --error: #ff7a6e; --error-soft: rgba(255, 122, 110, 0.14); --warn: #ffc94d; --warn-soft: rgba(255, 201, 77, 0.14);
  --info: #a1a1aa; --info-soft: rgba(255, 255, 255, 0.08);
  --link: #7aa7ff; --code-bg: #141416; --pill: rgba(63, 63, 70, 0.94); --shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
  --field: #141416; --selected: #3f3f46;
  color-scheme: dark;
`;

const STYLE = `
:host { all: initial; }
* { box-sizing: border-box; margin: 0; }
.box {
  --bg: #ffffff; --fg: #18181b; --muted: #63636b; --card: #f4f4f5; --line: rgba(0, 0, 0, 0.09);
  --error: #d92d20; --error-soft: rgba(217, 45, 32, 0.1); --warn: #a15c07; --warn-soft: rgba(234, 170, 8, 0.16);
  --info: #52525b; --info-soft: rgba(0, 0, 0, 0.06);
  --link: #1d5bd6; --code-bg: #ececef; --pill: rgba(24, 24, 27, 0.92); --pill-fg: #fafafa;
  --pill-error: #ff7a6e; --pill-warn: #ffc94d; --shadow: 0 8px 32px rgba(0, 0, 0, 0.18), 0 1px 3px rgba(0, 0, 0, 0.12);
  --field: #ffffff; --selected: #e4e4e7; --target: 32px;
  display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
  font: 14px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: var(--fg);
  -webkit-font-smoothing: antialiased; color-scheme: light;
}
@media (prefers-color-scheme: dark) { :host(:not([data-scheme='light'])) .box { ${DARK} } }
:host([data-scheme='dark']) .box { ${DARK} }
/* A finger: every control at least 44 px. */
:host([data-touch]) .box { --target: 44px; }
:host([data-mode='sheet']) .box { align-items: stretch; }
button, input { font: inherit; color: inherit; }
button { background: none; border: 0; padding: 0; cursor: pointer; }
button:focus-visible, a:focus-visible, input:focus-visible, .entry:focus-visible {
  outline: 2px solid var(--link); outline-offset: 2px;
}
[hidden] { display: none !important; }
.title:focus { outline: none; }
svg { width: 16px; height: 16px; flex: none; }

/* The status line is only said (a live region of no size): nothing of the dev page is drawn over the app but the pill. */
.status {
  position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; pointer-events: none;
}
/* The host takes no press (its inline style): the pill and the panel are the only parts the page is blocked by. */
.pill, .panel { pointer-events: auto; }
/* The pill is the counts alone, a small badge in the corner: the messages are in the list it opens, never over the app. */
.pill {
  display: flex; align-items: center; gap: 8px; min-height: 28px;
  padding: 4px 10px; border-radius: 999px; background: var(--pill); color: var(--pill-fg); font-size: 13px;
}
.pill .counts { display: flex; align-items: center; gap: 8px; flex: none; font-weight: 600; font-variant-numeric: tabular-nums; }
.pill .count { display: flex; align-items: center; gap: 4px; }
.pill .count.error { color: var(--pill-error); }
.pill .count.warning { color: var(--pill-warn); }
.pill svg { width: 14px; height: 14px; }

.panel {
  display: flex; flex-direction: column; width: min(clamp(380px, 38vw, 620px), calc(100vw - 24px));
  max-height: min(78vh, 760px); background: var(--bg); border-radius: 20px; box-shadow: var(--shadow);
  overflow: hidden; border: 1px solid var(--line);
}
:host([data-mode='sheet']) .panel {
  width: 100%; max-height: 78dvh; border-radius: 20px 20px 0 0; border-width: 1px 0 0;
  padding: 0 env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
}
/* A landscape phone: the sheet takes most of the little height there is. */
@media (max-height: 480px) { :host([data-mode='sheet']) .panel { max-height: 92dvh; } }

.bar { display: flex; align-items: center; gap: 4px; padding: 10px 8px 6px 16px; flex: none; min-width: 0; }
.title { display: flex; align-items: baseline; gap: 8px; flex: 1; min-width: 0; font-weight: 650; font-size: 15px; }
.title .sub { font-weight: 450; font-size: 13px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.build { padding: 0 16px 8px; font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--muted); flex: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.build.failed { color: var(--error); }
.tool {
  display: flex; align-items: center; justify-content: center; gap: 6px; min-height: var(--target); min-width: var(--target);
  padding: 4px 10px; border-radius: 999px; font-size: 13px; color: var(--muted); white-space: nowrap; flex: none;
}
.tool:hover { background: var(--card); color: var(--fg); }
.tool[aria-pressed='true'] { background: var(--selected); color: var(--fg); }
.tool.icon { padding: 4px; }
/* The panel's actions: a row under the bar on a wide window, behind "More" on a phone. */
.actions-bar { display: flex; flex-wrap: wrap; gap: 4px; padding: 0 8px 8px 12px; flex: none; }
.more { display: none; }
:host([data-mode='sheet']) .more { display: flex; }
:host([data-mode='sheet']) .actions-bar:not(.open) { display: none; }
.filters { display: flex; gap: 4px; padding: 0 12px 8px; overflow-x: auto; flex: none; scrollbar-width: none; overscroll-behavior-x: contain; }
.filters::-webkit-scrollbar { display: none; }
.filter { display: flex; align-items: center; gap: 6px; min-height: var(--target); padding: 4px 12px; border-radius: 999px; font-size: 13px; color: var(--muted); border: 1px solid var(--line); white-space: nowrap; flex: none; }
.filter[aria-pressed='true'] { background: var(--fg); color: var(--bg); border-color: var(--fg); }
.filter .n { font-variant-numeric: tabular-nums; opacity: 0.8; }
.search { display: flex; padding: 0 12px 10px; flex: none; border-bottom: 1px solid var(--line); }
.search input {
  flex: 1; min-width: 0; min-height: var(--target); padding: 4px 12px; border-radius: 10px; border: 1px solid var(--line);
  background: var(--field); font-size: 14px; outline-offset: 0;
}
.list { display: flex; flex-direction: column; gap: 8px; padding: 8px; overflow: auto; min-height: 0; flex: 1; list-style: none; overscroll-behavior: contain; }
.empty { padding: 24px 16px; color: var(--muted); text-align: center; }
.entry { display: flex; flex-direction: column; gap: 6px; padding: 12px; border-radius: 12px; background: var(--card); min-width: 0; }
.entry .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.entry .tags { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px; font-weight: 600; min-width: 0; }
.time { font: 11.5px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--muted); flex: none; }
.badge { display: flex; align-items: center; gap: 4px; padding: 2px 8px 2px 6px; border-radius: 999px; }
.error .badge { background: var(--error-soft); color: var(--error); }
.warning .badge { background: var(--warn-soft); color: var(--warn); }
.info .badge { background: var(--info-soft); color: var(--info); }
.code { font: 600 12px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--muted); }
.repeat { padding: 1px 7px; border-radius: 999px; background: var(--line); color: var(--fg); font-variant-numeric: tabular-nums; }
.message { font-weight: 600; white-space: pre-wrap; overflow-wrap: anywhere; }
.info .message { font-weight: 450; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }
.where { align-self: flex-start; min-height: 24px; color: var(--link); font: 12.5px ui-monospace, SFMono-Regular, Menlo, monospace; text-align: start; overflow-wrap: anywhere; }
.where:hover { text-decoration: underline; }
/* A code frame scrolls inside itself: never wider than the entry. */
pre {
  font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre; overflow-x: auto; max-width: 100%;
  padding: 8px 10px; border-radius: 8px; background: var(--code-bg); tab-size: 2;
}
.help { font-size: 13px; overflow-wrap: anywhere; }
.help b { color: var(--muted); font-weight: 600; }
.docs { color: var(--link); font-size: 13px; align-self: flex-start; }
.stack-toggle { align-self: flex-start; display: flex; align-items: center; gap: 4px; min-height: 28px; font-size: 12.5px; color: var(--muted); }
.stack-toggle::before { content: '▸'; transition: transform 120ms; }
.stack-toggle[aria-expanded='true']::before { transform: rotate(90deg); }
.stack { display: flex; flex-direction: column; gap: 2px; list-style: none; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; min-width: 0; }
.stack button { text-align: start; color: var(--link); overflow-wrap: anywhere; min-height: 24px; }
.stack .lib { color: var(--muted); overflow-wrap: anywhere; }
.frames { align-self: flex-start; font-size: 12px; color: var(--link); min-height: 28px; }
.entry-actions { display: flex; gap: 4px; flex-wrap: wrap; padding-top: 2px; }
.entry-actions .tool { border: 1px solid var(--line); }
.foot { padding: 8px 16px 10px; font-size: 12px; color: var(--muted); border-top: 1px solid var(--line); flex: none; }
:host([data-touch]) .foot { display: none; }
kbd { font: 11px ui-monospace, SFMono-Regular, Menlo, monospace; padding: 1px 5px; border-radius: 4px; border: 1px solid var(--line); }
@media (prefers-reduced-motion: no-preference) {
  .panel { animation: rise 160ms ease-out; }
  @keyframes rise { from { opacity: 0; transform: translateY(8px); } }
  /* A new error while the list is closed: the pill pulses, it never opens by itself on a phone. */
  .pill.pulse { animation: pulse 600ms ease-out 2; }
  @keyframes pulse { 50% { transform: scale(1.06); box-shadow: 0 0 0 6px var(--error-soft); } }
}
`;

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICONS: Record<string, string> = {
  error:
    'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm2.47 3.97a.75.75 0 0 1 0 1.06L9.06 8l1.41 1.47a.75.75 0 1 1-1.06 1.06L8 9.06l-1.47 1.47a.75.75 0 0 1-1.06-1.06L6.94 8 5.47 6.53a.75.75 0 0 1 1.06-1.06L8 6.94l1.47-1.47a.75.75 0 0 1 1 0Z',
  warning:
    'M7.13 2.5a1 1 0 0 1 1.74 0l5.6 9.75a1 1 0 0 1-.87 1.5H2.4a1 1 0 0 1-.87-1.5l5.6-9.75ZM8 5.5a.75.75 0 0 0-.75.75v3a.75.75 0 0 0 1.5 0v-3A.75.75 0 0 0 8 5.5Zm0 6.75a.85.85 0 1 0 0-1.7.85.85 0 0 0 0 1.7Z',
  info: 'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm0 3.25a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8ZM7.25 7.5a.75.75 0 0 1 1.5 0v3.75a.75.75 0 0 1-1.5 0V7.5Z',
  minimize: 'M3.5 8a.75.75 0 0 1 .75-.75h7.5a.75.75 0 0 1 0 1.5h-7.5A.75.75 0 0 1 3.5 8Z',
  more: 'M3.5 9.25a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5Zm4.5 0a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5Zm4.5 0a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5Z',
};

function icon(name: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'currentColor');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', ICONS[name] ?? '');
  path.setAttribute('fill-rule', 'evenodd');
  svg.append(path);
  return svg;
}

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { class?: string; text?: string; attrs?: Record<string, string> } = {},
  ...children: (Node | string | null | false)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (props.class) e.className = props.class;
  if (props.text !== undefined) e.textContent = props.text;
  if (props.attrs) for (const [k, v] of Object.entries(props.attrs)) e.setAttribute(k, v);
  for (const child of children) if (child) e.append(child);
  return e;
}

const button = (text: string, attrs: Record<string, string> = {}, cls = 'tool') =>
  h('button', { class: cls, text, attrs: { type: 'button', ...attrs } });

/** A shortcut as `<kbd>`s: one per key elsewhere, one glyph run on a Mac (`⌥⇧E`). */
const kbd = (combo: string) => h('kbd', { text: keys(combo) });

/** What a reload keeps: the filters and the pause, never whether the list was open (every load starts with the pill alone). */
interface Kept {
  filter?: Filter;
  paused?: boolean;
  framework?: boolean;
}

const readKept = (): Kept => {
  try {
    return JSON.parse(sessionStorage.getItem(STORE) ?? '{}') as Kept;
  } catch {
    return {};
  }
};

// ---- the panel ---------------------------------------------------------------------------------

export function createLogBox(hooks: Hooks): LogBox {
  const kept = readKept();
  const host = document.createElement('bloom-dev-logbox');
  host.setAttribute('data-bloom-dev', '');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = STYLE;
  const box = h('div', { class: 'box' });
  shadow.append(style, box);

  const status = h('div', { class: 'status', attrs: { role: 'status', 'aria-live': 'polite' } });
  status.hidden = true;
  const pill = h('button', {
    class: 'pill',
    attrs: {
      type: 'button',
      'aria-expanded': 'false',
      'aria-controls': 'bloom-dev-problems',
      title: `Problems (${keys('Alt+Shift+E')})`,
    },
  });

  // The bar: the title, Copy all, More (a phone's other actions) and Minimize.
  const heading = h('h2', {
    class: 'title',
    attrs: { id: 'bloom-dev-problems-title', tabindex: '-1' },
  });
  const copyAllButton = button('Copy all', { title: 'Copy every entry as Markdown' });
  const moreButton = h(
    'button',
    {
      class: 'tool icon more',
      attrs: {
        type: 'button',
        'aria-label': 'More actions',
        'aria-expanded': 'false',
        'aria-controls': 'bloom-dev-actions',
      },
    },
    icon('more'),
  );
  const minimizeButton = h(
    'button',
    {
      class: 'tool icon',
      attrs: { type: 'button', 'aria-label': 'Minimize', title: 'Minimize (Esc)' },
    },
    icon('minimize'),
  );
  const build = h('div', { class: 'build', attrs: { 'aria-live': 'polite' } });
  build.hidden = true;
  const reloadButton = button('Reload', { title: 'Reload the page' });
  const pauseButton = button('Pause logs', { 'aria-pressed': 'false' });
  const frameworkButton = button('Framework frames', {
    'aria-pressed': 'false',
    title: "Show the stack lines of Bloom's runtime",
  });
  const clearButton = button('Clear', { title: "Clear the page's entries, logs too" });
  const dismissAllButton = button('Dismiss all', { title: 'Dismiss the entries shown' });
  const actionsBar = h(
    'div',
    {
      class: 'actions-bar',
      attrs: { id: 'bloom-dev-actions', role: 'group', 'aria-label': 'Actions' },
    },
    reloadButton,
    pauseButton,
    frameworkButton,
    clearButton,
    dismissAllButton,
  );
  const filterButtons: Record<Filter, HTMLButtonElement> = {
    all: button('', { 'aria-pressed': 'false' }, 'filter'),
    errors: button('', { 'aria-pressed': 'false' }, 'filter'),
    warnings: button('', { 'aria-pressed': 'false' }, 'filter'),
    logs: button('', { 'aria-pressed': 'false' }, 'filter'),
  };
  const filters = h(
    'div',
    { class: 'filters', attrs: { role: 'group', 'aria-label': 'Show' } },
    filterButtons.all,
    filterButtons.errors,
    filterButtons.warnings,
    filterButtons.logs,
  );
  const search = h('input', {
    attrs: {
      type: 'search',
      placeholder: 'Search',
      'aria-label': 'Search the problems',
      autocomplete: 'off',
      spellcheck: 'false',
    },
  });
  const list = h('ul', { class: 'list', attrs: { 'aria-labelledby': 'bloom-dev-problems-title' } });
  const foot = h(
    'div',
    { class: 'foot' },
    kbd('Up'),
    kbd('Down'),
    ' move · ',
    kbd('Enter'),
    ' stack · ',
    h('kbd', { text: 'c' }),
    ' copy · ',
    h('kbd', { text: 'Esc' }),
    ' minimizes · ',
    kbd('Alt+Shift+E'),
    ' shows and hides it',
  );
  const panel = h(
    'section',
    {
      class: 'panel',
      attrs: {
        id: 'bloom-dev-problems',
        role: 'dialog',
        'aria-modal': 'false',
        'aria-labelledby': 'bloom-dev-problems-title',
      },
    },
    h('div', { class: 'bar' }, heading, copyAllButton, moreButton, minimizeButton),
    build,
    actionsBar,
    filters,
    h('div', { class: 'search' }, search),
    list,
    foot,
  );
  panel.hidden = true;
  pill.hidden = true;
  box.append(status, pill, panel);

  // The host is placed by its own inline style: the app's CSS cannot move or hide it.
  Object.assign(host.style, {
    position: 'fixed',
    inset: 'auto',
    margin: '0',
    padding: '0',
    border: '0',
    background: 'transparent',
    overflow: 'visible',
    width: 'auto',
    height: 'auto',
    maxWidth: 'none',
    maxHeight: 'none',
    color: 'inherit',
    // The host and its box take no press: only the pill (collapsed) and the panel (open) do, so the page around them (the
    // box's gap, the status line over the pill, the host's own box) is the page's, whatever size the host takes.
    pointerEvents: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  const popover = typeof (host as { showPopover?: unknown }).showPopover === 'function';
  if (popover) host.setAttribute('popover', 'manual');
  else host.style.zIndex = '2147483646';

  let compile: Entry[] = [];
  const page = new Map<string, Entry>();
  let expanded = false;
  let lastErrors = 0;
  let pulseTimer: ReturnType<typeof setTimeout> | undefined;
  let filter: Filter = kept.filter ?? 'all';
  let query = '';
  let paused = kept.paused ?? false;
  let framework = kept.framework ?? false;
  let moreOpen = false;
  let lastBuild: Build | null = null;
  let scheduled = false;
  let statusTimer: ReturnType<typeof setTimeout> | undefined;
  let liftTimer: ReturnType<typeof setInterval> | undefined;
  let asideTimer: ReturnType<typeof setTimeout> | undefined;
  // Whether the app has a menu, a popover, a sheet or a dialog in front (the pill stands aside for it).
  let aside = false;
  let seq = 0;

  const keep = () => {
    try {
      sessionStorage.setItem(STORE, JSON.stringify({ filter, paused, framework }));
    } catch {
      // No storage (a private window, blocked site data): the panel starts as it always does.
    }
  };

  const rank: Record<Level, number> = { error: 0, warning: 1, info: 2 };
  const entries = (): Entry[] =>
    [...compile, ...[...page.values()].sort((a, b) => b.at - a.at)].sort(
      (a, b) => rank[a.level] - rank[b.level],
    );
  const shown = () => entries().filter((e) => matches(e, filter, query));

  const phone = () => (globalThis.innerWidth ?? 1024) < PHONE;
  const coarse = () => globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;

  // ---- where it sits: above a bar at the bottom of the window (a tab bar, a composer, a button) ----

  const measureLift = (): number => {
    const from = document.elementsFromPoint?.bind(document);
    if (!from || expanded) return 0;
    const width = globalThis.innerWidth;
    const height = globalThis.innerHeight;
    let top = height;
    for (const x of [width - 20, width - 140, width - 260]) {
      if (x < 0) continue;
      for (const e of from(x, height - 2)) {
        if (e === host || host.contains(e) || e === document.documentElement || e === document.body)
          continue;
        for (let at: Element | null = e; at && at !== document.body; at = at.parentElement) {
          const position = getComputedStyle(at).position;
          if (position === 'fixed' || position === 'sticky') {
            top = Math.min(top, at.getBoundingClientRect().top);
            break;
          }
        }
      }
    }
    return Math.max(0, Math.min(height - top, height / 2));
  };

  // ---- what the app put in front: a floating panel (a menu, a popover, a list), a sheet, a dialog ----

  const LAYERS = '.bl-floating:not(.bl-floating-out), [aria-modal="true"], dialog[open]';
  const appLayerOpen = () =>
    [...document.querySelectorAll(LAYERS)].some((e) => e !== host && e.getClientRects().length > 0);
  const lookAside = () => {
    const next = appLayerOpen();
    if (next === aside) return;
    aside = next;
    schedule();
  };
  // A press or a key opens and closes them: looked at once the frame has drawn, and again once a panel's entrance or exit is over.
  const onInteract = () => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(lookAside);
    clearTimeout(asideTimer);
    asideTimer = setTimeout(lookAside, 350);
  };

  const position = () => {
    lookAside();
    const sheet = expanded && phone();
    host.dataset.mode = sheet ? 'sheet' : 'corner';
    if (sheet || coarse()) host.dataset.touch = '';
    else delete host.dataset.touch;
    if (sheet) {
      Object.assign(host.style, { left: '0', right: '0', bottom: '0', top: 'auto' });
      return;
    }
    const lift = measureLift();
    Object.assign(host.style, {
      left: 'auto',
      top: 'auto',
      right: 'max(12px, env(safe-area-inset-right, 0px))',
      bottom: `calc(max(12px, env(safe-area-inset-bottom, 0px)) + ${Math.round(lift)}px)`,
    });
  };

  const syncScheme = () => {
    const scheme = document.documentElement.getAttribute('data-bloom-scheme');
    if (scheme === 'dark' || scheme === 'light') host.dataset.scheme = scheme;
    else delete host.dataset.scheme;
  };
  const schemeObserver =
    typeof MutationObserver === 'function' ? new MutationObserver(syncScheme) : null;
  schemeObserver?.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-bloom-scheme'],
  });
  syncScheme();

  const ensureShown = (raise: boolean) => {
    if (!host.isConnected) document.documentElement.append(host);
    if (!popover) return;
    const p = host as unknown as { showPopover(): void; hidePopover(): void };
    try {
      // Raised again over a popover or a dialog the app opened since.
      if (raise && host.matches(':popover-open')) p.hidePopover();
      if (!host.matches(':popover-open')) p.showPopover();
    } catch {
      // Not in the document yet, or the browser refused: it stays where it is.
    }
  };

  // ---- drawing -----------------------------------------------------------------------------------

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    const run = () => {
      if (scheduled) draw();
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
  };

  const open = (origin: string) => {
    if (origin) void hooks.openInEditor(origin);
  };

  const copy = async (text: string) => {
    if (hooks.copy) return hooks.copy(text);
    await navigator.clipboard?.writeText(text);
  };

  const flash = (b: HTMLButtonElement, text: string) => {
    const was = b.textContent;
    void copy(text).then(
      () => {
        b.textContent = 'Copied';
        setTimeout(() => {
          b.textContent = was;
        }, 1200);
      },
      () => {},
    );
  };

  const drawEntry = (entry: Entry): HTMLLIElement => {
    const item = h('li', {
      class: `entry ${entry.level}`,
      attrs: {
        tabindex: '-1',
        'data-key': entry.key,
        'aria-label': `${entry.title}: ${entry.message.split('\n')[0]}`,
      },
    });
    const head = h(
      'div',
      { class: 'head' },
      h(
        'span',
        { class: 'tags' },
        h('span', { class: 'badge' }, icon(entry.level), entry.title),
        entry.code ? h('span', { class: 'code', text: entry.code }) : null,
        entry.count > 1
          ? h('span', {
              class: 'repeat',
              text: `×${entry.count}`,
              attrs: { title: `${entry.count} times`, 'aria-label': `${entry.count} times` },
            })
          : null,
      ),
      h('time', {
        class: 'time',
        text: clock(entry.time),
        attrs: { datetime: new Date(entry.time).toISOString() },
      }),
    );
    item.append(head, h('p', { class: 'message', text: entry.message }));
    if (entry.origin) {
      const at = button(entry.origin, { title: 'Open in the editor' }, 'where');
      at.addEventListener('click', () => open(entry.origin));
      item.append(at);
    }
    if (entry.frame) item.append(h('pre', { text: entry.frame }));
    if (entry.help) item.append(h('p', { class: 'help' }, h('b', { text: 'help: ' }), entry.help));
    if (entry.docs)
      item.append(
        h('a', {
          class: 'docs',
          text: 'Read the docs',
          attrs: { href: entry.docs, target: '_blank', rel: 'noreferrer' },
        }),
      );
    if (entry.stack.length) {
      const id = `bloom-dev-stack-${entry.at}-${entry.kind}`;
      const toggle = button(
        `Stack (${entry.stack.length})`,
        { 'aria-expanded': String(entry.open), 'aria-controls': id },
        'stack-toggle',
      );
      toggle.addEventListener('click', () => {
        entry.open = !entry.open;
        draw();
      });
      item.append(toggle);
      if (entry.open) {
        const lines = h('ol', { class: 'stack', attrs: { id } });
        const hidden = entry.stack.filter(isFramework).length;
        for (const line of entry.stack) {
          if (!framework && isFramework(line)) continue;
          const label = `${line.name ? `${line.name} · ` : ''}${where(line)}`;
          if (line.source) {
            const origin = where(line);
            const b = button(label, { title: 'Open in the editor' }, '');
            b.addEventListener('click', () => open(origin));
            lines.append(h('li', {}, b));
          } else {
            lines.append(h('li', { class: 'lib', text: label }));
          }
        }
        item.append(lines);
        if (hidden) {
          const more = button(
            framework ? 'Hide framework frames' : `Show ${plural(hidden, 'framework frame')}`,
            {},
            'frames',
          );
          more.addEventListener('click', () => api.setFramework(!framework));
          item.append(more);
        }
      }
    }
    const actions = h('div', { class: 'entry-actions' });
    if (entry.origin) {
      const edit = button('Open in editor');
      edit.addEventListener('click', () => open(entry.origin));
      actions.append(edit);
    }
    const copyButton = button('Copy');
    copyButton.addEventListener('click', () => flash(copyButton, entryMarkdown(entry)));
    actions.append(copyButton);
    if (entry.kind !== 'compile') {
      const dismissButton = button('Dismiss');
      dismissButton.addEventListener('click', () => api.dismiss(entry.key));
      actions.append(dismissButton);
    }
    item.append(actions);
    return item;
  };

  const pulse = () => {
    pill.classList.remove('pulse');
    void pill.offsetWidth;
    pill.classList.add('pulse');
    clearTimeout(pulseTimer);
    pulseTimer = setTimeout(() => pill.classList.remove('pulse'), 1300);
  };

  const draw = () => {
    scheduled = false;
    const all = entries();
    const errors = all.filter((e) => e.level === 'error').length;
    const warnings = all.filter((e) => e.level === 'warning').length;
    const logs = all.filter((e) => e.kind === 'console').length;
    const problems = errors + warnings;
    if (errors > lastErrors && !expanded) pulse();
    lastErrors = errors;
    // The pill: the errors and the warnings, never the logs.
    pill.replaceChildren();
    const counts = h('span', { class: 'counts' });
    if (errors) counts.append(h('span', { class: 'count error' }, icon('error'), String(errors)));
    if (warnings)
      counts.append(h('span', { class: 'count warning' }, icon('warning'), String(warnings)));
    pill.append(counts);
    const summary = [
      errors ? plural(errors, 'error') : '',
      warnings ? plural(warnings, 'warning') : '',
    ]
      .filter(Boolean)
      .join(' and ');
    pill.setAttribute('aria-label', `Bloom: ${summary || 'no problems'}. Show the problems`);
    pill.setAttribute('aria-expanded', String(expanded));
    // The pill stands aside while the app shows a menu, a popover, a sheet or a dialog: it never covers what the app put in front.
    pill.hidden = expanded || problems === 0 || aside;
    // The panel.
    panel.hidden = !expanded;
    heading.replaceChildren('Problems', h('span', { class: 'sub', text: summary || 'none' }));
    if (lastBuild) {
      const b = lastBuild;
      build.hidden = false;
      build.classList.toggle('failed', b.errors > 0);
      build.textContent = [
        `${b.label} ${clock(b.time)}`,
        b.files !== undefined ? plural(b.files, 'module') : '',
        b.ms !== undefined ? `${b.ms} ms` : '',
        b.errors ? plural(b.errors, 'error') : 'no errors',
      ]
        .filter(Boolean)
        .join(' · ');
    }
    const counted: Record<Filter, [string, number]> = {
      all: ['All', all.length],
      errors: ['Errors', errors],
      warnings: ['Warnings', warnings],
      logs: ['Logs', logs],
    };
    for (const [name, b] of Object.entries(filterButtons) as [Filter, HTMLButtonElement][]) {
      const [label, n] = counted[name];
      b.replaceChildren(label, h('span', { class: 'n', text: String(n) }));
      b.setAttribute('aria-pressed', String(filter === name));
      b.setAttribute('aria-label', `${label}: ${n}`);
    }
    pauseButton.textContent = paused ? 'Logs paused' : 'Pause logs';
    pauseButton.setAttribute('aria-pressed', String(paused));
    frameworkButton.setAttribute('aria-pressed', String(framework));
    moreButton.setAttribute('aria-expanded', String(moreOpen));
    actionsBar.classList.toggle('open', moreOpen);
    copyAllButton.disabled = all.length === 0;
    clearButton.disabled = page.size === 0;
    const visible = all.filter((e) => matches(e, filter, query));
    dismissAllButton.disabled = !visible.some((e) => e.kind !== 'compile');
    // The list, keeping the entry that has the focus.
    const focused = (shadow.activeElement as HTMLElement | null)
      ?.closest?.('.entry')
      ?.getAttribute('data-key');
    list.replaceChildren(
      ...(visible.length
        ? visible.map(drawEntry)
        : [
            h('li', {
              class: 'empty',
              text: all.length
                ? 'Nothing matches the filter.'
                : 'No problems. The page runs its latest build.',
            }),
          ]),
    );
    if (focused)
      [...list.querySelectorAll<HTMLElement>('.entry')]
        .find((e) => e.dataset.key === focused)
        ?.focus();
    position();
    if (problems || expanded || !status.hidden) ensureShown(false);
    if (!expanded && problems && liftTimer === undefined) liftTimer = setInterval(position, 1000);
    if ((expanded || !problems) && liftTimer !== undefined) {
      clearInterval(liftTimer);
      liftTimer = undefined;
    }
  };

  // ---- the page's problems -----------------------------------------------------------------------

  const resolveStack = (entry: Entry) => {
    const resolve = hooks.resolve;
    if (!resolve) return;
    const wanted = entry.stack.filter((l) => !isFramework(l)).slice(0, MAX_RESOLVED);
    if (!wanted.length) return;
    void Promise.all(
      wanted.map((line) =>
        resolve(line).then(
          (source) => {
            line.source = source;
          },
          () => {
            line.source = null;
          },
        ),
      ),
    ).then(() => {
      const first = entry.stack.find((l) => l.source);
      if (first?.source && !entry.origin) {
        entry.origin = `${first.source.file}:${first.source.line}:${first.source.column}`;
        entry.frame = first.source.frame;
      }
      schedule();
    });
  };

  const entryElements = () => [...list.querySelectorAll<HTMLElement>('.entry')];

  const onKey = (event: KeyboardEvent) => {
    if (event.altKey && event.shiftKey && event.code === 'KeyE') {
      event.preventDefault();
      api.toggle();
    } else if (event.key === 'Escape' && expanded) {
      if (event.composedPath().includes(host)) event.stopPropagation();
      api.collapse();
    }
  };
  addEventListener('keydown', onKey, true);
  // A press anywhere but the panel puts the list away (the press still reaches the page: the host takes none).
  const onPressOutside = (event: PointerEvent) => {
    if (expanded && !event.composedPath().includes(host)) api.collapse();
  };
  addEventListener('pointerdown', onPressOutside, true);
  addEventListener('pointerup', onInteract, true);
  addEventListener('keyup', onInteract, true);

  // ↑/↓ between entries, Enter shows the stack, c copies: on the panel, never while typing.
  panel.addEventListener('keydown', (event) => {
    const target = event.composedPath()[0] as HTMLElement | undefined;
    if (target instanceof HTMLInputElement) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        entryElements()[0]?.focus();
      }
      return;
    }
    const items = entryElements();
    const current = target?.closest?.('.entry') as HTMLElement | null;
    const index = current ? items.indexOf(current) : -1;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next =
        event.key === 'ArrowDown' ? Math.min(index + 1, items.length - 1) : Math.max(index - 1, 0);
      items[next]?.focus();
      items[next]?.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    if (!current || target !== current) return;
    const entry = entries().find((e) => e.key === current.dataset.key);
    if (!entry) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      entry.open = !entry.open;
      draw();
    } else if (event.key === 'c' && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      void copy(entryMarkdown(entry));
      api.say('Copied');
    }
  });

  const onResize = () => schedule();
  addEventListener('resize', onResize);

  pill.addEventListener('click', () => api.expand(true));
  minimizeButton.addEventListener('click', () => api.collapse());
  moreButton.addEventListener('click', () => {
    moreOpen = !moreOpen;
    draw();
  });
  copyAllButton.addEventListener('click', () => flash(copyAllButton, api.markdown()));
  reloadButton.addEventListener('click', () => (hooks.reload ?? (() => location.reload()))());
  pauseButton.addEventListener('click', () => api.setPaused(!paused));
  frameworkButton.addEventListener('click', () => api.setFramework(!framework));
  clearButton.addEventListener('click', () => api.clear());
  dismissAllButton.addEventListener('click', () => api.dismissAll());
  for (const [name, b] of Object.entries(filterButtons) as [Filter, HTMLButtonElement][])
    b.addEventListener('click', () => api.setFilter(name));
  search.addEventListener('input', () => api.setQuery(search.value));

  const api: LogBox & { setFramework(on: boolean): void } = {
    host,
    get expanded() {
      return expanded;
    },
    get paused() {
      return paused;
    },
    setCompile(errors, warnings) {
      const now = Date.now();
      const old = new Map(compile.map((e) => [e.key, e]));
      const make = (p: Problem, level: Level): Entry => {
        const key = `compile:${level}:${p.file}:${p.line}:${p.column}:${p.code}:${p.message}`;
        return {
          key,
          kind: 'compile',
          level,
          title: level === 'error' ? 'Compile error' : 'Compile warning',
          message: p.message,
          code: p.code === 'dev' || p.code === 'runtime' ? '' : p.code,
          origin: p.line > 0 ? `${p.file}:${p.line}:${p.column}` : p.file,
          frame: codeOnly(p.frame),
          help: p.help ?? '',
          docs: p.docs ?? '',
          stack: [],
          count: 1,
          at: 0,
          // The same problem keeps the time it was first seen.
          time: old.get(key)?.time ?? now,
          open: false,
        };
      };
      compile = [
        ...errors.map((p) => make(p, 'error')),
        ...warnings.map((p) => make(p, 'warning')),
      ];
      schedule();
    },
    setBuild(next) {
      lastBuild = next;
      schedule();
    },
    report(kind, level, value, title) {
      if (kind === 'console' && paused) return;
      const message =
        kind === 'console' && Array.isArray(value)
          ? consoleText(value)
          : value instanceof Error
            ? value.message || value.name
            : format(value);
      const error =
        value instanceof Error
          ? value
          : Array.isArray(value)
            ? (value.find((v) => v instanceof Error) as Error | undefined)
            : undefined;
      const stack = error?.stack ? parseStack(error.stack) : [];
      const first = stack[0];
      const key = `${kind}:${level}:${title ?? ''}:${message}:${first ? `${first.url}:${first.line}:${first.column}` : ''}`;
      const known = page.get(key);
      seq += 1;
      if (known) {
        known.count += 1;
        known.at = seq;
        known.time = Date.now();
        if (/^1(0)+$/.test(String(known.count))) hooks.onNew?.(known);
        schedule();
        return;
      }
      const named = error?.name && error.name !== 'Error' ? error.name : '';
      const entry: Entry = {
        key,
        kind,
        level,
        title:
          title ??
          (kind === 'console'
            ? level === 'error'
              ? 'console.error'
              : level === 'warning'
                ? 'console.warn'
                : 'console.log'
            : kind === 'runtime' && named
              ? `Uncaught ${named}`
              : KIND_TITLE[kind]),
        message,
        code: '',
        origin: '',
        frame: '',
        help: '',
        docs: '',
        stack,
        count: 1,
        at: seq,
        time: Date.now(),
        open: false,
      };
      page.set(key, entry);
      // The oldest of its class goes when there are too many: a burst of logs never pushes out an error.
      const isLog = level === 'info';
      const sameClass = [...page.values()].filter((e) => (e.level === 'info') === isLog);
      if (sameClass.length > (isLog ? MAX_LOGS : MAX_PROBLEMS)) {
        const oldest = sameClass.sort((a, b) => a.at - b.at)[0];
        if (oldest) page.delete(oldest.key);
      }
      hooks.onNew?.(entry);
      resolveStack(entry);
      schedule();
      if (level !== 'info') ensureShown(true);
    },
    clearPage() {
      let changed = false;
      for (const [key, e] of page)
        if (e.level !== 'info') {
          page.delete(key);
          changed = true;
        }
      if (changed) schedule();
    },
    clear() {
      page.clear();
      schedule();
    },
    dismiss(key) {
      if (page.delete(key)) schedule();
    },
    dismissAll() {
      for (const e of shown()) page.delete(e.key);
      schedule();
    },
    setFilter(next) {
      filter = next;
      keep();
      draw();
    },
    setQuery(next) {
      query = next.trim();
      if (search.value.trim() !== query) search.value = next;
      schedule();
    },
    setPaused(next) {
      paused = next;
      keep();
      draw();
    },
    setFramework(next) {
      framework = next;
      keep();
      draw();
    },
    expand(focus = false) {
      expanded = true;
      keep();
      draw();
      ensureShown(true);
      if (focus) heading.focus();
    },
    announce() {
      if (phone()) {
        draw();
        pulse();
      } else api.expand();
    },
    collapse() {
      if (!expanded) return;
      const inside = shadow.activeElement !== null;
      expanded = false;
      moreOpen = false;
      keep();
      draw();
      if (inside && !pill.hidden) pill.focus();
    },
    toggle() {
      if (expanded) api.collapse();
      else api.expand(true);
    },
    entries,
    shown,
    markdown() {
      const all = entries();
      const errors = all.filter((e) => e.level === 'error').length;
      const warnings = all.filter((e) => e.level === 'warning').length;
      const head = `## Bloom dev: ${plural(errors, 'error')}, ${plural(warnings, 'warning')} (${globalThis.location?.href ?? ''})`;
      const b = lastBuild;
      const buildLine = b
        ? `Last build: ${b.label} at ${clock(b.time)}${b.files !== undefined ? `, ${plural(b.files, 'module')}` : ''}${b.ms !== undefined ? `, ${b.ms} ms` : ''}`
        : '';
      return [head, buildLine, ...all.map(entryMarkdown)].filter(Boolean).join('\n\n');
    },
    say(text) {
      // Said, not shown: the panel's build line holds the same, and the page is left alone.
      status.textContent = text;
      status.hidden = false;
      ensureShown(false);
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => {
        status.hidden = true;
        status.textContent = '';
      }, 2000);
    },
    flush() {
      draw();
    },
    destroy() {
      removeEventListener('keydown', onKey, true);
      removeEventListener('pointerdown', onPressOutside, true);
      removeEventListener('pointerup', onInteract, true);
      removeEventListener('keyup', onInteract, true);
      clearTimeout(asideTimer);
      clearTimeout(pulseTimer);
      removeEventListener('resize', onResize);
      schemeObserver?.disconnect();
      clearInterval(liftTimer);
      clearTimeout(statusTimer);
      host.remove();
    },
  };
  return api;
}
