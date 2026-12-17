/** @jest-environment jsdom */
// `toast(…)` on the DOM: the same call and semantics as Kotlin's (`ui/Toast.kt`). The stack, the timers, replacement by `id`, the
// action, dismissal, the roles and the live region are read from the document the call makes; the layout (heights, the place above
// the composer, a modal) is Chromium's, in `crates/bloomc/scripts/toast-chrome.mjs`.

import { STYLESHEET } from '../styles.generated';
import { $toast, resetToasts } from '../toast';

const region = () => document.querySelector<HTMLElement>('.bl-toast-region');
const cards = () => [...document.querySelectorAll<HTMLElement>('.bl-toast:not([data-leaving])')];
const title = (card: HTMLElement) => card.querySelector('.bl-toast-title')?.textContent;
const last = () => cards()[cards().length - 1]!;
const visible = () => cards().filter((card) => !card.hidden);

beforeEach(() => {
  jest.useFakeTimers();
  resetToasts();
});
afterEach(() => {
  resetToasts();
  jest.useRealTimers();
});

describe('the region', () => {
  it('is not in the document until the first toast, and is one labelled live region at the end of the body after', () => {
    expect(region()).toBeNull();
    $toast('Saved');
    const r = region()!;
    expect(r.tagName).toBe('SECTION');
    expect(r.parentElement).toBe(document.body);
    expect(r.getAttribute('aria-live')).toBe('polite');
    expect(r.getAttribute('aria-label')).toBe('Notifications');
    $toast('Again');
    expect(document.querySelectorAll('.bl-toast-region')).toHaveLength(1);
  });

  it('is exempt from the overlay that makes the rest of the page inert', () => {
    $toast('Saved');
    expect(region()!.hasAttribute('data-bl-toast-region')).toBe(true);
  });
});

