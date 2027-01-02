/**
 * @jest-environment jsdom
 *
 * `chat-composer`, rendered through the REAL react-native-web so the assertions
 * read the emitted DOM.
 *
 * Three of the defect classes here are invisible to a prop-level test:
 *   - the mic ↔ send swap keeps BOTH halves mounted, so "the send button is
 *     rendered" says nothing; what matters is which half is out of the
 *     accessibility tree.
 *   - `sendOn` is a decision about a DOM keydown, and the composer reads
 *     `shiftKey`/`metaKey` off `event.nativeEvent`, which only exists once
 *     react-native-web has made a synthetic event out of a real one.
 *   - `accessibilityState` is dropped entirely on web, so every state assertion
 *     below reads the `aria-*` ATTRIBUTE.
 */
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('react-native', () => jest.requireActual('react-native-web'));

import { Button } from '../button/Button.web';
import { BloomScope } from '../appearance';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { Surface } from '../surface/Surface.web';
import {
  ChatComposer,
  ComposerAttachmentStrip,
  ComposerBanner,
  ComposerEmojiButton,
  EmojiPicker,
  MessageContextMenu,
  ReactionPicker,
  SuggestionList,
  VoiceRecorder,
  applySkinTone,
  emojiChar,
  filterEmojiGroups,
  formatRecordingTime,
} from '../chat-composer/index.web';
import { ComposerIconButton as WebComposerIconButton } from '../chat-composer/ComposerIconButton.web';
import { RiAddLine } from '../icons/remix/RiAddLine';
import { waveformBars } from '../chat-composer/shared';
import type { ChatComposerSuggestion, EmojiGroup } from '../chat-composer/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function mount(ui: React.ReactElement, mode: 'light' | 'dark' = 'light'): HTMLElement {
  act(() => {
    root.render(
      <BloomThemeProvider mode={mode} colorPreset="teal">
        {ui}
      </BloomThemeProvider>,
    );
  });
  return container;
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function withPointer(run: (setCoarse: (value: boolean) => void) => void) {
  const previous = window.matchMedia;
  let coarse = false;
  const query: MediaQueryList = new (class extends EventTarget {
    get matches() {
      return coarse;
    }
    media = '(pointer: coarse)';
    onchange: MediaQueryList['onchange'] = null;
    addListener() {}
    removeListener() {}
  })();
  window.matchMedia = () => query;
  try {
    run((value) => {
      act(() => {
        coarse = value;
        query.dispatchEvent(new Event('change'));
      });
    });
  } finally {
    window.matchMedia = previous;
  }
}

function byTestId(id: string): HTMLElement {
  const el = container.querySelector(`[data-testid="${id}"]`);
  if (!(el instanceof HTMLElement)) throw new Error(`No element for testID "${id}"`);
  return el;
}

function maybe(id: string): HTMLElement | null {
  const el = container.querySelector(`[data-testid="${id}"]`);
  return el instanceof HTMLElement ? el : null;
}

/** Is this node inside a subtree react-native-web has hidden from ARIA? */
function ariaHidden(el: HTMLElement): boolean {
  return el.closest('[aria-hidden="true"]') !== null;
}

function press(el: HTMLElement) {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function keyDown(el: HTMLElement, key: string, init: KeyboardEventInit = {}) {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
  });
}

// ---------------------------------------------------------------------------
//  Pure helpers
// ---------------------------------------------------------------------------

it.each(['light', 'dark'] as const)(
  'keeps the standard solid accent pair on the %s send button',
  (mode) => {
    mount(
      <>
        <Button
          appearance="solid"
          tone="accent"
          icon={RiAddLine}
          iconOnly
          accessibilityLabel="Reference"
          testID="solid"
        />
        <ChatComposer testID="message" value="Hi" onSend={jest.fn()} />
      </>,
      mode,
    );
    for (const color of ['fg', 'bg', 'fg-hover', 'bg-hover', 'fg-active', 'bg-active']) {
      const key = `--bloom-btn-${color}`;
      const expected = byTestId('solid').style.getPropertyValue(key);
      expect(expected).toBeTruthy();
      expect(byTestId('message-send').style.getPropertyValue(key)).toBe(expected);
    }
  },
);

describe('formatRecordingTime', () => {
  it('formats m:ss, and h:mm:ss only once there is an hour', () => {
    expect(formatRecordingTime(0)).toBe('0:00');
    expect(formatRecordingTime(7)).toBe('0:07');
    expect(formatRecordingTime(61)).toBe('1:01');
    expect(formatRecordingTime(161)).toBe('2:41');
    expect(formatRecordingTime(3599)).toBe('59:59');
    expect(formatRecordingTime(3600)).toBe('1:00:00');
    expect(formatRecordingTime(3849)).toBe('1:04:09');
  });

  it('FLOORS rather than rounds — a meter must not show 0:01 before the first second', () => {
    expect(formatRecordingTime(0.9)).toBe('0:00');
    expect(formatRecordingTime(59.99)).toBe('0:59');
  });

  it('reads a bad clock as zero instead of throwing', () => {
    expect(formatRecordingTime(-5)).toBe('0:00');
    expect(formatRecordingTime(Number.NaN)).toBe('0:00');
    expect(formatRecordingTime(Number.POSITIVE_INFINITY)).toBe('0:00');
  });
});

describe('filterEmojiGroups', () => {
  const groups: EmojiGroup[] = [
    {
      key: 'smileys',
      label: 'Smileys',
      emojis: [
        { char: '😂', name: 'tears of joy', keywords: ['laugh'] },
        { char: '🙂', name: 'slight smile' },
      ],
    },
    {
      key: 'people',
      label: 'People',
      emojis: [{ char: '👍', name: 'thumbs up', keywords: ['ok'] }],
    },
    { key: 'bare', label: 'Bare', emojis: ['🎉', '🚀'] },
  ];

  it('returns the SAME array for an empty or whitespace query, so the un-searched grid does no work', () => {
    expect(filterEmojiGroups(groups, '')).toBe(groups);
    expect(filterEmojiGroups(groups, '   ')).toBe(groups);
  });

  it('matches on name and on keywords, case-insensitively', () => {
    expect(filterEmojiGroups(groups, 'JOY').map((g) => g.key)).toEqual(['smileys']);
    expect(filterEmojiGroups(groups, 'laugh')[0]?.emojis.map(emojiChar)).toEqual(['😂']);
    expect(filterEmojiGroups(groups, 'ok').map((g) => g.key)).toEqual(['people']);
  });

  it('drops groups with no surviving entry', () => {
    expect(filterEmojiGroups(groups, 'zzz')).toEqual([]);
  });

  it('matches a pasted GLYPH, which is all a bare-string dataset can be searched by', () => {
    expect(filterEmojiGroups(groups, '🎉').map((g) => g.key)).toEqual(['bare']);
    // The honest limit, asserted rather than left to be discovered: a bare
    // string carries no words, so a word query cannot reach it.
    expect(filterEmojiGroups(groups, 'party')).toEqual([]);
  });
});

