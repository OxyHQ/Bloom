// An embedded navigation bar, using the named routes and the action the screen supplied.
import { bind, el, insert, type Child } from './core';
import { Button, Icon, type BloomElement } from './nodes';
import { $r, $signal, $v, effect, type Value } from './reactive';

/** The glyph name of a tab that is the reader's avatar, not an icon of Bloom's set. */
const AVATAR_TAB = 'avatar';

interface Destination {
  title: Value<string>;
  route: Value<string>;
  glyph: string;
  active: string;
}
type Selection = readonly [Value<string>, (route: string) => unknown];

export function barTab(
  title: Value<string>,
  route: Value<string>,
  glyph: string,
  active = glyph,
): Destination {
  return { title, route, glyph, active };
}

export function FAB(...content: Child[]): BloomElement {
  const button = Button(...content);
  button.classList.add('bl-fab');
  return button;
}

export function BottomBar(...tabs: Destination[]): BloomElement {
  const bar: BloomElement = el('nav', 'bl-bottom-bar');
  const rail = el('div', 'bl-bottom-tabs');
  const action = el('div', 'bl-bottom-action');
  rail.setAttribute('role', 'tablist');
  const [selection, bindSelection] = $signal<Selection | undefined>(undefined);
  const [local, select] = $signal('');
  const buttons = tabs.map((tab, i) => {
    const button = el('button', 'bl-bottom-tab');
    button.type = 'button';
    button.setAttribute('role', 'tab');
    bind(tab.title, (name) => button.setAttribute('aria-label', name));
    const current = () => {
      const external = selection();
      return $v(external ? external[0] : local()) === $v(tab.route);
    };
    // `"avatar"` is not a glyph: the reader's avatar in its place, a disc (Android's, until there is a picture).
    const glyph = tab.glyph;
    if (glyph === AVATAR_TAB) {
      const disc = el('span', 'bl-bottom-avatar');
      disc.setAttribute('aria-hidden', 'true');
      button.appendChild(disc);
    } else {
      button.appendChild(Icon($r(() => (current() ? tab.active : tab.glyph))));
    }
    effect(() => {
      const selected = current();
      button.setAttribute('aria-selected', String(selected));
      const external = selection();
      button.tabIndex = selected || (i === 0 && !$v(external ? external[0] : local())) ? 0 : -1;
    });
    const choose = () => {
      const route = $v(tab.route);
      const external = selection();
      if (external) external[1](route);
      else select(route);
    };
    button.addEventListener('click', choose);
    button.addEventListener('keydown', (event) => {
      const rtl = getComputedStyle(rail).direction === 'rtl';
      const delta =
        event.key === 'ArrowRight'
          ? rtl
            ? -1
            : 1
          : event.key === 'ArrowLeft'
            ? rtl
              ? 1
              : -1
            : 0;
      const next = delta
        ? (i + tabs.length + delta) % tabs.length
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? tabs.length - 1
            : -1;
      if (next < 0) return;
      event.preventDefault();
      buttons[next]?.focus();
      buttons[next]?.click();
    });
    rail.appendChild(button);
    return button;
  });
  bar.append(rail, action);
  bar.$own = {
    selection: (binding: Selection) => bindSelection(binding),
    style: (value: Value<string>) =>
      bind(value, (style) => {
        bar.dataset.appearance = style;
      }),
    action: (content: Child) => {
      action.replaceChildren();
      insert(action, content);
    },
  };
  return bar;
}
