/** @jest-environment jsdom */

import {
  $provide,
  $signal,
  barTab,
  BottomBar,
  BottomToolbar,
  Button,
  ButtonGroup,
  Composer,
  defineEnvironment,
  InputGroup,
  Item,
  mount,
  Picker,
  Search,
  TextField,
  TopToolbar,
} from '../index';
import { controlEdge, islandEdge, outerDiscEdge } from '../composer-bar.generated';
import { ComposerSuggestionRows } from '../composer-states';

const adaptive = defineEnvironment('adaptiveControls', false);
const key = 'data-adaptive-controls';

test('composer prompts share one adaptive surface and a decorative fallback mark', async () => {
  const mode = $signal(true);
  const items = [
    { id: 'a', label: 'Draft a reply' },
    { id: 'b', label: 'Translate', emoji: '🌎' },
  ];
  const select = jest.fn();
  const host = document.createElement('div');
  const stop = mount(
    () => $provide([[adaptive, mode[0]]], () => ComposerSuggestionRows(items, select)),
    host,
  );
  try {
    const group = host.querySelector('.bl-composer-suggestions')!;
    expect(group.classList.contains('bl-glass')).toBe(true);
    const track = group.querySelector('.bl-composer-suggestion-track');
    const buttons = group.querySelectorAll('button');
    expect(track).not.toBeNull();
    expect(track?.children).toHaveLength(2);
    expect(buttons[0]!.querySelector('[aria-hidden=true] .bl-icon')).not.toBeNull();
    expect(buttons[1]!.textContent).toContain('🌎');
    buttons[0]!.click();
    expect(select).toHaveBeenCalledWith(items[0], 0);
    mode[1](false);
    await Promise.resolve();
    expect(group.classList.contains('bl-glass')).toBe(false);
    expect(group.querySelectorAll('button')[1]).toBe(buttons[1]);
    buttons[1]!.click();
    expect(select).toHaveBeenLastCalledWith(items[1], 1);
  } finally {
    stop();
  }
});

test('menu items carry their target size into floating panels', () => {
  const item = $provide([[adaptive, true]], () => Item('Añadir a favoritos'));
  const outside = Item('Abrir');
  const panel = document.createElement('div');
  panel.append(item, outside);
  expect(item.hasAttribute(key)).toBe(true);
  expect(outside.hasAttribute(key)).toBe(false);
});

test('a tab rail and its labelled buttons share the size setting', () => {
  const bar = $provide([[adaptive, true]], () =>
    BottomBar(barTab('Álbum', 'album', 'M0 0'), barTab('Biblioteca', 'library', 'M0 1')),
  );
  expect(bar.hasAttribute(key)).toBe(true);
  expect(bar.querySelectorAll(`[role="tab"][${key}]`)).toHaveLength(2);
  expect(bar.querySelector('[aria-label="Biblioteca"]')).not.toBeNull();
});

test('the environment updates the owning controls and respects a nested opt-out', async () => {
  const [enabled, change] = $signal(false);
  const host = document.createElement('div');
  document.body.append(host);
  const dispose = mount(
    () => [
      Button('Outside'),
      ...$provide([[adaptive, enabled]], () => [
        TopToolbar('A title'),
        ButtonGroup(Button('First'), Button('Second')),
        InputGroup(TextField($signal(''), 'Name')),
        Picker($signal('first')),
        BottomToolbar(Search($signal(''))),
        $provide([[adaptive, false]], () => Button('Compact')),
      ]),
    ],
    host,
  );
  try {
    const controls = Array.from(host.children);
    expect(host.querySelectorAll(`[${key}]`)).toHaveLength(0);
    change(true);
    await Promise.resolve();
    expect(controls.map((node) => node.hasAttribute(key))).toEqual([
      false,
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(controls[2]!.querySelectorAll(`button[${key}]`)).toHaveLength(2);
    expect(host.querySelectorAll(`.bl-tf[${key}]`)).toHaveLength(3);
    change(false);
    await Promise.resolve();
    expect(host.querySelectorAll(`[${key}]`)).toHaveLength(0);
    expect(Array.from(host.children)).toEqual(controls);
  } finally {
    dispose();
    host.remove();
  }
});

test('a docked action follows the pointer and viewport without replacing the editor', async () => {
  const original = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  const query = new EventTarget();
  const matches = Object.assign(query, { matches: true });
  const listen = jest.spyOn(query, 'removeEventListener');
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => matches });
  const [draft, write] = $signal('');
  const host = document.createElement('div');
  document.body.append(host);
  const dispose = mount(
    () =>
      $provide(
        [
          [adaptive, true],
          [{ name: 'inPanelToolbar', defaultValue: false }, true],
        ],
        () =>
          Composer([draft, write], {
            layout: 'pill',
            onMicrophone: jest.fn(),
            onSubmit: jest.fn(),
          }),
      ),
    host,
  );
  try {
    await Promise.resolve();
    const editor = host.querySelector('textarea')!;
    const capsule = editor.closest<HTMLElement>('.bl-capsule')!;
    const check = (edge: number) => {
      expect(capsule.style.padding).toBe(`${(islandEdge - edge) / 2}px`);
      expect(capsule.querySelector('button')!.style.width).toBe(`${edge}px`);
      expect(capsule.querySelector('button')!.style.height).toBe(`${edge}px`);
      expect(host.querySelector('textarea')).toBe(editor);
    };
    check(outerDiscEdge);
    write('Draft');
    await Promise.resolve();
    check(outerDiscEdge);
    query.dispatchEvent(Object.assign(new Event('change'), { matches: false }));
    await Promise.resolve();
    check(controlEdge);
    expect(editor.value).toBe('Draft');
  } finally {
    dispose();
    host.remove();
    if (original) Object.defineProperty(window, 'matchMedia', original);
    else Reflect.deleteProperty(window, 'matchMedia');
  }
  expect(listen).toHaveBeenCalledWith('change', expect.any(Function));
});
