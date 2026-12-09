// What the reveal drawer LOOKS like, read from the generated stylesheet for a given host: the real `AiChatShell` is built in jsdom at a window's width, the stylesheet the compiler ships
// (`styles.generated.ts`) is read through the cascade resolver (`cascade.ts`), and every property any matching rule sets on each part is resolved (inline variables of the shell included,
// custom properties resolved where they are declared, as a browser does). jsdom lays nothing out, so this is the declared look (what each part is told to be), not a measured one.
import { $signal, AiChatShell, m$navOpen, mount } from '../index';
import { STYLESHEET } from '../styles.generated';
import { matching, members, parseSheet, type Pseudo, type Sheet } from './cascade';

type Slots = Record<string, unknown>;

/** The modelled window: `(min-width: N)` and `(max-width: N)` against `width`, nothing else (no reduced motion, a fine pointer). */
export const windowEnv = (width: number) => ({
  supports: (condition: string) => !/^not\b/.test(condition.trim()),
  media: (query: string) => {
    const clean = query.replace(/\s+/g, '');
    if (clean.includes('prefers-reduced-motion')) return false;
    const conditions = [...clean.matchAll(/\((min|max)-width:([\d.]+)px\)/g)];
    if (!conditions.length) return !clean.includes('pointer:coarse');
    return conditions.every(([, kind, px]) =>
      kind === 'min' ? width >= Number(px) : width <= Number(px),
    );
  },
});

