/** @jest-environment jsdom */

// ONE drawer for every app. Gemies (`AiChatShell` itself, in the document) and Mention (BloomUI's `AppShell(drawer: .reveal)`, a bounded window) open their compact sidebar the same way: the page
// slides aside as a card (24 round, 12 above and below, the card's shadow) by the sidebar's width, uncovering it, with what is left of the page the scrim. This builds the real `AiChatShell`
// with the slots each app gives it, reads the stylesheet the compiler ships through the cascade (`cascade.ts`, `chat-shell-look.ts`: every property any matching rule sets on every part,
// resolved, inline variables of the shell included), opens the drawer, and compares the two property by property. Any drift (a rule that applies to one host, a number an app can change
// in the compact window) fails here. jsdom lays nothing out: this is the declared look, not a measured one (`ui/checks/shell-deck.mjs` measures it in a browser, in CI).
//
// The DECLARED differences, all of them, are the two tables below: what only the docked window (768 and over) reads, and the two hosts' own rules (the document and a bounded window).
import { differences, looks as lookAt, type Looks } from './chat-shell-look';

// each look is read once (the stylesheet is large and the cascade reads every rule for every part)
const seen = new Map<string, Promise<Looks>>();
const looks = (
  slots: object,
  options: { width: number; bounded: boolean; open: boolean },
): Promise<Looks> => {
  const id = `${slots === gemies ? 'gemies' : 'mention'}|${JSON.stringify(options)}`;
  let found = seen.get(id);
  if (!found) {
    found = lookAt(slots as never, options);
    seen.set(id, found);
  }
  return found;
};

const piece = (name: string) => {
  const node = document.createElement('div');
  node.textContent = name;
  return node;
};

/** What Gemies passes (`App.bloom`): the sidebar, and the labels the node does not read. No number. */
const gemies = {
  get sidebar() {
    return piece('sidebar');
  },
  labels: { closeNavigation: 'Close menu' },
};

/** What `AppShell` passes for Mention (`compactShell`, with Mention's `compactGutter: 8`, its main panel's 620 and its rail's 64): the drawer's sidebar, the rail, and the docked page's room. */
const mention = {
  get sidebar() {
    return piece('rail');
  },
  get mobileSidebar() {
    return piece('drawer sidebar');
  },
  get rail() {
    return piece('rail');
  },
  railWidth: 64,
  pageMaxWidth: 628,
  paneGap: 8,
};

/** DECLARED: variables only the docked window reads (from 768: the rail's column, the page's width and its gap to the window). Mention sets them; nothing below 768 reads them. */
const DOCKED_ONLY = [
  ['shell', '--bl-chat-dock-min'],
  ['shell', '--bl-chat-dock-width'],
  ['shell', '--bl-chat-pane-gap'],
  ['shell', '--bl-chat-page-max'],
];

/** DECLARED: the two hosts' own rules (the document scrolls the page; a bounded window, `app-shell-bounded`, is as tall as the window and clips). The compact look is the same in both. */
const HOST = [
  ['html', 'overflow'],
  ['shell', '--bl-chrome-bottom'],
  ['shell', '--bl-chrome-top'],
  ['shell', 'flex'],
  ['shell', 'height'],
  ['shell', 'max-height'],
  ['shell', 'overflow'],
  ['shell', 'overflow-x'],
  ['nav', 'align-self'],
  ['nav', 'block-size'],
  ['nav', 'inset-block-start'],
  ['nav', 'position'],
  ['nav', 'z-index'],
  ['pane', 'z-index'],
  // a bounded host's pane is the scroller of its screens, with the frame's gap outside it; the document's is a clipped card and the window scrolls
  ['pane', 'overflow-x'],
  ['pane', 'overflow-y'],
  ['pane', 'min-height'],
  ['pane', 'overscroll-behavior'],
  ['pane', '--bl-frame-top'],
  ['pane', '--bl-frame-bottom'],
  ['shell', 'grid-template-rows'],
  ['shield', 'position'],
];

/** What must be equal in every app and host: the property of the part, the drawer shut and open. Each is also asserted to HAVE a value, so a rule that matched nothing cannot pass. */
const LOOK: [string, string, 'shut' | 'open' | 'both'][] = [
  ['pane', 'transform', 'open'],
  ['pane', 'border-radius', 'open'],
  ['pane', 'margin-block', 'open'],
  ['veil', 'box-shadow', 'open'],
  ['pane', '--bl-panel-gap', 'both'],
  ['pane', '--bl-card-radius', 'both'],
  ['pane', 'background', 'both'],
  ['pane', 'transition', 'both'],
  ['pane', 'overflow', 'both'],
  ['pane::before', 'background', 'both'],
  ['pane::before', 'border-radius', 'both'],
  ['pane::before', 'inset-block-start', 'both'],
  ['pane::before', 'height', 'both'],
  ['veil', 'border-radius', 'both'],
  ['veil', 'inset-block-start', 'both'],
  ['nav', 'inline-size', 'both'],
  ['nav', 'visibility', 'both'],
  ['nav', 'transition', 'both'],
  ['shell', '--bl-chat-nav-width', 'both'],
  ['shell', '--bl-chat-pane-fill', 'both'],
  ['shell', '--bl-chat-pane-radius', 'both'],
  ['shell', '--bl-chat-reveal-inset', 'both'],
  ['shell', 'background', 'both'],
  ['shield', 'display', 'both'],
  ['shield', 'inset-inline-start', 'open'],
  ['state', 'pane.inert', 'both'],
  ['state', 'nav.inert', 'both'],
  ['state', 'nav children', 'both'],
];

const WIDTHS = [360, 390, 767];
const STATES = [false, true];