describe('applySkinTone', () => {
  it('modifies an emoji whose base accepts a modifier', () => {
    expect(applySkinTone('👍', 3)).toBe('👍\u{1F3FD}');
    expect(applySkinTone('✋', 5)).toBe('✋\u{1F3FF}');
  });

  it('leaves tone 0 and every non-base alone', () => {
    expect(applySkinTone('👍', 0)).toBe('👍');
    expect(applySkinTone('🎉', 4)).toBe('🎉');
    expect(applySkinTone('❤️', 2)).toBe('❤️');
  });

  it('never splices a modifier into a SEQUENCE — that renders a stray colour square', () => {
    const family = '👩‍👩‍👧';
    expect(applySkinTone(family, 3)).toBe(family);
    expect(applySkinTone('🏳️‍🌈', 3)).toBe('🏳️‍🌈');
  });
});

describe('waveformBars', () => {
  it('keeps the MOST RECENT samples, so a growing meter scrolls left', () => {
    expect(waveformBars([0.1, 0.2, 0.3, 0.4], 2)).toEqual([0.3, 0.4]);
  });

  it('floors silence so a quiet passage is ticks, not an invisible gap', () => {
    expect(waveformBars([0, 0.5, Number.NaN], 3)).toEqual([0.06, 0.5, 0.06]);
  });

  it('clamps above 1', () => {
    expect(waveformBars([4], 1)).toEqual([1]);
  });
});

// ---------------------------------------------------------------------------
//  ChatComposer
// ---------------------------------------------------------------------------

