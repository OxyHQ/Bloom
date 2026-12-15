/** @jest-environment jsdom */
// Mention's DOM gaps (G15): a text's line and slant and shadow, a wrapping stack's gaps, a pinned view, the
// cursor, the faded press, the inverted button, the double tap and a view that follows the scroll.

import {
  $r,
  $signal,
  Button,
  HStack,
  m$accessibilityAction,
  m$cursor,
  m$hint,
  m$horizontalSpacing,
  m$inverted,
  m$italic,
  m$onDoubleTap,
  m$onPress,
  m$position,
  m$pressFade,
  m$scrollLinked,
  m$strikethrough,
  m$textShadow,
  m$underline,
  m$verticalSpacing,
  m$wrap,
  mount,
  SVGIcon,
  Text,
  VStack,
} from '../index';
import { STYLESHEET } from '../styles.generated';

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

describe('text modifiers', () => {
  it('draws the underline and the line through together, and the slant', () => {
    const { host, dispose } = mounted(() => m$italic(m$strikethrough(m$underline(Text('terms')))));
    const e = host.querySelector('.bl-text') as HTMLElement;
    expect(e.style.textDecorationLine).toBe('underline line-through');
    expect(e.style.fontStyle).toBe('italic');
    dispose();
  });

  it('draws one line alone', () => {
    const { host, dispose } = mounted(() => m$strikethrough(Text('old')));
    expect((host.querySelector('.bl-text') as HTMLElement).style.textDecorationLine).toBe(
      'line-through',
    );
    dispose();
  });

  it('sets the shadow as its CSS text', () => {
    const { host, dispose } = mounted(() =>
      m$textShadow(Text('caption'), '0 1px 3px rgb(0 0 0 / 0.8)'),
    );
    expect((host.querySelector('.bl-text') as HTMLElement).style.textShadow).toBe(
      '0 1px 3px rgb(0 0 0 / 0.8)',
    );
    dispose();
  });
});

describe('a wrapping stack', () => {
  it('has a gap for each axis', () => {
    const { host, dispose } = mounted(() =>
      m$verticalSpacing(m$horizontalSpacing(m$wrap(HStack(Text('a'), Text('b'))), 'xl'), 'sm'),
    );
    const e = host.querySelector('.bl-h') as HTMLElement;
    expect(e.style.columnGap).toBe('20px');
    expect(e.style.rowGap).toBe('8px');
    dispose();
  });

  it('follows a spacing that changes', async () => {
    const [gap, setGap] = $signal('sm');
    const { host, dispose } = mounted(() =>
      m$horizontalSpacing(
        HStack(Text('a')),
        $r(() => gap()),
      ),
    );
    const e = host.querySelector('.bl-h') as HTMLElement;
    expect(e.style.columnGap).toBe('8px');
    setGap('lg');
    await Promise.resolve();
    expect(e.style.columnGap).toBe('16px');
    dispose();
  });
});

describe('.position', () => {
  it('pins to the edges it names, out of the flow', () => {
    const { host, dispose } = mounted(() =>
      m$position(VStack(Text('x')), { top: 'none', leading: 'xs', trailing: '-sm' }),
    );
    const e = host.querySelector('.bl-v') as HTMLElement;
    expect(e.style.position).toBe('absolute');
    expect(e.style.top).toBe('0px');
    expect(e.style.insetInlineStart).toBe('4px');
    expect(e.style.insetInlineEnd).toBe('calc(8px * -1)');
    dispose();
  });

  it('takes an axis for both sides, and a side wins over it', () => {
    const { host, dispose } = mounted(() =>
      m$position(VStack(Text('x')), { vertical: 'none', bottom: 'lg', left: 'md' }),
    );
    const e = host.querySelector('.bl-v') as HTMLElement;
    expect(e.style.top).toBe('0px');
    expect(e.style.bottom).toBe('16px');
    expect(e.style.left).toBe('12px');
    dispose();
  });
});

describe('.cursor and .pressFade', () => {
  it('sets the cursor', () => {
    const { host, dispose } = mounted(() => m$cursor(VStack(Text('x')), 'pointer'));
    expect((host.querySelector('.bl-v') as HTMLElement).style.cursor).toBe('pointer');
    dispose();
  });

  it('keeps the press at its opacity in a variable the stylesheet reads, 0.2 without a value', () => {
    const faded = mounted(() =>
      m$pressFade(
        m$onPress(VStack(Text('x')), () => {}),
        '70',
      ),
    );
    const e = faded.host.querySelector('.bl-fade') as HTMLElement;
    expect(e.style.getPropertyValue('--bl-fade')).toBe('0.7');
    expect(e.classList.contains('bl-pressable')).toBe(true);
    faded.dispose();
    const plain = mounted(() => m$pressFade(VStack(Text('x'))));
    expect(
      (plain.host.querySelector('.bl-fade') as HTMLElement).style.getPropertyValue('--bl-fade'),
    ).toBe('');
    plain.dispose();
  });
});

