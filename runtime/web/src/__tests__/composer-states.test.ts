/** @jest-environment jsdom */
// The pill composer's states (`ui/ComposerStates.kt`): the tile row, the suggestion rows and the recording row, as a `Composer`'s options draw them,
// and the screen-focus effect of a screen.

import { $r, $screenFocus, $signal, Composer, mount } from '../index';
import {
  ComposerRecordingRow,
  ComposerSuggestionRows,
  ComposerTiles,
  waveMarks,
} from '../composer-states';

describe('the tile row', () => {
  it('draws a picture and a file with a remove button each, and removes by id', () => {
    const removed: string[] = [];
    const row = ComposerTiles(
      [
        { id: 'a', name: 'photo.png', kind: 'image', src: 'blob:http://x/1' },
        { id: 'b', name: 'notes.pdf', kind: 'file' },
      ],
      (id) => removed.push(id),
    );
    document.body.appendChild(row);
    expect(row.querySelector('img.bl-composer-tile-image')?.getAttribute('src')).toBe(
      'blob:http://x/1',
    );
    expect(row.querySelector('.bl-composer-tile-file .bl-composer-tile-name')?.textContent).toBe(
      'notes.pdf',
    );
    const buttons = row.querySelectorAll<HTMLButtonElement>('.bl-composer-tile-remove');
    expect(buttons[1]!.getAttribute('aria-label')).toBe('Remove notes.pdf');
    buttons[1]!.click();
    expect(removed).toEqual(['b']);
  });
});

describe('the suggestion rows', () => {
  it('names the emoji and the text, and selects with the item and its place', () => {
    const picked: [string, number][] = [];
    const rows = ComposerSuggestionRows(
      [
        { id: '1', label: 'Summarise it', emoji: '📝' },
        { id: '2', label: 'Translate it', emoji: '🌍', disabled: true },
      ],
      (item, index) => picked.push([item.id, index]),
    );
    const buttons = rows.querySelectorAll<HTMLButtonElement>('.bl-composer-suggestion');
    expect(buttons[0]!.querySelector('.bl-composer-suggestion-emoji')?.textContent).toBe('📝');
    expect(buttons[1]!.disabled).toBe(true);
    buttons[0]!.click();
    expect(picked).toEqual([['1', 0]]);
  });
});

describe('the recording row', () => {
  it('has cancel, stop and send, 34 each, wired to the handlers', () => {
    const calls: string[] = [];
    const row = ComposerRecordingRow([0, 0.5], {
      onCancel: () => calls.push('cancel'),
      onStop: () => calls.push('stop'),
      onSend: () => calls.push('send'),
    });
    const discs = row.querySelectorAll<HTMLButtonElement>('.bl-composer-recording-disc');
    expect([...discs].map((d) => d.getAttribute('aria-label'))).toEqual([
      'Cancel recording',
      'Stop recording',
      'Send recording',
    ]);
    discs.forEach((d) => d.click());
    expect(calls).toEqual(['cancel', 'stop', 'send']);
  });

  it('draws the wave from the right, a dot for silence and a bar for a voice', () => {
    // 60 wide is ten marks 6 apart: the last two are the levels, the rest silence.
    const marks = waveMarks([0.5, 1], 60);
    expect(marks).toHaveLength(10);
    expect(marks.slice(0, 8).every((m) => m.dot && m.size === 3.5)).toBe(true);
    expect(marks[8]).toEqual({ x: 8 * 6 + 3, dot: false, size: 4 + 0.5 * 26 });
    expect(marks[9]).toEqual({ x: 9 * 6 + 3, dot: false, size: 30 });
    expect(waveMarks([0.01], 12)[1]!.dot).toBe(true);
  });
});

describe('a pill Composer', () => {
  it('draws its files over the field and its suggestions over the card, and the recording in the field`s place', async () => {
    const [draft, write] = $signal('');
    const [recording, setRecording] = $signal(false);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      () =>
        Composer(
          [draft, write],
          $r(() => ({
            layout: 'pill',
            expandOnFocus: true,
            accessoryLabel: 'Add',
            onAccessory: () => {},
            attachments: [{ id: 'a', name: 'photo.png', kind: 'image', src: 'blob:x' }],
            suggestions: [{ id: '1', label: 'Summarise it', emoji: '📝' }],
            recording: recording(),
            levels: [0.4],
          })) as never,
        ),
      host,
    );
    try {
      expect(host.querySelector('.bl-composer-tiles')).not.toBeNull();
      expect(host.querySelector('.bl-composer-suggestions')).not.toBeNull();
      expect(host.querySelector('textarea')).not.toBeNull();
      setRecording(true);
      await Promise.resolve();
      expect(host.querySelector('.bl-composer-recording')).not.toBeNull();
    } finally {
      dispose();
    }
  });
});

