import type { ToolbarAction } from '../top-toolbar/types';
import type { TypeScaleVariant } from '../typography/scale';
import type { TypographyMode } from '../typography/TypographyScope';
import type { AppColorName } from '../theme/color-presets';
import type { BackdropAppearance } from '../overlay/types';
import type { SurfaceTransition } from '../motion/types';
import type { ReactNode } from 'react';
import type { GestureResponderEvent, StyleProp, ViewStyle } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import type { ResponsiveDialogPlacement } from './placement';

export type { DialogPlacement, ResponsiveDialogPlacement } from './placement';

/**
 * Config for the Dialog's OWN navigation top toolbar — a DISTINCT surface mode from
 * the declarative `title`/`description`/`actions` centered-heading path. When
 * present it turns the Dialog into a scrolling page with a sticky, gradient top
 * bar (left + right slots) and a large collapsing title that lives in the
 * Dialog's own scroll content; as the large title scrolls under the bar a small
 * title cross-fades into the bar center. Screens render NO header of their own.
 *
 * A surface seeds this from its registry config; a mounted screen may override
 * or augment any field at runtime via `useDialogHeader` (a dynamic title, a Save
 * action on the right, etc.).
 */
export interface DialogHeaderConfig {
  /** Collapsing title — rendered large in-content and small in the nav bar. */
  title?: string;
  /**
   * A branded node rendered centered in the nav bar INSTEAD of the collapsing
   * text title — e.g. a product wordmark. Always visible (it never collapses),
   * and it suppresses the large in-content title/subtitle entirely, so the
   * surface starts flush under the bar. `title`/`subtitle` are ignored while
   * this is set. Must be referentially stable (memoize it) so the header does
   * not thrash.
   */
  titleContent?: ReactNode;
  /** Supporting copy under the large title (and, optionally, in the bar). */
  subtitle?: string;
  /**
   * Whether to render the large collapsing title in the scroll content.
   * Defaults to `true`. When `false`, only the small nav-bar title shows (always
   * visible, no collapse) and the content starts flush under the bar.
   */
  largeTitle?: boolean;
  /** Alignment of the in-content heading; the collapsed navigation title stays centered. */
  largeTitleAlign?: 'left' | 'center';
  /** Optional type-scale token for a quieter in-content heading; default large-title styling is unchanged. */
  largeTitleVariant?: TypeScaleVariant;
  /** Hero content owns its heading/media beneath the nav; nav title reveals on scroll. */
  titleLayout?: 'large' | 'bar' | 'hero';
  /** With a large title, reveal the bar title only after its measured bottom leaves the viewport. */
  titleReveal?: 'collapse' | 'afterTitle';
  /** Custom left slot node. Overrides the default back button. */
  left?: ReactNode;
  /** Custom right slot node. Overrides the default close button. */
  right?: ReactNode;
  /**
   * When set, the default left slot renders a back button that calls this. A
   * custom `left` node still wins. Set by the surface host when the surface can
   * navigate back.
   */
  onBack?: () => void;
  /**
   * Whether the default right slot renders a close button (dismiss). Defaults to
   * `true`. A custom `right` node still wins. `false` suppresses the close
   * affordance entirely (e.g. a blocking surface).
   */
  showClose?: boolean;

  // -------------------------------------------------------------------------
  //  Rich navigation-header fields (all OPTIONAL + backward-compatible).
  //
  //  Modeled on iOS `UINavigationBar` / SwiftUI `.toolbar` + Material 3
  //  `TopAppBar`. Nav-row trailing = [actions…] + [primaryAction]; the
  //  collapsing large-title zone stacks title → search → segments → progress.
  //  A screen that sets none of these renders byte-for-byte as before. Object
  //  fields are compared by identity — memoize them so the header does not
  //  thrash (same contract as `left`/`right`).
  // -------------------------------------------------------------------------

  /**
   * The ONE trailing call-to-action (Upload / Use photo / Save / Done) — a
   * proper Bloom `Button` rendered alongside the trailing actions/close group. Standardizes what screens used to cram into `right`; supports
   * `disabled` and a `loading` spinner (async submit). The close affordance remains in the trailing icon group unless
   * `showClose` is false or a custom `right` owns the controls.
   */
  primaryAction?: {
    label: string;
    onPress: () => void;
    disabled?: boolean;
    loading?: boolean;
  };

