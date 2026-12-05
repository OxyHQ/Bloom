// The chat's own nodes on the DOM (ADR 0004): `MessageBubble` (a message from one side of the transcript) and
// `TypingBubble` (someone is typing), as the Kotlin runtime draws them (`ui/Chat.kt`): a bubble of at most four
// fifths of the width in the page's colours, the sender's lower corner cut on the last of a run, a web address
// in a text a link, three dots rising in turn.

import { bind, type Child, doc, el, insert, variant } from './core';
import type { BloomElement } from './nodes';
import type { Value } from './reactive';

/** The web addresses of a text, which `MessageBubble` makes links. */
const WEB = /https?:\/\/[^\s<>"')\]]+[^\s<>"')\].,;:!?]/g;

/** `text` as runs, each web address an anchor (opened in a new tab). */
function linked(parent: HTMLElement, text: string): void {
  let at = 0;
  for (const match of text.matchAll(WEB)) {
    if (match.index > at) parent.appendChild(doc().createTextNode(text.slice(at, match.index)));
    const a = el('a', 'bl-bubble-link');
    a.href = match[0];
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = match[0];
    parent.appendChild(a);
    at = match.index + match[0].length;
  }
  if (at < text.length) parent.appendChild(doc().createTextNode(text.slice(at)));
}

/**
 * `MessageBubble("incoming", "hello")`, `MessageBubble("outgoing", Image(…))`: a message from one side, in a
 * bubble that takes four fifths of the width at most. A string is its text (a web address in it a link); a view
 * is its content. `.groupPosition(.single | .first | .middle | .last)` places it in its sender's run.
 */
export function MessageBubble(
  direction: Value<string>,
  content?: Value<unknown> | Child,
  ...rest: Child[]
): BloomElement {
  const e: BloomElement = el('div', 'bl-msg');
  const bubble = el('div', 'bl-bubble');
  e.appendChild(bubble);
  variant(e, 'bl-msg-', 'incoming')(direction);
  const setPosition = variant(e, 'bl-msg-', 'single');
  const place = (value: unknown) => {
    if (typeof value === 'string') {
      const text = el('span', 'bl-bubble-text');
      linked(text, value);
      bubble.replaceChildren(text);
    } else {
      bubble.replaceChildren();
      insert(bubble, value as Child);
    }
  };
  // A text, a view, or a getter of either (a row's text read where it changes).
  if (content !== undefined) bind(content as Value<unknown>, place);
  if (rest.length > 0) insert(bubble, rest);
  e.$own = {
    ...e.$own,
    groupPosition: setPosition,
    // The tail, the media's fit, the meta overlay and the sender's tint belong to the messenger's bubble.
    mediaFit: () => {},
    tail: () => {},
    metaOverlay: () => {},
    senderTint: () => {},
  };
  return e;
}

/** `TypingBubble().label("Typing")`: someone is typing, three dots rising one after the other. */
export function TypingBubble(label?: Value<string | null | undefined>): BloomElement {
  const e: BloomElement = el('div', 'bl-typing');
  e.setAttribute('role', 'status');
  e.setAttribute('aria-label', 'Typing');
  for (let dot = 0; dot < 3; dot++) {
    const d = el('span', 'bl-typing-dot');
    d.style.animationDelay = `${dot * 150}ms`;
    e.appendChild(d);
  }
  bind(label as Value<string | null | undefined>, (l) => {
    if (l) e.setAttribute('aria-label', l);
  });
  return e;
}