describe('the action of a Composer holding files', () => {
  // An empty draft with something to send is send, not the microphone (React's `canSend`): attaching a file turns the voice
  // button into send and removing it brings the microphone back, in the pill and in the chat layout alike.
  for (const layout of ['pill', 'chat'] as const) {
    it(`is send while a file waits and the draft is empty, and the microphone again without it (${layout})`, async () => {
      const [draft, write] = $signal('');
      const [files, setFiles] = $signal<{ id: string; name: string; kind: string }[]>([]);
      const host = document.createElement('div');
      document.body.appendChild(host);
      const dispose = mount(
        () =>
          Composer(
            [draft, write],
            $r(() => ({
              layout,
              expandOnFocus: layout === 'pill',
              accessoryLabel: 'Add',
              onAccessory: () => {},
              onSubmit: () => {},
              onMicrophone: () => {},
              attachments: files(),
            })) as never,
          ),
        host,
      );
      const label = (name: string) => host.querySelector(`button[aria-label="${name}"]`);
      try {
        expect(label('Voice message')).not.toBeNull();
        expect(label('Send message')).toBeNull();
        setFiles([{ id: 'a', name: 'photo.png', kind: 'image' }]);
        await Promise.resolve();
        expect(label('Voice message')).toBeNull();
        const send = label('Send message') as HTMLButtonElement | null;
        expect(send).not.toBeNull();
        expect(send!.disabled).toBe(false);
        setFiles([]);
        await Promise.resolve();
        expect(label('Voice message')).not.toBeNull();
        expect(label('Send message')).toBeNull();
      } finally {
        dispose();
      }
    });
  }
});

describe("the action of a Composer holding the host's own content", () => {
  // `hasContent` (a review's diff comments, with no words and no files): the empty draft is send, not the microphone nor the
  // app's empty action, and send is enabled, as Gemies' composer counts its diff comments (`hasContent`).
  for (const layout of ['pill', 'chat'] as const) {
    it(`is send while the host has content and the draft is empty (${layout})`, async () => {
      const [draft, write] = $signal('');
      const [held, setHeld] = $signal(false);
      const host = document.createElement('div');
      document.body.appendChild(host);
      const dispose = mount(
        () =>
          Composer(
            [draft, write],
            $r(() => ({
              layout,
              expandOnFocus: layout === 'pill',
              onSubmit: () => {},
              onMicrophone: () => {},
              hasContent: held(),
            })) as never,
          ),
        host,
      );
      const label = (name: string) => host.querySelector(`button[aria-label="${name}"]`);
      try {
        expect(label('Voice message')).not.toBeNull();
        setHeld(true);
        await Promise.resolve();
        expect(label('Voice message')).toBeNull();
        const send = label('Send message') as HTMLButtonElement | null;
        expect(send).not.toBeNull();
        expect(send!.disabled).toBe(false);
      } finally {
        dispose();
      }
    });
  }
});

describe('the action of the chat islands', () => {
  // The action is a circle of the capsule's height (52) in each of its states: voice for an empty draft, send with text, stop while it streams. The
  // box is the frame's and its radius a capsule, so it is a circle at any size.
  for (const [state, label, text, busy] of [
    ['voice', 'Voice message', '', false],
    ['send', 'Send message', 'Hello', false],
    ['stop', 'Stop generating', '', true],
  ] as const) {
    it(`is a 52 circle glass button (${state})`, () => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const [draft, write] = $signal<string>(text);
      const dispose = mount(
        () =>
          Composer([draft, write], {
            layout: 'chat',
            busy,
            onSubmit: () => {},
            onStop: () => {},
            onMicrophone: () => {},
          } as never),
        host,
      );
      try {
        const action = host.querySelector<HTMLElement>(`button[aria-label="${label}"]`)!;
        expect(action).not.toBeNull();
        expect(action.style.width).toBe('52px');
        expect(action.style.height).toBe('52px');
        expect(action.classList.contains('bl-shape-circle')).toBe(true);
        expect(action.classList.contains('bl-button-glass')).toBe(true);
      } finally {
        dispose();
      }
    });
  }
});

describe('the screen focus', () => {
  it('runs when the screen is in front, its cleanup when it is not, and again on return', async () => {
    const log: string[] = [];
    let visibility: 'visible' | 'hidden' = 'visible';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(() => {
      $screenFocus(() => {
        log.push('in');
        return () => log.push('out');
      });
      return document.createElement('div') as never;
    }, host);
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(log).toEqual(['in']);
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(log).toEqual(['in', 'out']);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(log).toEqual(['in', 'out', 'in']);
    dispose();
    expect(log).toEqual(['in', 'out', 'in', 'out']);
  });
});