  /**
   * Trailing icon buttons (share / more / sort), rendered as frosted circles
   * New commands use ToolbarAction IDs/labels and adapt to the measured top toolbar.
   * Essential actions and the primary/close controls never enter overflow.
   * Legacy accessibilityLabel entries remain supported for static lists; migrate
   * reordered or translated commands to stable IDs and label.
   */
  actions?: Array<
    | ToolbarAction
    | (Omit<ToolbarAction, 'id' | 'label'> & {
        /** Existing static lists may omit ID; new actions should supply ToolbarAction. */
        id?: string;
        accessibilityLabel: string;
      })
  >;

  /**
   * A search field in the collapsing large-title zone (iOS `.searchable` style:
   * sits under the title and scrolls away with it). Requires a scrolling surface
   * (`scrollable !== false`) — it lives in the same in-content block as the large
   * title. Built on Bloom's `Search`.
   */
  search?: {
    value: string;
    onValueChange: (text: string) => void;
    placeholder?: string;
    onSubmit?: () => void;
  };

  /**
   * A segmented control row UNDER the title (Material secondary row) for view
   * switching. Requires a scrolling surface (lives in the large-title zone).
   * Built on Bloom's `SegmentedControl` (`type="tabs"`).
   */
  segments?: {
    items: Array<{ key: string; label: string }>;
    value: string;
    onChange: (key: string) => void;
  };

  /**
   * Over a banner / dark media canvas, `'onImage'` strengthens the gradient
   * scrim and forces light-content title + default icon buttons so the chrome
   * stays legible over the media. `'default'` (the default) is unchanged.
   */
  tone?: 'default' | 'onImage';

  /**
   * A thin step/progress indicator for wizards, rendered in the large-title zone
   * below any title/search/segments. `step` is 1-based; the bar fills
   * `step / total`.
   */
  progress?: {
    step: number;
    total: number;
  };
}

/**
 * Side-sheet inset (px) from the root overlay's edges. Lets a host place a
 * `left`/`right` placement "inside its own shell" — e.g. offset from the top
 * by a header, or from the anchored edge by a nav rail.
 */
export type DialogInset = {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
};

/**
 * Imperative open/close handle returned by `useDialogControl`.
 *
 * Consumers receive an instance of `DialogControlProps`, which is a stable
 * object whose `open`/`close` methods proxy to whichever `Dialog` instance
 * has currently registered itself via the internal ref. Re-rendering the
 * dialog under the same control does not break the handle.
 */
export type DialogControlRefProps = {
  open: () => void;
  close: (callback?: () => void) => void;
};

export type DialogControlProps = DialogControlRefProps & {
  id: string;
  ref: React.RefObject<DialogControlRefProps | null>;
};

export type DialogContextProps = {
  close: DialogControlProps['close'];
  isWithinDialog: boolean;
  /** Remains true until the imperative exit completes. */
  isClosing?: boolean;
};

/**
 * Color of a declarative `DialogAction`. Maps to bloom's theme palette:
 *
 * - `'default'`  -> theme primary (filled CTA)
 * - `'cancel'`   -> theme secondary
 * - `'destructive'` -> theme negative
 *
 * Colour is purely visual. Whether a press dismisses is `shouldCloseOnPress`
 * for EVERY colour, `'cancel'` included — it used to bypass that switch, which
 * made it the one action a caller could not own the dismissal of.
 */
export type DialogActionColor = 'default' | 'cancel' | 'destructive';

export type DialogAction = {
  label: string;
  onPress?: (e: GestureResponderEvent) => void;
  color?: DialogActionColor;
  disabled?: boolean;
  /**
   * Work in flight: the action draws `Button`'s spinner over its label (the
   * label keeps its width), announces busy, and ignores presses, so the
   * dialog neither closes nor runs `onPress` again. Pair it with
   * `shouldCloseOnPress: false` for an async confirm that keeps the dialog up
   * until the work settles.
   */
  loading?: boolean;
  /**
   * Defaults to `true`. When `true`, the dialog closes (and runs the close
   * animation) before `onPress` is invoked, which gives the surrounding
   * screen transition a chance to start before the action's side effects
   * (navigation, network, etc.) kick in. Set `false` to keep the dialog
   * mounted (e.g. while an async confirmation is in flight).
   */
  shouldCloseOnPress?: boolean;
  /**
   * The dialog's default button: the keyboard's focus and the screen reader's
   * start on it as the dialog opens, rather than on its first control, as a
   * Mac's alert starts on its default button (Return presses it). For a dialog
   * whose safe answer is not its first action. At most one action sets it.
   */
  initialFocus?: boolean;
  testID?: string;
};

