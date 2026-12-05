// An embedded navigation bar, using the named routes and the action the screen supplied.
import { bind, el, insert, type Child } from './core';
import { Button, Icon, type BloomElement } from './nodes';
import { $r, $signal, $v, effect, type Value } from './reactive';

/** A mark on a tab (`Tab(...).badge(.dot)`): a dot when `count` is 0, else a number; `tone` is the colour's role (the accent by default). */
export interface TabBadgeValue {
  readonly count?: number;
  readonly tone?: string;
}

/** The glyph name of a tab that is the reader's avatar, not an icon of Bloom's set. */
const AVATAR_TAB = 'avatar';

interface Destination {
  title: Value<string>;
  route: Value<string>;
  glyph: string;
  active: string;
  badge?: TabBadgeValue | null;
}
type Selection = readonly [Value<string>, (route: string) => unknown];

export function barTab(
  title: Value<string>,
  route: Value<string>,
  glyph: string,
  active = glyph,
  badge?: TabBadgeValue | null,
): Destination {
  return { title, route, glyph, active, badge };
}

/** What a screen reader says of a tab that has a badge: the tab's name, then that something is new there. */
export function badgeAnnouncement(badge: TabBadgeValue): string {
  const count = badge.count ?? 0;
  return count > 0 ? `${count > 99 ? '99+' : count} new` : 'New activity';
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
    const badge = tab.badge;
    bind(tab.title, (name) =>
      button.setAttribute('aria-label', badge ? `${name}, ${badgeAnnouncement(badge)}` : name),
    );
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
    if (badge) {
      // The dot (or the number) hangs from the glyph's top end, over a cut in the glyph (a ring of the tab's own background).
      const mark = el('span', 'bl-bottom-tab-badge');
      mark.setAttribute('aria-hidden', 'true');
      mark.dataset.tone = badge.tone || 'accent';
      const count = badge.count ?? 0;
      if (count > 0) {
        mark.dataset.count = 'true';
        mark.textContent = count > 99 ? '99+' : String(count);
      }
      button.appendChild(mark);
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
