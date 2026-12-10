/** @jest-environment jsdom */
/** A list or record literal is typed from its context: each element and branch on its own. */

// A module, so its names are its own (tsc checks the tests together).
export {};

const { $signal, m$presented } = require('../../runtime/web/src/index') as {
  $signal: <T>(value: T) => readonly [() => T, (value: T) => void];
  m$presented: (
    node: HTMLElement,
    open: readonly [() => boolean, (v: boolean) => void],
  ) => HTMLElement;
};

// Required, not imported: see bloom.cost.test.tsx.
const { tags, discard, progress } = require('./bloom/record-context.bloom') as {
  tags: (wide: boolean) => { id: string; label?: string; count?: number }[];
  discard: (onDiscard: () => void) => HTMLElement;
  progress: (percent: number | undefined) => HTMLElement;
};

it('types each branch and element from the annotation', () => {
  expect(tags(true)).toEqual([
    { id: 'w', label: 'Wide' },
    { id: 'b', count: 2 },
  ]);
  expect(tags(false)).toEqual([
    { id: 'n', count: 1 },
    { id: 'b', count: 2 },
  ]);
});

it('gives the dialog its buttons, the second without onPress', async () => {
  let discarded = 0;
  const [open, setOpen] = $signal(false);
  const dialog = m$presented(
    discard(() => {
      discarded += 1;
    }),
    [open, setOpen] as const,
  );
  document.body.append(dialog);
  setOpen(true);
  await Promise.resolve();
  const buttons = [
    ...document.querySelectorAll<HTMLButtonElement>('.bl-dialog-actions-row button'),
  ];
  expect(buttons.map((b) => b.textContent)).toEqual(['Discard', 'Keep editing']);
  buttons[0]?.click();
  // A button's press runs once the dialog has gone.
  for (let i = 0; i < 200 && discarded === 0; i++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  expect(discarded).toBe(1);
  dialog.remove();
});

it('gives the accessibility state whichever branch is taken', () => {
  const waiting = progress(undefined);
  expect(waiting.getAttribute('aria-busy')).toBe('true');
  const done = progress(100);
  expect(done.getAttribute('aria-busy')).toBe('false');
  expect(done.getAttribute('aria-disabled')).toBe('true');
});
