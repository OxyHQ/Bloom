/** @jest-environment jsdom */
// `.focusWhenPresented()` in a sheet or dialog takes the focus once the panel has finished opening (its enter animations done), as Android's
// (`AutoFocusOnce`, `LocalSheetSettled`) and SwiftUI's (`FocusWhenPresented`, `bloomSheetSettled`) do: a composer in a sheet, as the
// original's `useFocusWhenPresented`. Outside a panel, or with none running, it focuses at once.
import { whenPresented } from '../text-field';

function animation(): { motion: Animation; finish: () => void } {
  let finish = () => {};
  const finished = new Promise<Animation>((resolve) => {
    finish = () => resolve(motion);
  });
  const motion = { playState: 'running', finished } as unknown as Animation;
  return { motion, finish };
}

it('focuses at once outside a panel', () => {
  const input = document.createElement('textarea');
  document.body.append(input);
  const run = jest.fn();
  whenPresented(input, run);
  expect(run).toHaveBeenCalledTimes(1);
  input.remove();
});

it('waits for the panel that is opening, then focuses', async () => {
  const panel = document.createElement('div');
  panel.className = 'bl-dialog';
  const input = document.createElement('textarea');
  panel.append(input);
  document.body.append(panel);
  const { motion, finish } = animation();
  panel.getAnimations = () => [motion];
  const run = jest.fn();
  whenPresented(input, run);
  await Promise.resolve();
  expect(run).not.toHaveBeenCalled();
  finish();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(run).toHaveBeenCalledTimes(1);
  panel.remove();
});

it('asks nothing of a field gone before the panel opened', async () => {
  const panel = document.createElement('div');
  panel.className = 'bl-dialog';
  const input = document.createElement('textarea');
  panel.append(input);
  document.body.append(panel);
  const { motion, finish } = animation();
  panel.getAnimations = () => [motion];
  const run = jest.fn();
  whenPresented(input, run);
  panel.remove();
  finish();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(run).not.toHaveBeenCalled();
});
