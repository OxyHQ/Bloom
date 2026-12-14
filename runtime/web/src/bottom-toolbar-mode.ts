// The bottom toolbar's modes on the DOM (`docs/toolbar-contract.md` §10): what a screen asks of the app's one bottom toolbar, and the
// channel the toolbar reads it from. No app glue: a screen declares (`.bottomToolbar(mode)`, or its own bar with `.bottomToolbar(view)`),
// the stack publishes the declaration of the screen in front, and the toolbar (the stack's tab bar, or the `BottomBar` an app draws itself)
// follows it. A full-screen presentation (a `Gallery`, a sheet sized `.fullScreen`) hides it while it is up.
import { $env, environmentValues } from './environment';
import { element, type Node } from './core';
import type { BloomElement } from './nodes';
import { $r, $signal, $v, effect, onCleanup, untrack, type Getter, type Value } from './reactive';

/** The island's modes (the standard library's `BottomToolbarKind`). */
export type BottomToolbarKind = 'tabs' | 'hidden' | 'overlay' | 'search' | 'reply';

/** One of a reply composer's actions at rest (`BottomToolbarAction`): a Bloom icon name, its name and its press. */
export interface BottomToolbarActionValue {
  readonly icon: string;
  readonly label: string;
  readonly press: () => unknown;
}

/** A person's picture (the standard library's `DestinationAvatar`). */
export interface ToolbarAvatarValue {
  readonly url?: string | null;
  readonly name?: string | null;
  readonly loading?: boolean | null;
}

/** `BottomToolbarMode` as the compiler builds it: a plain object of the struct's fields. */
export interface BottomToolbarModeValue {
  readonly kind: BottomToolbarKind;
  readonly prompt?: string;
  readonly text?: string;
  readonly onText?: ((words: string) => unknown) | null;
  readonly picture?: ToolbarAvatarValue | null;
  readonly actions?: readonly BottomToolbarActionValue[];
  readonly submit?: ((words: string) => unknown) | null;
  readonly expand?: ((words: string) => unknown) | null;
  readonly busy?: boolean;
}

/** The modes that carry nothing but where the tabs are. */
export const TABS: BottomToolbarModeValue = Object.freeze({ kind: 'tabs' });
export const HIDDEN: BottomToolbarModeValue = Object.freeze({ kind: 'hidden' });

/**
 * Where a screen's declarations go (`.bottomToolbar(mode)`, a screen's own bar): the stack gives each screen its own, in its environment
 * (`environmentValues.bottomToolbarSlot`); outside any stack they are the app's. The last declaration still drawn is the screen's mode; a
 * view that leaves (a branch drawn again) takes its declaration with it.
 */
export interface ToolbarSlot {
  /** Adds what the view asks for (`undefined` while it asks nothing: a kept tab not shown); the returned function takes it back. */
  declare(mode: Getter<BottomToolbarModeValue | undefined>): () => void;
  /** What the screen asks for now: its last declaration that asks something, or `undefined` for none. */
  readonly current: Getter<BottomToolbarModeValue | undefined>;
  /**
   * The search's close (×): back to the mode under it. The search the screen declares steps aside until it asks for something else (the
   * screen's own state moves on), and the declaration under it, or the toolbar's default, is the mode again.
   */
  closeSearch(): void;
}

interface Declaration {
  readonly mode: Getter<BottomToolbarModeValue | undefined>;
  readonly closed: Getter<boolean>;
  readonly close: (on: boolean) => void;
}

export function toolbarSlot(): ToolbarSlot {
  const [declared, setDeclared] = $signal<readonly Declaration[]>([]);
  const asks = (one: Declaration): BottomToolbarModeValue | undefined => {
    const mode = one.mode();
    return mode && !(mode.kind === 'search' && one.closed()) ? mode : undefined;
  };
  return {
    declare(mode) {
      const [closed, close] = $signal(false);
      const one: Declaration = { mode, closed, close };
      // A closed search is open again once the declaration asks for something else.
      effect(() => {
        if (mode()?.kind !== 'search') close(false);
      });
      setDeclared([...untrack(declared), one]);
      return () => setDeclared(untrack(declared).filter((each) => each !== one));
    },
    current: $r(() => {
      const list = declared();
      for (let i = list.length - 1; i >= 0; i--) {
        const mode = asks(list[i]!);
        if (mode) return mode;
      }
      return undefined;
    }),
    closeSearch() {
      const list = untrack(declared);
      for (let i = list.length - 1; i >= 0; i--) {
        const mode = untrack(() => asks(list[i]!));
        if (!mode) continue;
        if (mode.kind === 'search') list[i]!.close(true);
        return;
      }
    },
  };
}

