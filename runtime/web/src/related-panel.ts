// The presentation of a related entry belongs to its stack. Keep a single mounted screen when
// the shell moves that stack, the window changes size or the detail returns from another page.
import { el } from './core';
import { DeckPart, DeckPartSeparator } from './deck';
import { ownCall } from './environment';
import { type Context, $v, root } from './reactive';
import { MOVED, type ScrollPlaces } from './scroll-restoration';
import { BottomSheet, m$sheet } from './sheet';
import { prefersReducedMotion } from './reorder';
import { breakpoint, motion } from './tokens.generated';

// Two independently useful surfaces and the room between them. A tall phone still presents a
// sheet. Use the same width boundary at which AppShell docks its sidebar and enables Deck.
const SPLIT = `(min-width: ${breakpoint.lg}px) and (min-height: 512px)`;

/** Existing Deck columns own their transient panels, resizable divider and independent histories.
 * The leading stack can move into a Deck after it was built, so read its channel at press time. */
export function openDeckDetail(scope: Context | null, path: string): boolean {
  const env = scope?.env;
  const channel = $v(env?.get('deckChannel')) as { openSplit?: (path: string) => void } | undefined;
  const open = $v(env?.get('deckHosted')) ? $v(env?.get('deckOpenSplit')) : channel?.openSplit;
  if (typeof open !== 'function' || !globalThis.matchMedia?.(SPLIT).matches) return false;
  open(path);
  return true;
}

interface Entry {
  box: HTMLElement;
  key: string;
}

/** A route beside the one that opened it, or in a bottom sheet. The navigator owns both entries,
 * their state, the address and Back. Neither presentation owns or remakes the two screens. */
export function presentRelated(
  host: HTMLElement,
  screens: HTMLElement,
  primary: Entry,
  detail: Entry,
  places: ScrollPlaces,
  dismiss: () => void,
  scope: Context | null,
): () => void {
  const query = globalThis.matchMedia?.(SPLIT);
  let split: HTMLElement | null | undefined;
  let unmount: (() => void) | undefined;
  const layout = () => {
    const panel = query?.matches
      ? host.closest<HTMLElement>('[data-bl-id="app-shell-main"]')
      : null;
    if (panel === split) return;
    if (unmount) {
      places.leave(primary.box, primary.key);
      places.leave(detail.box, detail.key);
      unmount();
    }
    split = panel;
    unmount = root(
      (dispose) => {
        if (!panel) {
          m$sheet(
            host,
            true,
            () => {
              const sheet = BottomSheet(detail.box);
              ownCall(sheet, 'sizing', ['fill']);
              ownCall(sheet, 'presentationDetents', [
                [
                  { kind: 'medium', value: 0 },
                  { kind: 'large', value: 0 },
                ],
              ]);
              return sheet;
            },
            { onDismiss: dismiss },
          );
          return () => {
            screens.appendChild(detail.box);
            dispose();
          };
        }
        // The main card becomes the column. Reuse the two bounded cards, minimum sizes, gap
        // and pointer and keyboard separator used in a Deck. No extra horizontal column.
        const column = el('div', 'bl-related-panels');
        const above = DeckPart(primary.box);
        const below = DeckPart(detail.box);
        const handle = DeckPartSeparator();
        below.dataset.transient = '';
        const title = detail.box.querySelector('[role="heading"]')?.textContent;
        if (title) handle.setAttribute('aria-label', title);
        column.append(above, handle, below);
        // The outer frame stops painting while the two bounded cards own the surfaces.
        const framed = panel.classList.contains('bl-surface');
        panel.classList.remove('bl-surface');
        panel.setAttribute('data-bl-divided', '');
        screens.appendChild(column);
        if (typeof below.animate === 'function' && !prefersReducedMotion()) {
          below.animate(
            [{ flexGrow: 0, minHeight: '0px', opacity: 0 }, { opacity: 1 }],
            motion.expand,
          );
        }
        return () => {
          screens.append(primary.box, detail.box);
          column.remove();
          if (framed) panel.classList.add('bl-surface');
          panel.removeAttribute('data-bl-divided');
          dispose();
        };
      },
      true,
      scope,
    );
    places.enter(primary.box, primary.key, true);
    places.enter(detail.box, detail.key);
  };
  // A responsive switch can detach the stack, put it in a placeholder, then put it
  // in the new shell. The move event runs inside that shell's render. Wait until the
  // branch has settled so a transient host never owns the screens or their cleanup.
  let released = false;
  let pending = false;
  const schedule = () => {
    if (pending || released) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      if (!released && host.isConnected) layout();
    });
  };
  if (host.isConnected) layout();
  else schedule();
  query?.addEventListener('change', schedule);
  host.addEventListener(MOVED, schedule);
  return () => {
    released = true;
    query?.removeEventListener('change', schedule);
    host.removeEventListener(MOVED, schedule);
    unmount?.();
  };
}