describe('.inverted', () => {
  it('is a class of the button the stylesheet paints', async () => {
    const [on, setOn] = $signal(true);
    const { host, dispose } = mounted(() =>
      m$inverted(
        Button(Text('Sign in')),
        $r(() => on()),
      ),
    );
    const e = host.querySelector('button') as HTMLElement;
    expect(e.classList.contains('bl-inverted')).toBe(true);
    setOn(false);
    await Promise.resolve();
    expect(e.classList.contains('bl-inverted')).toBe(false);
    dispose();
  });

  // Button.web.tsx hands `inverted` the text colour as the button's colour and the surface material paints it at 0.72 with the solid
  // button's hairline shadow: a signed-out banner's "Continue with Oxy" is slate (68,90,108 over the page), not an opaque ink.
  it("paints the fill at the surface material's 0.72, with no shadow, at every state", () => {
    const rule = STYLESHEET.split('/*needs:bl-inverted*/')[1]!
      .split('/*end*/')[0]!
      .replace(/\( /g, '(')
      .replace(/ \)/g, ')');
    for (const state of ['bg', 'h', 'a', 'd']) {
      expect(rule).toMatch(
        new RegExp(`--bl-btn-${state}: color-mix\\(in srgb, [^;]*72%, transparent\\);`),
      );
    }
    // No shadow: a Button casts none (ADR 0015).
    expect(rule).not.toContain('shadow');
  });
});

describe('a framed panel (Card.pinned)', () => {
  // `raisedFill` is the surface's next level (Bloom's Card: `surfaceFillOn`, the text over the fill at 7% light / 10% dark). A panel publishes it
  // beside its own fill, so a post's outline card is the step the React Card paints (224,231,241 on Mention's panel), not the page's flat card colour.
  it('publishes the next level of its fill for raisedFill', () => {
    const rule = STYLESHEET.split('/*needs:bl-card-panel*/')[1]!.split('/*end*/')[0]!;
    expect(rule).toContain('--bloom-surface: var(--bl-panel-body);');
    expect(rule).toMatch(
      /--bloom-surface-raised: light-dark\(\s*color-mix\(in srgb, var\(--foreground\) 7%, var\(--bl-panel-body\)\),\s*color-mix\(in srgb, var\(--foreground\) 10%, var\(--bl-panel-body\)\)\s*\);/,
    );
  });
});