/** Installs a `matchMedia` for `width` (the shell asks it for `(min-width: 768px)`); returns the undo. */
export function window$(width: number): () => void {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(query);
    return {
      matches: min ? width >= Number(min[1]) : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}

export interface Built {
  shell: HTMLElement;
  nav: HTMLElement;
  pane: HTMLElement;
  shield: HTMLElement;
  veil: HTMLElement | null;
  open: (next: boolean) => Promise<void>;
  dispose: () => void;
}

/** The shell as an app builds it: `slots` is what the app passes `AiChatShell`, `bounded` the host (`app-shell-bounded`: a window-tall root; otherwise the document). */
export function build(slots: Slots, bounded: boolean): Built {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  const [isOpen, setOpen] = $signal(false);
  const dispose = mount(
    () => m$navOpen(AiChatShell('Page', slots as never), [isOpen, setOpen]),
    root,
  );
  const shell = root.querySelector('.bl-chat-shell') as HTMLElement;
  // `.id("app-shell-bounded")` on the shell is this attribute (the root's mode switch reads it)
  if (bounded) shell.setAttribute('data-bl-id', 'app-shell-bounded');
  return {
    shell,
    nav: shell.querySelector(':scope > .bl-chat-nav') as HTMLElement,
    pane: shell.querySelector(':scope > .bl-chat-pane') as HTMLElement,
    shield: shell.querySelector(':scope > .bl-chat-shield') as HTMLElement,
    veil: shell.querySelector(':scope > .bl-chat-pane > .bl-card-veil'),
    open: async (next) => {
      setOpen(next);
      await Promise.resolve();
      await Promise.resolve();
    },
    dispose,
  };
}

const sheets = new Map<number, Sheet>();
export const sheetAt = (width: number): Sheet => {
  let sheet = sheets.get(width);
  if (!sheet) {
    sheet = parseSheet(STYLESHEET, windowEnv(width));
    sheets.set(width, sheet);
  }
  return sheet;
};

/** A part of the shell, or one of its pseudo-elements. */
export interface Part {
  label: string;
  element: Element;
  pseudo?: Pseudo;
}

export const partsOf = (b: Built): Part[] => {
  const parts: Part[] = [
    { label: 'html', element: document.documentElement },
    { label: 'shell', element: b.shell },
    { label: 'shell::before', element: b.shell, pseudo: 'before' },
    { label: 'shell::after', element: b.shell, pseudo: 'after' },
    { label: 'nav', element: b.nav },
    { label: 'pane', element: b.pane },
    { label: 'pane::before', element: b.pane, pseudo: 'before' },
    { label: 'pane::after', element: b.pane, pseudo: 'after' },
    { label: 'shield', element: b.shield },
  ];
  if (b.veil) parts.push({ label: 'veil', element: b.veil });
  return parts;
};

/** Every property a matching rule sets on `part`, resolved as the cascade leaves it (custom properties are resolved where they are declared). */
export function lookOf(sheet: Sheet, part: Part): Map<string, string> {
  const out = new Map<string, string>();
  // The rules that match each element (and pseudo-element), matched once: the tree does not change while its look is
  // read, and matching every rule again for each property and each `var()` took the suite a minute.
  const matched = new Map<Element, Map<Pseudo, ReturnType<typeof matching>>>();
  const rulesOf = (element: Element, pseudo: Pseudo) => {
    let byPseudo = matched.get(element);
    if (!byPseudo) {
      byPseudo = new Map();
      matched.set(element, byPseudo);
    }
    let found = byPseudo.get(pseudo);
    if (!found) {
      found = matching(sheet, element, pseudo);
      byPseudo.set(pseudo, found);
    }
    return found;
  };
  const winner = (element: Element, pseudo: Pseudo, prop: string): string | undefined => {
    if (!pseudo && prop.startsWith('--')) {
      const inline = (element as HTMLElement).style?.getPropertyValue(prop);
      if (inline) return inline;
    }
    const hit = rulesOf(element, pseudo)
      .filter((m) => m.rule.decls.has(prop))
      .pop();
    return hit?.rule.decls.get(prop);
  };
  const custom = (element: Element, pseudo: Pseudo, name: string, depth = 0): string => {
    if (depth > 24) return '';
    const own = winner(element, pseudo, name);
    if (own !== undefined) return substitute(element, pseudo, own, depth + 1);
    const up = pseudo ? element : element.parentElement;
    return up ? custom(up, undefined, name, depth + 1) : '';
  };
  const substitute = (element: Element, pseudo: Pseudo, value: string, depth: number): string => {
    let text = value;
    for (let guard = 0; guard < 24 && text.includes('var('); guard++) {
      const next = text.replace(
        /var\((--[\w-]+)(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g,
        (_all, name: string, fallback?: string) => {
          const found = custom(element, pseudo, name, depth);
          return found !== '' ? found : (fallback ?? '').trim();
        },
      );
      if (next === text) break;
      text = next;
    }
    return text;
  };
  const names = new Set<string>();
  for (const m of rulesOf(part.element, part.pseudo))
    for (const k of m.rule.decls.keys()) names.add(k);
  if (!part.pseudo) {
    const style = (part.element as HTMLElement).style;
    for (let i = 0; i < (style?.length ?? 0); i++) names.add(style.item(i));
  }
  for (const name of [...names].sort()) {
    const value = winner(part.element, part.pseudo, name);
    if (value === undefined) continue;
    out.set(name, substitute(part.element, part.pseudo, value, 0).replace(/\s+/g, ' ').trim());
  }
  // the registered inherited ones are not looked for: only what a rule or the shell's own style sets
  void members;
  return out;
}

export type Looks = Map<string, Map<string, string>>;

/** The look of every part of the shell at `width`, in the state `open`. */
export async function looks(
  slots: Slots,
  options: { width: number; bounded: boolean; open: boolean },
): Promise<Looks> {
  const undo = window$(options.width);
  const built = build(slots, options.bounded);
  try {
    await built.open(options.open);
    const sheet = sheetAt(options.width);
    const out: Looks = new Map();
    for (const part of partsOf(built)) {
      const look = lookOf(sheet, part);
      // a pseudo-element without `content` draws nothing
      if (part.pseudo && !look.has('content')) continue;
      out.set(part.label, look);
    }
    // what the shell's own state says (the part the DOM, not the stylesheet, decides)
    out.set(
      'state',
      new Map([
        ['data-open', built.shell.dataset.open ?? ''],
        ['pane.inert', String(built.pane.inert)],
        ['nav.inert', String(built.nav.inert)],
        ['nav children', String(built.nav.childElementCount)],
      ]),
    );
    return out;
  } finally {
    built.dispose();
    document.body.replaceChildren();
    undo();
  }
}

/** The properties on which two looks differ: `[part, property, a, b]` (a missing value is `—`). */
export function differences(a: Looks, b: Looks): [string, string, string, string][] {
  const rows: [string, string, string, string][] = [];
  for (const part of new Set([...a.keys(), ...b.keys()])) {
    const left = a.get(part) ?? new Map();
    const right = b.get(part) ?? new Map();
    for (const prop of new Set([...left.keys(), ...right.keys()])) {
      const x = left.get(prop) ?? '—';
      const y = right.get(prop) ?? '—';
      if (x !== y) rows.push([part, prop, x, y]);
    }
  }
  return rows;
}
