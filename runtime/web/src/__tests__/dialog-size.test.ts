/** @jest-environment jsdom */
import { $signal, Dialog, m$presentAt, m$presented, Text } from '../index';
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
      fill: 'backwards',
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

test('a fixed-height side sheet leaves content changes to its scroll view', async () => {
  const d = await open('right');
  d.change(400);
  expect(d.animate).not.toHaveBeenCalled();
  d.close();
});
