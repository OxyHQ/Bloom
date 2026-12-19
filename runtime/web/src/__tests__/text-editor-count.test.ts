/** @jest-environment jsdom */
// `TextEditor(…).showCount()` (`m$showCount`): the count of characters under the field, `count/maxLength` with a limit, as the kit's
// textarea footer. The field and its counter are one column; the field stays the control the chain reaches. Before, the DOM renderer
// did not draw it (B0960).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { m$invalid, m$maxLength, m$showCount, mount, TextEditor } from '../index';
import { $signal } from '../reactive';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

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

test('the counter is under the field, the count against the limit, and follows the text', async () => {
  const [text, setText] = $signal('Hello');
  const { host, dispose } = mounted(() =>
    m$maxLength(m$showCount(TextEditor([text, setText], 'Bio')), 280),
  );
  const column = host.querySelector('.bl-tf-counted')!;
  expect(column.children).toHaveLength(2);
  expect(column.children[0]!.classList.contains('bl-editor')).toBe(true);
  const counter = column.children[1] as HTMLElement;
  expect(counter.classList.contains('bl-tf-count')).toBe(true);
  await settle();
  expect(counter.textContent).toBe('5/280');
  // The limit, written after `.showCount` in the chain, still reached the field's input.
  expect((host.querySelector('textarea') as HTMLTextAreaElement).maxLength).toBe(280);
  setText('Hello, world');
  await settle();
  expect(counter.textContent).toBe('12/280');
  dispose();
});

test('without a limit the counter is the count alone; an invalid field marks it', async () => {
  const [text, setText] = $signal('');
  const { host, dispose } = mounted(() =>
    m$invalid(m$showCount(TextEditor([text, setText])), true),
  );
  await settle();
  const counter = host.querySelector('.bl-tf-count') as HTMLElement;
  expect(counter.textContent).toBe('0');
  expect(host.querySelector('.bl-tf-invalid + .bl-tf-count')).toBe(counter);
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8');
  expect(css).toContain('.bl-tf-invalid + .bl-tf-count {\n  color: var(--error-text);');
  dispose();
});