/**
 * Props accepted by the unified `<Dialog>` component.
 *
 * Open/close is driven by EITHER of two mutually-exclusive modes:
 *
 *   - **Imperative `control`** (`useDialogControl()` + `control.open()` /
 *     `control.close()`). The legacy default; unchanged.
 *   - **Controlled `open`** (an `open` boolean + `onClose`). When `open` is
 *     provided it wins and `control` is ignored.
 *
 * Rendering modes (orthogonal to open/close mode) — pick whichever fits:
 *
 *   1. **Declarative (`title` / `description` / `actions`).** Most common
 *      confirm/cancel surface. Bloom renders the title, description and
 *      action row for you.
 *
 *   2. **Custom children.** Pass any JSX as `children` and bloom renders it
 *      verbatim inside the dialog frame. Combine with `title` to keep the
 *      header consistent.
 *
 *   3. **Imperative `alert()`.** Bypass the JSX layer entirely — see the
 *      module-level `alert()` helper.
 *
 * `placement` controls the surface anchor — centered modal (default), an
 * anchored side-sheet (`left`/`right`), or a bottom-sheet (`bottom`) — and may
 * be a responsive map that collapses to a bottom-sheet on narrow viewports.
 */
export type DialogProps = React.PropsWithChildren<{
  /** Screen mode: shared top toolbar and animated in-place navigation, independent of the router. */
  frame?: DialogScreenFrame;
  /** Standard optical surface, or a plain fill without blur/sheen. Default surface. */
  material?: 'surface' | 'flat';
  /** Backdrop paint; the surface continues to own dismissal and layering. */
  backdrop?: BackdropAppearance;
  /** Opt-in timing for panel and backdrop. Live reduced motion settles immediately. */
  transition?: SurfaceTransition;
  /**
   * `fullscreen` fills the overlay viewport using the normal Surface, focus and
   * dismissal engine. It overrides placement and size caps; Screens/panels may
   * own independent scroll regions with scrollable=false and contentPadding=0.
   * `custom` delegates paint and motion to content.
   */
  presentation?: 'default' | 'custom' | 'fullscreen';
  /** Custom presentation exit lifetime, in milliseconds. */
  exitDuration?: number;
  /**
   * Imperative open/close handle from `useDialogControl()`. Optional — omit it
   * when driving the dialog with the controlled `open` prop instead.
   */
  control?: DialogControlProps;
  /**
   * Controlled open state (opt-in). When provided, the dialog is driven by
   * this boolean and `onClose`, and `control` is ignored.
   */
  open?: boolean;
  /**
   * Fires after the dialog has finished closing. In controlled mode it is the
   * close request the host must answer by flipping `open` to `false`.
   */
  onClose?: () => void;
  /**
   * Fires once the dialog has finished closing, its exit animation done, in
   * either mode: in controlled mode, after the host flipped `open` to `false`
   * and the surface left. The place to unmount what presented it.
   */
  onDismissed?: () => void;
  testID?: string;
  /** Optional dialog header text. Rendered above `description` / `children`. */
  title?: string;
  /** Optional supporting copy, rendered below the title. */
  description?: string;
  /**
   * Drawn above the title: an application's icon on an alert about it, or a
   * caution symbol where the alert warns. On a desktop platform it is
   * `DESKTOP_ALERT_ICON_SIZE` square; elsewhere it keeps its own size.
   */
  icon?: React.ReactNode;
  /**
   * Optional action row. When provided, bloom renders the appropriate
   * confirm/cancel/destructive buttons for you. Order is preserved; on a
   * desktop platform the default button (the one with `initialFocus`, else
   * the first that is not a cancel) goes to the trailing edge of a row, or the
   * top of a stack (three or more, or two that do not fit side by side).
   */
  actions?: DialogAction[];
  /**
   * Surface anchor. Defaults to `'center'` (the centered modal — current
   * behavior). `'left'`/`'right'` render an anchored side-sheet on that
   * physical edge; `'start'`/`'end'` on the logical edge (mirrored, with its
   * slide-in, in a right-to-left layout); `'bottom'` a bottom-sheet. A responsive map resolves by viewport width, e.g.
   * `{ base: 'bottom', md: 'left' }` (drawer on wide, sheet on narrow).
   */
  placement?: ResponsiveDialogPlacement;
  /**
   * Float bottom placement above the window's safe area with rounded corners
   * and side gutters. Defaults to `false`; other placements are unchanged.
   */
  detached?: boolean;
  /** Fixed content below the scrolling body, inside the modal surface. Owns its padding. */
  footer?: React.ReactNode;
  /** Bottom sheets: keep the footer at the visible viewport edge during downward dragging. */
  footerBehavior?: 'sheet' | 'viewport';
  /** Side-sheet width (px) on wide screens. Defaults to `460`. */
  width?: number;
  /** Minimum space beyond a side sheet and its insets. Defaults to 24; zero permits full viewport width. */
  minSideGutter?: number;
  /** Centered-card max width (px). Defaults to `480`. */
  maxWidth?: number;
  /** Bottom-sheet max height as a fraction of the viewport height. Defaults to `0.9`. */
  maxHeightRatio?: number;
  /** Bottom placement: content grows intrinsically; fill bounds a Screen or virtualized list. */
  sizing?: 'content' | 'fill';
  /**
   * How far the bottom sheet is presented, mirrored on the UI thread: `0`
   * closed, `1` fully up, every value in between while it is dragged or
   * animating. For content outside the sheet that moves with it (a video that
   * shrinks above a replies sheet) without crossing the JS bridge. Written only
   * while the dialog is a bottom sheet.
   */
  progress?: SharedValue<number>;
  /** Side-sheet inset (px) from the root overlay's edges. */
  inset?: DialogInset;
  /** Whether to render the drag handle in bottom-sheet mode. Defaults to `true`. */
  showHandle?: boolean;
  /**
   * Turns on the Dialog's OWN navigation top toolbar (see {@link DialogHeaderConfig}).
   * When present the Dialog renders a sticky gradient nav bar + a large
   * collapsing title over its own scroll content, and its content is inset below
   * the bar — a DISTINCT mode from the declarative
   * `title`/`description`/`actions` centered heading (a confirm/alert dialog
   * passes NO `header` and is unchanged). Screens render no header of their own;
   * the title/slots come from this config, refined at runtime by a mounted
   * screen's `useDialogHeader` contribution.
   */
  header?: DialogHeaderConfig;
  /**
   * Open-intent seed for the initial presentation, distinct from controlled
   * `open`. It never switches to controlled close semantics: imperative
   * `control.close()` still owns exit and post-exit `onClose`.
   * Responsive placement remains stable through this opening and its exit;
   * a later opening resolves the current viewport. This seed does not reopen
   * a dismissed responsive dialog when a breakpoint changes.
   * Ignored when the controlled `open` prop is provided.
   */
  startOpen?: boolean;
  /**
   * Whether the dialog wraps its content in an internal scroll container.
   * Defaults to `true`. Set `false` when the content owns its own scrolling
   * primitive (a `FlatList` / `SectionList` / any VirtualizedList, or its own
   * `ScrollView`): the surface then renders children WITHOUT a ScrollView wrap —
   * a bounded, overflow-clipped card on the centered/side placements and a
   * non-scrollable `BottomSheet` body on the bottom placement — so the child
   * gets a bounded height and owns its scroll, and no "VirtualizedList inside a
   * plain ScrollView" warning is emitted.
   */
  scrollable?: boolean;
  /**
   * Inner padding (px) of the dialog content container, applied uniformly across
   * every placement (centered panel, side-sheet body, bottom-sheet body).
   * Defaults to `20`.
   *
   * The default chrome padding is correct for the declarative
   * `title`/`description`/`actions` layout, but a host passing pure custom
   * `children` that already own their insets can set `contentPadding={0}` to
   * render flush content and manage padding itself. Omitting the prop keeps the
   * 20px default on every surface.
   */
  contentPadding?: number;
  /**
   * Whether a USER dismissal closes the dialog: a backdrop tap, Escape, Android
   * Back, and a drag down on the bottom sheet or the native centred card.
   * Defaults to `true`. `false` keeps every placement open until `close()` or
   * the header's close button, which are not user dismissals. `dismissOnBack`
   * can allow Back and Escape on their own.
   */
  dismissOnBackdrop?: boolean;
  /**
   * Whether Android Back and Escape close the dialog. Defaults to
   * `dismissOnBackdrop`. Set `true` with `dismissOnBackdrop={false}` for a
   * dialog a stray tap outside or a swipe must not close, but the system's back
   * may (Android's cancelable without canceled-on-touch-outside): a sign-in with
   * a half-typed code. Whichever the value, when the header shows a back button,
   * Back and Escape do what it does (a step back inside the dialog) instead of
   * closing it.
   */
  dismissOnBack?: boolean;
  /**
   * Whether the panel MORPHS across an in-place content swap. Defaults to
   * `true`.
   *
   * When the content inside an OPEN dialog is replaced (a nav-within drill-in,
   * as opposed to presenting a new surface on top), the panel animates from the
   * outgoing content's size to the incoming one's while the incoming content
   * fades in, instead of hard-cutting. The swap is signalled by the content
   * itself through `useDialogFrame` — a dialog whose content never declares a
   * frame is unaffected either way.
   *
   * The centered card morphs its height (about its centre) and its `maxWidth`;
   * the bottom sheet morphs its height from its anchored edge; side sheets have
   * fixed geometry and never morph. Morphing also requires the Dialog to own the
   * scroll container: a `scrollable={false}` surface owns its own size, so its
   * content only cross-fades.
   *
   * Set `false` for content that must never be resized into — e.g. a full-bleed
   * picker that always fills the surface.
   */
  morph?: boolean;
  /**
   * Style overrides applied to the inner content container on native (the
   * floating bottom-sheet card) and to the modal panel on web.
   */
  style?: StyleProp<ViewStyle>;
  /** Style overrides for the side/bottom placement panel surface. */
  panelStyle?: StyleProp<ViewStyle>;
  /** Style for the root overlay (theme-var scope, rail offset, etc.). */
  containerStyle?: StyleProp<ViewStyle>;
  /** Accessibility label, applied to the dialog role on web. */
  label?: string;
}>;