describe('ChatComposer', () => {
  it('uses the DOM Button for controls reached through the browser barrel', () => {
    const onSend = jest.fn();
    mount(<ChatComposer testID="web" value="Hello" onSend={onSend} />);
    const send = container.querySelector<HTMLButtonElement>(
      'button.bloom-btn[data-testid="web-send"]',
    );
    expect(send).not.toBeNull();
    press(send!);
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('sizes the field and mic/send slot to the live button target without resizing the paint', () => {
    withPointer((setCoarse) => {
      const props = { testID: 'chat', onMicPress: jest.fn(), onAttachPress: jest.fn() };
      mount(<ChatComposer {...props} value="" />);
      const input = byTestId('chat-input');
      const checkRow = (target: string) => {
        const slot = byTestId('chat-send').parentElement?.parentElement;
        expect(slot?.contains(byTestId('chat-mic'))).toBe(true);
        expect(slot?.style.width).toBe(target);
        expect(slot?.style.height).toBe(target);
        expect(input.parentElement?.style.minHeight).toBe(target);
        expect(byTestId('chat-send').style.height).toBe('36px');
      };
      checkRow('36px');
      setCoarse(true);
      expect(byTestId('chat-attach').style.minHeight).toBe('44px');
      checkRow('44px');
      mount(<ChatComposer {...props} value="Hello" />);
      checkRow('44px');
      setCoarse(false);
      checkRow('36px');
      expect(byTestId('chat-input')).toBe(input);
    });
  });

  it('accepts a custom send glyph while retaining the shared accessible control', () => {
    const SendGlyph = () => <span data-testid="custom-send-glyph" />;
    mount(
      <ChatComposer
        testID="styled"
        value="ready"
        sendIcon={SendGlyph}
        barStyle={{ borderRadius: 32, minHeight: 64, paddingLeft: 16, paddingRight: 16 }}
        inputStyle={{ fontSize: 16 }}
      />,
    );
    expect(byTestId('custom-send-glyph').closest('[data-testid="styled-send"]')).not.toBeNull();
    expect(byTestId('styled-send').getAttribute('aria-label')).toBe('Send');
    expect((byTestId('styled-send') as HTMLButtonElement).disabled).toBe(false);
    // The browser script verifies bar/input geometry; jsdom cannot resolve
    // react-native-web's dynamically inserted atomic stylesheet here.
  });

  it('shows disabled send instead of a dead mic when recording is unavailable', () => {
    const onSend = jest.fn();
    mount(<ChatComposer testID="c" onSend={onSend} />);
    expect(maybe('c-mic')).toBeNull();
    expect(ariaHidden(byTestId('c-send'))).toBe(false);
    expect((byTestId('c-send') as HTMLButtonElement).disabled).toBe(true);
    press(byTestId('c-send'));
    keyDown(byTestId('c-input'), 'Enter');
    expect(onSend).not.toHaveBeenCalled();
    mount(<ChatComposer testID="c" value="ready" canSend={false} onSend={onSend} />);
    expect((byTestId('c-send') as HTMLButtonElement).disabled).toBe(true);
    mount(<ChatComposer testID="c" canSend onSend={onSend} />);
    press(byTestId('c-send'));
    expect(onSend).toHaveBeenCalledWith('');
  });

  it('keeps press-and-hold recording available without a click handler', () => {
    mount(<ChatComposer testID="c" onMicPressIn={() => {}} onMicPressOut={() => {}} />);
    expect(ariaHidden(byTestId('c-mic'))).toBe(false);
  });

  it('prevents mouse focus transfer before a suggestion click without cancelling touch', () => {
    const onSelect = jest.fn();
    mount(
      <ChatComposer
        testID="c"
        suggestions={[{ id: 'one', label: 'One' }]}
        onSelectSuggestion={onSelect}
      />,
    );
    const row = byTestId('c-suggestions-row-one');
    const mouse = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    act(() => {
      row.dispatchEvent(mouse);
    });
    expect(mouse.defaultPrevented).toBe(true);
    const touch = new Event('touchstart', { bubbles: true, cancelable: true });
    act(() => {
      row.dispatchEvent(touch);
    });
    expect(touch.defaultPrevented).toBe(false);
    press(row);
    expect(onSelect).toHaveBeenCalledWith({ id: 'one', label: 'One' }, 0);
  });

  it('shows the mic when there is nothing to send, and hides SEND from assistive tech', () => {
    mount(<ChatComposer testID="c" onMicPress={() => {}} onSend={() => {}} />);
    expect(ariaHidden(byTestId('c-mic'))).toBe(false);
    expect(ariaHidden(byTestId('c-send'))).toBe(true);
  });

  it('swaps to send once there is text, and hides the MIC', () => {
    mount(<ChatComposer testID="c" value="hello" onMicPress={() => {}} onSend={() => {}} />);
    expect(ariaHidden(byTestId('c-send'))).toBe(false);
    expect(ariaHidden(byTestId('c-mic'))).toBe(true);
  });

  it('swaps to send for a bare ATTACHMENT, with an empty draft', () => {
    mount(
      <ChatComposer
        testID="c"
        attachments={[{ id: 'a', name: 'roof.jpg' }]}
        onMicPress={() => {}}
        onSend={() => {}}
      />,
    );
    expect(ariaHidden(byTestId('c-send'))).toBe(false);
  });

  it('treats whitespace as empty', () => {
    mount(<ChatComposer testID="c" value="   " onMicPress={() => {}} onSend={() => {}} />);
    expect(ariaHidden(byTestId('c-send'))).toBe(true);
  });

  it('names every control, which is all a glyph-only button can be announced by', () => {
    mount(
      <ChatComposer
        testID="c"
        onAttachPress={() => {}}
        onEmojiPress={() => {}}
        onCameraPress={() => {}}
        onMicPress={() => {}}
      />,
    );
    expect(byTestId('c-attach').getAttribute('aria-label')).toBe('Attach');
    expect(byTestId('c-emoji').getAttribute('aria-label')).toBe('Emoji');
    expect(byTestId('c-camera').getAttribute('aria-label')).toBe('Camera');
    expect(byTestId('c-mic').getAttribute('aria-label')).toBe('Record a voice message');
    expect(byTestId('c-input').getAttribute('aria-label')).toBe('Message');
  });

  it('takes translated labels', () => {
    mount(<ChatComposer testID="c" onMicPress={() => {}} labels={{ mic: 'Grabar' }} />);
    expect(byTestId('c-mic').getAttribute('aria-label')).toBe('Grabar');
  });

  it('sends on the send button and clears an UNCONTROLLED draft', () => {
    const onSend = jest.fn();
    mount(<ChatComposer testID="c" defaultValue="ship it" onSend={onSend} />);
    press(byTestId('c-send'));
    expect(onSend).toHaveBeenCalledWith('ship it');
    expect((byTestId('c-input') as HTMLTextAreaElement).value).toBe('');
  });

  it('leaves a CONTROLLED draft to its owner', () => {
    const onSend = jest.fn();
    mount(<ChatComposer testID="c" value="ship it" onSend={onSend} />);
    press(byTestId('c-send'));
    expect(onSend).toHaveBeenCalledWith('ship it');
    expect((byTestId('c-input') as HTMLTextAreaElement).value).toBe('ship it');
  });

  describe("sendOn='enter' (the default)", () => {
    it('sends on Enter', () => {
      const onSend = jest.fn();
      mount(<ChatComposer testID="c" value="hi" onSend={onSend} />);
      keyDown(byTestId('c-input'), 'Enter');
      expect(onSend).toHaveBeenCalledWith('hi');
    });

    it('does NOT send on Shift+Enter — that is the newline', () => {
      const onSend = jest.fn();
      mount(<ChatComposer testID="c" value="hi" onSend={onSend} />);
      keyDown(byTestId('c-input'), 'Enter', { shiftKey: true });
      expect(onSend).not.toHaveBeenCalled();
    });

    it('does not send while an IME composition is open', () => {
      const onSend = jest.fn();
      mount(<ChatComposer testID="c" value="こん" onSend={onSend} />);
      act(() => {
        const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
        Object.defineProperty(event, 'isComposing', { value: true });
        byTestId('c-input').dispatchEvent(event);
      });
      expect(onSend).not.toHaveBeenCalled();
    });
  });

  describe("sendOn='mod-enter'", () => {
    it('leaves plain Enter as a newline', () => {
      const onSend = jest.fn();
      mount(<ChatComposer testID="c" value="hi" sendOn="mod-enter" onSend={onSend} />);
      keyDown(byTestId('c-input'), 'Enter');
      expect(onSend).not.toHaveBeenCalled();
    });

    it('sends on ⌘Enter and on Ctrl+Enter', () => {
      const onSend = jest.fn();
      mount(<ChatComposer testID="c" value="hi" sendOn="mod-enter" onSend={onSend} />);
      keyDown(byTestId('c-input'), 'Enter', { metaKey: true });
      keyDown(byTestId('c-input'), 'Enter', { ctrlKey: true });
      expect(onSend).toHaveBeenCalledTimes(2);
    });
  });

  it('never sends while disabled, from the button or the keyboard', () => {
    const onSend = jest.fn();
    mount(<ChatComposer testID="c" value="hi" disabled onSend={onSend} />);
    press(byTestId('c-send'));
    keyDown(byTestId('c-input'), 'Enter');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('reports Escape, for cancelling a reply or an edit', () => {
    const onEscape = jest.fn();
    mount(<ChatComposer testID="c" value="hi" onEscape={onEscape} />);
    keyDown(byTestId('c-input'), 'Escape');
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it('reports Up on an EMPTY draft only — otherwise Up is caret movement', () => {
    const onEditLast = jest.fn();
    mount(<ChatComposer testID="c" value="" onEditLast={onEditLast} />);
    keyDown(byTestId('c-input'), 'ArrowUp');
    expect(onEditLast).toHaveBeenCalledTimes(1);

    mount(<ChatComposer testID="c" value="typed" onEditLast={onEditLast} />);
    keyDown(byTestId('c-input'), 'ArrowUp');
    expect(onEditLast).toHaveBeenCalledTimes(1);
  });

  describe('suggestions', () => {
    const people: ChatComposerSuggestion[] = [
      { id: '1', label: 'Ana Restrepo', handle: '@ana' },
      { id: '2', label: 'Marcel Dubé', handle: '@marcel' },
      { id: '3', label: 'Nour Haddad', handle: '@nour' },
    ];

    it('moves the highlight down and WRAPS at the end', () => {
      const onActiveIndexChange = jest.fn();
      mount(
        <ChatComposer
          testID="c"
          value="@"
          suggestions={people}
          activeIndex={2}
          onActiveIndexChange={onActiveIndexChange}
        />,
      );
      keyDown(byTestId('c-input'), 'ArrowDown');
      expect(onActiveIndexChange).toHaveBeenCalledWith(0);
    });

    it('starts from the first row when nothing is highlighted yet', () => {
      const onActiveIndexChange = jest.fn();
      mount(
        <ChatComposer
          testID="c"
          value="@"
          suggestions={people}
          activeIndex={-1}
          onActiveIndexChange={onActiveIndexChange}
        />,
      );
      keyDown(byTestId('c-input'), 'ArrowDown');
      expect(onActiveIndexChange).toHaveBeenCalledWith(0);
    });

    it('moves up and wraps to the last row', () => {
      const onActiveIndexChange = jest.fn();
      mount(
        <ChatComposer
          testID="c"
          value="@"
          suggestions={people}
          activeIndex={0}
          onActiveIndexChange={onActiveIndexChange}
        />,
      );
      keyDown(byTestId('c-input'), 'ArrowUp');
      expect(onActiveIndexChange).toHaveBeenCalledWith(2);
    });

    it('takes the highlighted row on Enter INSTEAD of sending', () => {
      const onSelectSuggestion = jest.fn();
      const onSend = jest.fn();
      mount(
        <ChatComposer
          testID="c"
          value="@ma"
          suggestions={people}
          activeIndex={1}
          onSelectSuggestion={onSelectSuggestion}
          onSend={onSend}
        />,
      );
      keyDown(byTestId('c-input'), 'Enter');
      expect(onSelectSuggestion).toHaveBeenCalledWith(people[1], 1);
      expect(onSend).not.toHaveBeenCalled();
    });

    it('sends on Enter when the list is open but nothing is highlighted', () => {
      const onSend = jest.fn();
      mount(
        <ChatComposer
          testID="c"
          value="@ma"
          suggestions={people}
          activeIndex={-1}
          onSend={onSend}
        />,
      );
      keyDown(byTestId('c-input'), 'Enter');
      expect(onSend).toHaveBeenCalled();
    });

    it('lets Up NAVIGATE rather than recall the last message while the list is open', () => {
      const onEditLast = jest.fn();
      const onActiveIndexChange = jest.fn();
      mount(
        <ChatComposer
          testID="c"
          value=""
          suggestions={people}
          activeIndex={1}
          onEditLast={onEditLast}
          onActiveIndexChange={onActiveIndexChange}
        />,
      );
      keyDown(byTestId('c-input'), 'ArrowUp');
      expect(onEditLast).not.toHaveBeenCalled();
      expect(onActiveIndexChange).toHaveBeenCalledWith(0);
    });

    it('draws nothing for an empty list', () => {
      mount(<ChatComposer testID="c" value="@" suggestions={[]} />);
      expect(maybe('c-suggestions')).toBeNull();
    });
  });

  it('replaces the input row with a notice, and drops the field entirely', () => {
    mount(<ChatComposer testID="c" notice="You can't send messages in this group" />);
    expect(byTestId('c-notice').textContent).toContain("You can't send messages in this group");
    expect(maybe('c-input')).toBeNull();
    expect(maybe('c-send')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
//  ComposerBanner
// ---------------------------------------------------------------------------

describe('ComposerBanner', () => {
  it('nests the quote in the messaging surface and retains the same focused text field', () => {
    const onClose = jest.fn();
    const chat = (quote: boolean) => (
      <ChatComposer
        testID="chat"
        value="Unsent draft"
        replyPreview={
          quote ? (
            <ComposerBanner
              kind="reply"
              title="Mira"
              preview={'A long quote. '.repeat(25)}
              closeLabel="Cancel reply"
              onClose={onClose}
              testID="quote"
            />
          ) : null
        }
        onEscape={onClose}
      />
    );
    mount(chat(false));
    const input = byTestId('chat-input') as HTMLTextAreaElement;
    act(() => input.focus());
    mount(chat(true));
    expect(byTestId('chat-bar').contains(byTestId('quote'))).toBe(true);
    expect(byTestId('quote').textContent).toContain('Mira');
    expect(maybe('quote-rail')).toBeNull();
    expect(document.activeElement).toBe(input);
    keyDown(input, 'Escape');
    press(byTestId('quote').querySelector('[aria-label="Cancel reply"]') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(2);
    mount(chat(false));
    expect(maybe('quote')).toBeNull();
    expect(byTestId('chat-input')).toBe(input);
    expect(input.value).toBe('Unsent draft');
  });

  it('draws the accent rail and reports its close', () => {
    const onClose = jest.fn();
    mount(
      <ComposerBanner
        kind="reply"
        title="Ana Restrepo"
        preview="Still on for Thursday?"
        onClose={onClose}
        testID="b"
      />,
    );
    expect(maybe('b-rail')).not.toBeNull();
    const close = container.querySelector('[aria-label="Cancel"]');
    expect(close).not.toBeNull();
    press(close as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('paints the rail in a caller colour, for a per-sender quote', () => {
    mount(<ComposerBanner kind="reply" title="Ivo" accentColor="rgb(10, 20, 30)" testID="b" />);
    expect(byTestId('b-rail').style.backgroundColor).toBe('rgb(10, 20, 30)');
  });

  it('draws the note kind WITHOUT a rail, and with no close unless one is wired', () => {
    mount(<ComposerBanner kind="note" title="Slow mode: 12s" testID="n" />);
    expect(maybe('n-rail')).toBeNull();
    expect(container.querySelector('[aria-label="Cancel"]')).toBeNull();
  });

  it('names itself from its two lines, so the banner is one announcement', () => {
    mount(<ComposerBanner kind="edit" title="Edit message" preview="See you at six" testID="b" />);
    expect(byTestId('b').getAttribute('aria-label')).toBe('Edit message. See you at six');
  });
});

// ---------------------------------------------------------------------------
//  ComposerAttachmentStrip
// ---------------------------------------------------------------------------

describe('ComposerAttachmentStrip', () => {
  it('names each remove button after its file', () => {
    const onRemove = jest.fn();
    mount(
      <ComposerAttachmentStrip
        attachments={[{ id: 'a', name: 'roof.jpg' }]}
        onRemove={onRemove}
        testID="s"
      />,
    );
    const button = byTestId('s-a-remove');
    expect(button.getAttribute('aria-label')).toBe('Remove roof.jpg');
    press(button);
    expect(onRemove).toHaveBeenCalledWith('a');
  });

  it('draws the ring and withholds the remove button while a file is still landing', () => {
    mount(
      <ComposerAttachmentStrip
        attachments={[{ id: 'a', name: 'roof.jpg', progress: 40 }]}
        onRemove={() => {}}
        testID="s"
      />,
    );
    expect(maybe('s-a-ring')).not.toBeNull();
    expect(maybe('s-a-remove')).toBeNull();
  });

  it('prints the file name under a document, never under a picture', () => {
    // A picker names a photo "100.png"; the thumbnail is the label a reader
    // wants, and the name stays the remove button's.
    mount(
      <ComposerAttachmentStrip
        attachments={[
          { id: 'doc', name: 'lease.pdf' },
          { id: 'pic', name: '100.png', source: 'file:///roll/100.png' },
          { id: 'clip', name: 'clip.mp4', source: 'file:///roll/clip.jpg', caption: '0:12' },
        ]}
        onRemove={() => {}}
        testID="s"
      />,
    );
    expect(byTestId('s-doc').textContent).toContain('lease.pdf');
    expect(byTestId('s-pic').textContent).not.toContain('100.png');
    expect(byTestId('s-pic-remove').getAttribute('aria-label')).toBe('Remove 100.png');
    expect(byTestId('s-clip').textContent).toContain('0:12');
  });

  it('renders nothing at all when empty', () => {
    mount(<ComposerAttachmentStrip attachments={[]} testID="s" />);
    expect(maybe('s')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
//  SuggestionList
// ---------------------------------------------------------------------------

describe('SuggestionList', () => {
  const rows: ChatComposerSuggestion[] = [
    { id: '1', label: 'Ana Restrepo', handle: '@ana' },
    { id: '2', label: 'Marcel Dubé', handle: '@marcel' },
  ];

  it('spells the highlight as aria-selected, which is the only spelling web reads', () => {
    mount(<SuggestionList kind="mention" suggestions={rows} activeIndex={1} testID="l" />);
    expect(byTestId('l-row-1').getAttribute('aria-selected')).toBe('false');
    expect(byTestId('l-row-2').getAttribute('aria-selected')).toBe('true');
    expect(byTestId('l-row-2').getAttribute('role')).toBe('option');
  });

  it('names a row by its label AND handle — "Ana" alone is ambiguous in a group', () => {
    mount(<SuggestionList kind="mention" suggestions={rows} testID="l" />);
    expect(byTestId('l-row-1').getAttribute('aria-label')).toBe('Ana Restrepo @ana');
  });

  it('reports a selection with its index', () => {
    const onSelectSuggestion = jest.fn();
    mount(
      <SuggestionList
        kind="command"
        suggestions={rows}
        onSelectSuggestion={onSelectSuggestion}
        testID="l"
      />,
    );
    press(byTestId('l-row-2'));
    expect(onSelectSuggestion).toHaveBeenCalledWith(rows[1], 1);
  });

  it('does not select a disabled row', () => {
    const onSelectSuggestion = jest.fn();
    mount(
      <SuggestionList
        kind="mention"
        suggestions={[{ id: '1', label: 'Ana', disabled: true }]}
        onSelectSuggestion={onSelectSuggestion}
        testID="l"
      />,
    );
    press(byTestId('l-row-1'));
    expect(onSelectSuggestion).not.toHaveBeenCalled();
  });

  const ana = { id: '1', label: 'Ana Restrepo', handle: '@ana' };
  const marcel = { id: '2', label: 'Marcel Dubé', handle: '@marcel' };

  it('marks a verified person, and says so in the row name', () => {
    mount(
      <SuggestionList
        kind="mention"
        suggestions={[{ ...ana, verified: true }, marcel]}
        testID="l"
      />,
    );
    expect(document.querySelector('[data-testid="l-verified-1"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="l-verified-2"]')).toBeNull();
    expect(byTestId('l-row-1').getAttribute('aria-label')).toBe('Ana Restrepo, Verified, @ana');
    expect(byTestId('l-row-2').getAttribute('aria-label')).toBe('Marcel Dubé @marcel');
  });

  it('draws no verified marker outside a mention list', () => {
    mount(<SuggestionList kind="command" suggestions={[{ ...ana, verified: true }]} testID="l" />);
    expect(document.querySelector('[data-testid="l-verified-1"]')).toBeNull();
  });

  it('says it is still searching instead of drawing rows, or nothing', () => {
    mount(<SuggestionList kind="mention" suggestions={rows} loading testID="l" />);
    expect(document.querySelector('[data-testid="l-loading"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="l-row-1"]')).toBeNull();
    expect(container.textContent).toContain('Searching…');

    mount(<SuggestionList kind="mention" suggestions={[]} loading testID="l" />);
    expect(document.querySelector('[data-testid="l-loading"]')).not.toBeNull();
  });

  it('draws nothing for an empty list unless asked to answer "nothing found"', () => {
    mount(<SuggestionList kind="mention" suggestions={[]} testID="l" />);
    expect(container.textContent).toBe('');

    mount(<SuggestionList kind="mention" suggestions={[]} showEmpty testID="l" />);
    expect(byTestId('l-empty').textContent).toBe('No people found');

    mount(
      <SuggestionList kind="mention" suggestions={[]} showEmpty emptyLabel="Nadie" testID="l" />,
    );
    expect(byTestId('l-empty').textContent).toBe('Nadie');
  });
});

// ---------------------------------------------------------------------------
//  VoiceRecorder
// ---------------------------------------------------------------------------

describe('VoiceRecorder', () => {
  it('shows the elapsed clock through the shared formatter', () => {
    mount(<VoiceRecorder state="recording" seconds={161} testID="r" />);
    expect(byTestId('r-time').textContent).toBe('2:41');
  });

  it('offers slide-to-cancel and a lock while recording, and no send', () => {
    mount(
      <VoiceRecorder
        state="recording"
        seconds={3}
        slideToCancel
        onCancel={() => {}}
        onLock={() => {}}
        onSend={() => {}}
        testID="r"
      />,
    );
    expect(maybe('r-slide')).not.toBeNull();
    expect(maybe('r-lock')).not.toBeNull();
    expect(maybe('r-send')).toBeNull();
  });

  it('offers an explicit cancel button where there is no slide gesture', () => {
    mount(
      <VoiceRecorder
        state="recording"
        seconds={3}
        slideToCancel={false}
        onCancel={() => {}}
        testID="r"
      />,
    );
    expect(maybe('r-slide')).toBeNull();
    expect(byTestId('r-cancel').getAttribute('aria-label')).toBe('Cancel recording');
  });

  it('turns hands-free once locked: cancel and send, no lock', () => {
    const onSend = jest.fn();
    mount(
      <VoiceRecorder state="locked" seconds={30} onCancel={() => {}} onSend={onSend} testID="r" />,
    );
    expect(maybe('r-lock')).toBeNull();
    press(byTestId('r-send'));
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('names the transport by what pressing it DOES, not by what is happening', () => {
    mount(
      <VoiceRecorder
        state="preview"
        seconds={4}
        duration={12}
        onPlayToggle={() => {}}
        testID="r"
      />,
    );
    expect(byTestId('r-play').getAttribute('aria-label')).toBe('Play recording');
    mount(
      <VoiceRecorder
        state="preview"
        seconds={4}
        duration={12}
        playing
        onPlayToggle={() => {}}
        testID="r"
      />,
    );
    expect(byTestId('r-play').getAttribute('aria-label')).toBe('Pause recording');
  });

  it('shows the playhead and the total in preview', () => {
    mount(
      <VoiceRecorder
        state="preview"
        seconds={12}
        duration={41}
        onDelete={() => {}}
        onSend={() => {}}
        testID="r"
      />,
    );
    expect(byTestId('r-time').textContent).toBe('0:12');
    expect(byTestId('r').textContent).toContain('0:41');
    expect(maybe('r-delete')).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
//  ReactionPicker
// ---------------------------------------------------------------------------

describe('ReactionPicker', () => {
  it("marks the viewer's own reaction with aria-pressed, which RN has no concept of", () => {
    mount(<ReactionPicker selected="❤️" onSelectEmoji={() => {}} testID="p" />);
    expect(byTestId('p-👍').getAttribute('aria-pressed')).toBe('false');
    expect(byTestId('p-❤️').getAttribute('aria-pressed')).toBe('true');
  });

  it('reports the glyph it was given', () => {
    const onSelectEmoji = jest.fn();
    mount(<ReactionPicker emojis={['🎉', '🚀']} onSelectEmoji={onSelectEmoji} testID="p" />);
    press(byTestId('p-🚀'));
    expect(onSelectEmoji).toHaveBeenCalledWith('🚀');
  });

  it('draws the "+" only when there is somewhere for it to go', () => {
    mount(<ReactionPicker testID="p" />);
    expect(maybe('p-more')).toBeNull();
    mount(<ReactionPicker onMorePress={() => {}} testID="p" />);
    expect(byTestId('p-more').getAttribute('aria-label')).toBe('More reactions');
  });

  it('sizes the anchored capsule from its actual actions, and returns focus on dismissal', async () => {
    const viewport = jest.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(390);
    act(() => window.dispatchEvent(new Event('resize')));
    try {
      const more = jest.fn();
      const selected = jest.fn();
      mount(
        <ReactionPicker
          size="sm"
          trigger={<WebComposerIconButton icon={RiAddLine} accessibilityLabel="React" />}
          triggerLabel="React"
          emojis={['👍', '🎉']}
          onMorePress={more}
          onSelectEmoji={selected}
          testID="quick"
        />,
      );
      const trigger = container.querySelector<HTMLButtonElement>('button')!;
      act(() => {
        trigger.focus();
        trigger.click();
      });
      const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
      expect(dialog.style.width).toBe('104px');
      expect(getComputedStyle(dialog).borderTopLeftRadius).toBe('9999px');
      const thumbs = dialog.querySelector<HTMLElement>('[aria-label="👍"]')!;
      const party = dialog.querySelector<HTMLElement>('[aria-label="🎉"]')!;
      expect(document.activeElement).toBe(thumbs);
      expect(thumbs.tabIndex).toBe(0);
      expect(party.tabIndex).toBe(-1);
      act(() =>
        thumbs.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })),
      );
      expect(document.activeElement).toBe(party);
      act(() => party.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })));
      const moreButton = dialog.querySelector<HTMLElement>('[aria-label="More reactions"]')!;
      expect(document.activeElement).toBe(moreButton);
      act(() => moreButton.click());
      await act(async () => {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      });
      expect(more).toHaveBeenCalledTimes(1);
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);
      act(() => trigger.click());
      const emoji = document.querySelector<HTMLElement>('[data-testid="quick-🎉"]')!;
      act(() => emoji.click());
      expect(selected).toHaveBeenCalledWith('🎉');
      expect(document.querySelector('[role="dialog"]')).toBeNull();
    } finally {
      viewport.mockRestore();
      act(() => window.dispatchEvent(new Event('resize')));
    }
  });

  it('takes a caller name per emoji, for a screen reader that would read the glyph', () => {
    mount(<ReactionPicker emojis={['👍']} emojiLabel={() => 'Thumbs up'} testID="p" />);
    expect(byTestId('p-👍').getAttribute('aria-label')).toBe('Thumbs up');
  });
});

// ---------------------------------------------------------------------------
//  EmojiPicker
// ---------------------------------------------------------------------------

it('exposes the separate-control composition on ChatComposer itself', () => {
  const props = {
    separatedControls: true,
    onAttachPress: jest.fn(),
    onMicPress: jest.fn(),
    testID: 'chat',
  };
  mount(<ChatComposer {...props} value="" />);
  const capsule = () => container.querySelector('[data-bloom-chat-composer-capsule]')!;
  expect(capsule().contains(byTestId('chat-attach'))).toBe(false);
  expect(capsule().contains(byTestId('chat-mic'))).toBe(false);
  mount(<ChatComposer {...props} value="hello" />);
  expect(capsule().contains(byTestId('chat-send'))).toBe(true);
  expect(byTestId('chat-mic').closest('[inert]')).toBeTruthy();
});

it('opens the shared composer emoji picker with the supplied catalogue and inserts a choice', () => {
  const select = jest.fn();
  mount(
    <ComposerEmojiButton
      groups={[{ key: 'people', label: 'People', emojis: [{ char: '😀', name: 'Grin' }] }]}
      label="Insert emoji"
      onSelectEmoji={select}
      testID="choose"
    />,
  );
  const trigger = byTestId('choose');
  expect(trigger.getAttribute('aria-label')).toBe('Insert emoji');
  act(() => trigger.click());
  const emoji = document.querySelector<HTMLElement>('[data-testid="choose-picker-emoji-😀"]');
  expect(emoji).toBeTruthy();
  act(() => emoji!.click());
  expect(select).toHaveBeenCalledWith('😀');
  expect(document.querySelector('[data-testid="choose-picker"]')).toBeNull();
});

it('keeps a composer picker open across choices and dismisses it with Escape', () => {
  const select = jest.fn();
  mount(
    <ComposerEmojiButton
      closeOnSelect={false}
      groups={[{ key: 'people', label: 'People', emojis: ['😀', '🌿'] }]}
      onSelectEmoji={select}
      testID="choose"
    />,
  );
  press(byTestId('choose'));
  const picker = document.querySelector<HTMLElement>('[data-testid="choose-picker"]')!;
  for (const char of ['😀', '🌿']) {
    press(picker.querySelector<HTMLElement>(`[data-testid="choose-picker-emoji-${char}"]`)!);
    expect(select).toHaveBeenLastCalledWith(char, { focus: false });
    expect(picker.isConnected).toBe(true);
  }
  const search = picker.querySelector('input')!;
  act(() => search.focus());
  keyDown(search, 'Escape');
  expect(picker.isConnected).toBe(false);
});

it('matches emoji with composed, decomposed and unaccented search text', () => {
  const spanish = [{ key: 'symbols', label: 'Símbolos', emojis: [{ char: '❤️', name: 'corazón' }] }];
  for (const query of ['corazon', 'CORAZÓN', 'corazo\u0301n']) {
    expect(filterEmojiGroups(spanish, query)).toEqual(spanish);
  }
});

it('dismisses an emoji search with Escape and restores the trigger focus', async () => {
  const select = jest.fn();
  mount(
    <ComposerEmojiButton
      groups={[{ key: 'faces', label: 'Faces', emojis: [{ char: '😀', name: 'Grin' }] }]}
      label="Insert emoji"
      onSelectEmoji={select}
      testID="choose"
    />,
  );
  const trigger = byTestId('choose');
  act(() => {
    trigger.focus();
    trigger.click();
  });
  const search = document.querySelector<HTMLInputElement>('[data-testid="choose-picker"] input')!;
  act(() => search.focus());
  expect(document.activeElement).toBe(search);
  act(() => {
    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
  });
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
  expect(document.querySelector('[data-testid="choose-picker"]')).toBeNull();
  expect(select).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(trigger);
});

describe('EmojiPicker', () => {
  const groups: EmojiGroup[] = [
    {
      key: 'smileys',
      label: 'Smileys',
      emojis: [
        { char: '😂', name: 'tears of joy', keywords: ['laugh'] },
        { char: '🙂', name: 'slight smile' },
      ],
    },
    { key: 'people', label: 'People', emojis: [{ char: '👍', name: 'thumbs up' }] },
  ];

  function cells(): string[] {
    return Array.from(container.querySelectorAll('[data-testid^="e-emoji-"]')).map(
      (node) => node.getAttribute('data-testid') ?? '',
    );
  }

  it('renders every group, with a category tab each', () => {
    mount(<EmojiPicker groups={groups} testID="e" />);
    expect(cells()).toHaveLength(3);
    expect(byTestId('e-category-smileys').getAttribute('role')).toBe('tab');
    expect(byTestId('e-category-smileys').getAttribute('aria-selected')).toBe('true');
    expect(byTestId('e-category-people').getAttribute('aria-selected')).toBe('false');
  });

  it('filters the grid from the search field', () => {
    mount(<EmojiPicker groups={groups} query="laugh" testID="e" />);
    expect(cells()).toEqual(['e-emoji-😂']);
  });

  it('says so when a search matches nothing', () => {
    mount(<EmojiPicker groups={groups} query="zzz" testID="e" />);
    expect(cells()).toEqual([]);
    expect(byTestId('e').textContent).toContain('No emoji found');
  });

  it('hands filtering back to the app with filter={false}', () => {
    mount(<EmojiPicker groups={groups} query="zzz" filter={false} testID="e" />);
    expect(cells()).toHaveLength(3);
  });

  it('names each emoji by its NAME when the dataset has one, and by the glyph otherwise', () => {
    mount(
      <EmojiPicker
        groups={[{ key: 'k', label: 'K', emojis: [{ char: '😂', name: 'tears of joy' }, '🚀'] }]}
        testID="e"
      />,
    );
    expect(byTestId('e-emoji-😂').getAttribute('aria-label')).toBe('tears of joy');
    expect(byTestId('e-emoji-🚀').getAttribute('aria-label')).toBe('🚀');
  });

  it('emits the tone-modified glyph once a skin tone is chosen', () => {
    const onSelectEmoji = jest.fn();
    mount(
      <EmojiPicker
        groups={[{ key: 'k', label: 'K', emojis: ['👍'] }]}
        skinTone={4}
        onSelectEmoji={onSelectEmoji}
        testID="e"
      />,
    );
    press(byTestId('e-emoji-👍'));
    expect(onSelectEmoji).toHaveBeenCalledWith('👍\u{1F3FE}');
  });

  it('opens the tone row from the swatch and reports the chosen index', () => {
    const onSkinToneChange = jest.fn();
    mount(<EmojiPicker groups={groups} onSkinToneChange={onSkinToneChange} testID="e" />);
    expect(maybe('e-skin-tones')).toBeNull();
    press(byTestId('e-skin-tone'));
    expect(byTestId('e-skin-tone').getAttribute('aria-expanded')).toBe('true');
    press(byTestId('e-skin-tone-2'));
    expect(onSkinToneChange).toHaveBeenCalledWith(2);
  });

  it('puts "frequently used" first, and drops it while searching', () => {
    mount(<EmojiPicker groups={groups} frequentlyUsed={['🎉']} testID="e" />);
    expect(cells()[0]).toBe('e-emoji-🎉');
    mount(<EmojiPicker groups={groups} frequentlyUsed={['🎉']} query="laugh" testID="e" />);
    expect(cells()).toEqual(['e-emoji-😂']);
  });

  it('flows inside one parent surface and scroll owner without a fixed list height', () => {
    const onSelectEmoji = jest.fn();
    mount(
      <Surface>
        <div style={{ height: 220, overflowY: 'auto' }} data-testid="parent-scroll">
          <EmojiPicker
            embedded
            scrollable={false}
            groups={groups}
            onSelectEmoji={onSelectEmoji}
            testID="e"
          />
        </div>
      </Surface>,
    );
    expect(container.querySelectorAll('[data-bloom-surface]')).toHaveLength(1);
    expect(maybe('e-grid')).toBeNull();
    expect(byTestId('e-flow')).toBeDefined();
    const owners = [...container.querySelectorAll<HTMLElement>('*')].filter((node) =>
      ['auto', 'scroll'].includes(node.style.overflowY),
    );
    expect(owners).toEqual([byTestId('parent-scroll')]);
    const row = byTestId('e-emoji-😂').parentElement;
    expect(row?.style.flexWrap).toBe('wrap');
    expect(row?.style.height).toBe('');
    expect(cells()).toEqual(['e-emoji-😂', 'e-emoji-🙂']);
    press(byTestId('e-category-people'));
    expect(cells()).toEqual(['e-emoji-👍']);
    press(byTestId('e-skin-tone'));
    press(byTestId('e-skin-tone-2'));
    press(byTestId('e-emoji-👍'));
    expect(onSelectEmoji).toHaveBeenCalledWith('👍\u{1F3FC}');
  });

  it('searches every category in flow mode and retains the selected category afterwards', () => {
    const render = (query: string) => (
      <EmojiPicker embedded scrollable={false} groups={groups} query={query} testID="e" />
    );
    mount(render(''));
    press(byTestId('e-category-people'));
    mount(render('laugh'));
    expect(cells()).toEqual(['e-emoji-😂']);
    mount(render(''));
    expect(cells()).toEqual(['e-emoji-👍']);
    mount(render('no match'));
    expect(cells()).toEqual([]);
    expect(byTestId('e').textContent).toContain('No emoji found');
  });

  it('lets a custom flow tab and the empty state take their natural height', () => {
    mount(
      <EmojiPicker
        embedded
        scrollable={false}
        height={999}
        groups={groups}
        activeTab="upload"
        tabs={[
          {
            key: 'upload',
            label: 'Upload',
            content: <div data-testid="upload-content">Upload form</div>,
          },
        ]}
        testID="e"
      />,
    );
    expect(byTestId('upload-content').parentElement?.style.height).toBe('');
    expect(container.querySelectorAll('[data-bloom-surface]')).toHaveLength(0);
    expect(maybe('e-grid')).toBeNull();
    mount(
      <EmojiPicker
        embedded
        scrollable={false}
        height={999}
        groups={groups}
        query="missing"
        testID="e"
      />,
    );
    expect(
      [...container.querySelectorAll<HTMLElement>('*')].some(
        (node) => node.style.height === '999px',
      ),
    ).toBe(false);
  });

  it('lets its enclosing scroll owner lay out the selected category and searches across categories', () => {
    mount(<EmojiPicker groups={groups} scrollable={false} height={99} testID="e" />);
    expect(cells()).toEqual(['e-emoji-😂', 'e-emoji-🙂']);
    expect(byTestId('e-flow').style.height).toBe('');
    expect(byTestId('e-flow').className).not.toMatch(/overflowY/);
    press(byTestId('e-category-people'));
    expect(cells()).toEqual(['e-emoji-👍']);
    expect(byTestId('e-category-people').getAttribute('aria-selected')).toBe('true');
    mount(<EmojiPicker groups={groups} scrollable={false} query="laugh" testID="e" />);
    expect(cells()).toEqual(['e-emoji-😂']);
  });

  it.each([
    ['xs', 24],
    ['sm', 32],
    ['md', 36],
    ['lg', 44],
  ] as const)('inherits %s geometry and honors an explicit override', (size, height) => {
    mount(
      <BloomScope size={size}>
        <EmojiPicker groups={groups} scrollable={false} testID="e" />
      </BloomScope>,
    );
    expect(byTestId('e-emoji-😂').style.height).toBe(`${height}px`);
    mount(
      <BloomScope size={size}>
        <EmojiPicker size="lg" groups={groups} scrollable={false} testID="e" />
      </BloomScope>,
    );
    expect(byTestId('e-emoji-😂').style.height).toBe('44px');
  });

  it.each(['light', 'dark'] as const)('uses the enclosing material in embedded %s mode', (mode) => {
    mount(<EmojiPicker groups={groups} embedded scrollable={false} testID="e" />, mode);
    expect(byTestId('e').style.paddingLeft).toBe('0px');
    expect(byTestId('e').hasAttribute('data-bloom-surface')).toBe(false);
    mount(<EmojiPicker groups={groups} scrollable={false} testID="e" />, mode);
    expect(byTestId('e').hasAttribute('data-bloom-surface')).toBe(true);
    expect(byTestId('e-search').getAttribute('aria-label')).toBe('Search emoji');
  });

  it('navigates flow categories with the shared Tabs keyboard behavior', () => {
    mount(<EmojiPicker groups={groups} scrollable={false} testID="e" />);
    act(() => byTestId('e-category-smileys').focus());
    act(() =>
      byTestId('e-category-smileys').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      ),
    );
    expect(document.activeElement).toBe(byTestId('e-category-people'));
    expect(cells()).toEqual(['e-emoji-👍']);
  });

  it('adapts mounted cells to coarse-pointer targets', () => {
    withPointer((setCoarse) => {
      mount(<EmojiPicker groups={groups} scrollable={false} testID="e" />);
      expect(byTestId('e-emoji-😂').style.height).toBe('36px');
      setCoarse(true);
      expect(byTestId('e-emoji-😂').style.height).toBe('44px');
      expect(byTestId('e-skin-tone').style.minHeight).toBe('44px');
      setCoarse(false);
      expect(byTestId('e-emoji-😂').style.height).toBe('36px');
    });
  });

  it('uses caller tone names and keeps unbounded custom content in flow mode', () => {
    mount(
      <EmojiPicker
        groups={groups}
        scrollable={false}
        skinToneLabel={(tone) => `Tone ${tone}`}
        testID="e"
      />,
    );
    press(byTestId('e-skin-tone'));
    expect(byTestId('e-skin-tone-3').getAttribute('aria-label')).toBe('Tone 3');
    mount(
      <EmojiPicker
        groups={groups}
        scrollable={false}
        activeTab="custom"
        tabs={[
          {
            key: 'custom',
            label: 'Custom',
            content: <span data-testid="custom">Custom body</span>,
          },
        ]}
        testID="e"
      />,
    );
    expect(byTestId('custom').parentElement?.style.height).toBe('');
  });

  it('keeps category tabs icon-only with accessible names and keyboard selection', () => {
    mount(<EmojiPicker groups={groups} scrollable={false} testID="e" />);
    const first = byTestId('e-category-smileys');
    expect(first.getAttribute('aria-label')).toBe('Smileys');
    expect(first.textContent).toBe('');
    act(() => {
      first.focus();
      first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(document.activeElement).toBe(byTestId('e-category-people'));
    expect(byTestId('e-category-people').getAttribute('aria-selected')).toBe('true');
    expect(cells()).toEqual(['e-emoji-👍']);
  });

  it('swaps the body for a custom tab, and marks the tab selected', () => {
    mount(
      <EmojiPicker
        groups={groups}
        tabs={[{ key: 'gifs', label: 'GIFs', content: <span>gif content</span> }]}
        activeTab="gifs"
        testID="e"
      />,
    );
    expect(byTestId('e').textContent).toContain('gif content');
    expect(byTestId('e-tab-gifs').getAttribute('aria-selected')).toBe('true');
    expect(cells()).toEqual([]);
  });
});

describe('ComposerIconButton shared web Button', () => {
  it('keeps dimensions and menu ARIA on the actual button', () => {
    const ref = React.createRef<React.ElementRef<typeof WebComposerIconButton>>();
    mount(
      <WebComposerIconButton
        ref={ref}
        icon={RiAddLine}
        size={28}
        iconSize={16}
        accessibilityLabel="Attach"
        aria-expanded
        aria-haspopup="menu"
        testID="control"
      />,
    );
    const control = byTestId('control');
    expect(control.tagName).toBe('BUTTON');
    expect(ref.current).not.toBeNull();
    expect(ref.current).toBe(control);
    expect(control.classList.contains('bloom-btn')).toBe(true);
    expect(control.style.width).toBe('28px');
    expect(control.style.height).toBe('28px');
    expect(control.getAttribute('aria-expanded')).toBe('true');
    expect(control.getAttribute('aria-haspopup')).toBe('menu');
  });

  it('forwards a recording hold and releases it on pointer cancellation', () => {
    jest.useFakeTimers();
    try {
      const onPressIn = jest.fn();
      const onPressOut = jest.fn();
      const onLongPress = jest.fn();
      mount(
        <WebComposerIconButton
          icon={RiAddLine}
          accessibilityLabel="Record"
          onPressIn={onPressIn}
          onPressOut={onPressOut}
          onLongPress={onLongPress}
          testID="control"
        />,
      );
      act(() =>
        byTestId('control').dispatchEvent(
          new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
        ),
      );
      expect(onPressIn).toHaveBeenCalledTimes(1);
      act(() => jest.advanceTimersByTime(500));
      expect(onLongPress).toHaveBeenCalledTimes(1);
      act(() => document.dispatchEvent(new MouseEvent('pointercancel', { bubbles: true })));
      expect(onPressOut).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('blocks disabled activation and recording preview', () => {
    const onPress = jest.fn();
    const onPressIn = jest.fn();
    mount(
      <WebComposerIconButton
        icon={RiAddLine}
        accessibilityLabel="Record"
        disabled
        onPress={onPress}
        onPressIn={onPressIn}
        testID="control"
      />,
    );
    expect((byTestId('control') as HTMLButtonElement).disabled).toBe(true);
    press(byTestId('control'));
    act(() =>
      byTestId('control').dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
      ),
    );
    expect(onPress).not.toHaveBeenCalled();
    expect(onPressIn).not.toHaveBeenCalled();
  });
});

it('leaves a manual message anchor in the layout without claiming taps or keys', () => {
  const press = jest.fn();
  const request = jest.fn();
  const host = mount(
    <MessageContextMenu
      trigger="manual"
      align="end"
      open={false}
      onOpenChange={request}
      items={[{ id: 'copy', label: 'Copy' }]}
    >
      <button type="button" onClick={press}>
        Voice note
      </button>
    </MessageContextMenu>,
  );
  const button = host.querySelector('button');
  if (!button) throw new Error('Lost message');
  expect(button.parentElement?.closest('button, [role="button"], [aria-haspopup]')).toBeNull();
  act(() => {
    button.click();
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  expect(press).toHaveBeenCalledTimes(1);
  expect(request).not.toHaveBeenCalled();
});
