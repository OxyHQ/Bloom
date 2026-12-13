/** @jest-environment jsdom */
// `StatBar`, `SplitBar`, `Meter` / `ProgressBar`, `Sparkline` and `CappedChipRow` on the DOM (Mention's G11): what each draws, how it
// answers its modifiers, and the line fitting of the capped row (jsdom has no layout, so the pills' widths are
// given).

import {
  $r,
  $signal,
  CappedChipRow,
  Chip,
  m$decorative,
  m$filled,
  m$foreground,
  m$lines,
  m$rangeLabels,
  m$segments,
  m$shape,
  m$thickness,
  m$tint,
  m$trackTint,
  m$trailing,
  m$valueText,
  Meter,
  mount,
  ProgressBar,
  Sparkline,
  SplitBar,
  StatBar,
  Text,
} from '../index';
import { setPlotClockForTests } from '../plot-motion';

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

describe('StatBar', () => {
  it('is a progressbar named by its label, filled value of max', () => {
    const { host, dispose } = mounted(() => StatBar('Storage', 40, 160));
    const bar = host.querySelector('[role=progressbar]') as HTMLElement;
    expect(bar.getAttribute('aria-label')).toBe('Storage');
    expect(bar.getAttribute('aria-valuenow')).toBe('25');
    expect(bar.getAttribute('aria-valuetext')).toBe('25%');
    expect((host.querySelector('.bl-meter-fill') as HTMLElement).style.width).toBe('25%');
    expect(host.querySelector('.bl-statbar-label')?.textContent).toBe('Storage');
    dispose();
  });

  it('reads a non-finite value or a non-positive max as empty and clamps to the track', () => {
    for (const [value, max, width] of [
      [Number.NaN, 100, '0%'],
      [10, 0, '0%'],
      [250, 100, '100%'],
      [-5, 100, '0%'],
    ] as const) {
      const { host, dispose } = mounted(() => StatBar('x', value, max));
      expect((host.querySelector('.bl-meter-fill') as HTMLElement).style.width).toBe(width);
      dispose();
    }
  });

  it('follows a signal', async () => {
    const [percent, setPercent] = $signal(10);
    const { host, dispose } = mounted(() => StatBar('Votes', percent, 100));
    expect((host.querySelector('.bl-meter-fill') as HTMLElement).style.width).toBe('10%');
    setPercent(60);
    await Promise.resolve();
    expect((host.querySelector('.bl-meter-fill') as HTMLElement).style.width).toBe('60%');
    dispose();
  });

  it('takes its colours, thickness, trailing view and range labels', () => {
    const { host, dispose } = mounted(() =>
      m$rangeLabels(
        m$trailing(
          m$thickness(m$trackTint(m$tint(StatBar('Votes', 30, 100), 'success'), 'border'), 'sm'),
          Text('30%'),
        ),
        '0',
        '100',
      ),
    );
    const root = host.querySelector('.bl-statbar') as HTMLElement;
    expect(root.style.getPropertyValue('--bl-meter-fill')).toBe('var(--success)');
    expect(root.style.getPropertyValue('--bl-meter-track')).toBe('var(--border)');
    expect(root.style.getPropertyValue('--bl-meter-h')).toMatch(/px$/);
    expect(host.querySelector('.bl-statbar-trailing')?.textContent).toBe('30%');
    expect((host.querySelector('.bl-statbar-trailing') as HTMLElement).hidden).toBe(false);
    expect(
      Array.from(host.querySelectorAll('.bl-statbar-foot span')).map((s) => s.textContent),
    ).toEqual(['0', '100']);
    dispose();
  });
});

describe('Meter and ProgressBar', () => {
  it('is the bar alone, value of total (1 by default), as wide as its room and following its value', async () => {
    const [time, setTime] = $signal(12);
    const { host, dispose } = mounted(() => ProgressBar(time, 48));
    const bar = host.querySelector('.bl-meter') as HTMLElement;
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('25');
    expect((bar.firstElementChild as HTMLElement).style.width).toBe('25%');
    setTime(24);
    await Promise.resolve();
    expect((bar.firstElementChild as HTMLElement).style.width).toBe('50%');
    dispose();
    const meter = mounted(() => Meter(0.4));
    expect((meter.host.querySelector('.bl-meter-fill') as HTMLElement).style.width).toBe('40%');
    meter.dispose();
  });

  it('takes a role at an opacity for its rail, a thickness, a reading, and no role when decorative', () => {
    const { host, dispose } = mounted(() =>
      m$valueText(
        m$thickness(m$trackTint(m$tint(Meter(3, 5), 'white'), 'white/25'), '3'),
        '3 of 5',
      ),
    );
    const bar = host.querySelector('.bl-meter') as HTMLElement;
    expect(bar.style.getPropertyValue('--bl-meter-track')).toContain('25%');
    expect(bar.style.getPropertyValue('--bl-meter-h')).toBe('3px');
    expect(bar.getAttribute('aria-valuetext')).toBe('3 of 5');
    dispose();
    const quiet = mounted(() => m$decorative(ProgressBar(1, 2)));
    const silent = quiet.host.querySelector('.bl-meter') as HTMLElement;
    expect(silent.getAttribute('role')).toBeNull();
    expect(silent.getAttribute('aria-hidden')).toBe('true');
    quiet.dispose();
  });
});