const key = (rows: [string, string, string, string][]) =>
  rows.map(([part, prop]) => `${part}|${prop}`).sort();
const declared = (pairs: string[][]) => pairs.map(([part, prop]) => `${part}|${prop}`).sort();

async function both(width: number, open: boolean) {
  const document$ = { width, open, bounded: false };
  const bounded = { width, open, bounded: true };
  return {
    gemies: await looks(gemies, document$),
    mention: await looks(mention, bounded),
    gemiesBounded: await looks(gemies, bounded),
    mentionDocument: await looks(mention, document$),
  };
}

describe('Mention opens its compact sidebar as Gemies does (one AiChatShell, the same stylesheet)', () => {
  for (const width of WIDTHS) {
    for (const open of STATES) {
      const name = `${width}px, drawer ${open ? 'open' : 'shut'}`;

      it(`${name}: the same host draws the same, but for what only the docked window reads`, async () => {
        const l = await both(width, open);
        expect(key(differences(l.gemies, l.mentionDocument))).toEqual(declared(DOCKED_ONLY));
        expect(key(differences(l.gemiesBounded, l.mention))).toEqual(declared(DOCKED_ONLY));
      });

      it(`${name}: Gemies (document) and Mention (bounded) differ only in the two hosts' own rules and the docked-only variables`, async () => {
        const l = await both(width, open);
        const rows = key(differences(l.gemies, l.mention));
        const allowed = new Set([...declared(DOCKED_ONLY), ...declared(HOST)]);
        expect(rows.filter((row) => !allowed.has(row))).toEqual([]);
      });

      it(`${name}: every property of the look is the same in both, and each one has a value`, async () => {
        const l = await both(width, open);
        for (const [part, prop, when] of LOOK) {
          if (when === (open ? 'shut' : 'open')) continue;
          const a = l.gemies.get(part)?.get(prop);
          const b = l.mention.get(part)?.get(prop);
          expect({ part, prop, value: a }).toEqual({ part, prop, value: b });
          // a property no rule sets would be equal by being absent: only a few of them are meant to be (none below)
          expect({ part, prop, set: a !== undefined }).toEqual({ part, prop, set: true });
        }
      });
    }
  }

  it('the open drawer is the card: slid by the sidebar, 12 above and below, 24 round, with the card shadow, the scrim from its edge', async () => {
    for (const bounded of [false, true]) {
      for (const slots of [gemies, mention]) {
        const l: Looks = await looks(slots, { width: 390, bounded, open: true });
        const pane = l.get('pane')!;
        expect(pane.get('transform')).toBe('translateX(min(272px, 86%))');
        expect(pane.get('border-radius')).toBe('24px');
        expect(pane.get('margin-block')).toBe('12px');
        expect(pane.get('--bl-panel-gap')).toBe('12px');
        expect(pane.get('--bl-card-radius')).toBe('24px');
        // The card casts no shadow: its edge is the surface's hairline (ADR 0015).
        expect(pane.get('box-shadow')).toBeUndefined();
        expect(l.get('veil')!.get('box-shadow')).toMatch(/^inset 0 0 0 1px /);
        expect(pane.get('transition')).toMatch(/transform 200ms ease-out/);
        expect(l.get('shield')!.get('display')).toBe('block');
        expect(l.get('shield')!.get('inset-inline-start')).toBe('min(272px, 86%)');
        expect(l.get('nav')!.get('inline-size')).toBe('min(272px, 86%)');
        expect(l.get('nav')!.get('visibility')).toBe('visible');
        // the sidebar's room is the shell's, the same in both (the kit's reveal host): 12 above and below with the device's edges, 6 across
        expect(l.get('nav')!.get('padding-block')).toBe(
          'calc(12px + env(safe-area-inset-top,0px)) calc(12px + env(safe-area-inset-bottom,0px))',
        );
        expect(l.get('nav')!.get('padding-inline')).toBe('calc(12px / 2)');
        expect(l.get('state')!.get('pane.inert')).toBe('true');
        expect(l.get('state')!.get('nav.inert')).toBe('false');
      }
    }
  });

  it('shut, the page fills the window flat (no gap, no curve) and the sidebar is out of sight, in both', async () => {
    for (const bounded of [false, true]) {
      for (const slots of [gemies, mention]) {
        const l = await looks(slots, { width: 390, bounded, open: false });
        const pane = l.get('pane')!;
        expect(pane.get('--bl-panel-gap')).toBe('0px');
        expect(pane.get('--bl-card-radius')).toBe('0px');
        expect(pane.get('transform')).toBeUndefined();
        expect(l.get('nav')!.get('visibility')).toBe('hidden');
        expect(l.get('shield')!.get('display')).toBe('none');
        expect(l.get('state')!.get('pane.inert')).toBe('false');
      }
    }
  });

  it("an app's docked numbers (Mention's gutter 8) do not reach the compact drawer: the page keeps the theme's 12 above and below", async () => {
    const l = await looks(mention, { width: 390, bounded: true, open: true });
    expect(l.get('shell')!.get('--bl-chat-pane-gap')).toBe('8px');
    expect(l.get('shell')!.get('--bl-chat-reveal-inset')).toBe('12px');
    expect(l.get('pane')!.get('margin-block')).toBe('12px');
  });

  it("from 768 the page is the docked card beside the rail, where an app's gutter does apply (the declared difference)", async () => {
    const g = await looks(gemies, { width: 900, bounded: false, open: false });
    const m = await looks(mention, { width: 900, bounded: false, open: false });
    expect(g.get('pane')!.get('margin')).toBe('12px 12px 12px 0');
    expect(m.get('pane')!.get('margin')).toBe('8px 8px 8px 0');
  });
});
