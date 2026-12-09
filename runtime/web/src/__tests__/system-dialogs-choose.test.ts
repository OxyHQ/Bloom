/** @jest-environment jsdom */
// `choose(…)` on the DOM (`stdlib/Bloom/system-dialogs.web.ts`): three buttons in order, each its answer, a dismissal is cancel, and a
// destructive alternate opens on cancel so Enter never discards.

import { dialogChoose, dialogConfirm } from '../../../../stdlib/Bloom/system-dialogs.web';

const buttons = () =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('.bl-system-dialog-action'));

afterEach(() => {
  document.body.innerHTML = '';
});

function ask(destructive = true) {
  return dialogChoose(
    'Save draft?',
    'Would you like to save this as a draft to edit later?',
    'Save draft',
    'Discard',
    'Keep editing',
    destructive,
  );
}

test('three buttons, confirm first, the alternate in the negative colour, cancel last', async () => {
  const answer = ask();
  expect(buttons().map((b) => b.textContent)).toEqual(['Save draft', 'Discard', 'Keep editing']);
  expect(buttons()[0].hasAttribute('data-primary')).toBe(true);
  expect(buttons()[1].hasAttribute('data-destructive')).toBe(true);
  // Opens on cancel: Enter must not discard.
  expect(document.activeElement).toBe(buttons()[2]);
  buttons()[0].click();
  await expect(answer).resolves.toBe('confirm');
  expect(buttons()).toHaveLength(0);
});

test('each button is its answer', async () => {
  const alternate = ask();
  buttons()[1].click();
  await expect(alternate).resolves.toBe('alternate');
  const cancel = ask(false);
  expect(document.activeElement).toBe(buttons()[0]);
  buttons()[2].click();
  await expect(cancel).resolves.toBe('cancel');
});

test('Escape and the backdrop are cancel', async () => {
  const escaped = ask();
  document
    .querySelector('.bl-system-dialog')
    ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await expect(escaped).resolves.toBe('cancel');
  const pressed = ask();
  (document.querySelector('.bl-system-dialog-backdrop') as HTMLElement).click();
  await expect(pressed).resolves.toBe('cancel');
});

test('confirm still answers a boolean', async () => {
  const answer = dialogConfirm('Delete post?', null, 'Delete', null, true);
  buttons()[0].click();
  await expect(answer).resolves.toBe(true);
});
