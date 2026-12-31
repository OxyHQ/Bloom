/** @jest-environment jsdom */
// `ActionBar` and `Action` on the DOM (Mention's G15): the count through the bar's format, the active state and its glyph, the pop on a press that
// turns an action on and the count's roll after a press (each only where the action asks for it), zero counts, the trailing slot, and a list a
// view reads spread into a text.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  $nodes,
  $provide,
  $r,
  $signal,
  Action,
  ActionBar,
  defineEnvironment,
  m$active,
  m$activeIcon,
  m$axis,
  m$count,
  m$countFormat,
  m$loading,
  m$onPress,
  m$popOnActivate,
  m$rollCount,
  m$showZeroCounts,
  m$size,
  m$tint,
  m$trailing,
  mount,
  Text,
  VStack,
} from '../index';

function mounted(build: () => unknown): { host: HTMLElement; dispose: () => void } {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(build as never, host);
  return {
    host,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

const compact = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10}K` : String(n));

describe('ActionBar', () => {
  it('shares the adaptive target with counted buttons and reserves the trailing action', async () => {
    const mode = defineEnvironment('adaptiveControls', false);
    const [enabled, change] = $signal(true);
    const { host, dispose } = mounted(() =>
      $provide([[mode, enabled]], () =>
        m$trailing(
          ActionBar(
            Action('M0 0', 'Like', 246),
            Action('M0 0', 'Reply', 28),
            Action('M0 0', 'Repost', 17),
            Action('M0 0', 'Share'),
          ),
          Action('M0 0', 'Save'),
        ),
      ),
    );
    try {
      const bar = host.querySelector('.bl-actionbar');
      if (!bar) throw new Error('Missing action bar');
      const buttons = [...bar.querySelectorAll('button.bl-action')];
      expect(buttons).toHaveLength(5);
      expect(bar.hasAttribute('data-adaptive-controls')).toBe(true);
      expect(buttons.every((b) => b.hasAttribute('data-adaptive-controls'))).toBe(true);
      expect(bar.querySelector('.bl-actionbar-trailing > button')).toBe(buttons[4]);
      expect(buttons.map((b) => b.textContent)).toEqual(['246', '28', '17', '', '']);
      change(false);
      await Promise.resolve();
      expect(host.querySelector('[data-adaptive-controls]')).toBeNull();
      expect([...bar.querySelectorAll('button')]).toEqual(buttons);
    } finally {
      dispose();
    }
  });

  it('writes every count through its format (25360 is 25.4K), and a count of 0 only with showZeroCounts', () => {
    const { host, dispose } = mounted(() =>
      m$countFormat(
        m$showZeroCounts(
          ActionBar(m$count(Action('M0 0', 'Like'), 25360), m$count(Action('M0 0', 'Reply'), 0)),
          false,
        ),
        compact,
      ),
    );
    const counts = [...host.querySelectorAll<HTMLElement>('.bl-action-count')];
    expect(counts.map((c) => c.textContent)).toEqual(['25.4K', '']);
    expect(counts[1]!.hidden).toBe(true);
    dispose();
    const zeros = mounted(() => m$showZeroCounts(ActionBar(m$count(Action('M0 0', 'Reply'), 0))));
    expect(zeros.host.querySelector('.bl-action-count')!.textContent).toBe('0');
    zeros.dispose();
  });

  it('keeps the raw count with no format, follows a count that changes, and puts the trailing actions at the far edge', async () => {
    const [n, setN] = $signal(5);
    const { host, dispose } = mounted(() =>
      m$trailing(
        ActionBar(
          m$count(
            Action('M0 0', 'Like'),
            $r(() => n()),
          ),
        ),
        Action('M1 1', 'Share'),
      ),
    );
    await Promise.resolve();
    expect(host.querySelector('.bl-action-count')!.textContent).toBe('5');
    setN(6);
    await Promise.resolve();
    expect(host.querySelector('.bl-action-count')!.textContent).toBe('6');
    expect(
      host.querySelector('.bl-actionbar-trailing .bl-action')!.getAttribute('aria-label'),
    ).toBe('Share');
    dispose();
  });

  // `.trailing { Save; if canTranslate { Translate } }` gives the slot several views: each is drawn, not only the first (Mention's translate and
  // insights went missing after Save).
  it('draws every view the trailing builder gives', () => {
    const { host, dispose } = mounted(() =>
      m$trailing(
        ActionBar(Action('M0 0', 'Like')),
        Action('M1 1', 'Save'),
        Action('M2 2', 'Translate'),
      ),
    );
    expect(
      [...host.querySelectorAll('.bl-actionbar-trailing .bl-action')].map((a) =>
        a.getAttribute('aria-label'),
      ),
    ).toEqual(['Save', 'Translate']);
    dispose();
  });

  it('stacks vertically and draws white over an image', () => {
    const { host, dispose } = mounted(() =>
      m$tint(m$axis(ActionBar(Action('M0 0', 'Like')), 'vertical'), 'onImage'),
    );
    const bar = host.querySelector('.bl-actionbar')!;
    expect(bar.classList.contains('bl-actionbar-vertical')).toBe(true);
    expect(bar.classList.contains('bl-actionbar-onimage')).toBe(true);
    dispose();
  });

  // The original EngagementBar's `lg` (a video's column): a 28 glyph over a 13 count, each action at least the 44 target, 4 above and below and 6
  // each side, centred in it, the actions 8 apart; the count on the face's own line. A compact Button's box (its 28, no padding) shrank the column.
  it("lays a video's column out at the original's lg geometry", () => {
    const { host, dispose } = mounted(() =>
      m$size(m$axis(ActionBar(Action('M0 0', 'Like', 3)), 'vertical'), 'lg'),
    );
    const bar = host.querySelector<HTMLElement>('.bl-actionbar')!;
    expect(bar.style.getPropertyValue('--bl-act-icon')).toBe('28px');
    expect(bar.style.getPropertyValue('--bl-act-count')).toBe('13px');
    dispose();
    const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
    const rule = css.match(/\.bl-actionbar-vertical \.bl-action \{([^}]*)\}/)?.[1] ?? '';
    for (const decl of [
      'min-width: 44px',
      'min-height: 44px',
      'padding: 4px 6px',
      'justify-content: center',
    ]) {
      expect(rule).toContain(decl);
    }
    expect(css).toMatch(/\.bl-actionbar-vertical > \.bl-actionbar-row \{[^}]*gap: 8px/);
    expect(css).toMatch(/\.bl-action-count \{[^}]*line-height: normal/);
  });
});

describe('Action', () => {
  it('draws the filled glyph while it is active, in its tone, and says so to a screen reader', async () => {
    const [on, setOn] = $signal(false);
    const { host, dispose } = mounted(() =>
      m$tint(
        m$active(
          m$activeIcon(Action('M0 0', 'Like'), 'M9 9'),
          $r(() => on()),
        ),
        'error',
      ),
    );
    const a = host.querySelector('.bl-action') as HTMLElement;
    const path = () => a.querySelector('path')!.getAttribute('d');
    expect(path()).toBe('M0 0');
    expect(a.getAttribute('aria-pressed')).toBe('false');
    setOn(true);
    await Promise.resolve();
    expect(path()).toBe('M9 9');
    expect(a.getAttribute('aria-pressed')).toBe('true');
    expect(a.classList.contains('bl-action-on')).toBe(true);
    expect(a.classList.contains('bl-tone-error')).toBe(true);
    dispose();
  });

  it('pops when a press turns it on, not when its props arrive on', async () => {
    const [on, setOn] = $signal(false);
    const press = jest.fn(() => setOn(true));
    const { host, dispose } = mounted(() =>
      m$onPress(
        m$popOnActivate(
          m$active(
            Action('M0 0', 'Like'),
            $r(() => on()),
          ),
        ),
        press,
      ),
    );
    const a = host.querySelector('.bl-action') as HTMLElement;
    a.click();
    await Promise.resolve();
    expect(press).toHaveBeenCalledTimes(1);
    expect(a.classList.contains('bl-action-pop')).toBe(true);
    dispose();
    const [arrived, setArrived] = $signal(false);
    const fresh = mounted(() =>
      m$popOnActivate(
        m$active(
          Action('M0 0', 'Like'),
          $r(() => arrived()),
        ),
      ),
    );
    setArrived(true);
    await Promise.resolve();
    expect(
      (fresh.host.querySelector('.bl-action') as HTMLElement).classList.contains('bl-action-pop'),
    ).toBe(false);
    fresh.dispose();
  });

  // mention.org's post rows (2026-12-14): the bar is built inside a region of the row (`$r(() => blocks(…))`), and `.countFormat` drew
  // every count as the bar was built, subscribing that region to the counts. A like changed the count, the row was built again and its
  // heart was a new one, born liked: it never popped, and its count never rolled.
  it('pops on a like inside a region of the view around the bar, which the like does not build again', async () => {
    const [liked, setLiked] = $signal(false);
    const [likes, setLikes] = $signal(5);
    let builds = 0;
    const { host, dispose } = mounted(() =>
      VStack(
        $r(() => {
          builds += 1;
          return m$countFormat(
            ActionBar(
              m$onPress(
                m$rollCount(
                  m$popOnActivate(
                    m$tint(
                      m$active(
                        m$count(
                          Action('M0 0', 'Like'),
                          $r(() => likes()),
                        ),
                        $r(() => liked()),
                      ),
                      'error',
                    ),
                  ),
                ),
                () => {
                  setLiked(true);
                  setLikes(6);
                },
              ),
            ),
            compact,
          );
        }),
      ),
    );
    const before = host.querySelector('.bl-action') as HTMLElement;
    before.click();
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
    const after = host.querySelector('.bl-action') as HTMLElement;
    expect(builds).toBe(1);
    expect(after).toBe(before);
    expect(after.classList.contains('bl-action-on')).toBe(true);
    expect(after.classList.contains('bl-action-pop')).toBe(true);
    expect(after.querySelector('.bl-action-roll-in')!.textContent).toBe('6');
    dispose();
  });

  it('does not pop an action drawn liked: a liked post as it first renders', async () => {
    const { host, dispose } = mounted(() =>
      m$countFormat(
        ActionBar(m$rollCount(m$popOnActivate(m$active(m$count(Action('M0 0', 'Like'), 3), true)))),
        compact,
      ),
    );
    await Promise.resolve();
    const a = host.querySelector('.bl-action') as HTMLElement;
    expect(a.classList.contains('bl-action-on')).toBe(true);
    expect(a.classList.contains('bl-action-pop')).toBe(false);
    expect(a.querySelector('.bl-action-rolling')).toBeNull();
    dispose();
  });

  it('rolls a like the server refused back to rest: the pop stops, the heart is off, its count the one it had', async () => {
    const [liked, setLiked] = $signal(false);
    const [likes, setLikes] = $signal(5);
    let refuse: () => void = () => {};
    // A write as a `Mutation` makes it: drawn at once, and put back as it was when the server throws.
    const like = () => {
      setLiked(true);
      setLikes(6);
      refuse = () => {
        setLiked(false);
        setLikes(5);
      };
    };
    const { host, dispose } = mounted(() =>
      m$countFormat(
        ActionBar(
          m$onPress(
            m$rollCount(
              m$popOnActivate(
                m$active(
                  m$count(
                    Action('M0 0', 'Like'),
                    $r(() => likes()),
                  ),
                  $r(() => liked()),
                ),
              ),
            ),
            like,
          ),
        ),
        compact,
      ),
    );
    const a = host.querySelector('.bl-action') as HTMLElement;
    a.click();
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
    expect(a.classList.contains('bl-action-pop')).toBe(true);
    refuse();
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
    expect(a.classList.contains('bl-action-pop')).toBe(false);
    expect(a.classList.contains('bl-action-on')).toBe(false);
    expect(a.getAttribute('aria-pressed')).toBe('false');
    expect(a.querySelector('.bl-action-count')!.textContent).toBe('5');
    dispose();
  });

  it('takes its own press: a pressable around it (a post row that opens the post) never gets it', async () => {
    const like = jest.fn();
    const row = jest.fn();
    const { host, dispose } = mounted(() =>
      m$onPress(ActionBar(m$onPress(Action('M0 0', 'Like'), like), Action('M0 0', 'Share')), row),
    );
    const actions = host.querySelectorAll<HTMLElement>('.bl-action');
    expect(actions).toHaveLength(2);
    actions.forEach((action) => action.click());
    await Promise.resolve();
    expect(like).toHaveBeenCalledTimes(1);
    expect(row).not.toHaveBeenCalled();
    dispose();
  });

  it('does not pop an action that does not ask for it (a repost, a save)', async () => {
    const [on, setOn] = $signal(false);
    const { host, dispose } = mounted(() =>
      m$onPress(
        m$active(
          Action('M0 0', 'Repost'),
          $r(() => on()),
        ),
        () => setOn(true),
      ),
    );
    const a = host.querySelector('.bl-action') as HTMLElement;
    a.click();
    await Promise.resolve();
    expect(a.classList.contains('bl-action-on')).toBe(true);
    expect(a.classList.contains('bl-action-pop')).toBe(false);
    dispose();
  });

  it("spins in the glyph's place while it is busy, and takes no press", async () => {
    const press = jest.fn();
    const [busy, setBusy] = $signal(true);
    const { host, dispose } = mounted(() =>
      m$onPress(
        m$loading(
          Action('M0 0', 'Translate'),
          $r(() => busy()),
        ),
        press,
      ),
    );
    const a = host.querySelector('.bl-action') as HTMLButtonElement;
    expect(a.getAttribute('aria-busy')).toBe('');
    expect(a.querySelector('.bl-action-glyph path')?.getAttribute('d')).not.toBe('M0 0');
    a.click();
    expect(press).not.toHaveBeenCalled();
    setBusy(false);
    await Promise.resolve();
    expect(a.hasAttribute('aria-busy')).toBe(false);
    expect(a.querySelector('.bl-action-glyph path')!.getAttribute('d')).toBe('M0 0');
    dispose();
  });

  it('rolls its count from the value a press found to the one it brought, and draws a change no press made at once', async () => {
    const [n, setN] = $signal(9);
    const { host, dispose } = mounted(() =>
      m$onPress(
        m$rollCount(
          m$count(
            Action('M0 0', 'Like'),
            $r(() => n()),
          ),
        ),
        () => setN(10),
      ),
    );
    const a = host.querySelector('.bl-action') as HTMLElement;
    const count = a.querySelector('.bl-action-count') as HTMLElement;
    await Promise.resolve();
    expect(count.textContent).toBe('9');
    a.click();
    await Promise.resolve();
    expect(count.classList.contains('bl-action-rolling')).toBe(true);
    expect(count.querySelector('.bl-action-roll-in')!.textContent).toBe('10');
    expect(count.querySelector('.bl-action-roll-out')!.textContent).toBe('9');
    expect(count.classList.contains('bl-action-roll-down')).toBe(false);
    // A refetch's count: no press, no roll.
    setN(12);
    await Promise.resolve();
    expect(count.classList.contains('bl-action-rolling')).toBe(false);
    expect(count.textContent).toBe('12');
    dispose();
  });
});

describe('a list a view reads, spread into a text', () => {
  it('draws its runs and draws them again when the list changes', async () => {
    const [runs, setRuns] = $signal(['a', 'b']);
    const { host, dispose } = mounted(() => Text($nodes($r(() => runs().map((r) => Text(r))))));
    expect(host.querySelector('.bl-text')!.textContent).toBe('ab');
    setRuns(['a', 'b', 'c']);
    await Promise.resolve();
    expect(host.querySelector('.bl-text')!.textContent).toBe('abc');
    dispose();
  });
});