describe('Meter(…).segments', () => {
  it('draws its fill as shares of its total, one after another, each in its tint, and stays one progressbar of the whole', async () => {
    const [docs, setDocs] = $signal(10);
    const { host, dispose } = mounted(() =>
      m$segments(
        m$trackTint(Meter(40, 100), 'border'),
        $r(() => [docs(), 20, 10]),
        ['info', 'warning', null],
      ),
    );
    const bar = host.querySelector('.bl-meter') as HTMLElement;
    expect(bar.classList.contains('bl-meter-segmented')).toBe(true);
    expect(bar.getAttribute('aria-valuenow')).toBe('40');
    const parts = () => Array.from(bar.querySelectorAll('.bl-meter-segment')) as HTMLElement[];
    expect(parts().map((p) => p.style.width)).toEqual(['10%', '20%', '10%']);
    expect(parts()[0]?.style.background).toContain('--info');
    expect(parts()[1]?.style.background).toContain('--warning');
    // No tint of its own: the fill's colour (the stylesheet's `--bl-meter-fill`).
    expect(parts()[2]?.style.background).toBe('');
    setDocs(30);
    await Promise.resolve();
    expect(parts().map((p) => p.style.width)).toEqual(['30%', '20%', '10%']);
    dispose();
  });

  it('never runs past the track: the shares past the total are cut, an empty or negative one is no box', () => {
    const { host, dispose } = mounted(() => m$segments(Meter(1, 10), [6, 0, -2, 7], []));
    const widths = Array.from(host.querySelectorAll('.bl-meter-segment')).map(
      (p) => (p as HTMLElement).style.width,
    );
    expect(widths).toEqual(['60%', '40%']);
    dispose();
  });
});

describe('SplitBar', () => {
  it('splits at its percent, with the whole percentage and the two values', () => {
    const { host, dispose } = mounted(() => SplitBar('Flow', 62.4, 'In 620', 'Out 380'));
    expect(host.querySelector('.bl-statbar-percent')?.textContent).toBe('62%');
    expect((host.querySelector('.bl-meter-fill') as HTMLElement).style.width).toBe('62.4%');
    expect(
      Array.from(host.querySelectorAll('.bl-statbar-foot span')).map((s) => s.textContent),
    ).toEqual(['In 620', 'Out 380']);
    dispose();
  });
});

