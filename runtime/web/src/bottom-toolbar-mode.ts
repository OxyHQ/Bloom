// The bottom toolbar's modes on the DOM (`docs/toolbar-contract.md` §10): what a screen asks of the app's one bottom toolbar, and the
// channel the toolbar reads it from. No app glue: a screen declares (`.bottomToolbar(mode)`, or its own bar with `.bottomToolbar(view)`),
// the stack publishes the declaration of the screen in front, and the toolbar (the stack's tab bar, or the `BottomBar` an app draws itself)
// follows it. A full-screen presentation (a `Gallery`, a sheet sized `.fullScreen`) hides it while it is up.
import { $env, environmentValues } from './environment';
import { element, type Node } from './core';
import type { BloomElement } from './nodes';
import {
  $r,
  $signal,
  $v,
  currentOwner,
  effect,
  onCleanup,
  untrack,
  type Getter,
  type Value,
} from './reactive';

/** The island's modes (the standard library's `BottomToolbarKind`). */
export type BottomToolbarKind = 'tabs' | 'hidden' | 'docked' | 'search' | 'reply';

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
  /** `.onClose { }`: what search's close (×) does in place of Bloom's (the screen decides what comes next). */
  readonly close?: (() => unknown) | null;
  /** `.tabsWithAccessory` keeps the bar's own accessory when scrolling the tabs away. */
  readonly collapseToAccessory?: boolean;
  /** The runtime's own: what a screen's own bar asks (`.bottomToolbar(view)`), which a mode the screen declares overrides. */
  readonly ownBar?: boolean;
}

/** The modes that carry nothing but where the tabs are. */
export const TABS: BottomToolbarModeValue = Object.freeze({ kind: 'tabs' });
export const HIDDEN: BottomToolbarModeValue = Object.freeze({ kind: 'hidden' });
/** What a screen's own bar asks: the tabs' place (`.bottomToolbar(view)`), or the tabs kept under it (`{ tabs: true }`). */
export const OWN_BAR: BottomToolbarModeValue = Object.freeze({ kind: 'hidden', ownBar: true });
export const OWN_BAR_OVER_TABS: BottomToolbarModeValue = Object.freeze({
  kind: 'tabs',
  ownBar: true,
});

/** Whether `mode` is a screen's own `.hidden` (a full-screen route), not the room its own bar takes. */
export function declaresHidden(mode: BottomToolbarModeValue | undefined): boolean {
  return mode?.kind === 'hidden' && !mode.ownBar;
}

/**
 * Where a screen's declarations go (`.bottomToolbar(mode)`, a screen's own bar): the stack gives each screen its own, in its environment
 * (`environmentValues.bottomToolbarSlot`); outside any stack they are the app's. They merge, as SwiftUI's preference and Android's claims
 * do: the mode is the last declaration still drawn that declares one, whatever bars of its own the screen's views draw around it (an app's
 * foot bar around every screen, Mention's), and a bar of its own takes the tabs' place under it (`.tabs`, `.docked`) unless every such bar
 * keeps them; with no mode declared, the bars alone say it. A view that leaves (a branch drawn again) takes its declaration with it.
 */
export interface ToolbarSlot {
  /**
   * Adds what the view asks for (`undefined` while it asks nothing: a kept tab not shown), declared on the element `at` (the view's chain);
   * the returned function takes it back.
   */
  declare(mode: Getter<BottomToolbarModeValue | undefined>, at?: Element): () => void;
  /** What the screen asks for now: its last declaration that asks something, or `undefined` for none. */
  readonly current: Getter<BottomToolbarModeValue | undefined>;
  /** The active screen's content lends its theme to a bar drawn outside the screen, even in default tabs mode. */
  readonly themeSource: Getter<HTMLElement | undefined>;
  addSource(source: Getter<HTMLElement | undefined>): () => void;
  /**
   * The search's close (×) where the screen says nothing of it (no `.onClose`): back to the mode under it. The search the screen declares
   * steps aside until it asks for something else (the screen's own state moves on), and the declaration under it, or the toolbar's default,
   * is the mode again.
   */
  closeSearch(): void;
  /** Whether a view inside `container` declares `.hidden` now (a full-screen route inside an app's foot bar). */
  hiddenWithin(container: Element): boolean;
}

interface Declaration {
  readonly mode: Getter<BottomToolbarModeValue | undefined>;
  readonly at: Element | undefined;
  readonly closed: Getter<boolean>;
  readonly close: (on: boolean) => void;
}