describe('a toast', () => {
  it('says its title, is role=status, and returns the key it can be dismissed by', () => {
    const key = $toast('Saved');
    const [card] = cards();
    expect(title(card!)).toBe('Saved');
    expect(card!.getAttribute('role')).toBe('status');
    expect(card!.querySelector('.bl-toast-description')).toBeNull();
    expect(card!.querySelector('.bl-toast-disc')).toBeNull();
    $toast.dismiss(key);
    expect(cards()).toHaveLength(0);
  });

  it('draws the typed members with their glyph and role: an error is an alert, the rest a status', () => {
    for (const kind of ['success', 'warning', 'info'] as const) {
      $toast[kind](kind);
      const card = last();
      expect(card.dataset.type).toBe(kind);
      expect(card.getAttribute('role')).toBe('status');
      expect(card.querySelector('.bl-toast-disc svg')).not.toBeNull();
    }
    $toast.error('Failed', { description: 'Try again later' });
    const error = last();
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.querySelector('.bl-toast-description')?.textContent).toBe('Try again later');
    $toast.loading('Uploading');
    const loading = last();
    expect(loading.dataset.type).toBe('loading');
    expect(loading.querySelector('.bl-toast-spinner')).not.toBeNull();
  });

  it("takes the callable's own `type`, and a type it does not know is a plain toast", () => {
    $toast('Typed', { type: 'error' });
    expect(cards()[0]!.getAttribute('role')).toBe('alert');
    $toast('Odd', { type: 'banana' });
    const odd = cards()[1]!;
    expect(odd.querySelector('.bl-toast-disc')).toBeNull();
    expect(odd.getAttribute('role')).toBe('status');
  });

  it('closes after 3 seconds, or its own `duration`, and a loading toast stays', () => {
    $toast('Default');
    $toast('Short', { duration: 500 });
    $toast.loading('Working');
    jest.advanceTimersByTime(499);
    expect(visible()).toHaveLength(3);
    jest.advanceTimersByTime(1);
    expect(visible().map(title)).toEqual(['Default', 'Working']);
    jest.advanceTimersByTime(2500);
    expect(visible().map(title)).toEqual(['Working']);
    jest.advanceTimersByTime(60_000);
    expect(visible().map(title)).toEqual(['Working']);
  });

  it('is replaced by the id of the toast on screen: the same card, its time started again', () => {
    $toast.loading('Uploading', { id: 'upload' });
    const card = cards()[0]!;
    $toast('Other');
    $toast.success('Uploaded', { id: 'upload' });
    expect(cards()).toHaveLength(2);
    expect(cards()[0]).toBe(card);
    expect(title(card)).toBe('Uploaded');
    expect(card.dataset.type).toBe('success');
    expect(card.querySelector('.bl-toast-spinner')).toBeNull();
    // It was a loading toast with no time; now it has the default.
    jest.advanceTimersByTime(3000);
    expect(cards()).toHaveLength(0);
  });

  it('has a close button unless `dismissible: false`, and the button takes it away', () => {
    $toast('Closable');
    $toast('Fixed', { dismissible: false });
    const [closable, fixed] = cards();
    expect(fixed!.querySelector('.bl-toast-close')).toBeNull();
    const close = closable!.querySelector<HTMLButtonElement>('.bl-toast-close')!;
    expect(close.getAttribute('aria-label')).toBe('Close');
    close.click();
    expect(cards().map(title)).toEqual(['Fixed']);
  });

  it('runs its action and then goes', () => {
    const calls: string[] = [];
    $toast('Deleted', { action: 'Undo', onAction: () => calls.push('undo') });
    const action = document.querySelector<HTMLButtonElement>('.bl-toast-action')!;
    expect(action.textContent).toBe('Undo');
    action.click();
    expect(calls).toEqual(['undo']);
    expect(cards()).toHaveLength(0);
  });

  it('asks with two answers: the quieter first, the other filled in the accent; each runs and the toast goes', () => {
    const calls: string[] = [];
    // The old kit's `action` and `cancel` (Gemies' local models invitation): a question with a description, waiting for its answer.
    $toast('Models on your own computer', {
      id: 'local-models-invite',
      description: 'If you run Ollama, LM Studio or similar, your Gemies can answer with it.',
      persistent: true,
      action: 'Look for them',
      onAction: () => calls.push('granted'),
      secondaryAction: 'Not now',
      onSecondaryAction: () => calls.push('declined'),
    });
    const card = last();
    const body = card.querySelector('.bl-toast-body')!;
    // Under the description, inside the text's column.
    const row = body.querySelector<HTMLElement>(':scope > .bl-toast-actions')!;
    expect(row).not.toBeNull();
    const [quiet, first] = [...row.querySelectorAll<HTMLButtonElement>('button')];
    expect([quiet!.textContent, first!.textContent]).toEqual(['Not now', 'Look for them']);
    expect(quiet!.className).toMatch(/\bbl-button-subtle\b/);
    expect(quiet!.className).toMatch(/\bbl-tone-neutral\b/);
    expect(first!.className).toMatch(/\bbl-button-solid\b/);
    expect(first!.className).toMatch(/\bbl-tone-accent\b/);
    expect(card.querySelector('.bl-toast-action')).toBeNull();
    // It waits for its answer: no timer takes it away.
    jest.advanceTimersByTime(60_000);
    expect(cards()).toHaveLength(1);
    quiet!.click();
    expect(calls).toEqual(['declined']);
    expect(cards()).toHaveLength(0);

    $toast('Saved', {
      action: 'Open',
      secondaryAction: 'Dismiss',
      onAction: () => calls.push('open'),
    });
    // With no description the answers are a row after the title.
    const inline = last().querySelector<HTMLElement>(':scope > .bl-toast-actions')!;
    expect([...inline.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      'Dismiss',
      'Open',
    ]);
    inline.querySelectorAll<HTMLButtonElement>('button')[1]!.click();
    expect(calls).toEqual(['declined', 'open']);
    expect(cards()).toHaveLength(0);
  });

  it('stays while `persistent`, whatever its duration, until it is dismissed', () => {
    $toast('Waiting', { persistent: true, duration: 500 });
    $toast.loading('Working', { persistent: true });
    jest.advanceTimersByTime(600_000);
    expect(visible().map(title)).toEqual(['Waiting', 'Working']);
    $toast.dismiss();
    expect(cards()).toHaveLength(0);
  });

  it('closes with Escape while focus is in the stack, unless it is not dismissible', () => {
    $toast('Escapable');
    document
      .querySelector<HTMLElement>('.bl-toast-close')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    expect(cards()).toHaveLength(0);
    $toast('Fixed', { dismissible: false });
    region()!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(cards()).toHaveLength(1);
  });

  it('is taken away by `toast.dismiss(id)` (one) and `toast.dismiss()` (all)', () => {
    $toast('A', { id: 'a' });
    $toast('B', { id: 'b' });
    $toast('C');
    $toast.dismiss('a');
    expect(cards().map(title)).toEqual(['B', 'C']);
    $toast.dismiss();
    expect(cards()).toHaveLength(0);
  });
});

