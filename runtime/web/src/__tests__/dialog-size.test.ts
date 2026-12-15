/** @jest-environment jsdom */
import { observeDialogHeight } from '../dialog-size';
import {
  $signal,
  Dialog,
  Group,
  m$bottomToolbar,
  m$presentAt,
  m$presented,
  Text,
  VStack,
} from '../index';
import { motion } from '../tokens.generated';

const original = {
  resize: globalThis.ResizeObserver,
  animate: HTMLElement.prototype.animate,
  match: globalThis.matchMedia,
};
afterEach(() => {
  globalThis.ResizeObserver = original.resize;
  HTMLElement.prototype.animate = original.animate;
  globalThis.matchMedia = original.match;
  document.body.replaceChildren();
  jest.useRealTimers();
});

async function open(placement: 'center' | 'bottom' | 'right') {
  jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
  const queries = new EventTarget();
  let reduced = false;
  globalThis.matchMedia = (query) =>
    ({
      get matches() {
        return reduced && query.includes('reduced-motion');
      },
      addEventListener: queries.addEventListener.bind(queries),
      removeEventListener: queries.removeEventListener.bind(queries),
    }) as MediaQueryList;
  let notify = () => {};
  const disconnect = jest.fn();
  globalThis.ResizeObserver = class {
    constructor(private readonly run: () => void) {}
    observe(element: HTMLElement) {
      if (element.classList.contains('bl-dialog-content')) notify = this.run;
    }
    disconnect = disconnect;
    unobserve() {}
  } as unknown as typeof ResizeObserver;
  let shown: number | undefined;
  const cancel = jest.fn(() => {
    shown = undefined;
  });
  const animate = jest.fn(() => ({ cancel }));
  HTMLElement.prototype.animate = animate as unknown as typeof HTMLElement.prototype.animate;
  const [visible, setVisible] = $signal(false);
  const dialog = m$presented(m$presentAt(Dialog(Text('Start')), placement), [
    visible,
    setVisible,
  ] as const);
  document.body.append(dialog);
  setVisible(true);
  await Promise.resolve();
  const panel = document.querySelector<HTMLElement>('.bl-dialog');
  if (!panel) throw new Error('Dialog missing');
  let natural = 300;
  Object.defineProperty(panel, 'offsetHeight', { get: () => shown ?? natural });
  notify();
  return {
    animate,
    cancel,
    disconnect,
    change: (next: number, mid?: number) => {
      natural = next;
      shown = mid;
      notify();
    },
    reduce: () => {
      reduced = true;
      queries.dispatchEvent(new Event('change'));
    },
    close: () => setVisible(false),
  };
}

test.each(['center', 'bottom'] as const)(
  '%s dialog retargets from the visible height on quick steps or late content',
  async (placement) => {
    const d = await open(placement);
    expect(d.animate).not.toHaveBeenCalled();
    d.change(300);
    expect(d.animate).not.toHaveBeenCalled();
    d.change(420);
    expect(d.animate).toHaveBeenCalledWith([{ height: '300px' }, { height: '420px' }], {
      ...motion.expand,
      fill: 'both',
    });
    d.change(278, 334);
    expect(d.cancel).toHaveBeenCalledTimes(1);
    expect(d.animate).toHaveBeenLastCalledWith(
      [{ height: '334px' }, { height: '278px' }],
      expect.anything(),
    );
    d.close();
    await Promise.resolve();
    expect(d.disconnect).toHaveBeenCalled();
    expect(d.cancel).toHaveBeenCalledTimes(2);
    d.change(180);
    expect(d.animate).toHaveBeenCalledTimes(2);
  },
);

test('reduced motion cancels an ongoing resize and accepts the natural height immediately', async () => {
  const d = await open('center');
  d.change(400);
  d.reduce();
  expect(d.cancel).toHaveBeenCalledTimes(1);
  d.change(210);
  expect(d.animate).toHaveBeenCalledTimes(1);
  d.close();
});

test('a stepped dialog holds its first frame and measures the natural page and controls independently', async () => {
  const panel = document.createElement('div');
  const content = document.createElement('div');
  const page = VStack(Text('Intro')) as HTMLElement;
  const heading = document.createElement('h2');
  heading.textContent = 'Start';
  page.prepend(heading);
  const screen = m$bottomToolbar(page, Text('Next'), { foot: 'bleed' });
  content.append(Group(screen));
  panel.append(content);
  document.body.append(panel);
  const viewport = screen.querySelector<HTMLElement>('.bl-bottom-toolbar-viewport')!;
  const footer = screen.querySelector<HTMLElement>('.bl-screen-bottom-toolbar')!;
  const targets = new Set<Element>();
  let notifyResize = () => {};
  globalThis.ResizeObserver = class {
    constructor(notify: () => void) {
      notifyResize = notify;
    }
    observe(target: Element) {
      targets.add(target);
    }
    disconnect() {
      targets.clear();
    }
  } as unknown as typeof ResizeObserver;
  let pageHeight = 420;
  Object.defineProperty(page, 'offsetHeight', { get: () => pageHeight });
  Object.defineProperty(footer, 'offsetHeight', { get: () => 84 });
  Object.defineProperty(panel, 'offsetHeight', {
    get: () => Number.parseInt(panel.style.height) || Math.min(pageHeight + 84, 720),
  });
  const animation = { pending: true, cancel: jest.fn(), onfinish: () => {} };
  const animate = jest.fn(() => animation);
  panel.animate = animate as unknown as typeof panel.animate;
  const stop = observeDialogHeight(panel, content);
  expect(panel.hasAttribute('data-dialog-toolbar')).toBe(true);
  expect([...targets]).toEqual([page, footer]);
  pageHeight = 1080;
  heading.textContent = 'Rules';
  await Promise.resolve();
  expect(panel.style.height).toBe('504px');
  notifyResize();
  expect(animate).toHaveBeenCalledTimes(1);
  expect(animate).toHaveBeenCalledWith(
    [{ height: '504px' }, { height: '720px' }],
    expect.anything(),
  );
  animation.onfinish();
  expect(panel.style.height).toBe('');
  viewport.scrollTop = 300;
  pageHeight = 420;
  heading.textContent = 'Start';
  await Promise.resolve();
  expect(viewport.scrollTop).toBe(0);
  expect(panel.style.height).toBe('720px');
  expect(animate).toHaveBeenLastCalledWith(
    [{ height: '720px' }, { height: '504px' }],
    expect.anything(),
  );
  stop();
  expect(panel.style.height).toBe('');
  expect(targets.size).toBe(0);
});

test('a fixed-height side sheet leaves content changes to its scroll view', async () => {
  const d = await open('right');
  d.change(400);
  expect(d.animate).not.toHaveBeenCalled();
  d.close();
});
