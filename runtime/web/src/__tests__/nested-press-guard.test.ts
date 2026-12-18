/** @jest-environment jsdom */
// The guard on the nested-press rule (`inner-press.ts`): every press that holds the app's content (a view's `.onPress`, `.link`, a list
// row's press, `NavigationLink`, `.onDoubleTap`, `.onLongPress`) leaves a press on a control inside it to that control, whatever state the
// control is in (enabled, disabled, busy), and still runs for its own content. A new press that holds content joins the table below, or
// this fails: the node's own `onPress` implementations and the generic presses are listed from the source.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Button,
  FollowButton,
  HStack,
  installRoutes,
  Item,
  ListItem,
  Menu,
  m$disabled,
  m$link,
  m$loading,
  m$onDoubleTap,
  m$onLongPress,
  m$onPress,
  m$role,
  m$trailing,
  mount,
  Text,
  VStack,
} from '../index';
import { navigationLink, navigationRoot } from '../navigator';
import { $signal } from '../reactive';

const SRC = join(__dirname, '..');
const source = (file: string) => readFileSync(join(SRC, file), 'utf8');

/** The body of `export function <name>(` in `file`, up to the next top-level declaration. */
function body(file: string, name: string): string {
  const text = source(file);
  const at = text.indexOf(`export function ${name}`);
  expect(at).toBeGreaterThanOrEqual(0);
  const rest = text.slice(at + 1);
  const end = rest.search(/\n(export |function |const |let |\/\*\*)/);
  return end < 0 ? rest : rest.slice(0, end);
}

describe('every press that holds content asks the nested-press rule', () => {
  it('the generic presses each consult inner-press.ts', () => {
    for (const [file, name] of [
      ['modifiers.ts', 'm$onPress'],
      ['modifiers.ts', 'm$link'],
      ['modifiers.ts', 'm$onDoubleTap'],
      ['modifiers.ts', 'm$onTap'],
      ['modifiers.ts', 'm$onLongPress'],
      ['navigator.ts', 'navigationLink'],
      ['rows.ts', 'ListItem'],
    ] as const) {
      expect([file, name, /yieldToInner|innerControl/.test(body(file, name))]).toEqual([
        file,
        name,
        true,
      ]);
    }
  });

  it("each node's own `onPress` is classified: a control itself, or a press that holds content (and in the table below)", () => {
    // A node whose `.onPress` is its own: a control (its press is the innermost) or a row that holds the app's content (tested below).
    const classified: Record<string, 'control' | 'holds content'> = {
      'actions.ts': 'control', // a post's action
      'breadcrumb.ts': 'control', // a crumb
      'command.ts': 'control', // a command palette's item
      'display.ts': 'control', // a Chip: the press is its Button's
      'menu.ts': 'control', // a menu's item
      'rows.ts': 'holds content', // ListItem
    };
    const owners = readdirSync(SRC)
      .filter((file) => file.endsWith('.ts') && /^\s*onPress: \(/m.test(source(file)))
      .sort();
    expect(owners).toEqual(Object.keys(classified).sort());
  });
});

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = '';
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function click(target: Element): void {
  const down = new MouseEvent('pointerdown', { bubbles: true, button: 0 });
  Object.assign(down, { isPrimary: true, pointerId: 1 });
  target.dispatchEvent(down);
  target.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0 }));
  target.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 1 }),
  );
}

/** The controls a row holds: an enabled button, a disabled one, a busy one, a busy Follow, a menu's trigger (a view with a role). */
function controls(pressed: string[]) {
  const [following, setFollowing] = $signal(false);
  return HStack(
    VStack(Text('Own content')),
    m$onPress(Button('Enabled'), () => pressed.push('enabled')),
    m$disabled(
      m$onPress(Button('Disabled'), () => pressed.push('disabled')),
      true,
    ),
    m$loading(
      m$onPress(Button('Busy'), () => pressed.push('busy')),
      true,
    ),
    m$loading(FollowButton([following, setFollowing], { label: 'Follow', disabled: true }), true),
    Menu(m$role(VStack(Text('More')), 'button'), Item('Mute')),
  );
}

/** Each press that holds content, around `content`, running `row`. */
const PRESSES: Record<string, (content: Node, row: () => void) => Node> = {
  '.onPress': (content, row) => m$onPress(content, row),
  '.link': (content, row) => {
    const a = m$link(content, '/elsewhere');
    a.addEventListener('click', (event) => {
      if (!event.defaultPrevented) row();
      event.preventDefault();
    });
    return a;
  },
  'ListItem.onPress': (content, row) => m$onPress(m$trailing(ListItem('Row'), content), row),
  NavigationLink: (content, row) => {
    installRoutes({ root: 'home', paths: {}, routes: { home: [], p: [] }, tabs: [] }, {});
    history.replaceState(null, '', '/');
    // The push the link makes is the row's press.
    jest.spyOn(history, 'pushState').mockImplementation(() => row());
    return navigationRoot([], [], undefined, () => navigationLink({ kind: 'p' }, content));
  },
  '.onDoubleTap': (content, row) => m$onDoubleTap(content, row),
  '.onLongPress': (content, row) => m$onLongPress(content, row),
};

it('no disabled or busy control lets the pointer through to the row under it (`pointer-events: none` on the control itself)', () => {
  const css = source('nodes.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const through: string[] = [];
  for (const [, selector, block] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/pointer-events:\s*none/.test(block!)) continue;
    for (const one of selector!.split(',').map((part) => part.trim())) {
      // The control itself (its last compound), not what it holds (`.bl-disabled *`, `… > .bl-button-label`).
      const last = one.split(/\s+|>/).filter(Boolean).pop() ?? '';
      if (/bl-loading|bl-disabled|bl-li-disabled|aria-disabled|:disabled/.test(last))
        through.push(one);
    }
  }
  expect(through).toEqual([]);
});

describe.each(Object.keys(PRESSES))('%s around controls', (name) => {
  const build = PRESSES[name]!;
  const press = (target: Element) => {
    if (name === '.onLongPress') {
      jest.useFakeTimers();
      const down = new MouseEvent('pointerdown', { bubbles: true, button: 0 });
      Object.assign(down, { isPrimary: true, pointerId: 7 });
      target.dispatchEvent(down);
      jest.advanceTimersByTime(700);
      jest.useRealTimers();
    } else if (name === '.onDoubleTap') {
      click(target);
      click(target);
    } else click(target);
  };

  it('never runs for a control inside it, enabled, disabled or busy', async () => {
    const row = jest.fn();
    const pressed: string[] = [];
    const host = document.createElement('div');
    document.body.appendChild(host);
    dispose = mount(() => build(controls(pressed), row) as never, host);
    await settle();
    for (const label of ['Enabled', 'Disabled', 'Busy']) {
      const button = [...host.querySelectorAll('button')].find((b) => b.textContent === label)!;
      // A browser sends no click to a disabled `<button>`: the press lands on what it holds, which the row hears.
      press(button.firstElementChild ?? button);
    }
    press(host.querySelector('.bl-follow-button .bl-follow-label')!);
    press(host.querySelector('.bl-menu-trigger > [role="button"]')!);
    expect(row).not.toHaveBeenCalled();
    expect(pressed.filter((p) => p !== 'enabled')).toEqual([]);
  });

  it('still runs for its own content', async () => {
    const row = jest.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    dispose = mount(() => build(controls([]), row) as never, host);
    await settle();
    const own = [...host.querySelectorAll<HTMLElement>('*')].find(
      (n) => n.textContent === 'Own content',
    )!;
    press(own);
    expect(row).toHaveBeenCalled();
  });
});
