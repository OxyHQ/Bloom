// `Accordion($open) { AccordionItem("a") { AccordionTrigger("Shipping"); AccordionContent { … } } }` on the DOM: sections that open and
// close under their headings (the WAI-ARIA accordion). The binding says which are open: a `String` is the one open item's id (opening
// another closes it, pressing the open one closes it, "" is none); a `[String]` holds every open item's id, each toggling on its own.
//
// Each trigger is a button (`aria-expanded`, `aria-controls` naming its region) in the item's heading; its content is a `region`
// labelled by the trigger, `inert` while closed so nothing in it takes the focus. The arrow keys, Home and End move between the triggers.
// The content opens by its grid row (`0fr` to `1fr`, 200 ms), so its height animates from what it holds with nothing measured, and the
// chevron turns; reduced motion opens it at once. Items a view adds later are wired as they come (the presses are the accordion's).

import { el, insert, type Node } from './core';
import type { BloomElement } from './nodes';
import { $v, effect, onCleanup, untrack, type Value } from './reactive';

type Child = Node | Value<unknown>;

let accordionIds = 0;

/** `Accordion($open) { … }`: the items under it, open as the binding says. */
export function Accordion(
  selection: readonly [Value<unknown>, (value: unknown) => unknown],
  ...children: Child[]
): BloomElement {
  const root: BloomElement = el('div', 'bl-accordion');
  insert(root, children as never);
  const own = (e: Element | null): e is HTMLElement =>
    e instanceof HTMLElement && e.closest('.bl-accordion') === root;
  const items = () => [...root.querySelectorAll<HTMLElement>('.bl-acc-item')].filter(own);
  const partOf = (item: HTMLElement, cls: string) =>
    [...item.querySelectorAll<HTMLElement>(`.${cls}`)].find(
      (e) => e.closest('.bl-acc-item') === item,
    );
  const isOpen = (value: unknown, id: string) =>
    Array.isArray(value) ? value.includes(id) : value === id;
  const apply = () => {
    const value = $v(selection[0]);
    for (const item of items()) {
      const id = item.dataset.id ?? '';
      const open = id !== '' && isOpen(value, id);
      const trigger = partOf(item, 'bl-acc-trigger');
      const content = partOf(item, 'bl-acc-content');
      if (content && !content.id) content.id = `bl-acc-${++accordionIds}`;
      if (trigger && !trigger.id) trigger.id = `bl-acc-${++accordionIds}`;
      item.toggleAttribute('data-open', open);
      if (trigger) {
        trigger.setAttribute('aria-expanded', String(open));
        if (content) trigger.setAttribute('aria-controls', content.id);
        const disabled = item.getAttribute('aria-disabled') === 'true';
        (trigger as HTMLButtonElement).disabled = disabled;
      }
      if (content) {
        content.toggleAttribute('inert', !open);
        if (trigger) content.setAttribute('aria-labelledby', trigger.id);
      }
    }
  };
  effect(apply);
  // An item a view adds later (a `for` over the sections) is drawn in the state the binding holds.
  const observer =
    typeof MutationObserver === 'undefined'
      ? undefined
      : new MutationObserver(() => untrack(apply));
  observer?.observe(root, { childList: true, subtree: true });
  onCleanup(() => observer?.disconnect());
  root.addEventListener('click', (event) => {
    const trigger = (event.target as Element | null)?.closest?.('.bl-acc-trigger');
    const item = trigger?.closest('.bl-acc-item');
    if (!trigger || !own(item ?? null) || item?.getAttribute('aria-disabled') === 'true') return;
    const id = (item as HTMLElement).dataset.id ?? '';
    if (!id) return;
    const value = untrack(() => $v(selection[0]));
    const next = Array.isArray(value)
      ? value.includes(id)
        ? value.filter((v) => v !== id)
        : [...value, id]
      : value === id
        ? ''
        : id;
    selection[1](next);
  });
  root.addEventListener('keydown', (event) => {
    const trigger = (event.target as Element | null)?.closest?.('.bl-acc-trigger');
    if (!trigger || !own(trigger.closest('.bl-acc-item'))) return;
    const triggers = items()
      .map((item) => partOf(item, 'bl-acc-trigger'))
      .filter((t): t is HTMLElement => !!t && !(t as HTMLButtonElement).disabled);
    const at = triggers.indexOf(trigger as HTMLElement);
    const to =
      event.key === 'ArrowDown'
        ? triggers[(at + 1) % triggers.length]
        : event.key === 'ArrowUp'
          ? triggers[(at - 1 + triggers.length) % triggers.length]
          : event.key === 'Home'
            ? triggers[0]
            : event.key === 'End'
              ? triggers[triggers.length - 1]
              : undefined;
    if (!to) return;
    event.preventDefault();
    to.focus();
  });
  return root;
}

/** `AccordionItem(id) { … }`: one section, open while the accordion's binding holds `id`. */
export function AccordionItem(id: Value<string>, ...children: Child[]): BloomElement {
  const item: BloomElement = el('div', 'bl-acc-item');
  effect(() => {
    item.dataset.id = String($v(id) ?? '');
  });
  insert(item, children as never);
  return item;
}

/**
 * `AccordionTrigger("Shipping")`: the section's heading, a button that opens and closes it. Its title is a string in the trigger's
 * type, or a view (`AccordionTrigger(HStack { Icon(.sparkling); Text("Summary") })`), drawn as it is in the title's place.
 */
export function AccordionTrigger(
  label: Value<string> | globalThis.Node | readonly Child[],
): BloomElement {
  const heading: BloomElement = el('div', 'bl-acc-heading');
  heading.setAttribute('role', 'heading');
  heading.setAttribute('aria-level', '3');
  const button = el('button', 'bl-acc-trigger') as HTMLButtonElement;
  button.type = 'button';
  const text = el('span', 'bl-acc-label');
  if (label instanceof globalThis.Node || Array.isArray(label)) {
    insert(text, label as Node);
  } else {
    effect(() => {
      text.textContent = String($v(label as Value<string>) ?? '');
    });
  }
  const chevron = el('span', 'bl-acc-chevron');
  chevron.setAttribute('aria-hidden', 'true');
  button.append(text, chevron);
  heading.appendChild(button);
  return heading;
}

/** `AccordionContent { … }`: what the section holds, shown while it is open. */
export function AccordionContent(...children: Child[]): BloomElement {
  const content: BloomElement = el('div', 'bl-acc-content');
  content.setAttribute('role', 'region');
  content.setAttribute('inert', '');
  const clip = el('div', 'bl-acc-clip');
  const body = el('div', 'bl-acc-body');
  insert(body, children as never);
  clip.appendChild(body);
  content.appendChild(clip);
  return content;
}
