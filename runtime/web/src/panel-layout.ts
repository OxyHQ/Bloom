// A screen can ask its panel for more room. The address has no part in choosing the panel:
// a Deck may have two stacks at the same address, and its leading one moves in and out of the row.
import { $env, environmentValues } from './environment';
import { isCovered, onCoveredChange } from './marks';
import { $v, effect, onCleanup, type Value } from './reactive';
import { prefersReducedMotion } from './reorder';
import { MOVED } from './scroll-restoration';
import { motion } from './tokens.generated';

interface Claim {
  view: HTMLElement;
  panel?: string | undefined;
}

const live = new Set<Claim>();
let owners = new Map<HTMLElement, string>();
let pending = false;

/** A row settles in its initial state, even when the page opens on a wide screen. */
const ready = new WeakSet<HTMLElement>();
export function panelRow(row: HTMLElement): void {
  requestAnimationFrame(() => ready.add(row));
}

interface Fold {
  animations: Animation[];
  from: string | undefined;
  to: string | undefined;
}
const folds = new WeakMap<HTMLElement, Fold>();
// Navigation lets the real row resize in place rather than painting a snapshot over it.
export let panelMotion = 0;

const context = 'app-shell-context-column';
const main = 'app-shell-main';
const collection = 'app-shell-collection';
const detail = 'app-shell-detail';
const resize = 'app-shell-resize';

function pane(row: HTMLElement, id: string): HTMLElement | null {
  return row.querySelector<HTMLElement>(`:scope > [data-bl-id="${id}"]`);
}

/** The winning pane takes the space the other gives up on each frame. The row's
 * own width changes with it, which also moves a centred sidebar. The CSS keeps
 * the closing column in flow and clips it until the last frame. */
function fold(row: HTMLElement, from: string | undefined, to: string | undefined): void {
  const split = row.dataset.blId === 'app-shell-split';
  const role = to ?? from;
  const sibling =
    role === 'main' ? context : role === 'context' ? main : role === 'detail' ? collection : detail;
  const peer = pane(row, sibling);
  const playing = folds.get(row);
  const active =
    ready.has(row) &&
    row.isConnected &&
    typeof row.animate === 'function' &&
    !prefersReducedMotion() &&
    globalThis.matchMedia?.('(min-width: 1024px)').matches !== false;
  if (playing) {
    if (active && playing.from === to && playing.to === from) {
      for (const animation of playing.animations) animation.reverse();
      playing.from = from;
      playing.to = to;
      panelMotion++;
      return;
    }
    for (const animation of playing.animations) animation.cancel();
    folds.delete(row);
    row.removeAttribute('data-bl-folding');
  }
  if (!active || !role || (from && to)) return;
  const animations: Animation[] = [];
  const play = (element: HTMLElement, normal: Keyframe, expanded: Keyframe) => {
    const frames = to ? [normal, expanded] : [expanded, normal];
    animations.push(element.animate(frames, { ...motion.expand, fill: 'both' }));
  };
  // AppShell supplies maxWidth on a centred row. A docked row is already the
  // full width of its parent. No viewport measurements are needed.
  const limit = row.style.maxWidth;
  if (!split && limit) play(row, { width: `min(100%, ${limit})` }, { width: '100%' });
  if (peer) {
    const basis = peer.style.width || '100%';
    play(peer, { flexBasis: basis }, { flexBasis: '0px' });
    if (split) {
      const grip = pane(row, resize);
      if (grip) play(grip, { flexBasis: 'var(--bl-panel-gap)' }, { flexBasis: '0px' });
    }
  }
  const clock = animations[0];
  if (!clock) return;
  row.dataset.blFolding = role;
  const current = { animations, from, to };
  folds.set(row, current);
  panelMotion++;
  const finish = () => {
    if (folds.get(row) !== current) return;
    folds.delete(row);
    row.removeAttribute('data-bl-folding');
    for (const animation of animations) animation.cancel();
  };
  clock.onfinish = clock.oncancel = finish;
}