/** Declarative identity, header and geometry for a screen inside a Dialog. */
export interface DialogScreenFrame {
  /** Local palette for the entire panel and header. */
  colorPreset?: AppColorName;
  /** Optional local font-family policy, retaining the semantic Bloom type scale. */
  typography?: TypographyMode;
  /** Change on navigation, retaining the same Dialog/control instance. */
  key: string;
  /** Incoming screen travel; defaults forward. none disables content motion. */
  direction?: 'forward' | 'backward' | 'none';
  /** Shared top toolbar; omitted fields inherit the Dialog's header defaults. */
  header?: DialogHeaderConfig;
  /** Optional pixel target for content with its own scroller. */
  size?: { height?: number; maxWidth?: number };
  /** Defaults to true. false skips resizing for this frame. */
  morph?: boolean;
}

/** Generic record detail surface, shared with the ProjectBoard template. */
export interface DetailDialogProps {
  /** Controlled visibility; omit when the existing Dialog lifecycle owns dismissal. */
  open?: boolean;
  /** Initial open intent; onClose then runs after the shared exit completes. */
  startOpen?: boolean;
  onClose: () => void;
  label: string;
  /** Side detail by default; center retains the same material and slot geometry. */
  mode?: 'side' | 'center';
  /** Identity/title rendered by the shared TopToolbar. */
  header?: React.ReactNode;
  subtitle?: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  /** Bottom-aligned content inside the same scroll viewport (activity/composer). */
  scrollFooter?: React.ReactNode;
  /** Fixed bottom chrome, sharing the Screen and application providers. */
  footer?: React.ReactNode;
  footerKeyboardBehavior?: import('../screen/types').ScreenProps['bottomBarKeyboardBehavior'];
  contentKind?: import('../screen/content').ScreenKind;
  /** False gives a canvas a bounded body without an extra scroll viewport. */
  scrollable?: boolean;
  closeLabel?: string;
  testID?: string;
}

/** A labeled section of record properties or resources. */
export interface DetailDialogSectionProps {
  label: React.ReactNode;
  children?: React.ReactNode;
  accessibilityLabel?: string;
  testID?: string;
}

export interface DetailDialogSectionGroupProps {
  children?: React.ReactNode;
  testID?: string;
}
