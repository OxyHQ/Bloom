/** @jest-environment jsdom */

import {
  $provide,
  $r,
  $signal,
  defineEnvironment,
  m$label,
  m$presented,
  MessageContextMenu,
  mount,
  Text,
} from '../index';
import { reactionMetrics, selectionOrigin } from '../message-context-menu';

test('a wider message never stretches reaction buttons or adds empty margins', () => {
  for (const available of [296, 320, 358, 422, 840]) {
    for (const count of [1, 5, 7, 8]) {
      for (const compact of [false, true]) {
        const { edge, width, height, gap } = reactionMetrics(available, count, compact);
        expect(width).toBeLessThanOrEqual(available);
        expect(width - (edge + gap) * count).toBeCloseTo(gap);
        expect(height - edge).toBeCloseTo(gap * 2);
        expect(edge).toBeLessThanOrEqual(compact ? 38 : 46);
      }
    }
  }
  expect(reactionMetrics(270, 12, false)).toEqual({ width: 270, gap: 4, edge: 32, height: 40 });
});

test('six touch targets keep equal insets even in a short or narrow window', () => {
  for (const available of [296, 320, 358, 422, 840]) {
    for (const compact of [true, false]) {
      const { edge, gap, width, height } = reactionMetrics(available, 6, compact, true);
      expect(edge).toBeGreaterThanOrEqual(44);
      expect(width).toBeLessThanOrEqual(available);
      expect(width).toBeCloseTo(edge * 6 + gap * 7);
      expect(height).toBeCloseTo(edge + gap * 2);
    }
  }
  expect(reactionMetrics(270, 12, true, true).edge).toBe(44);
});

const openPanel = () => document.querySelector<HTMLElement>('.bl-message-stack');
const key = (element: Element, key: string, shiftKey = false) => {
  element.dispatchEvent(
    new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }),
  );
};
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

test('a later menu presentation inherits the row’s adaptive controls and keeps the local opt-out', async () => {
  const adaptive = defineEnvironment('adaptiveControls', false);
  const [enabled, change] = $signal(true);
  const dispose = mount(
    () =>
      $provide([[adaptive, enabled]], () =>
        MessageContextMenu(Text('Hello'), [{ label: 'Reply', onPress: jest.fn() }], {
          label: 'Actions',
          reactions: ['❤️', '👍'],
          onReact: jest.fn(),
        }),
      ),
    document.body,
  );
  try {
    const anchor = document.querySelector<HTMLElement>('.bl-message-context');
    if (!anchor) throw new Error('Missing message');
    key(anchor, 'F10', true);
    await flush();
    const menu = openPanel();
    if (!menu) throw new Error('Missing message menu');
    const reactions = menu.querySelectorAll('.bl-message-choices button');
    expect(reactions).toHaveLength(2);
    for (const button of reactions)
      expect(button.hasAttribute('data-adaptive-controls')).toBe(true);
    change(false);
    await flush();
    for (const button of reactions)
      expect(button.hasAttribute('data-adaptive-controls')).toBe(false);
  } finally {
    dispose();
  }
});

function fixture(initial = false) {
  const [visible, setVisible] = $signal(initial);
  const [chosen, select] = $signal('❤️');
  const onReply = jest.fn();
  const onReact = jest.fn((choice: string) => select(choice));
  const onOpen = jest.fn();
  const content = jest.fn(() => Text('Emoji panel'));
  const dispose = mount(() => {
    const msg = Text('Hello');
    msg.id = 'bubble-id';
    const host = MessageContextMenu(
      msg,
      [
        { label: 'Reply', onPress: onReply },
        { label: 'Hidden', hidden: true, onPress: jest.fn() },
        { label: 'Copy', startsGroup: true, onPress: jest.fn() },
      ],
      $r(() => ({
        label: 'Actions',
        reactions: ['❤️', '👍'],
        reactionLabel: 'React',
        selected: chosen(),
        onReact,
        onOpen,
        picker: { label: 'Show all', icon: 'M0 0', content },
      })),
    );
    return m$presented(m$label(host, 'Greeting'), [visible, setVisible]);
  }, document.body);
  const anchor = document.querySelector<HTMLElement>('.bl-message-context')!;
  return { anchor, visible, setVisible, dispose, content, onReply, onReact, onOpen };
}

