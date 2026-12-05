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
import {
  capsuleInset,
  controlEdge,
  controlSize,
  islandEdge,
  outerDiscEdge,
  outerDiscSize,
} from '../composer-bar.generated';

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

it('keeps the editor, selection and live actions when the pill opts into focus expansion', () => {
  const [draft, write] = $signal('a draft');
  const accessory = jest.fn();
  const send = jest.fn();
  const dispose = mount(
    () =>
      Composer([draft, write], {
        layout: 'pill',
        expandOnFocus: true,
        onSubmit: send,
        accessoryLabel: 'Tools',
        onAccessory: accessory,
      }),
    document.body,
  );
  try {
    const capsule = document.querySelector('.bl-focus-composer')!;
    const field = capsule.querySelector('textarea')!;
    const submit = capsule.querySelector('.bl-focus-composer-submit button') as HTMLButtonElement;
    // The pill's one add button sits at the start of the folded line and stays there, focused or not.
    const tools = capsule.querySelector('.bl-focus-composer-start button') as HTMLButtonElement;
    const toolbar = capsule.querySelector<HTMLElement>('.bl-focus-composer-reveal')!;
    expect(toolbar.inert).toBe(true);
    field.focus();
    expect(toolbar.inert).toBe(false);
    field.setSelectionRange(2, 5);
    tools.focus();
    tools.click();
    submit.focus();
    submit.click();
    expect(accessory).toHaveBeenCalledTimes(1);
    expect(send.mock.calls).toEqual([['a draft']]);
    submit.blur();
    expect(toolbar.inert).toBe(true);
    expect(capsule.querySelector('textarea')).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([2, 5]);
    expect(capsule.querySelectorAll('button')).toHaveLength(2);
  } finally {
    dispose();
  }
});

it.each([
  ['chat', true],
  ['pill', false],
] as const)('%s keeps its original layout when expandOnFocus is %s', (layout, expandOnFocus) => {
  const [draft, write] = $signal('');
  const dispose = mount(() => Composer([draft, write], { layout, expandOnFocus }), document.body);
  try {
    expect(document.querySelector('.bl-focus-composer')).toBeNull();
  } finally {
    dispose();
  }
});

/** The geometry of one message bar: every circular control has one edge, and the capsule beside an
 * outside control is that disc high (`ComposerBar.bloom`, the one source). */
describe.each(['chat', 'pill'])('the composer bar geometry, %s layout', (layout) => {
  const edgeOf = (button: Element) => {
    const box = (button as HTMLElement).style;
    return [box.width, box.height];
  };

  it("draws the microphone and the send at one size, which is the bar source's", async () => {
    const [draft, write] = $signal('');
    const dispose = mount(
      () =>
        Composer([draft, write], {
          layout,
          onSubmit: () => undefined,
          onMicrophone: () => undefined,
        }),
      document.body,
    );
    try {
      await Promise.resolve();
      // The chat's islands: the action is a circle of the capsule's height (`islandEdge`, 52), the pill's own controls `controlEdge`.
      const expected = layout === 'chat' ? islandEdge : controlEdge;
      const [microphone] = Array.from(document.querySelectorAll('button'));
      expect(microphone?.getAttribute('aria-label')).toBe('Voice message');
      expect(edgeOf(microphone!)).toEqual([`${expected}px`, `${expected}px`]);
      const input = document.querySelector('textarea')!;
      input.value = 'hola';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await Promise.resolve();
      const [send] = Array.from(document.querySelectorAll('button'));
      expect(send?.getAttribute('aria-label')).toBe('Send message');
      expect(edgeOf(send!)).toEqual(edgeOf(microphone!));
    } finally {
      dispose();
    }
  });
});

it('derives the outside disc from the control and the capsule inset', () => {
  expect(outerDiscSize).toBe(controlSize + 2 * capsuleInset);
  expect(outerDiscEdge).toBe(outerDiscSize);
  expect(controlEdge).toBe(controlSize);
});
