/**
 * The lens base: the upstream app's glass trigger (`Menu` around `Menu.Trigger`), the one glass of
 * Bloom's controls. A button, a group of buttons, a bar: each is one base, and a menu opened from
 * anything inside it grows out of that whole base and goes back into it, as the upstream app's
 * toolbar pill does. A press anywhere on the base springs it.
 *
 * The base is the upstream app's glass trigger with its trigger config (`absorb` over 0.48 s: the
 * menu goes back into it as into the upstream app's toolbar pill); a caller's config adds to it.
 *
 * Menus inside a base give it their rows (`useLensBaseMenu`). The base holds the first menu's rows,
 * so opening that menu is one call to the engine; another menu of the same base swaps its rows in
 * and the view opens itself with them (`openWithItems`), as does a menu whose rows are built only
 * by the press that opens it.
 *
 * A base can be a group of glasses (SwiftUI's `GlassEffectContainer`): given `members`, it draws
 * each member's glass where that member's views are (the views whose `nativeID` is the member's
 * key, several of them one shape around them all), not its own rect, and they blend within
 * `blend` points. A member that arrives grows out of the nearest glass and one that leaves goes
 * back into it; a key that moves to another view takes its glass there with it.
 *
 * A base on a covered screen (`LensCover`: a stack scene under the one on top, the app under a modal
 * overlay) draws its lens in its place, against the screen's fill, as a base in a scroll does. The
 * window overlay draws a resting lens above everything, so a covered screen's controls were drawn
 * over the screen in front of them (Mention: Home's header over the settings modal opened by a deep
 * link). In its place the lens is under whatever covers it, as the rest of its screen is.
 */
import { excludeFromPortalBridge } from '../portal/context-bridge';
import { useScreenChromeBackdrop, useScreenChromeUnderlay } from '../blur/blur-target';
import { useSiblingLensTargetId } from '../surface/use-sibling-lens-target';
import { LensMaterialProvider } from '../floating/lens/lens-material';
import { InsideMenuTrigger, LensOriginContext } from '../floating/lens/trigger-context';
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

import { Menu } from './menu';
import type { IMenuHandle, TMenuConfig, TMenuRect, TMenuTriggerConfig } from './menu';
import { lensRows, type LensRow } from './rows';

/** A menu as a base opens it. */
export interface LensMenu {
  anchorClearance?: { above: number; below: number };
  rows: readonly LensRow[];
  /** The panel's material and the rows' ink. */
  config?: TMenuConfig;
  fontFamily?: string;
  /** The menu opened or started closing. */
  onOpenChange?: (open: boolean) => void;
  /** The menu has finished closing. */
  onClosed?: () => void;
}

/** A glass of a group on one base. */
export interface LensGroupMember {
  /** The `nativeID` of the member's views; several views with one key are one shape (a union). */
  key: string;
  /** The corner radius in points; unset is a capsule. */
  cornerRadius?: number;
  /** How it arrives and leaves: out of and into the nearest glass (default), or where it is. */
  transition?: 'matchedGeometry' | 'materialize';
}

/** What a menu inside a base calls. */
export interface LensMenuHandle {
  /** Opens the menu from the base, out of `from` (a press point's box) when given. */
  open: (from?: TMenuRect) => void;
  close: () => void;
}

interface Held {
  key: object;
  menu: LensMenu;
}

interface BaseHandle {
  hold: (key: object, menu: LensMenu) => void;
  release: (key: object) => void;
  open: (key: object, menu: LensMenu, from?: TMenuRect) => void;
  close: () => void;
}

export const LensBaseContext = excludeFromPortalBridge(createContext<BaseHandle | null>(null));
LensBaseContext.displayName = 'BloomLensBase';

/** The local fill for resting glass in a moving presentation or a covered screen. */
const RestBackdropContext = excludeFromPortalBridge(createContext<string | null>(null));
RestBackdropContext.displayName = 'BloomLensRestBackdrop';

/** A presentation owns its anchors. Its resting glass moves and clips with its native view. */
export function LensPresentationSurface({
  fill,
  children,
}: {
  fill: string;
  children?: ReactNode;
}) {
  return (
    <LensBaseContext.Provider value={null}>
      <RestBackdropContext.Provider value={fill}>
        <LensMaterialProvider value="surface">
          <InsideMenuTrigger.Provider value={false}>
            <LensOriginContext.Provider value={null}>{children}</LensOriginContext.Provider>
          </InsideMenuTrigger.Provider>
        </LensMaterialProvider>
      </RestBackdropContext.Provider>
    </LensBaseContext.Provider>
  );
}

export interface LensCoverProps {
  /** Something is in front of this screen: a stack scene over it, a modal overlay over the app. */
  covered: boolean;
  /** The colour the screen paints: a covered base draws its lens against it, in its place. */
  fill: string;
  children?: ReactNode;
}

/**
 * Marks a screen covered while something is in front of it. Inside a covered screen a screen is
 * covered too, whatever it says (the scene on top of a stack in the app under a modal).
 */
