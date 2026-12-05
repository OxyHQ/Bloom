/** @jest-environment jsdom */
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { $signal, DetentTrack, KeyboardOverlay, m$label, mount, PowerSelector } from '../index';

it.each(['ltr', 'rtl'])(
  'preserves the draft and commits the last drag value only upon release in %s',
  (dir) => {
    const [value, set] = $signal(0);
    const commit = jest.fn();
    const editor = document.createElement('textarea');
    const root = document.createElement('div');
    document.body.append(editor, root);
    const dispose = mount(
      () => PowerSelector([value, set], ['Low', 'Medium', 'High'], 'Power', () => commit(value())),
      root,
    );
    const track = root.querySelector<HTMLElement>('.bl-detent-track')!;
    const input = root.querySelector('input')!;
    track.style.direction = dir;
    jest.spyOn(track, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 272 } as DOMRect);
    input.setPointerCapture = jest.fn();
    editor.value = 'a draft';
    editor.focus();
    editor.setSelectionRange(2, 4);
    function pointer(type: string, fraction: number) {
      const clientX = 36 + (dir === 'rtl' ? 1 - fraction : fraction) * 200;
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 38 });
      Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true } });
      input.dispatchEvent(event);
    }
    try {
      pointer('pointerdown', 0);
      pointer('pointermove', 0.62);
      expect(value()).toBe(1);
      expect(input.getAttribute('aria-valuetext')).toBe('Medium');
      expect(Number(track.style.getPropertyValue('--bl-detent-progress'))).toBeCloseTo(0.62);
      expect(commit).not.toHaveBeenCalled();
      pointer('pointerup', 1);
      expect(commit.mock.calls).toEqual([[2]]);
      expect(document.activeElement).toBe(editor);
      expect([editor.selectionStart, editor.selectionEnd]).toEqual([2, 4]);
      pointer('pointerdown', 1);
      input.dispatchEvent(new Event('lostpointercapture'));
      pointer('pointerup', 0);
      expect(commit.mock.calls).toEqual([[2]]);
      input.focus();
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft' }),
      );
      expect(value()).toBe(1);
      expect(commit.mock.calls).toEqual([[2]]);
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true }));
      expect(commit.mock.calls).toEqual([[2], [1]]);
    } finally {
      dispose();
      root.remove();
      editor.remove();
    }
  },
);

it('keeps zero- and one-choice ranges disabled', async () => {
  const [labels, write] = $signal<string[]>([]);
  const root = document.createElement('div');
  const [value, set] = $signal(0);
  const commit = jest.fn();
  const dispose = mount(() => m$label(DetentTrack([value, set], labels, commit), 'Power'), root);
  try {
    const input = root.querySelector('input')!;
    expect(input.disabled).toBe(true);
    expect(input.getAttribute('aria-label')).toBe('Power');
    write(['Only']);
    await Promise.resolve();
    expect(input.disabled).toBe(true);
    expect(input.getAttribute('aria-valuetext')).toBe('Only');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(commit).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

it('keeps a portalled selector in its host palette, including a change while open', async () => {
  const [palette, setPalette] = $signal('scope-light');
  const [open, setOpen] = $signal(false);
  const [value, set] = $signal(0);
  const root = document.createElement('div');
  document.body.append(root);
  const dispose = mount(
    () =>
      KeyboardOverlay(
        [open, setOpen],
        PowerSelector([value, set], ['Auto', 'High'], 'Power', () => {}),
      ),
    root,
    {},
    { palette },
  );
  try {
    setOpen(true);
    await Promise.resolve();
    const layer = document.querySelector<HTMLElement>('.bl-keyboard-overlay')!;
    expect(layer.parentElement).toBe(document.body);
    expect(layer.dataset.bloomDomPalette).toBe('scope-light');
    setPalette('scope-dark');
    await Promise.resolve();
    expect(layer.dataset.bloomDomPalette).toBe('scope-dark');
    setOpen(false);
    await Promise.resolve();
    expect(layer.isConnected).toBe(false);
  } finally {
    dispose();
    root.remove();
  }
});

it('inherits the nearest palette when a DOM embed starts with its panel open', async () => {
  const [open, setOpen] = $signal(true);
  const root = document.createElement('div');
  root.dataset.bloomDomPalette = 'embedded-dark';
  document.body.append(root);
  const dispose = mount(() => KeyboardOverlay([open, setOpen]), root);
  try {
    await Promise.resolve();
    const layer = document.querySelector<HTMLElement>('.bl-keyboard-overlay')!;
    expect(layer.dataset.bloomDomPalette).toBe('embedded-dark');
    root.dataset.bloomDomPalette = 'embedded-light';
    await Promise.resolve();
    expect(layer.dataset.bloomDomPalette).toBe('embedded-light');
  } finally {
    dispose();
    root.remove();
  }
});