export function toolbarSlot(): ToolbarSlot {
  const [declared, setDeclared] = $signal<readonly Declaration[]>([]);
  const [sources, setSources] = $signal<readonly Getter<HTMLElement | undefined>[]>([]);
  const asks = (one: Declaration): BottomToolbarModeValue | undefined => {
    const mode = one.mode();
    return mode && !(mode.kind === 'search' && one.closed()) ? mode : undefined;
  };
  return {
    addSource(source) {
      setSources([...untrack(sources), source]);
      return () => setSources(untrack(sources).filter((each) => each !== source));
    },
    themeSource: $r(() => {
      const screens = sources();
      for (let i = screens.length - 1; i >= 0; i--) {
        const source = screens[i]?.();
        if (source) return source;
      }
      // A screen with no top toolbar can still declare its bottom mode on its own content.
      const list = declared();
      for (let i = list.length - 1; i >= 0; i--) {
        const one = list[i];
        if (one?.at instanceof HTMLElement && asks(one)) return one.at;
      }
      return undefined;
    }),
    declare(mode, at) {
      const [closed, close] = $signal(false);
      const one: Declaration = { mode, at, closed, close };
      // A closed search is open again once the declaration asks for something else.
      effect(() => {
        if (mode()?.kind !== 'search') close(false);
      });
      setDeclared([...untrack(declared), one]);
      return () => setDeclared(untrack(declared).filter((each) => each !== one));
    },
    current: $r(() => {
      let mode: BottomToolbarModeValue | undefined;
      let bars = 0;
      let takesTabs = false;
      for (const one of declared()) {
        const asked = asks(one);
        if (!asked) continue;
        if (asked.ownBar) {
          bars += 1;
          if (asked.kind === 'hidden') takesTabs = true;
        } else mode = asked;
      }
      if (mode && !(takesTabs && (mode.kind === 'tabs' || mode.kind === 'docked'))) return mode;
      if (bars === 0) return undefined;
      return takesTabs ? OWN_BAR : OWN_BAR_OVER_TABS;
    }),
    closeSearch() {
      const list = untrack(declared);
      for (let i = list.length - 1; i >= 0; i--) {
        const mode = untrack(() => asks(list[i]!));
        if (!mode || mode.ownBar) continue;
        if (mode.kind === 'search') list[i]!.close(true);
        return;
      }
    },
    hiddenWithin(container) {
      return declared().some(
        (one) => one.at !== undefined && container.contains(one.at) && declaresHidden(asks(one)),
      );
    },
  };
}

/** The app's own declarations: a view drawn in no stack (an app that draws its screens itself). */
const appSlot = toolbarSlot();

/** What a stack publishes: the declaration of its screen in front, and the search's close there. */
interface Published {
  readonly front: Getter<BottomToolbarModeValue | undefined>;
  readonly closeSearch: () => void;
  readonly themeSource: Getter<HTMLElement | undefined>;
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
  themeSource: Getter<HTMLElement | undefined>,
): () => void {
  const one: Published = { front, closeSearch, themeSource };
  setStacks([...untrack(stacks), one]);
  return () => setStacks(untrack(stacks).filter((each) => each !== one));
}

/**
 * A shell can declare a mode around a stack (PanelTabs). The front screen
 * gets first choice, then its shell, then the bar's own default. Publishing
 * a stack with no request of its own must not discard a live shell search.
 */
export const frontToolbarMode: Getter<BottomToolbarModeValue | undefined> = $r(() => {
  const published = stacks();
  const stack = published[published.length - 1];
  return stack?.front() ?? appSlot.current();
});

export const frontToolbarSource = $r(() => {
  const published = stacks();
  const stack = published[published.length - 1];
  return stack?.themeSource() ?? appSlot.themeSource();
});

/** The search's close on the channel's screen in front. */
export function closeFrontSearch(): void {
  const published = untrack(stacks);
  const stack = published[published.length - 1];
  if (stack && untrack(stack.front)) stack.closeSearch();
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

/**
 * Whether a view inside `container` declares `.hidden` in the screen the caller is drawn in: a screen's own bar steps aside for a
 * full-screen route inside it (`m$bottomToolbar`). Its own chain's `.hidden` is not inside it: the compiler applies a chain's modes outside
 * its own bar, whatever the order they are written in. None in a sheet or a dialog.
 */
export function hiddenWithin(container: Element): Getter<boolean> {
  const slot = slotHere();
  return $r(() => slot?.hiddenWithin(container) ?? false);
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

/** A kept tab contributes its theme only while visible. Dialogs and sheets have no slot. */
export function declareToolbarSource(content: HTMLElement): void {
  if (!currentOwner()) return;
  const slot = slotHere();
  if (!slot) return;
  const shown = inSight();
  onCleanup(slot.addSource($r(() => (shown() ? content : undefined))));
}

/**
 * Declares `mode` for the screen the view is drawn in, for as long as the view is drawn (the computation that builds it lives).
 * `mode` reads `undefined` while the view asks nothing.
 */
export function declareToolbarMode(
  mode: Getter<BottomToolbarModeValue | undefined>,
  at?: Element,
): void {
  const slot = slotHere();
  if (!slot) return;
  const shown = inSight();
  const withdraw = slot.declare(
    $r(() => (shown() ? mode() : undefined)),
    at,
  );
  onCleanup(withdraw);
}

/**
 * `.bottomToolbar(mode)`: what the screen asks of the app's one bottom toolbar (`BottomToolbarMode`: `.tabs`, `.docked`, `.hidden`,
 * `.search(…)`, `.reply(…)`). The view is drawn as it is; the toolbar of the shell morphs to the mode while the screen is in front.
 */
export function m$bottomToolbarMode(
  node: Node,
  mode: Value<BottomToolbarModeValue | null | undefined>,
): BloomElement {
  const e = element(node);
  declareToolbarMode(
    $r(() => $v(mode) ?? undefined),
    e,
  );
  return e;
}

/**
 * `.stepsAsideForFullScreen()`: a shell's own layer over the page (BloomUI's `AppShell` corner) steps aside with the app's bottom toolbar
 * while the screen in front of the app declares `.hidden` (a full-screen route) or a full-screen presentation is up, as a shell's footer
 * (`scope: "panel"`) does (`data-full-screen-aside`, `nodes.css`: out of sight, of reach and of the layout). No app keeps a list of
 * full-screen routes for it.
 */
export function m$stepsAsideForFullScreen(node: Node): BloomElement {
  const e = element(node);
  effect(() => {
    e.toggleAttribute(
      'data-full-screen-aside',
      fullScreenPresented() || declaresHidden(frontToolbarMode()),
    );
  });
  return e;
}
