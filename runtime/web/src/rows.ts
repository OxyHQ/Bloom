// The rows and groups of a card or a list on the DOM (Mention's G15): `IconCircle`, `ButtonGroup` and `ListItem`, each
// drawn as the Kotlin runtime draws it (`Views.kt`, `Chrome.kt`, `ListItem.kt`) and as Bloom's web components do, from the
// theme's variables. Their rules are `nodes.css`'s (`/*needs:bl-…*/`, kept by a page that draws the node).

import { glass } from './glass';
import { bind, type Child, el, insert, variant } from './core';
import { yieldToInner } from './inner-press';
import { Icon, own, type BloomElement } from './nodes';
import { $v, type Value } from './reactive';

// ---- IconCircle -------------------------------------------------------------------------------------

/**
 * `IconCircle(.rocket2)`: a glyph in the primary ink on the primary-subtle disc, 64 across (52 at `.size(.lg)`), the glyph
 * at its icon size. A frame from the caller (`.frame(width:height:)`) sizes the disc instead, as the React style does.
 */
export function IconCircle(glyph: Value<string>): BloomElement {
  const e: BloomElement = el('span', 'bl-icon-circle');
  e.setAttribute('aria-hidden', 'true');
  const icon = Icon(glyph);
  e.appendChild(icon);
  return own(e, {
    size: (v: Value<string>) =>
      bind(v, (size) => {
        e.classList.toggle('bl-icon-circle-lg', size === 'lg');
        icon.$own?.size?.((size === 'lg' ? 'lg' : 'xl') as never);
      }),
  });
}

// ---- GroupedSectionIcon -----------------------------------------------------------------------------

/**
 * `GroupedSectionIcon(.settings).tint(.success)`: a grouped row's leading badge (Bloom's `GroupedSectionIcon`): the tone's solid fill on a
 * 28 disc, the glyph (16) in that fill mixed 60% toward black, as Android's draws it. Decorative: the row it leads names it.
 */
export function GroupedSectionIcon(glyph: Value<string>): BloomElement {
  const e: BloomElement = el('span', 'bl-grouped-icon');
  e.setAttribute('aria-hidden', 'true');
  const icon = Icon(glyph);
  icon.$own?.size?.('sm' as never);
  e.appendChild(icon);
  const setTone = variant(e, 'bl-grouped-icon-', 'primary');
  return own(e, {
    tint: (v: Value<string>) => bind(v, (tone) => setTone(tone === 'default' ? 'primary' : tone)),
  });
}

// ---- ButtonGroup ------------------------------------------------------------------------------------

/** A Button's sizes (ADR 0015: `compact`, `regular`, `large`; the older rungs still drawn) and `floating`, the floating chrome's (`regular`). */
const GROUP_SIZES = ['compact', 'regular', 'large', 'xs', 'sm', 'md', 'lg', 'xl', 'floating'];

/**
 * `ButtonGroup { … }`: Bloom's `Button.Group`, Buttons side by side on one island of glass, a hairline between them. It only arranges:
 * each Button is the Button it is alone, at the control size the group stands at (`md`, the bar's control size in a top toolbar), and the
 * island is exactly that high, so a group of one is the Button alone (`nodes.css`, `docs/toolbar-contract.md` §7). `.axis(.vertical)`
 * stacks them, `.dividers(false)` takes the hairlines away, `.separated()` draws separate islands, `.size` is the control size its
 * Buttons stand at (`floating`: the floating chrome's). Besides a Button, it may hold a menu's button, a text (a pill of words: a time, a
 * count) or a switch.
 */
export function ButtonGroup(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-button-group bl-surface');
  // One island of glass (`glass.ts`): one backdrop, one rim, its rim bending what is behind it.
  glass(e);
  e.setAttribute('role', 'group');
  e.$painted = true;
  insert(e, children);
  const setSize = variant(e, 'bl-group-', 'regular');
  return own(
    e,
    {
      axis: (v: Value<string>) =>
        bind(v, (axis) => e.classList.toggle('bl-group-vertical', axis === 'vertical')),
      dividers: (v: Value<boolean> = true) =>
        bind(v, (on) => e.classList.toggle('bl-group-flush', !on)),
      separated: (v: Value<boolean> = true) =>
        bind(v, (on) => {
          e.classList.toggle('bl-group-separated', !!on);
          e.classList.toggle('bl-surface', !on);
          glass(e, !on);
        }),
      size: (v: Value<string>) => bind(v, (s) => setSize(GROUP_SIZES.includes(s) ? s : 'regular')),
    },
    'buttonGroup',
  );
}

// ---- ListItem ---------------------------------------------------------------------------------------

