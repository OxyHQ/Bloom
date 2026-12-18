// The presentation of a related entry belongs to its stack. Keep a single mounted screen when
// the shell moves that stack, the window changes size or the detail returns from another page.
import { el } from './core';
import { DeckPart, DeckPartSeparator } from './deck';
import { ownCall } from './environment';
import { m$onLayout } from './geometry';
import { followSourceTheme } from './overlay';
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

/** Moving a live player through a detached card can pause it even after reinsertion. */
function moveInto(parent: HTMLElement, box: HTMLElement) {
  if (box.isConnected && parent.isConnected && typeof parent.moveBefore === 'function')
    parent.moveBefore(box, null);
  else parent.appendChild(box);
}

interface Entry {
  box: HTMLElement;
  key: string;
}

/** Where there is no room for the pair, a route declared `beside:` is an ordinary pushed screen, not a sheet: the navigator covers its
 * opener and uncovers it again when the pair has room (`NavigationStack(beside:)`). */
export interface PushedWhenNarrow {
  cover(): void;
  uncover(): void;
}

/** A route beside the one that opened it, or in a bottom sheet (or, for a `beside:` route, pushed over it). The navigator owns both
 * entries, their state, the address and Back. Neither presentation owns or remakes the two screens. */
export function presentRelated(
  host: HTMLElement,
  screens: HTMLElement,
  primary: Entry,
  detail: Entry,
  places: ScrollPlaces,
  dismiss: () => void,
  scope: Context | null,
  compact?: () => HTMLElement,
  beside = false,
  source?: HTMLElement,
  pushed?: PushedWhenNarrow,
): () => void {
  const query = globalThis.matchMedia?.(SPLIT);
  let split: HTMLElement | null | undefined;
  let unmount: (() => void) | undefined;
  // A wide window can hold a narrow Deck column. Observe the available
  // frame, never a child whose width depends on which presentation won.
  let observed: HTMLElement | null = null;
  let stopMeasuring: (() => void) | undefined;
  let fits: boolean | undefined;
  const layout = () => {
    // A local detail belongs to its own Deck card. A card already sharing the
    // column has no spare row and keeps the compact presentation.
    const card = compact ? host.closest<HTMLElement>('.bl-deck-part') : null;
    const frame = !query?.matches
      ? null
      : card
        ? card.parentElement?.querySelector(':scope > .bl-deck-part-separator')
          ? null
          : card
        : host.closest<HTMLElement>('[data-bl-id="app-shell-main"]');
    if (beside && frame !== observed) {
      stopMeasuring?.();
      observed = frame;
      fits = undefined;
      if (frame && typeof ResizeObserver !== 'undefined') {
        stopMeasuring = root(
          (dispose) => {
            m$onLayout(frame, ({ width }) => {
              // A deck or AppShell sets its gap in points on the enclosing frame.
              const owner = frame.closest<HTMLElement>('[style*="--bl-panel-gap:"]');
              const gap = owner?.style.getPropertyValue('--bl-panel-gap') || '12px';
              const next = width >= 480 + 320 + Number.parseFloat(gap);
              if (next === fits) return;
              fits = next;
              schedule();
            });
            return dispose;
          },
          true,
          scope,
        );
      } else fits = false;
    }
    // Wait for the first layout before opening a modal and moving focus.
    if (beside && frame && fits === undefined) return;
    const panel = beside && !fits ? null : frame;
    if (panel === split) return;
    if (unmount) {
      places.leave(primary.box, primary.key);
      places.leave(detail.box, detail.key);
      unmount();
    }
    split = panel;
    unmount = root(
      (dispose) => {
        // A `beside:` route with no room is the stack's own pushed screen: the opener is covered, as under any push.
        if (!panel && pushed) {
          pushed.cover();
          return () => {
            pushed.uncover();
            dispose();
          };
        }
        if (!panel) {
          m$sheet(
            source ?? host,
            true,
            () => {
              if (compact) return compact();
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
        // Both layouts reuse the Deck's two bounded cards. A stacked pair
        // has a draggable divider. A trailing companion has a bounded width.
        const column = el('div', 'bl-related-panels');
        const above = DeckPart();
        const below = DeckPart();
        below.dataset.transient = '';
        if (beside) {
          column.dataset.beside = '';
          column.append(above, below);
        } else {
          const handle = DeckPartSeparator();
          const title = detail.box.querySelector('[role="heading"]')?.textContent;
          if (title) handle.setAttribute('aria-label', title);
          column.append(above, handle, below);
        }
        // The outer frame stops painting while the two bounded cards own the surfaces.
        const framed = panel.classList.contains('bl-surface');
        panel.classList.remove('bl-surface');
        panel.setAttribute('data-bl-divided', '');
        screens.appendChild(column);
        moveInto(above, primary.box);
        moveInto(below, detail.box);
        const stopTheme = source && followSourceTheme(source, below);
        if (typeof below.animate === 'function' && !prefersReducedMotion()) {
          below.animate(
            beside
              ? [{ flexBasis: '0px', opacity: 0 }, { opacity: 1 }]
              : [{ flexGrow: 0, minHeight: '0px', opacity: 0 }, { opacity: 1 }],
            motion.expand,
          );
        }
        return () => {
          stopTheme?.();
          moveInto(screens, primary.box);
          moveInto(screens, detail.box);
          column.remove();
          if (framed) panel.classList.add('bl-surface');
          panel.removeAttribute('data-bl-divided');
          dispose();
        };
      },
      true,
      scope,
    );
    // A covered opener keeps its place for when the pair has room again.
    if (panel || !pushed) places.enter(primary.box, primary.key, true);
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
    stopMeasuring?.();
    query?.removeEventListener('change', schedule);
    host.removeEventListener(MOVED, schedule);
    unmount?.();
  };
}