describe('.onDoubleTap', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const click = (e: HTMLElement, detail: number) =>
    e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }));

  it('runs on the second tap and not the single press, which waits out the window', () => {
    const press = jest.fn();
    const double = jest.fn();
    const { host, dispose } = mounted(() =>
      m$onDoubleTap(m$onPress(VStack(Text('x')), press), double),
    );
    const e = host.querySelector('.bl-v') as HTMLElement;
    click(e, 1);
    expect(press).not.toHaveBeenCalled();
    click(e, 2);
    expect(double).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(400);
    expect(press).not.toHaveBeenCalled();
    dispose();
  });

  it('presses once the window passes with no second tap', () => {
    const press = jest.fn();
    const double = jest.fn();
    const { host, dispose } = mounted(() =>
      m$onDoubleTap(m$onPress(VStack(Text('x')), press), double),
    );
    const e = host.querySelector('.bl-v') as HTMLElement;
    click(e, 1);
    jest.advanceTimersByTime(299);
    expect(press).not.toHaveBeenCalled();
    jest.advanceTimersByTime(2);
    expect(press).toHaveBeenCalledTimes(1);
    expect(double).not.toHaveBeenCalled();
    dispose();
  });

  it('holds nothing back on a view with no press of its own', () => {
    const double = jest.fn();
    const { host, dispose } = mounted(() => m$onDoubleTap(VStack(Text('x')), double));
    const e = host.querySelector('.bl-v') as HTMLElement;
    click(e, 1);
    expect(double).not.toHaveBeenCalled();
    click(e, 2);
    expect(double).toHaveBeenCalledTimes(1);
    dispose();
  });

  it("counts the taps on its own window, not the browser's count", () => {
    const press = jest.fn();
    const double = jest.fn();
    const { host, dispose } = mounted(() =>
      m$onDoubleTap(m$onPress(VStack(Text('x')), press), double),
    );
    const e = host.querySelector('.bl-v') as HTMLElement;
    // A phone's browser that counts no taps: the second, inside the window, is still the double tap.
    click(e, 1);
    jest.advanceTimersByTime(200);
    click(e, 1);
    expect(double).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(400);
    expect(press).not.toHaveBeenCalled();
    // A desktop whose double-click time is longer than the window: the press ran, and the late second click is a press
    // of its own, never the double tap as well.
    click(e, 1);
    jest.advanceTimersByTime(350);
    expect(press).toHaveBeenCalledTimes(1);
    click(e, 2);
    jest.advanceTimersByTime(350);
    expect(press).toHaveBeenCalledTimes(2);
    expect(double).toHaveBeenCalledTimes(1);
    dispose();
  });

  it('presses at once from the keyboard, which has no double tap', () => {
    const press = jest.fn();
    const double = jest.fn();
    const { host, dispose } = mounted(() =>
      m$onDoubleTap(m$onPress(VStack(Text('x')), press), double),
    );
    const e = host.querySelector('.bl-v') as HTMLElement;
    click(e, 0);
    expect(press).toHaveBeenCalledTimes(1);
    click(e, 0);
    expect(press).toHaveBeenCalledTimes(2);
    expect(double).not.toHaveBeenCalled();
    dispose();
  });

  it("lets the held tap through on a vector that has no click() of its own (Home's mark)", () => {
    const press = jest.fn();
    const { host, dispose } = mounted(() =>
      m$onDoubleTap(m$onPress(SVGIcon('M0,0 L10,10', '0 0 10 10'), press), () => {}),
    );
    const e = host.querySelector('svg') as unknown as HTMLElement;
    click(e, 1);
    jest.advanceTimersByTime(301);
    expect(press).toHaveBeenCalledTimes(1);
    e.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(press).toHaveBeenCalledTimes(2);
    dispose();
  });

  it('selects no text on the second press of a double click', () => {
    const { host, dispose } = mounted(() =>
      m$onDoubleTap(
        m$onPress(VStack(Text('x')), () => {}),
        () => {},
      ),
    );
    const e = host.querySelector('.bl-v') as HTMLElement;
    click(e, 1);
    const second = new MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 2 });
    e.dispatchEvent(second);
    expect(second.defaultPrevented).toBe(true);
    dispose();
  });
});

describe('.accessibilityAction', () => {
  it("says its names after the hint, in the chain's order, and follows a name that changes", async () => {
    const [hidden, setHidden] = $signal(false);
    const { host, dispose } = mounted(() =>
      m$accessibilityAction(
        m$accessibilityAction(
          m$hint(
            m$onPress(VStack(Text('x')), () => {}),
            'Opens the feed',
          ),
          $r(() => (hidden() ? 'Show tabs' : 'Hide tabs')),
          () => {},
        ),
        'Refresh',
        () => {},
      ),
    );
    const e = host.querySelector('.bl-v') as HTMLElement;
    expect(e.getAttribute('aria-description')).toBe('Opens the feed, Hide tabs, Refresh');
    setHidden(true);
    await Promise.resolve();
    expect(e.getAttribute('aria-description')).toBe('Opens the feed, Show tabs, Refresh');
    dispose();
  });

  it('says nothing with no name', () => {
    const { host, dispose } = mounted(() =>
      m$accessibilityAction(VStack(Text('x')), null, () => {}),
    );
    expect((host.querySelector('.bl-v') as HTMLElement).hasAttribute('aria-description')).toBe(
      false,
    );
    dispose();
  });
});

describe('.scrollLinked', () => {
  it('writes the range and the values at its end for the stylesheet', () => {
    const { host, dispose } = mounted(() =>
      m$scrollLinked(VStack(Text('x')), {
        over: { lowerBound: 0, upperBound: 120 },
        scale: 0.45,
        y: 16,
        opacity: 'half',
        anchor: 'top-leading',
      }),
    );
    const e = host.querySelector('.bl-linked') as HTMLElement;
    const v = (name: string) => e.style.getPropertyValue(`--bl-linked-${name}`);
    expect(v('from')).toBe('0px');
    expect(v('to')).toBe('120px');
    expect(v('scale')).toBe('0.45');
    expect(v('y')).toBe('16px');
    expect(v('x')).toBe('');
    expect(v('opacity')).toBe('0.5');
    expect(v('origin')).toBe('top left');
    dispose();
  });
});
