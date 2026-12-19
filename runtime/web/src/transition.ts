// `.transition(.reveal)` on the DOM: how an item of an id'd list (`ForEach(files) { f in Row(f).id(f.id).transition(.reveal) }`, a DataTable's rows)
// comes in and goes out, the kit's storage table's rows (`SettingsStorage`'s `AnimatedRow`):
//
//   in    the row grows from nothing to its height while its content comes down from above it (`spec.motion.reveal`, 400 ms decelerating),
//         fading in on `revealFade` (240 ms)
//   out   the reverse: it shrinks to nothing while its content goes up (`conceal`, 225 ms accelerating), fading out on `concealFade` (160 ms)
//
// The motion is CSS (`nodes.css`, `.bl-transition-reveal`): an item that comes is drawn from its `@starting-style`, height and all
// (`interpolate-size`, where the browser has it: elsewhere it fades and slides in at its height). The list (`$each`, `core.ts`) says which
// item comes and which goes, and only a change plays: the items a list first draws are drawn as they are, and so is a list none of whose
// items stayed (a page turned, another filter). An item that goes stays where it was, out of the list and inert, until its height has played
// out (or the motion's length has passed), and is then taken out. With reduced motion nothing plays and an item that goes is taken out at
// once.
import type { Presence } from './core';
import { motion } from './tokens.generated';

/** The longest of a motion's parts, in ms: how long an item that goes waits at most before it is taken out. */
const OUT_MS = Math.max(motion.conceal?.duration ?? 0, motion.concealFade?.duration ?? 0);
const IN_MS = Math.max(motion.reveal?.duration ?? 0, motion.revealFade?.duration ?? 0);

function reducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** Calls `done` once, when `node`'s own height transition ends or after `ms`, whichever is first. */
function after(node: Element, ms: number, done: () => void): void {
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    node.removeEventListener('transitionend', ended);
    clearTimeout(timer);
    done();
  };
  const ended = (event: Event) => {
    const e = event as TransitionEvent;
    if (e.target === node && e.propertyName === 'height') finish();
  };
  node.addEventListener('transitionend', ended);
  const timer = setTimeout(finish, ms);
}

/** The reveal: an item's way in and out, as `Presence` (`core.ts`) plays it on a list's change. */
export const reveal: Presence = {
  enter(node) {
    if (reducedMotion()) return;
    node.setAttribute('data-entering', '');
    // Drawn from its starting style once (a later move of the item must not play it again).
    after(node, IN_MS, () => node.removeAttribute('data-entering'));
  },
  leave(node, done) {
    if (reducedMotion()) {
      done();
      return;
    }
    node.removeAttribute('data-entering');
    node.setAttribute('data-leaving', '');
    // Gone for the reader and for the keyboard as it leaves.
    (node as HTMLElement).inert = true;
    node.setAttribute('aria-hidden', 'true');
    after(node, OUT_MS, done);
  },
};

/** The transitions by token (`spec.enums.transition`). */
export const TRANSITIONS: Readonly<Record<string, Presence>> = { reveal };
