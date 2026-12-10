/** @jest-environment jsdom */
/** A handler's last `if … else` or `switch` runs as statements: each branch's line runs. */

// A module, so its names are its own (tsc checks the tests together).
export {};

// Required, not imported: see bloom.cost.test.tsx.
const { pressIf, pressSwitch } = require('./bloom/handler-tail-if.bloom') as {
  pressIf: (id: string | undefined, log: (s: string) => void) => HTMLElement;
  pressSwitch: (mode: 'on' | 'off', log: (s: string) => void) => HTMLElement;
};

/** The DOM's Button is a `<button>`: its press is a click. */
const press = (node: HTMLElement) => node.click();

it('runs the branch taken', () => {
  const seen: string[] = [];
  const log = (s: string) => {
    seen.push(s);
  };
  press(pressIf('42', log));
  press(pressIf(undefined, log));
  press(pressSwitch('on', log));
  press(pressSwitch('off', log));
  expect(seen).toEqual(['42', 'none', 'on', 'off']);
});
