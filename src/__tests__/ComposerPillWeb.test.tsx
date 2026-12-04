/**
 * @jest-environment jsdom
 *
 * `ComposerPill`'s Enter key, on the platform where it is a key.
 *
 * The decision is about a DOM keydown: the handler reads `shiftKey` and
 * `isComposing` off `event.nativeEvent`, which only exists once
 * react-native-web has made a synthetic event out of a real one, and the whole
 * branch is behind `IS_WEB`. Under the native preset that guard is false, so
 * `ComposerPanel.test.tsx` cannot reach any of this — the same reason
 * `ChatComposer.test.tsx` renders into a real document, and the same shape.
 *
 * What is pinned:
 *
 * - **Shift+Enter breaks the line.** The handler used to read only the key, so
 *   the most-used key combination in a composer sent a half-written message.
 *   `ComposerPanelBase` has always had the clause; the pill did not, and two
 *   composers in one family disagreeing about Enter was a difference nobody
 *   chose.
 * - **Enter alone still sends**, which is the half that was already right and
 *   is the easiest thing to break while fixing the other.
 * - **An input method's Enter is the input method's.** Accepting a candidate
 *   in Japanese, Chinese or Korean fires Enter with `isComposing`, and sending
 *   there posts a half-composed word.
 * - **A turn in flight takes neither.** `busy` stops Enter submitting, because
 *   the send control has become a stop control and Enter must not reach past
 *   it.
 */
import type React from 'react';
import { act, createRef } from 'react';
import type { TextInput } from 'react-native';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('react-native', () => jest.requireActual('react-native-web'));

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { ComposerPill as WebPill } from '../composer-panel/ComposerPill.web';
import { ComposerPanel, ComposerPill } from '../composer-panel';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function mount(ui: React.ReactElement) {
  act(() => {
    root.render(
      <BloomThemeProvider mode="light" colorPreset="teal">
        {ui}
      </BloomThemeProvider>,
    );
  });
}

/** The pill's field, by the accessible name it publishes. */
function field(): HTMLInputElement | HTMLTextAreaElement {
  const found = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    '[aria-label="Message"]',
  );
  if (!found) throw new Error('the composer field is not in the document');
  return found;
}

function keyDown(element: HTMLElement, key: string, init: KeyboardEventInit = {}) {
  act(() => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
  });
}

it('expands the opt-in pill around the same focused editor and keeps its toolbar usable with Tab', () => {
  mount(
    <ComposerPill
      expandOnFocus
      defaultValue="Draft text"
      testID="composer"
      modeControl={<button>Auto</button>}
    />,
  );
  const editor = field();
  const toolbar = () => container.querySelector('[data-testid="composer-toolbar"]');
  expect(toolbar()).toBeNull();
  act(() => {
    editor.setSelectionRange(2, 5);
    editor.focus();
  });
  expect(field()).toBe(editor);
  expect(document.activeElement).toBe(editor);
  expect([editor.selectionStart, editor.selectionEnd]).toEqual([2, 5]);
  const power = Array.from(toolbar()!.querySelectorAll('button')).find(
    (button) => button.textContent === 'Auto',
  )!;
  expect(power).toBeTruthy();
  act(() => power.focus());
  expect(toolbar()?.contains(power)).toBe(true);
  act(() => power.blur());
  expect(toolbar()).toBeNull();
  expect(editor.value).toBe('Draft text');
});