/** The app's own declarations: a view drawn in no stack (an app that draws its screens itself). */
const appSlot = toolbarSlot();

/** What a stack publishes: the declaration of its screen in front, and the search's close there. */
interface Published {
  readonly front: Getter<BottomToolbarModeValue | undefined>;
  readonly closeSearch: () => void;
}

/** The page's stacks; the last one published is the one in front of the app. */
const [stacks, setStacks] = $signal<readonly Published[]>([]);

/**
 * A stack publishes the declaration of its screen in front (`navigator.ts`): the channel an app's own `BottomBar` reads. The returned
 * function withdraws it (the stack is gone).
 */
export function publishStackMode(
  front: Getter<BottomToolbarModeValue | undefined>,
  closeSearch: () => void,
): () => void {
  const one: Published = { front, closeSearch };
  setStacks([...untrack(stacks), one]);
  return () => setStacks(untrack(stacks).filter((each) => each !== one));
}

/**
 * The channel: what the screen in front of the app asks of its bottom toolbar, `undefined` when it asks nothing (the toolbar's own
 * default: the tabs). A bar the app draws itself (`BottomBar`) follows it.
 */
export const frontToolbarMode: Getter<BottomToolbarModeValue | undefined> = $r(() => {
  const published = stacks();
  const stack = published[published.length - 1];
  return stack ? stack.front() : appSlot.current();
});

/** The search's close on the channel's screen in front. */
export function closeFrontSearch(): void {
  const published = untrack(stacks);
  const stack = published[published.length - 1];
  if (stack) stack.closeSearch();
  else appSlot.closeSearch();
}

/** The full-screen presentations up now (a `Gallery`, a sheet sized `.fullScreen`): while there is one, the toolbar is hidden. */
const [covers, setCovers] = $signal(0);

/** Whether a full-screen presentation is up. */
export const fullScreenPresented: Getter<boolean> = $r(() => covers() > 0);

/**
 * A full-screen presentation is up (`.fullScreenCover`'s `Gallery`, a `BottomSheet` sized `.fullScreen`): the toolbar goes through
 * `.hidden`'s motion while it is, and comes back once every one has called the returned function (once is enough; again does nothing).
 */
export function coverBottomToolbar(): () => void {
  setCovers(untrack(covers) + 1);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    setCovers(untrack(covers) - 1);
  };
}

/** The slot a view declares into: the screen's (its stack gives it), none in a sheet or a dialog (`null`), else the app's. */
function slotHere(): ToolbarSlot | null {
  const given = untrack($env(environmentValues.bottomToolbarSlot));
  return given === undefined ? appSlot : given;
}

/** Whether the view is in sight in its screen (a kept tab's page that is not shown asks nothing): the environment's `screenActive`. */
function inSight(): Getter<boolean> {
  const active = $env(environmentValues.screenActive);
  return $r(() => active() !== false);
}

/**
 * Declares `mode` for the screen the view is drawn in, for as long as the view is drawn (the computation that builds it lives).
 * `mode` reads `undefined` while the view asks nothing.
 */
export function declareToolbarMode(mode: Getter<BottomToolbarModeValue | undefined>): void {
  const slot = slotHere();
  if (!slot) return;
  const shown = inSight();
  const withdraw = slot.declare($r(() => (shown() ? mode() : undefined)));
  onCleanup(withdraw);
}

/**
 * `.bottomToolbar(mode)`: what the screen asks of the app's one bottom toolbar (`BottomToolbarMode`: `.tabs`, `.overlay`, `.hidden`,
 * `.search(…)`, `.reply(…)`). The view is drawn as it is; the toolbar of the shell morphs to the mode while the screen is in front.
 */
export function m$bottomToolbarMode(
  node: Node,
  mode: Value<BottomToolbarModeValue | null | undefined>,
): BloomElement {
  const e = element(node);
  declareToolbarMode($r(() => $v(mode) ?? undefined));
  return e;
}
