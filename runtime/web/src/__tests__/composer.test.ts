/** @jest-environment jsdom */

import {
  $r,
  $signal,
  Composer,
  m$autoFocus,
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

it('keeps the editor, selection and live actions when the pill opts into focus expansion', async () => {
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
    await new Promise((resolve) => setTimeout(resolve, 5));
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

it('stays open while a menu of its own holds the focus, hands its openness to the composer that replaces it, and folds on Escape', async () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 80));
  const [draft, write] = $signal('');
  const dispose = mount(
    () =>
      Composer([draft, write], {
        layout: 'pill',
        expandOnFocus: true,
        accessoryLabel: 'Tools',
        onAccessory: () => {},
      }),
    document.body,
  );
  try {
    const capsule = document.querySelector('.bl-focus-composer')!;
    const field = capsule.querySelector('textarea')!;
    const toolbar = capsule.querySelector<HTMLElement>('.bl-focus-composer-reveal')!;
    const outside = document.body.appendChild(document.createElement('button'));
    field.focus();
    expect(capsule.hasAttribute('data-held')).toBe(true);
    // A control of the composer opens a menu in the overlay layer: the focus goes there, and the composer stays open.
    const control = capsule.querySelector('.bl-focus-composer-start button') as HTMLButtonElement;
    control.setAttribute('aria-expanded', 'true');
    outside.focus();
    await tick();
    expect(capsule.hasAttribute('data-held')).toBe(true);
    expect(toolbar.inert).toBe(false);
    // The menu closes and the focus is nowhere: it goes back to the field.
    outside.blur();
    control.setAttribute('aria-expanded', 'false');
    await tick();
    await tick();
    expect(document.activeElement).toBe(field);
    expect(capsule.hasAttribute('data-held')).toBe(true);
    // Escape lets it go.
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await tick();
    expect(capsule.hasAttribute('data-held')).toBe(false);
    expect(toolbar.inert).toBe(true);
    // A press on the page (the focus lands on a control of it) lets it go too.
    field.focus();
    await tick();
    outside.focus();
    await tick();
    expect(capsule.hasAttribute('data-held')).toBe(false);
    outside.remove();
  } finally {
    dispose();
  }
});

it("lights its own card with Alia's light, never the column round it (the suggestions stay unlit)", async () => {
  const { m$aliaLight } = await import('../index');
  const [draft, write] = $signal('');
  const [on, setOn] = $signal<string | undefined>('xl');
  const dispose = mount(
    () =>
      m$aliaLight(
        Composer([draft, write], {
          layout: 'pill',
          expandOnFocus: true,
          suggestions: [{ id: 'a', title: 'Plan a trip', prompt: 'Plan a trip' }],
          onSelectSuggestion: () => {},
        } as never),
        $r(() => on()),
      ),
    document.body,
  );
  try {
    await Promise.resolve();
    const root = document.querySelector('.bl-composer') as HTMLElement;
    const lit = document.querySelectorAll('.bl-alia-lit');
    // One lit surface: the card the field sits in (a glass of the card's corner), not the composer's own column.
    expect(lit).toHaveLength(1);
    const card = lit[0] as HTMLElement;
    expect(root.classList.contains('bl-alia-lit')).toBe(false);
    expect(card.classList.contains('bl-glass')).toBe(true);
    expect(card.contains(document.querySelector('textarea'))).toBe(true);
    setOn(undefined);
    await Promise.resolve();
    expect(document.querySelectorAll('.bl-alia-lit')).toHaveLength(0);
  } finally {
    dispose();
  }
});

describe('Enter in the composer', () => {
  it('sends with a physical keyboard, never with Shift, another modifier or mid-composition, and never on a touch keyboard', () => {
    const { composerEnterSends } = jest.requireActual(
      '../composer',
    ) as typeof import('../composer');
    expect(composerEnterSends({ key: 'Enter' }, true)).toBe(true);
    expect(composerEnterSends({ key: 'Enter', shiftKey: true }, true)).toBe(false);
    expect(composerEnterSends({ key: 'Enter', altKey: true }, true)).toBe(false);
    expect(composerEnterSends({ key: 'Enter', ctrlKey: true }, true)).toBe(false);
    expect(composerEnterSends({ key: 'Enter', metaKey: true }, true)).toBe(false);
    expect(composerEnterSends({ key: 'Enter', isComposing: true }, true)).toBe(false);
    expect(composerEnterSends({ key: 'Enter', keyCode: 229 }, true)).toBe(false);
    expect(composerEnterSends({ key: 'a' }, true)).toBe(false);
    // A touch device's Return is a new line: the send button sends.
    expect(composerEnterSends({ key: 'Enter' }, false)).toBe(false);
  });

  it('sends the field once on Enter, keeps Shift+Enter a new line, and sends nothing empty or while busy', async () => {
    const [draft, write] = $signal('');
    const [busy, setBusy] = $signal(false);
    const send = jest.fn();
    const fine = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === '(pointer: fine)',
    })) as unknown as typeof window.matchMedia;
    const dispose = mount(
      () =>
        m$onSubmit(
          Composer(
            [draft, write],
            $r(() => ({ busy: busy() })),
          ),
          send,
        ),
      document.body,
    );
    try {
      await Promise.resolve();
      const input = document.querySelector('textarea')!;
      const enter = (init: KeyboardEventInit) => {
        const event = new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          cancelable: true,
          ...init,
        });
        input.dispatchEvent(event);
        return event;
      };
      expect(enter({}).defaultPrevented).toBe(true);
      expect(send).not.toHaveBeenCalled();
      input.value = 'hola';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const shifted = enter({ shiftKey: true });
      expect(shifted.defaultPrevented).toBe(false);
      expect(send).not.toHaveBeenCalled();
      const composing = enter({ isComposing: true });
      expect(composing.defaultPrevented).toBe(false);
      expect(send).not.toHaveBeenCalled();
      expect(enter({}).defaultPrevented).toBe(true);
      expect(send).toHaveBeenCalledTimes(1);
      expect(send).toHaveBeenCalledWith('hola');
      setBusy(true);
      enter({});
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      dispose();
      window.matchMedia = fine;
      document.body.replaceChildren();
    }
  });

  it('keeps Return a new line on a touch keyboard', async () => {
    const [draft, write] = $signal('hola');
    const send = jest.fn();
    const fine = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query !== '(pointer: fine)',
    })) as unknown as typeof window.matchMedia;
    const dispose = mount(() => m$onSubmit(Composer([draft, write]), send), document.body);
    try {
      await Promise.resolve();
      const input = document.querySelector('textarea')!;
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(send).not.toHaveBeenCalled();
    } finally {
      dispose();
      window.matchMedia = fine;
      document.body.replaceChildren();
    }
  });
});

it('`.autoFocus()` focuses the field once the composer is in the page', async () => {
  const [draft, write] = $signal('');
  const host = document.createElement('div');
  document.body.append(host);
  const dispose = mount(() => m$autoFocus(Composer([draft, write])), host);
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  const field = host.querySelector('textarea');
  expect(field).not.toBeNull();
  expect(document.activeElement).toBe(field);
  dispose();
  host.remove();
});