test('a tap opens media, a context click opens a single modal and reuses the original message and focus', async () => {
  const t = fixture();
  try {
    t.anchor.click();
    expect(t.onOpen).toHaveBeenCalledTimes(1);
    expect(openPanel()).toBeNull();
    t.anchor.focus();
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    t.anchor.dispatchEvent(event);
    await flush();
    expect(event.defaultPrevented).toBe(true);
    const panel = openPanel()!;
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(panel.getAttribute('aria-description')).toBe('Greeting');
    expect(t.anchor.hasAttribute('data-selecting')).toBe(true);
    expect(document.querySelectorAll('#bubble-id')).toHaveLength(1);
    expect(panel.querySelector('.bl-message-preview')?.textContent).toBe('Hello');
    expect(panel.querySelector('.bl-message-options')?.textContent).toBe('ReplyCopy');
    expect(panel.querySelectorAll('[role=separator]')).toHaveLength(1);
    expect(panel.querySelector('.bl-message-options.bl-glass')).not.toBeNull();
    expect(panel.querySelector('.bl-message-reactions.bl-glass')).not.toBeNull();
    const picked = document.activeElement!;
    expect(picked.getAttribute('aria-pressed')).toBe('true');
    key(picked, 'ArrowRight');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('React 👍');
    (document.activeElement as HTMLElement).click();
    await flush();
    expect(t.onReact.mock.calls).toEqual([['👍']]);
    expect(t.visible()).toBe(false);
    expect(t.anchor.hasAttribute('data-selecting')).toBe(false);
    expect(document.activeElement).toBe(t.anchor);
    key(t.anchor, 'F10', true);
    await flush();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('React 👍');
    key(document.activeElement!, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('Reply');
    (document.activeElement as HTMLElement).click();
    await flush();
    expect(t.onReply).toHaveBeenCalledTimes(1);
    expect(openPanel()).toBeNull();
  } finally {
    t.dispose();
  }
});

test('an initially bound presentation waits for connection, swaps a lazy picker in place and returns on Escape', async () => {
  const t = fixture(true);
  try {
    await flush();
    const dialog = openPanel()!;
    const toggle = dialog.querySelector<HTMLButtonElement>('.bl-message-more')!;
    expect(toggle.closest('.bl-glass')).toBe(dialog.querySelector('.bl-message-reactions'));
    expect(toggle.classList.contains('bl-glass')).toBe(false);
    expect(t.content).not.toHaveBeenCalled();
    toggle.click();
    const picker = dialog.querySelector<HTMLElement>('.bl-message-palette')!;
    expect(picker.hidden).toBe(false);
    expect(dialog.querySelector<HTMLElement>('.bl-message-options')?.hidden).toBe(true);
    toggle.click();
    expect(picker.hidden).toBe(true);
    toggle.click();
    expect(t.content).toHaveBeenCalledTimes(1);
    expect(openPanel()).toBe(dialog);
    key(toggle, 'Escape');
    await flush();
    expect(t.visible()).toBe(false);
    expect(document.activeElement).toBe(t.anchor);
    expect(t.onReact).not.toHaveBeenCalled();
  } finally {
    t.dispose();
  }
});

test.each([false, true])('only a standalone photo can shrink, caption: %s', async (caption) => {
  const box = document.createElement('div');
  const media = document.createElement('div');
  media.classList.add('bl-image');
  media.append(document.createElement('img'));
  box.append(media);
  if (caption) box.append(Text('A caption'));
  const dispose = mount(
    () => MessageContextMenu(box, [{ label: 'Reply', onPress: jest.fn() }]),
    document.body,
  );
  try {
    const trigger = box.closest<HTMLElement>('.bl-message-context');
    if (!trigger) throw new Error('Missing photo');
    jest.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 90, 240, 180));
    key(trigger, 'ContextMenu');
    await flush();
    const card = openPanel()?.querySelector<HTMLElement>('.bl-message-preview');
    expect(card?.hasAttribute('data-photo')).toBe(!caption);
    expect(card?.style.getPropertyValue('--bl-photo-height')).toBe(caption ? '' : '180px');
    expect(card?.textContent).toBe(caption ? 'A caption' : '');
    expect(media.closest('[data-selecting]')).toBe(trigger);
  } finally {
    dispose();
  }
});

test('outside press and unmount release the layer, including an open picker', async () => {
  const t = fixture();
  try {
    key(t.anchor, 'ContextMenu');
    await flush();
    document.querySelector<HTMLElement>('.bl-message-scrim')!.click();
    await flush();
    expect(t.visible()).toBe(false);
    t.setVisible(true);
    await flush();
    openPanel()!.querySelector<HTMLElement>('.bl-message-more')!.click();
  } finally {
    t.dispose();
  }
  expect(document.querySelector('.bl-message-selection')).toBeNull();
  expect(document.querySelector('[inert]')).toBeNull();
});