/**
 * `ListItem(title)`: Bloom's list row as React Native draws it on a phone. A row of `.prefix` (in a 36 box), the text (the
 * title in `body` medium, one line, and the `.supporting` line in `body-2` in the secondary text, 2 under it) or the
 * caller's `.content`, and `.trailing`; 10 apart, 10 across and 8 down, at least 56 tall (`.density(.compact)`: 8 apart, 6
 * across, `.compactPadding` down, 30 tall). The row is 28 round; a press tints it with the selected fill, as `.active` does;
 * `.disabled` dims it to half and takes no press. Its name is its title (or `.label`), read as a button when it has a press.
 */
export function ListItem(title?: Value<string>): BloomElement {
  // As wide as it is offered (its `width: 100%`), and so the stacks around it (`bl-wide`, `core.ts`), as the kit's row and a SwiftUI list's
  // are: a column that hugs a row of nowrap text and a trailing pill would be the row's whole length, past the column it is in (Mention's
  // right rail, "Who to follow": 407 wide in a 350 rail).
  const e: BloomElement = el('div', 'bl-list-item bl-wide');
  const prefix = el('span', 'bl-li-prefix');
  const body = el('div', 'bl-li-body');
  const trailing = el('span', 'bl-li-trailing');
  prefix.hidden = true;
  trailing.hidden = true;
  prefix.classList.add('bl-hidden');
  trailing.classList.add('bl-hidden');
  e.append(prefix, body, trailing);
  let content: Child | null = null;
  let subtitle: Value<string | null | undefined> = null;
  let supporting: Value<string | null | undefined> = null;
  let lines: Value<number | string> = 1;
  const heading = el('span', 'bl-li-title');
  // A person's line under their name (the kit's `person.subtitle`: the handle), one line in the supporting's type.
  const second = el('span', 'bl-li-supporting');
  const sub = el('span', 'bl-li-supporting');
  bind(title ?? '', (t) => {
    heading.textContent = t;
    if (!e.hasAttribute('aria-label') && e.getAttribute('role') === 'button')
      e.setAttribute('aria-label', t);
  });
  const drawBody = () => {
    if (content !== null) {
      body.replaceChildren();
      insert(body, content);
      return;
    }
    body.replaceChildren(heading);
    const handle = $v(subtitle);
    if (handle != null && handle !== '') {
      second.textContent = handle;
      body.appendChild(second);
    }
    const text = $v(supporting);
    if (text != null && text !== '') {
      sub.textContent = text;
      const n = $v(lines);
      sub.style.setProperty('--bl-li-lines', String(n === 'adaptive' ? 3 : n));
      body.appendChild(sub);
    }
  };
  drawBody();
  const slot = (box: HTMLElement) => (view: Child) => {
    box.replaceChildren();
    insert(box, view);
    box.hidden = false;
    box.classList.remove('bl-hidden');
  };
  let pressed: (() => unknown) | null | undefined;
  return own(e, {
    subtitle: (v: Value<string | null | undefined>) => {
      subtitle = v;
      bind(v, drawBody);
    },
    supporting: (v: Value<string | null | undefined>) => {
      supporting = v;
      bind(v, drawBody);
    },
    supportingLines: (v: Value<number | string>) => {
      lines = v;
      bind(v, drawBody);
    },
    content: (view: Child) => {
      content = view;
      drawBody();
    },
    prefix: slot(prefix),
    trailing: slot(trailing),
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) => (l ? e.setAttribute('aria-label', l) : e.removeAttribute('aria-label'))),
    density: (v: Value<string>) =>
      bind(v, (d) => e.classList.toggle('bl-li-compact', d === 'compact')),
    compactPadding: (v: Value<number | string>) =>
      bind(v, (n) => e.style.setProperty('--bl-li-compact-pad', `${Number(n) || 0}px`)),
    active: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        e.classList.toggle('bl-li-active', !!on);
        if (on) e.setAttribute('aria-selected', 'true');
        else e.removeAttribute('aria-selected');
      }),
    disabled: (v: Value<boolean> = true) =>
      bind(v, (d) => {
        e.classList.toggle('bl-li-disabled', !!d);
        e.setAttribute('aria-disabled', d ? 'true' : 'false');
      }),
    onPress: (action: Value<(() => unknown) | null | undefined>) => {
      pressed = $v(action);
      if (!pressed) return;
      e.classList.add('bl-li-pressable');
      e.tabIndex = 0;
      e.setAttribute('role', 'button');
      const name = title === undefined ? '' : $v(title);
      if (name && !e.hasAttribute('aria-label')) e.setAttribute('aria-label', name);
      e.addEventListener('click', (event) => {
        if (e.getAttribute('aria-disabled') === 'true') return;
        // A control in the row (its trailing button, a menu's trigger) takes its own click (`inner-press.ts`).
        if (yieldToInner(event, e)) return;
        event.stopPropagation();
        const run = $v(action);
        if (run) void run();
      });
      e.addEventListener('keydown', (event) => {
        if (event.target === e && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          e.click();
        }
      });
    },
  });
}
