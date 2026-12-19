// bun scripts/modifier-coverage-web.ts <dom output> <results.json>: the DOM half of scripts/probe-modifier-coverage.mjs. Each probe
// view `bloomc` emitted for the DOM renderer is mounted in jsdom over the runtime's own sources (`runtime/web/src`), and what it did
// with its modifier is recorded: the node's own handlers that ran (each `() => {}` or not), the modifiers the runtime warned do
// nothing on their node (`warnUnused`), and a throw.

import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const [output, results] = process.argv.slice(2).map((p) => resolve(p));
const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'runtime/web/src');

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'https://probe.test/',
  pretendToBeVisual: true,
});
const win = dom.window as unknown as Record<string, unknown>;
const g = globalThis as Record<string, unknown>;
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (key in g) continue;
  try {
    g[key] = win[key];
  } catch {
    // A getter jsdom refuses outside its window: not one the runtime reads.
  }
}
Object.assign(g, {
  window: dom.window,
  document: dom.window.document,
  navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement,
  Element: dom.window.Element,
  Node: dom.window.Node,
  requestAnimationFrame: (f: (t: number) => void) => setTimeout(() => f(0), 0),
  cancelAnimationFrame: (id: number) => clearTimeout(id),
});
// What jsdom lacks and the nodes read as they are built (a shell's width query, a list's observers).
const media = () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
});
win.matchMedia = media;
g.matchMedia = media;
g.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
g.IntersectionObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
};

type Call = { name: string; noop: boolean };
let calls: Call[] = [];
let warned: string[] = [];
const noop = (f: unknown) =>
  typeof f === 'function' && /^\(\)\s*=>\s*\{\s*\}$/.test(String(f).trim());

// A node's own modifiers are the handlers its element is given (`own`, `e.$own = …`): each is wrapped where it is set, so a call
// says which ran and whether it was `() => {}`.
const OWN = Symbol('own');
const descriptor: PropertyDescriptor = {
  configurable: true,
  get(this: Record<symbol, unknown>) {
    return this[OWN];
  },
  set(
    this: Record<symbol, unknown>,
    handlers: Record<string, (...a: unknown[]) => unknown> | undefined,
  ) {
    if (!handlers) {
      this[OWN] = handlers;
      return;
    }
    const wrapped: Record<string, unknown> = {};
    for (const [name, f] of Object.entries(handlers)) {
      if ((f as { $probe?: boolean }).$probe) {
        wrapped[name] = f;
        continue;
      }
      const isNoop = noop(f);
      const w = Object.assign(
        (...a: unknown[]) => {
          calls.push({ name, noop: isNoop });
          return f(...a);
        },
        { $probe: true },
      );
      wrapped[name] = w;
    }
    this[OWN] = wrapped;
  },
};
Object.defineProperty(dom.window.Element.prototype, '$own', descriptor);
console.warn = (...a: unknown[]) => {
  warned.push(a.map(String).join(' '));
};

// The probes, their imports pointed at the runtime's sources and at the standard library beside them.
const stage = `${output}-stage`;
rmSync(stage, { recursive: true, force: true });
mkdirSync(join(stage, 'Sources/Probe'), { recursive: true });
cpSync(join(output, 'std'), join(stage, 'std'), { recursive: true });
// The library's stub of the language's types has no value for the standard library's React path's `Embed`, which no probe draws.
const types = join(stage, 'std/Bloom/language/types.ts');
writeFileSync(types, `${readFileSync(types, 'utf8')}\nexport const Embed = (x: unknown) => x;\n`);
const point = (text: string) =>
  text
    // An import of types alone is no module to load.
    .replace(/^import \{ (?:type \w+(?:, )?)+ \} from [^;]+;$/gm, '')
    .replaceAll('"@oxy.so/bloom-language/dom/glyphs"', JSON.stringify(join(src, 'glyphs.ts')))
    .replaceAll('"@oxy.so/bloom-language/dom"', JSON.stringify(join(src, 'index.ts')))
    .replaceAll('"../../std/', `"${join(stage, 'std')}/`);
for (const f of readdirSync(join(output, 'Sources/Probe'))) {
  writeFileSync(
    join(stage, 'Sources/Probe', f),
    point(readFileSync(join(output, 'Sources/Probe', f), 'utf8')),
  );
}

const { mount } = await import(join(src, 'core.ts'));
const { forgetUnusedWarnings } = await import(join(src, 'modifiers.ts'));
const out: Record<string, { calls: Call[]; warned: string[]; error?: string }> = {};
for (const f of readdirSync(join(stage, 'Sources/Probe')).sort()) {
  const module = await import(join(stage, 'Sources/Probe', f));
  for (const [name, view] of Object.entries(module)) {
    const m = /^Probe(\d+)$/.exec(name);
    if (!m) continue;
    calls = [];
    warned = [];
    // The runtime warns once a page for each modifier and kind of node: each probe is read on its own.
    forgetUnusedWarnings();
    const host = document.body.appendChild(document.createElement('div'));
    let error: string | undefined;
    try {
      mount(view as never, host)?.();
    } catch (e) {
      error = String(e).slice(0, 200);
    }
    host.remove();
    out[m[1]] = { calls, warned, ...(error ? { error } : {}) };
  }
}
rmSync(stage, { recursive: true, force: true });
writeFileSync(results, JSON.stringify(out));
// Timers the probes started (an animation frame, a delay) are not waited for.
process.exit(0);
