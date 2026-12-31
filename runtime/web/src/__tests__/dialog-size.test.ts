/** @jest-environment jsdom */
import { observeDialogSize } from '../dialog-size';
import {
  $signal,
  Dialog,
  Group,
  m$bottomToolbar,
  m$frame,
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

async function open(placement: 'center' | 'bottom' | 'right', initial = 300) {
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
  const [frame, setFrame] = $signal({ maxWidth: 880 });
  const [step, setStep] = $signal('Start');
  const dialog = m$presented(m$frame(m$presentAt(Dialog(Text(step)), placement), frame), [
    visible,
    setVisible,
  ] as const);
  document.body.append(dialog);
  setVisible(true);
  await Promise.resolve();
  const panel = document.querySelector<HTMLElement>('.bl-dialog');
  if (!panel) throw new Error('Dialog missing');
  let natural = initial;
  Object.defineProperty(panel, 'offsetHeight', { configurable: true, get: () => shown ?? natural });
  notify();
  return {
    animate,
    panel,
    setStep,
    setFrame,
    resize: () => notify(),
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

test('a split dialog and its new step move together between the measured frames, in either direction', async () => {
  const d = await open('center', 594);
  const { panel } = d;
  const content = panel.querySelector<HTMLElement>('.bl-dialog-content');
  if (!content) throw new Error('Dialog body missing');
  const field = document.createElement('input');
  content.append(field);
  field.focus();
  let live: { width: number; height: number } | undefined;
  let cap = 880;
  const naturalWidth = () =>
    Math.min(cap, Number.parseInt(panel.style.getPropertyValue('--bl-dialog-max-width'), 10));
  Object.defineProperty(panel, 'offsetWidth', {
    get: () => live?.width ?? (Number.parseInt(panel.style.width, 10) || naturalWidth()),
  });
  Object.defineProperty(panel, 'offsetHeight', {
    get: () =>
      live?.height ??
      (Number.parseInt(panel.style.height, 10) ||
        Math.min(648, naturalWidth() === 420 ? 748 : 594)),
  });
  const transition = () => ({
    pending: false,
    onfinish: () => {},
    cancel: jest.fn(() => {
      live = undefined;
    }),
  });
  const box = jest.fn(transition);
  const body = jest.fn(transition);
  panel.animate = box as unknown as typeof panel.animate;
  content.animate = body as unknown as typeof content.animate;
  d.resize();
  await Promise.resolve();
  const show = async (maxWidth: number, step?: string) => {
    d.setFrame({ maxWidth });
    if (step) d.setStep(step);
    await Promise.resolve();
    await Promise.resolve();
  };
  const wide = { width: '880px', height: '594px' };
  const narrow = { width: '420px', height: '648px' };
  const timing = { ...motion.expand, fill: 'both' };
  await show(420, 'Create account');
  expect(box).toHaveBeenCalledWith([wide, narrow], timing);
  expect(body).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], timing);
  expect(panel.style.maxWidth).toBe('100%');
  expect(panel.offsetWidth).toBe(880);
  expect(panel.offsetHeight).toBe(594);
  live = { width: 624, height: 624 };
  d.resize();
  d.resize();
  await Promise.resolve();
  expect(box).toHaveBeenCalledTimes(1);
  const first = box.mock.results[0]?.value;
  first.onfinish();
  expect(panel.style.maxWidth).toBe('');
  expect(panel.style.width).toBe('');
  expect(panel.style.height).toBe('');
  expect(panel.offsetWidth).toBe(420);
  expect(panel.offsetHeight).toBe(648);
  expect(body.mock.results[0]?.value.cancel).toHaveBeenCalled();

  await show(880, 'Sign in');
  expect(box).toHaveBeenLastCalledWith([narrow, wide], timing);
  expect(panel.offsetWidth).toBe(420);
  expect(panel.offsetHeight).toBe(648);
  live = { width: 515, height: 639 };
  await show(420, 'Create account');
  expect(box).toHaveBeenLastCalledWith([{ width: '515px', height: '639px' }, narrow], timing);
  expect(box.mock.results[1]?.value.cancel).toHaveBeenCalled();
  box.mock.results[1]?.value.onfinish();
  expect(panel.style.width).toBe('515px');
  box.mock.results[2]?.value.onfinish();
  expect(document.activeElement).toBe(field);
  expect(body).toHaveBeenCalledTimes(3);

  // Just a frame binding changed. Keep the existing fields visible, and
  // measure the available width rather than using the requested maximum.
  cap = 745;
  await show(880);
  expect(box).toHaveBeenLastCalledWith([narrow, { width: '745px', height: '594px' }], timing);
  expect(body).toHaveBeenCalledTimes(3);
  d.reduce();
  expect(panel.style.width).toBe('');
  expect(panel.style.maxWidth).toBe('');
  expect(panel.style.height).toBe('');
  await show(420, 'Next');
  expect(box).toHaveBeenCalledTimes(4);
  d.close();
});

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

test('changing an amount under a stable toolbar does not scroll a keypad out of reach', async () => {
  const panel = document.createElement('div');
  const scroller = document.createElement('div');
  const content = document.createElement('div');
  const amount = document.createElement('h1');
  const title = document.createElement('span');
  title.className = 'bl-top-toolbar-title-name';
  title.textContent = 'Send';
  amount.textContent = '0';
  content.append(amount, title);
  scroller.append(content);
  panel.append(scroller);
  document.body.append(panel);
  const stop = observeDialogSize(panel, content);
  try {
    scroller.scrollTop = 170;
    for (const value of ['6', '60', '602']) {
      amount.textContent = value;
      await Promise.resolve();
      expect(scroller.scrollTop).toBe(170);
    }
    title.textContent = 'Review';
    await Promise.resolve();
    expect(scroller.scrollTop).toBe(0);
  } finally {
    stop();
    panel.remove();
  }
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
  const viewport = screen.querySelector<HTMLElement>('.bl-bottom-toolbar-viewport');
  const footer = screen.querySelector<HTMLElement>('.bl-screen-bottom-toolbar');
  if (!viewport || !footer) throw new Error('Missing viewport or toolbar');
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
    get: () => Number.parseInt(panel.style.height, 10) || Math.min(pageHeight + 84, 720),
  });
  const animation = { pending: true, cancel: jest.fn(), onfinish: () => {} };
  const animate = jest.fn(() => animation);
  panel.animate = animate as unknown as typeof panel.animate;
  const stop = observeDialogSize(panel, content);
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