test('a bound menu releases the message layer before a reply transfers focus', async () => {
  const t = fixture(true);
  try {
    await flush();
    const editor = document.createElement('textarea');
    t.anchor.parentElement?.append(editor);
    t.onReply.mockImplementation(() => {
      expect(t.anchor.closest('[inert]')).toBeNull();
      editor.focus();
    });
    const reply = openPanel()?.querySelector<HTMLButtonElement>('.bl-message-options button');
    if (!reply) throw new Error('Missing reply action');
    reply.click();
    expect(t.onReply).toHaveBeenCalledTimes(1);
    await flush();
    expect(document.activeElement).toBe(editor);
    expect(t.visible()).toBe(false);
    editor.remove();
  } finally {
    t.dispose();
  }
});

test('a message with no available actions does not take the screen', async () => {
  const dispose = mount(
    () =>
      MessageContextMenu(Text('empty'), [{ label: 'Hidden', hidden: true, onPress: jest.fn() }]),
    document.body,
  );
  try {
    document.querySelector<HTMLElement>('.bl-message-context')!.click();
    await flush();
    expect(openPanel()).toBeNull();
  } finally {
    dispose();
  }
});

test('a single selected item can request its actions as selection ends', async () => {
  const [checked, setChecked] = $signal<boolean | undefined>(true);
  const [visible, setVisible] = $signal(false);
  const dispose = mount(
    () =>
      m$presented(
        MessageContextMenu(
          Text('Photo'),
          [{ label: 'Reply', onPress: jest.fn() }],
          $r(() => ({ selection: checked() })),
        ),
        [$r(visible), setVisible],
      ),
    document.body,
  );
  try {
    setVisible(true);
    await flush();
    expect(openPanel()).toBeNull();
    setChecked(undefined);
    await flush();
    expect(openPanel()).not.toBeNull();
    setVisible(false);
    await flush();
    expect(openPanel()).toBeNull();
  } finally {
    dispose();
  }
});

test('multi-selection keeps the focused message in place and suppresses second menus', async () => {
  const [checked, setChecked] = $signal<boolean | undefined>(undefined);
  const dispose = mount(
    () =>
      MessageContextMenu(
        Text('Message'),
        [{ label: 'Select', onPress: () => setChecked(true) }],
        $r(() => ({
          selection: checked(),
          onOpen: checked() == null ? undefined : () => setChecked(!checked()),
        })),
      ),
    document.body,
  );
  try {
    const bubble = document.querySelector<HTMLElement>('.bl-message-context');
    if (!bubble) throw new Error('Missing message');
    bubble.focus();
    bubble.click();
    await flush();
    const select = openPanel()?.querySelector('button');
    if (!select) throw new Error('Missing select action');
    select.click();
    await flush();
    expect(document.activeElement).toBe(bubble);
    expect(bubble.getAttribute('aria-pressed')).toBe('true');
    expect(bubble.hasAttribute('aria-haspopup')).toBe(false);
    key(bubble, 'F10', true);
    bubble.click();
    await flush();
    expect(bubble.getAttribute('aria-pressed')).toBe('false');
    expect(openPanel()).toBeNull();
    setChecked(undefined);
    await flush();
    expect(bubble.hasAttribute('aria-pressed')).toBe(false);
    expect(bubble.getAttribute('aria-haspopup')).toBe('dialog');
    expect(document.activeElement).toBe(bubble);
  } finally {
    dispose();
  }
});

it.each([
  [65, 160, 320, 65],
  [-10, 180, 320, 12],
  [295, 180, 320, 128],
  [40, 350, 320, 12],
])(
  'clamps a lifted message at %i with extent %i to the viewport of %i',
  (start, extent, size, want) => {
    expect(selectionOrigin(start, extent, size)).toBe(want);
  },
);

test('only an open menu follows the visual viewport, with one frame for the whole gesture', async () => {
  const view = window.visualViewport ?? window;
  const t = fixture(true);
  await flush();
  const read = jest.spyOn(t.anchor, 'getBoundingClientRect');
  try {
    expect(openPanel()).not.toBeNull();
    const move = () => {
      view.dispatchEvent(new Event('resize'));
      view.dispatchEvent(new Event('scroll'));
      view.dispatchEvent(new Event('resize'));
    };
    move();
    expect(read).not.toHaveBeenCalled();
    await new Promise((done) => window.requestAnimationFrame(done));
    expect(read).toHaveBeenCalledTimes(1);
    move();
    t.setVisible(false);
    await flush();
    expect(openPanel()).toBeNull();
    read.mockClear();
    move();
    await new Promise((done) => window.requestAnimationFrame(done));
    expect(read).not.toHaveBeenCalled();
  } finally {
    read.mockRestore();
    t.dispose();
  }
});