function expand(owner: HTMLElement, panel: string | undefined): void {
  const previous = owners.get(owner);
  if (previous === panel) return;
  if (owner.dataset.blId === 'app-shell-row' || owner.dataset.blId === 'app-shell-split')
    fold(owner, previous, panel);
  if (panel) owner.dataset.blExpanded = panel;
  else owner.removeAttribute('data-bl-expanded');
  // Restored columns must not fight over the page scroll on the way in.
  if (owner.matches('.bl-deck-row[data-deck-ready] > .bl-deck-panel')) {
    panelMotion++;
    if (panel) revealDeckPanel(owner, () => owner.hasAttribute('data-bl-expanded'));
  }
}

// A resize may take several frames. Only the latest request in a row owns its scroll,
// and an explicit reorder takes that ownership back before a pending resize finishes.
const reveals = new WeakMap<HTMLElement, () => boolean>();
export function cancelDeckReveal(row: HTMLElement): void {
  reveals.delete(row);
}

/** Bring a new or wider panel into sight when it has reached its full width. */
export function revealDeckPanel(column: HTMLElement, requested: () => boolean): void {
  const row = column.parentElement;
  if (!row || !column.isConnected || !requested() || row.hasAttribute('data-reordering')) return;
  reveals.set(row, requested);
  const resizing = column.getAnimations?.().map((motion) => motion.finished.catch(() => undefined));
  void Promise.all(resizing ?? []).then(() => {
    if (reveals.get(row) !== requested) return;
    reveals.delete(row);
    if (!column.isConnected || column.parentElement !== row || !requested()) return;
    column.scrollIntoView?.({
      inline: 'nearest',
      block: 'nearest',
      behavior: prefersReducedMotion() ? 'instant' : 'smooth',
    });
  });
}

function reconcile(): void {
  pending = false;
  const next = new Map<HTMLElement, string>();
  for (const { view, panel } of live) {
    if (!panel || !view.isConnected || isCovered(view)) continue;
    if (panel === 'collection' || panel === 'detail') {
      const split = view.closest<HTMLElement>('[data-bl-id="app-shell-split"]');
      if (split) next.set(split, panel);
      continue;
    }
    if (panel !== 'main' && panel !== 'context') continue;
    const row = view.closest<HTMLElement>('[data-bl-id="app-shell-row"], .bl-deck-panel');
    if (!row) continue;
    if (row.classList.contains('bl-deck-panel')) {
      if (panel === 'main') next.set(row, panel);
      continue;
    }
    if (
      panel === 'context' &&
      !row.querySelector(':scope > [data-bl-id="app-shell-context-column"]')
    )
      continue;
    next.set(row, panel);
    const layer = row.closest<HTMLElement>('[data-bl-id="app-shell-layer"]');
    if (layer) next.set(layer, panel);
  }
  for (const owner of owners.keys()) if (!next.has(owner)) expand(owner, undefined);
  for (const [owner, panel] of next) expand(owner, panel);
  owners = next;
}

function schedule(): void {
  if (pending) return;
  pending = true;
  queueMicrotask(reconcile);
}

/** A tab which is kept but out of sight, a screen under a pushed one and a view which
 * has left its branch all withdraw their claims. Reconcile after the whole branch is in
 * the DOM, before the browser draws it or takes its picture for a navigation. */
export function requestPanel(view: HTMLElement, panel: Value<string>): void {
  const active = $env(environmentValues.screenActive);
  const claim: Claim = { view };
  if (!live.size) document.addEventListener(MOVED, schedule, true);
  live.add(claim);
  effect(() => {
    claim.panel = active() === false ? undefined : $v(panel);
    schedule();
  });
  onCleanup(() => {
    live.delete(claim);
    if (!live.size) document.removeEventListener(MOVED, schedule, true);
    schedule();
  });
}

onCoveredChange(() => {
  if (live.size) schedule();
});