describe('the stack', () => {
  it('draws the last three, the newest in front, and the others wait with no timer', () => {
    for (const name of ['One', 'Two', 'Three', 'Four', 'Five']) $toast(name);
    expect(cards().map((c) => [title(c), c.hidden, c.dataset.behind])).toEqual([
      ['One', true, undefined],
      ['Two', true, undefined],
      ['Three', false, '2'],
      ['Four', false, '1'],
      ['Five', false, '0'],
    ]);
    // Only the front toast is read out; the ones behind are a sliver of the stack.
    expect(visible().map((c) => [c.getAttribute('aria-hidden'), c.hasAttribute('inert')])).toEqual([
      ['true', true],
      ['true', true],
      ['false', false],
    ]);
    // The three in front go after 3 s; the two that waited had no time running, so they come forward and run theirs.
    jest.advanceTimersByTime(3000);
    expect(visible().map(title)).toEqual(['One', 'Two']);
    jest.advanceTimersByTime(3000);
    expect(visible()).toHaveLength(0);
  });

  it('comes forward as the one in front goes', () => {
    $toast('Back');
    $toast('Front');
    expect(cards().map((c) => c.dataset.behind)).toEqual(['1', '0']);
    $toast.dismiss(2);
    expect(cards().map((c) => [title(c), c.dataset.behind])).toEqual([['Back', '0']]);
  });
});

describe('time and the pointer', () => {
  it('stops every timer while the pointer or the keyboard is in the stack and gives back what was left', () => {
    $toast('Held', { duration: 1000 });
    jest.advanceTimersByTime(400);
    region()!.dispatchEvent(new Event('pointerenter'));
    jest.advanceTimersByTime(10_000);
    expect(visible()).toHaveLength(1);
    region()!.dispatchEvent(new Event('pointerleave'));
    jest.advanceTimersByTime(599);
    expect(visible()).toHaveLength(1);
    jest.advanceTimersByTime(1);
    expect(visible()).toHaveLength(0);
  });

  it('a toast made while the stack is held starts its time when it is let go', () => {
    $toast('First');
    region()!.dispatchEvent(new Event('focusin'));
    $toast('Second', { duration: 500 });
    jest.advanceTimersByTime(5000);
    expect(visible()).toHaveLength(2);
    region()!.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }));
    jest.advanceTimersByTime(500);
    expect(visible().map(title)).toEqual(['First']);
  });
});

describe('what leaves', () => {
  it('stays in the document only while its motion runs, and goes at once when nothing animates', async () => {
    $toast('Gone');
    const card = cards()[0]!;
    $toast.dismiss();
    // Out of the stack and out of the accessibility tree immediately; no animation in jsdom, so it is removed in a microtask.
    expect(card.hasAttribute('data-leaving')).toBe(true);
    expect(card.getAttribute('aria-hidden')).toBe('true');
    await Promise.resolve();
    await Promise.resolve();
    expect(card.isConnected).toBe(false);
  });
});

describe('the stylesheet', () => {
  /** The toast rules of the shipped stylesheet. */
  function toastCss(): string {
    const start = STYLESHEET.indexOf('/*needs:bl-toast*/');
    const end = STYLESHEET.indexOf('/*end*/', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    // A rule per line, as the golden was written (the generator already ends each top-level rule on its own line: `minify`).
    return STYLESHEET.slice(start, end)
      .replace(/\}\n/g, '}')
      .replace(/\}(?=[^}])/g, '}\n');
  }

  it('is the shipped CSS, as a golden, and only for a page that draws a toast', () => {
    expect(toastCss()).toMatchSnapshot();
  });

  it("stacks the toasts in one grid cell, so the ones behind are the front one's height with no script", () => {
    const css = toastCss();
    expect(css).toContain(
      '.bl-toast{--bl-behind: 0;--bl-toast-scale: 1;grid-area:1 / 1;align-self:end',
    );
    expect(css).toContain(
      '.bl-toast[data-behind="1"],.bl-toast[data-behind="2"]{align-self:stretch',
    );
    expect(css).toContain(
      '.bl-toast[data-behind="1"]>*,.bl-toast[data-behind="2"]>*{display:none}',
    );
    expect(css).toContain('translateY(calc(var(--bl-behind) * -8px))');
  });

  it('puts the region above every surface and above the tab bar or the composer where anchors exist', () => {
    const css = toastCss();
    expect(css).toMatch(/\.bl-toast-region\{[^}]*position:fixed;z-index:7000/);
    expect(css).toContain('@supports (anchor-name: --bl-toast-above)');
    expect(css).toContain('.bl-composer');
    expect(css).toContain('bottom:anchor(--bl-toast-above top,var(--bl-toast-floor))');
    expect(css).toContain('env(safe-area-inset-bottom, 0px)');
  });

  it('has no motion with prefers-reduced-motion, and reads every colour from the theme', () => {
    const css = toastCss();
    expect(css).toContain(
      '@media(prefers-reduced-motion:reduce){.bl-toast,.bl-toast[data-leaving]{animation:none;transition:none}',
    );
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});
