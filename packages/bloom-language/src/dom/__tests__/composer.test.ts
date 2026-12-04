/** @jest-environment jsdom */
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import {
  $r,
  $signal,
  Composer,
  m$autoGrow,
  m$disabled,
  m$layout,
  m$maxLines,
  m$onSubmit,
  m$placeholder,
  mount,
} from '../index';

it.each(['chat', 'pill'])(
  'keeps the live draft and submits only through an enabled action in %s layout',
  async (layout) => {
    const [draft, write] = $signal('hola');
    const [grow, setGrow] = $signal(false);
    const [blocked, block] = $signal(false);
    const send = jest.fn();
    const dispose = mount(
      () =>
        m$disabled(
          m$onSubmit(
            m$placeholder(
              m$maxLines(m$autoGrow(m$layout(Composer([draft, write]), layout), grow), 3),
              'Mensaje',
            ),
            send,
          ),
          blocked,
        ),
      document.body,
    );
    try {
      await Promise.resolve();
      const input = document.querySelector('textarea')!;
      const editor = input.closest('.bl-editor') as HTMLElement;
      expect(input.placeholder).toBe('Mensaje');
      expect(editor.style.getPropertyValue('--bl-editor-max')).toContain('1 * 1lh');
      const button = document.querySelector('button')!;
      input.focus();
      const text = 'primera\nsegunda\ntercera\ncuarta';
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.setSelectionRange(3, 5);
      setGrow(true);
      await Promise.resolve();
      expect(editor.style.getPropertyValue('--bl-editor-max')).toContain('3 * 1lh');
      expect(input.selectionStart).toBe(3);
      expect(input.selectionEnd).toBe(5);
      expect(document.activeElement).toBe(input);
      block(true);
      await Promise.resolve();
      button.click();
      expect(send).not.toHaveBeenCalled();
      expect(input.disabled).toBe(false);
      block(false);
      await Promise.resolve();
      button.click();
      expect(send.mock.calls).toEqual([[text]]);
      expect(document.querySelector('textarea')).toBe(input);
    } finally {
      dispose();
    }
  },
);

it('exposes only available actions and keeps the binding editable while a request can be stopped', async () => {
  const [draft, write] = $signal('Ready');
  const [isBusy, setBusy] = $signal(false);
  const stop = jest.fn();
  const dispose = mount(
    () =>
      Composer(
        [draft, write],
        $r(() => ({ busy: isBusy(), onStop: stop })),
      ),
    document.body,
  );
  try {
    expect(document.querySelector('button')).toBeNull();
    setBusy(true);
    await Promise.resolve();
    const button = document.querySelector('button')!;
    expect(button.getAttribute('aria-label')).toBe('Stop generating');
    button.click();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(document.querySelector('textarea')?.disabled).toBe(false);
  } finally {
    dispose();
  }
});
