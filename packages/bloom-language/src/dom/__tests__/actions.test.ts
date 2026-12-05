/** @jest-environment jsdom */
// `ActionBar` and `Action` on the DOM (Mention's G15): the count through the bar's format, the active state and its glyph, the pop on a press that
// turns an action on, zero counts, the trailing slot, and a list a view reads spread into a text.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import {
  $nodes,
  $r,
  $signal,
  Action,
  ActionBar,
  m$active,
  m$activeIcon,
  m$axis,
  m$count,
  m$countFormat,
  m$link,
  m$onPress,
  m$showZeroCounts,
  m$tint,
  m$trailing,
  mount,
  Text,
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

  it('stacks vertically and draws white over an image', () => {
    const { host, dispose } = mounted(() =>
      m$tint(m$axis(ActionBar(Action('M0 0', 'Like')), 'vertical'), 'onImage'),
    );
    const bar = host.querySelector('.bl-actionbar')!;
    expect(bar.classList.contains('bl-actionbar-vertical')).toBe(true);
    expect(bar.classList.contains('bl-actionbar-onimage')).toBe(true);
    dispose();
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
        m$active(
          Action('M0 0', 'Like'),
          $r(() => on()),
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
      m$active(
        Action('M0 0', 'Like'),
        $r(() => arrived()),
      ),
    );
    setArrived(true);
    await Promise.resolve();
    expect(
      (fresh.host.querySelector('.bl-action') as HTMLElement).classList.contains('bl-action-pop'),
    ).toBe(false);
    fresh.dispose();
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

describe('.link', () => {
  it('is a link that opens its address when it is pressed', () => {
    const open = jest.spyOn(window, 'open').mockImplementation(() => null);
    const { host, dispose } = mounted(() => m$link(Text('terms'), 'https://oxy.so/terms'));
    const e = host.querySelector('.bl-text') as HTMLElement;
    expect(e.getAttribute('role')).toBe('link');
    e.click();
    expect(open).toHaveBeenCalledWith('https://oxy.so/terms', '_blank', 'noopener');
    open.mockRestore();
    dispose();
  });
});