describe.each(['pill', 'chat'] as const)('ComposerPill %s — Enter on web', (layout) => {
  it('keeps the current draft and selection when its add menu is touched', () => {
    mount(<ComposerPill layout={layout} defaultValue="Draft text" />);
    const editor = field();
    const plus = container.querySelector<HTMLElement>('[aria-label="Add attachment"]');
    if (!plus) throw new Error('missing attachment control');
    act(() => {
      editor.focus();
      editor.setSelectionRange(1, 4);
    });
    const touch = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 });
    act(() => {
      plus.dispatchEvent(touch);
    });
    expect(touch.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(editor);
    expect(editor.value).toBe('Draft text');
    expect([editor.selectionStart, editor.selectionEnd]).toEqual([1, 4]);
    act(() => {
      plus.focus();
    });
    const fromButton = new MouseEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      button: 0,
    });
    act(() => {
      plus.dispatchEvent(fromButton);
    });
    expect(fromButton.defaultPrevented).toBe(false);
  });

  it('closes the add menu from the focused editor without consuming its draft', async () => {
    const onSubmit = jest.fn();
    mount(<WebPill layout={layout} defaultValue="Draft text" onSubmit={onSubmit} />);
    const editor = field();
    const plus = container.querySelector<HTMLElement>('[aria-label="Add attachment"]');
    if (!plus) throw new Error('missing attachment control');
    act(() => {
      editor.focus();
      plus.click();
    });
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    keyDown(editor, 'Escape');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 270));
    });
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(editor.value).toBe('Draft text');
    expect(document.activeElement).toBe(editor);
    act(() => {
      plus.click();
    });
    keyDown(editor, 'Enter');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.activeElement?.matches('[role^="menuitem"],[role="checkbox"]')).toBe(true);
  });

  it('sends on Enter', () => {
    const onSubmit = jest.fn();
    mount(<ComposerPill layout={layout} defaultValue="hi" onSubmit={onSubmit} />);

    keyDown(field(), 'Enter');

    expect(onSubmit).toHaveBeenCalledWith('hi');
  });

  it('breaks the line on Shift+Enter instead of sending', () => {
    const onSubmit = jest.fn();
    mount(<ComposerPill layout={layout} defaultValue="hi" onSubmit={onSubmit} />);

    keyDown(field(), 'Enter', { shiftKey: true });

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("leaves an input method's Enter to the input method", () => {
    const onSubmit = jest.fn();
    mount(<ComposerPill layout={layout} defaultValue="hi" onSubmit={onSubmit} />);

    // `isComposing` is not in `KeyboardEventInit`; it is read off the event.
    act(() => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
      Object.defineProperty(event, 'isComposing', { value: true });
      field().dispatchEvent(event);
    });

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('does not send while a turn is in flight', () => {
    const onSubmit = jest.fn();
    mount(
      <ComposerPill layout={layout} defaultValue="hi" onSubmit={onSubmit} busy onStop={() => {}} />,
    );

    keyDown(field(), 'Enter');

    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe.each(['pill', 'chat'] as const)('ComposerPill %s — host slots', (layout) => {
  /**
   * A suggestion list over the composer needs the arrows, Enter and Escape to
   * drive the list rather than the field. Before `onKeyPress` there was no way
   * to ask, so a host could only offer a list its keyboard could not reach.
   */
  it('lets the host take a key before the Enter rule', () => {
    const onSubmit = jest.fn();
    const seen: string[] = [];
    mount(
      <ComposerPill
        layout={layout}
        defaultValue="hi"
        onSubmit={onSubmit}
        onKeyPress={(event) => {
          seen.push(event.nativeEvent.key);
          if (event.nativeEvent.key === 'Enter') event.preventDefault();
        }}
      />,
    );

    keyDown(field(), 'ArrowUp');
    keyDown(field(), 'Enter');

    expect(seen).toEqual(['ArrowUp', 'Enter']);
    // The host took Enter, so the composer did not send.
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('still sends when the host looks and does not take', () => {
    const onSubmit = jest.fn();
    mount(
      <ComposerPill layout={layout} defaultValue="hi" onSubmit={onSubmit} onKeyPress={() => {}} />,
    );

    keyDown(field(), 'Enter');

    expect(onSubmit).toHaveBeenCalledWith('hi');
  });

  /**
   * An assistant with a voice mode puts its call button where send would be,
   * because that is where the thumb already is — but only while there is
   * nothing to send, and never over a stop.
   */
  it("draws the host's empty action in place of send on an empty draft", () => {
    mount(
      <ComposerPill layout={layout} emptyAction={<button type="button" data-testid="call" />} />,
    );

    expect(container.querySelector('[data-testid="call"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="Send message"]')).toBeNull();
  });

  it('gives the slot back to send once there is something to send', () => {
    mount(
      <ComposerPill
        layout={layout}
        defaultValue="hi"
        emptyAction={<button type="button" data-testid="call" />}
      />,
    );

    expect(container.querySelector('[data-testid="call"]')).toBeNull();
    expect(container.querySelector('[aria-label="Send message"]')).not.toBeNull();
  });

  it('lets a stop win over the empty action', () => {
    mount(
      <ComposerPill
        layout={layout}
        busy
        onStop={() => {}}
        emptyAction={<button type="button" data-testid="call" />}
      />,
    );

    expect(container.querySelector('[data-testid="call"]')).toBeNull();
    expect(container.querySelector('[aria-label="Stop generating"]')).not.toBeNull();
  });
});

it('mounts one messaging row whose ref is the editable field, including while send is disabled', () => {
  const inputRef = createRef<React.ComponentRef<typeof TextInput>>();
  const onSubmit = jest.fn();
  mount(<ComposerPill layout="chat" inputRef={inputRef} onSubmit={onSubmit} disabled />);
  const bar = container.querySelector('[data-bloom-chat-composer-bar]');
  expect(bar?.querySelector('textarea')).toBe(inputRef.current);
  expect(container.querySelectorAll('textarea')).toHaveLength(1);
  expect(field().hasAttribute('readonly')).toBe(false);
  keyDown(field(), 'Enter');
  expect(onSubmit).not.toHaveBeenCalled();
  expect(container.querySelector('[aria-label="Voice input"]')).not.toBeNull();
  expect(container.querySelector('[aria-label="Send message"]')).toBeNull();
});

it('keeps the chat quote and controls under one surface while the focused draft is preserved', () => {
  const props = { layout: 'chat' as const, value: 'Existing text', testID: 'p' };
  mount(<ComposerPill {...props} />);
  const input = field();
  act(() => input.focus());
  mount(<ComposerPill {...props} replyPreview={<span data-testid="preview">Quoted words</span>} />);
  const bar = container.querySelector('[data-bloom-chat-composer-bar]');
  expect(bar?.querySelector('[data-testid="preview"]')).toBeTruthy();
  expect(bar?.querySelector('textarea')).toBe(input);
  expect(document.activeElement).toBe(input);
  mount(<ComposerPill {...props} />);
  expect(field()).toBe(input);
  expect(input.value).toBe('Existing text');
});

it('docks chat attachments and the idle microphone outside its capsule, with emoji and send inside', () => {
  const props = {
    layout: 'chat' as const,
    testID: 'p',
    renderEmojiPicker: () => <button type="button" aria-label="Choose emoji" />,
    renderChatSurface: (capsule: React.ReactNode, radius: number) => (
      <div data-testid="field-material" data-radius={radius}>
        {capsule}
      </div>
    ),
  };
  mount(<ComposerPill {...props} value="" />);
  const capsule = () => container.querySelector('[data-bloom-chat-composer-capsule]')!;
  const inCapsule = (selector: string) => capsule().querySelector(selector);
  const mic = '[aria-label="Voice input"]';
  const send = '[aria-label="Send message"]';
  const input = field();
  expect(
    container.querySelector('[data-testid="field-material"]')?.getAttribute('data-radius'),
  ).toBe('22');
  expect(container.querySelector('[data-testid="p-add"]')).toBeTruthy();
  expect(inCapsule('[data-testid="p-add"]')).toBeNull();
  expect(container.querySelector(mic)).toBeTruthy();
  expect(inCapsule(mic)).toBeNull();
  expect(inCapsule('[aria-label="Choose emoji"]')).toBeTruthy();
  expect(container.querySelector(send)).toBeNull();

  mount(<ComposerPill {...props} value={'hello\nsecond line'} />);
  expect(field()).toBe(input);
  expect(container.querySelector(mic)?.closest('[inert]')).toBeTruthy();
  expect(inCapsule(send)).toBeTruthy();
  expect(inCapsule('[aria-label="Choose emoji"]')).toBeTruthy();
  mount(<ComposerPill {...props} value="" busy onStop={jest.fn()} />);
  expect(inCapsule('[aria-label="Stop generating"]')).toBeTruthy();
  expect(container.querySelector(mic)?.closest('[inert]')).toBeTruthy();
});

it('retains the active mic and input focus as dictation inserts a transcript', () => {
  const draft = (value: string, voiceState: 'idle' | 'recording' | 'transcribing') =>
    mount(
      <ComposerPill
        layout="chat"
        value={value}
        voiceState={voiceState}
        emptyAction={<button type="button" data-testid="empty-action" />}
      />,
    );
  const active = (side: string) =>
    container.querySelector(`[data-bloom-composer-action="${side}"]:not([inert])`);
  draft('', 'recording');
  const input = field();
  act(() => input.focus());
  expect(active('inside')?.querySelector('[data-testid="empty-action"]')).toBeTruthy();
  const microphone = active('outside')?.querySelector('button');
  expect(microphone).toBeTruthy();
  draft('Dictated text', 'transcribing');
  expect(active('outside')?.querySelector('button')).toBe(microphone);
  expect(active('inside')).toBeNull();
  draft('Dictated text', 'idle');
  expect(active('inside')?.querySelector('[aria-label="Send message"]')).toBeTruthy();
  expect(active('outside')).toBeNull();
  expect(document.activeElement).toBe(input);
});

it('reverses a live action swap and releases the departing control after its motion', () => {
  jest.useFakeTimers();
  try {
    const render = (value: string) => mount(<ComposerPill layout="chat" value={value} />);
    render('');
    const editable = field();
    act(() => editable.focus());
    const slot = (side: string) =>
      container.querySelector<HTMLElement>(`[data-bloom-composer-action="${side}"]`)!;
    const mic = '[aria-label="Voice input"]';
    const send = '[aria-label="Send message"]';
    render('hello');
    expect(slot('outside').hasAttribute('inert')).toBe(true);
    expect(slot('outside').style.pointerEvents).toBe('none');
    expect(slot('outside').querySelector(mic)).toBeTruthy();
    expect(slot('inside').hasAttribute('inert')).toBe(false);
    expect(slot('inside').querySelector(send)).toBeTruthy();
    act(() => jest.advanceTimersByTime(40));
    render('');
    act(() => jest.advanceTimersByTime(300));
    expect(slot('outside').hasAttribute('inert')).toBe(false);
    expect(slot('outside').querySelector(mic)).toBeTruthy();
    expect(slot('inside').querySelector(send)).toBeNull();
    expect(document.activeElement).toBe(editable);
  } finally {
    jest.useRealTimers();
  }
});

it('switches chat actions immediately when reduced motion is enabled', () => {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as typeof window.matchMedia;
  try {
    mount(<ComposerPill layout="chat" value="" />);
    mount(<ComposerPill layout="chat" value="hello" />);
    expect(container.querySelector('[aria-label="Voice input"]')).toBeNull();
    const action = container.querySelector<HTMLElement>('[data-bloom-composer-action="inside"]')!;
    expect(action.style.transition).toBe('none');
    expect(action.hasAttribute('inert')).toBe(false);
  } finally {
    window.matchMedia = original;
  }
});

it.each([
  { value: 'one two', start: 4, end: 7, emoji: '🌿', result: 'one 🌿', caret: 6 },
  { value: 'Ya 🚀 fin', start: 3, end: 5, emoji: '🚀', result: 'Ya 🚀 fin', caret: 5 },
])(
  'restores the caret after replacing a selection with $emoji in $value',
  async ({ value, start, end, emoji, result, caret }) => {
    const change = jest.fn();
    mount(
      <ComposerPill
        layout="chat"
        defaultValue={value}
        onValueChange={change}
        renderEmojiPicker={(insert) => (
          <button type="button" aria-label="Pick" onClick={() => insert(emoji)} />
        )}
      />,
    );
    const input = field();
    act(() => input.focus());
    input.setSelectionRange(start, end);
    const pick = container.querySelector<HTMLButtonElement>('[aria-label="Pick"]')!;
    act(() => pick.focus());
    act(() => pick.click());
    if (result !== value) expect(change).toHaveBeenLastCalledWith(result);
    expect(input.value).toBe(result);
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(caret);
    expect(input.selectionEnd).toBe(caret);
  },
);

it('advances the draft caret across repeated choices while the picker keeps focus', async () => {
  mount(
    <ComposerPill
      layout="chat"
      defaultValue="uno dos"
      renderEmojiPicker={(insert) => (
        <button type="button" aria-label="Pick" onClick={() => insert('❤️', { focus: false })} />
      )}
    />,
  );
  const input = field();
  act(() => input.focus());
  input.setSelectionRange(3, 3);
  const pick = container.querySelector<HTMLButtonElement>('[aria-label="Pick"]')!;
  act(() => pick.focus());
  for (const value of ['uno❤️ dos', 'uno❤️❤️ dos', 'uno❤️❤️❤️ dos']) {
    act(() => pick.click());
    expect(input.value).toBe(value);
  }
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
  expect(document.activeElement).toBe(pick);
  expect(input.selectionStart).toBe('uno❤️❤️❤️'.length);
  expect(input.selectionEnd).toBe(input.selectionStart);
});

describe('ComposerPanel — host keys', () => {
  /** The panel keeps the pill's contract, so a suggestion list works over either. */
  it('lets the host take a key before the Enter rule', () => {
    const onSubmit = jest.fn();
    const seen: string[] = [];
    mount(
      <ComposerPanel
        defaultValue="hi"
        onSubmit={onSubmit}
        onKeyPress={(event) => {
          seen.push(event.nativeEvent.key);
          if (event.nativeEvent.key === 'Enter') event.preventDefault();
        }}
      />,
    );

    keyDown(field(), 'ArrowDown');
    keyDown(field(), 'Enter');

    expect(seen).toEqual(['ArrowDown', 'Enter']);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('still sends when the host looks and does not take', () => {
    const onSubmit = jest.fn();
    mount(<ComposerPanel defaultValue="hi" onSubmit={onSubmit} onKeyPress={() => {}} />);

    keyDown(field(), 'Enter');

    expect(onSubmit).toHaveBeenCalledWith('hi');
  });
});

it.each(['chat', 'pill'] as const)(
  'mounts the %s recording artwork only during the voice transition',
  (layout) => {
    jest.useFakeTimers();
    try {
      const render = (voiceState: 'idle' | 'recording') =>
        mount(<ComposerPill layout={layout} value="" voiceState={voiceState} />);
      render('idle');
      const button = container.querySelector('[aria-label="Voice input"]');
      if (!button) throw new Error('Missing voice control');
      const nodes = () => button.querySelectorAll('*').length;
      const idle = nodes();
      const input = field();
      act(() => input.focus());
      render('recording');
      expect(nodes()).toBeGreaterThan(idle);
      expect(button.getAttribute('aria-pressed')).toBe('true');
      render('idle');
      act(() => jest.advanceTimersByTime(80));
      render('recording');
      act(() => jest.advanceTimersByTime(320));
      expect(nodes()).toBeGreaterThan(idle);
      render('idle');
      act(() => jest.advanceTimersByTime(350));
      expect(nodes()).toBe(idle);
      expect(container.querySelector('[aria-label="Voice input"]')).toBe(button);
      expect(document.activeElement).toBe(input);
    } finally {
      jest.useRealTimers();
    }
  },
);
