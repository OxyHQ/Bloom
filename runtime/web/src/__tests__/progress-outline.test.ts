/** @jest-environment jsdom */
// `ProgressOutline` on the DOM (FileUpload's upload): the outline traced round the node's measured size from the top centre clockwise,
// inset half its line and its corner that less half its line (the kit's 1 in, 15 round, 2 wide in a 16 round box), the share as the
// dash's length on an outline of 100, closed at the whole total, nothing at none, and hidden from assistive technology.

import { $signal, m$cornerRadius, m$thickness, m$tint, mount, ProgressOutline } from '../index';
import { progressOutlinePath } from '../display';

type Observed = (entries: { contentRect: { width: number; height: number } }[]) => void;
let observed: { callback: Observed; target: Element }[] = [];

beforeEach(() => {
  observed = [];
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    constructor(private readonly callback: Observed) {}
    observe(target: Element) {
      observed.push({ callback: this.callback, target });
    }
    disconnect() {}
  };
});

afterEach(() => {
  delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
});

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

/** The layout a browser would report for the node, before its first paint. */
function resize(width: number, height: number) {
  for (const { callback } of observed) callback([{ contentRect: { width, height } }]);
}

describe('progressOutlinePath', () => {
  it('starts at the top centre and runs clockwise round a rounded rectangle', () => {
    expect(progressOutlinePath(300, 164, 1, 15)).toBe(
      'M 150 1 H 284 A 15 15 0 0 1 299 16 V 148 A 15 15 0 0 1 284 163 H 16 A 15 15 0 0 1 1 148 V 16 A 15 15 0 0 1 16 1 Z',
    );
  });

  it('keeps its corners inside a box too small for them', () => {
    expect(progressOutlinePath(20, 10, 1, 15)).toBe(
      'M 10 1 H 15 A 4 4 0 0 1 19 5 V 5 A 4 4 0 0 1 15 9 H 5 A 4 4 0 0 1 1 5 V 5 A 4 4 0 0 1 5 1 Z',
    );
  });
});

describe('ProgressOutline', () => {
  it('traces its measured box, the kit’s 2 wide line 1 in and 15 round, and draws the share of the outline', () => {
    const { host, dispose } = mounted(() => ProgressOutline(42, 100));
    const node = host.querySelector('.bl-progress-outline') as HTMLElement;
    expect(node.getAttribute('aria-hidden')).toBe('true');
    expect(observed.map((o) => o.target)).toEqual([node]);
    resize(300, 164);
    const svg = node.querySelector('svg') as SVGSVGElement;
    const line = node.querySelector('.bl-progress-outline-line') as SVGPathElement;
    expect(svg.getAttribute('viewBox')).toBe('0 0 300 164');
    expect(line.getAttribute('d')).toBe(progressOutlinePath(300, 164, 1, 15));
    expect(line.getAttribute('pathLength')).toBe('100');
    expect(line.getAttribute('stroke-width')).toBe('2');
    expect(line.getAttribute('stroke-dasharray')).toBe('42 200');
    expect(line.style.visibility).toBe('');
    dispose();
  });

  it('follows its value: nothing at none, closed at the whole total', async () => {
    const [value, setValue] = $signal(0);
    const { host, dispose } = mounted(() => ProgressOutline(value, 100));
    const line = host.querySelector('.bl-progress-outline-line') as SVGPathElement;
    expect(line.style.visibility).toBe('hidden');
    setValue(100);
    await Promise.resolve();
    expect(line.getAttribute('stroke-dasharray')).toBe('102 200');
    expect(line.style.visibility).toBe('');
    setValue(150);
    await Promise.resolve();
    expect(line.getAttribute('stroke-dasharray')).toBe('102 200');
    dispose();
  });

  it('takes its colour, line and corner', () => {
    const { host, dispose } = mounted(() =>
      m$cornerRadius(m$thickness(m$tint(ProgressOutline(0.5), 'success'), '2xs'), 'xl'),
    );
    resize(100, 60);
    const node = host.querySelector('.bl-progress-outline') as HTMLElement;
    const line = node.querySelector('.bl-progress-outline-line') as SVGPathElement;
    expect(node.style.getPropertyValue('--bl-progress-outline')).toContain('success');
    expect(line.getAttribute('stroke-width')).toBe('2');
    expect(line.getAttribute('d')).toBe(progressOutlinePath(100, 60, 1, 19));
    expect(line.getAttribute('stroke-dasharray')).toBe('50 200');
    dispose();
  });
});