export function LensCover({ covered, fill, children }: LensCoverProps) {
  const outer = useContext(RestBackdropContext);
  const value = outer ?? (covered ? fill : null);
  return <RestBackdropContext.Provider value={value}>{children}</RestBackdropContext.Provider>;
}

export interface LensBaseProps {
  /** Draw the base's lens; without it, a menu still grows out of the base's shape. */
  lens?: boolean;
  colorScheme?: 'light' | 'dark';
  /** The corner radius in points; `undefined` is a capsule. */
  cornerRadius?: number;
  config?: TMenuTriggerConfig;
  /** The colour the base sits on: its lens is drawn in its place in the page (a base in a scroll). */
  restBackdrop?: string;
  /**
   * The base is one menu's trigger: a tap opens the menu it holds natively, on the UI thread, with no
   * round trip to JS. Not for a group, whose items open their own menus or do their own thing.
   */
  openOnTap?: boolean;
  /** The base is a group of glasses: each member's glass, not the base's rect. */
  members?: readonly LensGroupMember[];
  /** The distance in points within which a group's glasses blend into one another. */
  blend?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

export function LensBase({
  lens = true,
  colorScheme,
  cornerRadius,
  config,
  restBackdrop,
  openOnTap,
  members,
  blend,
  style,
  children,
}: LensBaseProps) {
  // On a covered screen the lens is drawn in its place (see the top of this file).
  const localBackdrop = useContext(RestBackdropContext);
  const backdrop = restBackdrop ?? localBackdrop ?? undefined;
  const chrome = useScreenChromeBackdrop();
  const underlay = useScreenChromeUnderlay();
  const underlayId = useSiblingLensTargetId(backdrop && !localBackdrop ? underlay : undefined);
  const targetId = useSiblingLensTargetId(backdrop && !localBackdrop ? chrome : undefined);
  const native = useRef<IMenuHandle | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const [pending, setPending] = useState(false);
  const current = useRef(held);
  current.current = held;
  const handle = useMemo<BaseHandle>(
    () => ({
      hold: (key, menu) =>
        setHeld((last) =>
          last === null || last.key === key ? (last?.menu === menu ? last : { key, menu }) : last,
        ),
      release: (key) => setHeld((last) => (last?.key === key ? null : last)),
      open: (key, menu, from) => {
        const last = current.current;
        if (last?.key === key && last.menu === menu) {
          native.current?.open(from);
          return;
        }
        setHeld({ key, menu });
        setPending(true);
      },
      close: () => native.current?.close(),
    }),
    [],
  );
  const menu = held?.menu;
  const trigger = useMemo(() => ({ ...UPSTREAM_TRIGGER, ...config }), [config]);
  return (
    <Menu
      ref={native}
      colorScheme={colorScheme}
      onOpenChange={(open) => {
        if (open) setPending(false);
        current.current?.menu.onOpenChange?.(open);
      }}
    >
      <Menu.Trigger
        lens={lens}
        cornerRadius={cornerRadius}
        config={trigger}
        restBackdrop={backdrop}
        backdropTargetId={targetId}
        backdropUnderlayId={underlayId}
        openOnTap={openOnTap}
        members={members}
        blend={blend}
        openOnPress={false}
        openWithItems={pending}
        onMenuClosed={() => current.current?.menu.onClosed?.()}
        style={style}
      >
        <LensBaseContext.Provider value={handle}>{children}</LensBaseContext.Provider>
      </Menu.Trigger>
      <Menu.Content
        fontFamily={menu?.fontFamily}
        config={menu?.config}
        anchorClearance={menu?.anchorClearance}
      >
        {menu ? lensRows(menu.rows) : null}
      </Menu.Content>
    </Menu>
  );
}

/** The upstream app's glass trigger config: its toolbar pill takes the menu back over 0.48 s. */
const UPSTREAM_TRIGGER: TMenuTriggerConfig = { absorb: { duration: 0.48 } };

/** Whether a view is inside a base (it then draws no lens of its own). */
export function useInLensBase(): boolean {
  return useContext(LensBaseContext) !== null;
}

/**
 * A menu inside the nearest base: the base holds its rows (`null` while it has none, as a menu
 * whose rows are built by its press) and opens it. `null` outside a base.
 */
export function useLensBaseMenu(menu: LensMenu | null): LensMenuHandle | null {
  const base = useContext(LensBaseContext);
  const key = useRef({}).current;
  const latest = useRef(menu);
  latest.current = menu;
  // A menu with no rows (one built only while open, now closed) lets the base go: no row work.
  useLayoutEffect(() => {
    if (!base) return;
    if (menu) base.hold(key, menu);
    else base.release(key);
  }, [base, key, menu]);
  useLayoutEffect(() => () => base?.release(key), [base, key]);
  return useMemo(
    () =>
      base
        ? {
            open: (from) => {
              if (latest.current) base.open(key, latest.current, from);
            },
            close: base.close,
          }
        : null,
    [base, key],
  );
}
