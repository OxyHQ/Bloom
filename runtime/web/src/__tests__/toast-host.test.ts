/** @jest-environment jsdom */
// `.toastHost()` on the DOM (`toast.ts`): a toast is drawn by the nearest host (of the hosts in front, the one drawn last), placed in the
// host's own flow (its bottom toolbar's first row, else its foot), and by the app's root with none. One region, moved: never drawn twice.
// jsdom lays nothing out: where the region is in the document and the rules the stylesheet gives its slot are asserted here.

import { environmentValues, $provide } from '../environment';
import { $signal, root } from '../reactive';
import { m$bottomToolbar } from '../modifiers';
import { STYLESHEET } from '../styles.generated';
import { $toast, m$toastHost, resetToasts } from '../toast';

const region = () => document.querySelector<HTMLElement>('.bl-toast-region');
const regions = () => document.querySelectorAll('.bl-toast-region');
/** The microtasks out: the reactive flush, then the stack's move (real timers: a fake clock swapped between tests loses a queued flush). */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A view drawn in a root of its own, put in the body: the host, and what ends it. */
function draw(build: () => Node): { node: HTMLElement; dispose: () => void } {
  let dispose = () => {};
  const node = root((end) => {
    dispose = end;
    return build();
  }) as HTMLElement;
  document.body.appendChild(node);
  return {
    node,
    dispose: () => {
      dispose();
      node.remove();
    },
  };
}

/** A view with its own foot: content and a bar holding a composer. */
function thread(): HTMLElement {
  const content = document.createElement('div');
  content.className = 'thread';
  const composer = document.createElement('div');
  composer.className = 'composer';
  return m$bottomToolbar(content, composer, { placement: 'overlay', keyboard: 'follow' });
}

beforeEach(() => {
  resetToasts();
  document.body.replaceChildren();
});
afterEach(() => resetToasts());

describe('with no host', () => {
  it('is the app root: the end of the body, as before', () => {
    $toast('Saved');
    expect(region()!.parentElement).toBe(document.body);
  });
});

describe('a host', () => {
  it('declared on a screen with its own bottom toolbar draws the stack in the bar, before its controls', () => {
    const { node } = draw(() => m$toastHost(thread()));
    $toast('Thanks for your feedback!');
    const bar = node.querySelector<HTMLElement>(':scope > .bl-screen-bottom-toolbar')!;
    const slot = bar.firstElementChild as HTMLElement;
    expect(slot.className).toBe('bl-toast-slot');
    expect(slot.dataset.at).toBeUndefined();
    expect(region()!.parentElement).toBe(slot);
    expect(slot.nextElementSibling!.className).toBe('composer');
    expect(regions()).toHaveLength(1);
  });

  it('declared inside the bar it is in (`.toastHost().bottomToolbar(…)`) draws in that bar too', () => {
    const { node } = draw(() => {
      const content = m$toastHost(document.createElement('div'));
      const composer = document.createElement('div');
      composer.className = 'composer';
      return m$bottomToolbar(content, composer, { placement: 'overlay' });
    });
    $toast('Saved');
    expect(region()!.closest('.bl-screen-bottom-toolbar')).toBe(
      node.querySelector(':scope > .bl-screen-bottom-toolbar'),
    );
  });

  it('with no bottom toolbar draws the stack at its foot', () => {
    const { node } = draw(() => {
      const sheet = document.createElement('div');
      sheet.append(document.createElement('p'));
      return m$toastHost(sheet);
    });
    $toast('Saved');
    const slot = region()!.parentElement!;
    expect(slot.className).toBe('bl-toast-slot');
    expect(slot.dataset.at).toBe('end');
    expect(node.lastElementChild).toBe(slot);
  });

  it('drawn last draws, and the one under it draws again once it goes', async () => {
    const screen = draw(() => m$toastHost(thread()));
    const sheet = draw(() => m$toastHost(document.createElement('div')));
    $toast('In the sheet');
    expect(sheet.node.contains(region())).toBe(true);
    sheet.dispose();
    await settle();
    expect(screen.node.contains(region())).toBe(true);
    screen.dispose();
    await settle();
    expect(region()!.parentElement).toBe(document.body);
    expect(regions()).toHaveLength(1);
  });

  it('whose screen is not in front (covered by a push, a tab out of sight) does not draw', async () => {
    const [active, setActive] = $signal(true);
    const covered = draw(() =>
      $provide([[environmentValues.screenActive, active]], () => m$toastHost(thread())),
    );
    const first = draw(() => m$toastHost(document.createElement('div')));
    first.dispose();
    $toast('Saved');
    expect(covered.node.contains(region())).toBe(true);
    setActive(false);
    await settle();
    expect(region()!.parentElement).toBe(document.body);
    setActive(true);
    await settle();
    expect(covered.node.contains(region())).toBe(true);
  });

  it('behind a modal (inert) does not draw: the root does, over the modal', () => {
    const { node } = draw(() => m$toastHost(thread()));
    node.setAttribute('inert', '');
    $toast('From the dialog');
    expect(region()!.parentElement).toBe(document.body);
  });

  it('drawn while toasts are up takes them', async () => {
    $toast('Saved');
    expect(region()!.parentElement).toBe(document.body);
    const { node } = draw(() => m$toastHost(thread()));
    await settle();
    expect(node.contains(region())).toBe(true);
  });
});

describe('the slot', () => {
  const css = () => {
    const start = STYLESHEET.indexOf('.bl-toast-slot{');
    return STYLESHEET.slice(start, STYLESHEET.indexOf('.bl-toast{', start));
  };

  it('takes no room: the stack hangs up from a box of no height, in the flow, with no layer of its own', () => {
    expect(css()).toContain(
      '.bl-toast-slot{display:flex;flex-direction:column;justify-content:flex-end;height:0',
    );
    expect(css()).toMatch(/\.bl-toast-slot>\.bl-toast-region\{position:static;z-index:auto/);
    expect(css()).not.toContain('absolute');
  });

  it('is 16px above the bar, else sticky at the chrome and the safe area and 8px above it', () => {
    expect(css()).toMatch(/\.bl-toast-slot>\.bl-toast-region\{[^}]*padding-bottom:16px/);
    expect(css()).toContain(
      '.bl-toast-slot[data-at=end]{position:sticky;bottom:var(--bl-chrome-bottom, 0px)}',
    );
    expect(css()).toContain('max(calc(env(safe-area-inset-bottom,0px) + 8px),16px)');
  });
});