describe('Sparkline', () => {
  // The lines as they end: reduced motion draws them at once (`plot-motion.test.ts` plays them).
  beforeAll(() => setPlotClockForTests(undefined, true));
  afterAll(() => setPlotClockForTests(undefined));
  const paths = (host: HTMLElement) => Array.from(host.querySelectorAll('path'));

  it('draws a decorative filled curve scaled to its own range, 72 by 28 by default', async () => {
    const { host, dispose } = mounted(() => Sparkline([1, 3, 2, 5]));
    await Promise.resolve();
    const root = host.querySelector('.bl-sparkline') as HTMLElement;
    expect(root.getAttribute('aria-hidden')).toBe('true');
    expect(root.style.width).toBe('72px');
    expect(root.style.height).toBe('28px');
    const [area, line] = paths(host);
    expect(line?.getAttribute('d')).toMatch(/^M2\.5,\d+(\.\d+)?C/);
    expect(area?.getAttribute('fill')).toMatch(/^url\(#bl-spark\d+-fill\)$/);
    dispose();
  });

  it('has the same points on the same data as the React sparkline (a flat series sits on the middle line)', async () => {
    const { host, dispose } = mounted(() =>
      m$shape(Sparkline([4, 4, 4], { width: 50, height: 24 }), 'sharp'),
    );
    await Promise.resolve();
    const line = paths(host).pop();
    expect(line?.getAttribute('d')).toBe('M2.5,12L25,12L47.5,12');
    expect((host.querySelector('.bl-sparkline') as HTMLElement).style.width).toBe('50px');
    dispose();
  });

  it('draws nothing under two points, and no fill when it is not filled', async () => {
    const one = mounted(() => Sparkline([1]));
    await Promise.resolve();
    expect(one.host.querySelector('svg')).toBeNull();
    one.dispose();
    const bare = mounted(() => m$filled(Sparkline([1, 2]), false));
    await Promise.resolve();
    expect(paths(bare.host).filter((p) => p.style.display !== 'none')).toHaveLength(1);
    bare.dispose();
  });

  it('is built once and updates its paths in place when the data changes', async () => {
    const [series, setSeries] = $signal<number[]>([1, 2, 3]);
    const { host, dispose } = mounted(() => Sparkline(series));
    await Promise.resolve();
    const svg = host.querySelector('svg');
    const line = paths(host).pop();
    const before = line?.getAttribute('d');
    setSeries([3, 1, 2]);
    // The signal's effect runs on a microtask, and the draw it asks for on the next.
    await Promise.resolve();
    await Promise.resolve();
    expect(host.querySelector('svg')).toBe(svg);
    expect(paths(host).pop()).toBe(line);
    expect(line?.getAttribute('d')).not.toBe(before);
    dispose();
  });

  it('takes its colour from .foreground, over its tone, whatever the order', async () => {
    for (const build of [
      () => m$tint(m$foreground(Sparkline([1, 2]), 'primary'), 'negative'),
      () => m$foreground(m$tint(Sparkline([1, 2]), 'negative'), 'primary'),
    ]) {
      const { host, dispose } = mounted(build);
      await Promise.resolve();
      const root = host.querySelector('.bl-sparkline') as HTMLElement;
      expect(root.style.color).toBe('var(--primary)');
      dispose();
    }
  });

  it('takes its tone and is an image when it is named', async () => {
    const { host, dispose } = mounted(() =>
      m$tint(Sparkline([1, 2], { accessibilityLabel: 'Trend' }), 'negative'),
    );
    await Promise.resolve();
    const root = host.querySelector('.bl-sparkline') as HTMLElement;
    expect(root.style.getPropertyValue('--bl-spark-tone')).toBe('var(--error-text)');
    expect(root.getAttribute('role')).toBe('img');
    expect(root.getAttribute('aria-label')).toBe('Trend');
    expect(root.hasAttribute('aria-hidden')).toBe(false);
    dispose();
  });
});

describe('CappedChipRow', () => {
  /** jsdom lays nothing out: each pill is `width` wide, the row `row` wide, with a gap of 8. */
  function layout(widths: number[], row: number, more = 24) {
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
    const rect = jest
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('bl-capped-more')) return { width: more } as DOMRect;
        const index = Array.from(this.parentElement?.children ?? []).indexOf(this);
        return { width: widths[index] ?? 0 } as DOMRect;
      });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => row,
    });
    return () => {
      rect.mockRestore();
      delete proto.clientWidth;
    };
  }

  const pills = (n: number) => Array.from({ length: n }, (_, i) => Chip(`link ${i}`));

  it('shows every pill that fits on its lines, and no "+N" pill', async () => {
    const restore = layout([50, 50, 50], 200);
    const { host, dispose } = mounted(() => CappedChipRow(...pills(3)));
    await Promise.resolve();
    expect(
      host.querySelectorAll('.bl-capped > .bl-chip[hidden]:not(.bl-capped-more)'),
    ).toHaveLength(0);
    expect((host.querySelector('.bl-capped-more') as HTMLElement).hidden).toBe(true);
    dispose();
    restore();
  });

  it('hides the pills past its lines behind a "+N" pill that the row keeps room for', async () => {
    // Row 100: lines hold two pills of 40 (40 + 8 + 40 = 88); four pills of 40 need two lines, six three.
    const restore = layout([40, 40, 40, 40, 40, 40], 100);
    const { host, dispose } = mounted(() => m$lines(CappedChipRow(...pills(6)), 2));
    await Promise.resolve();
    const items = Array.from(
      host.querySelectorAll('.bl-capped > .bl-chip:not(.bl-capped-more)'),
    ) as HTMLElement[];
    expect(items.map((i) => i.hidden)).toEqual([false, false, false, true, true, true]);
    const more = host.querySelector('.bl-capped-more') as HTMLElement;
    expect(more.hidden).toBe(false);
    expect(more.textContent).toBe('+3');
    expect(more.getAttribute('aria-label')).toBe('Show 3 more');
    dispose();
    restore();
  });

  it('shows the rest, for good, when the "+N" pill is pressed', async () => {
    const restore = layout([40, 40, 40, 40, 40, 40], 100);
    const { host, dispose } = mounted(() => CappedChipRow(...pills(6)));
    await Promise.resolve();
    (host.querySelector('.bl-capped-more') as HTMLElement).click();
    expect(
      host.querySelectorAll('.bl-capped > .bl-chip[hidden]:not(.bl-capped-more)'),
    ).toHaveLength(0);
    expect((host.querySelector('.bl-capped-more') as HTMLElement).hidden).toBe(true);
    dispose();
    restore();
  });

  it('is a group', () => {
    const { host, dispose } = mounted(() => CappedChipRow());
    expect(host.querySelector('.bl-capped')?.getAttribute('role')).toBe('group');
    dispose();
  });
});
