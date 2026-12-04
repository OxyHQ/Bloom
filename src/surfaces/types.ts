import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import type { BackdropAppearance } from '../overlay/types';
import type {
  DialogAction,
  DialogHeaderConfig,
  DialogScreenFrame,
  DialogInset,
  ResponsiveDialogPlacement,
} from '../dialog/types';

/**
 * How a surface renders — the placement + the `Dialog` sizing/chrome options a
 * surface needs. This is the CONTENT-AGNOSTIC presentation config: it never
 * references a route or screen name (Bloom's stack knows nothing about routes;
 * the SDK layers its route registry on top).
 *
 * The values map 1:1 onto the shared {@link ../dialog/types#DialogProps}, so a
 * surface reads/behaves identically to a hand-mounted `<Dialog>` with the same
 * props — only stacked/coordinated by {@link SurfaceHost}.
 */
export interface SurfacePresentation {
  /** Declarative screen identity/header/geometry, forwarded to Dialog. */
  frame?: DialogScreenFrame;
  /**
   * Surface anchor. Defaults to `{ base: 'bottom', md: 'center' }` — a bottom
   * sheet on narrow viewports that becomes a centered modal on wide ones (the
   * ecosystem's canonical responsive "sheet"). Pass `'center'` for a plain
   * modal, `'left'`/`'right'` for a drawer, or any responsive placement map.
   */
  placement?: ResponsiveDialogPlacement;
  /** Side-sheet width (px) on wide screens. Forwarded to `Dialog`. */
  width?: number;
  /** Centered-card max width (px). Forwarded to `Dialog`. */
  maxWidth?: number;
  /** Bottom-sheet max height as a fraction of the viewport height. */
  maxHeightRatio?: number;
  /**
   * The bottom sheet's presented fraction (`0` closed → `1` up), mirrored on the
   * UI thread for content outside the surface that moves with it. Forwarded to
   * `Dialog`.
   */
  progress?: SharedValue<number>;
  /**
   * Backdrop paint. `{ blurIntensity: 0, dimOpacity: 0 }` keeps the content
   * behind fully visible while a tap on it still dismisses the surface.
   * Forwarded to `Dialog`.
   */
  backdrop?: BackdropAppearance;
  /** Side-sheet inset (px) from the root overlay's edges. */
  inset?: DialogInset;
  /** Whether to render the drag handle in bottom-sheet mode. */
  showHandle?: boolean;
  /**
   * Whether tapping the backdrop / pressing Escape / Android-back dismisses the
   * surface. Defaults to `true`. Set `false` for a blocking surface that must be
   * dismissed programmatically (e.g. an unanswered required prompt).
   */
  dismissOnBackdrop?: boolean;
  /**
   * Whether Android Back / Escape dismisses the surface. Defaults to
   * `dismissOnBackdrop`. Set `true` with `dismissOnBackdrop: false` for a surface
   * a stray tap outside must not close but the system's back may (a sign-in).
   * When the surface's header shows a back button, Back takes it first.
   * Forwarded to `Dialog`.
   */
  dismissOnBack?: boolean;
  /** Inner padding (px) of the surface content container. Forwarded to `Dialog`. */
  contentPadding?: number;
  /**
   * Turns on the Dialog's OWN navigation top toolbar for this surface (sticky gradient
   * nav bar + large collapsing title over the surface's scroll content). Seeds
   * the header content; a mounted screen refines it at runtime via
   * `useDialogHeader`. Omit for a plain surface (a confirm/alert dialog). Forwarded
   * to `Dialog`.
   */
  header?: DialogHeaderConfig;
  /**
   * Whether the surface wraps its content in an internal scroll container.
   * Defaults to `true`. Set `false` when the surface's content owns its own
   * scrolling primitive (a `FlatList` / `SectionList` / VirtualizedList, or its
   * own `ScrollView`) so the host does not nest it in a ScrollView. Forwarded
   * to `Dialog`.
   */
  scrollable?: boolean;
  /**
   * Whether the surface MORPHS its panel when its content is swapped in place —
   * navigation WITHIN this surface, as opposed to presenting a new surface on
   * top. Defaults to `true`. The content signals the swap through
   * `useDialogFrame`; a surface whose content never declares a frame is
   * unaffected. Set `false` for content that must never be resized into (a
   * full-bleed picker). Forwarded to `Dialog`.
   */
  morph?: boolean;
  /** Style overrides applied to the inner content container. */
  style?: StyleProp<ViewStyle>;
  /** Style overrides for the side/bottom placement panel surface. */
  panelStyle?: StyleProp<ViewStyle>;
  /** Style for the root overlay (theme-var scope, rail offset, etc.). */
  containerStyle?: StyleProp<ViewStyle>;
  /** Accessibility label applied to the surface's dialog role. */
  label?: string;
  /** Stable testID forwarded to the underlying `Dialog`. */
  testID?: string;
  /** Declarative headline, rendered by the shared `Dialog` chrome. */
  title?: string;
  /** Declarative supporting copy, rendered under the title. */
  description?: string;
  /** Drawn above the title (`DialogProps.icon`): an application's icon, or a caution symbol. */
  icon?: ReactNode;
  /**
   * Declarative action row, rendered through the shared `Dialog`'s own
   * `actions` prop — the same `ActionRow`/`ActionButton` primitive every other
   * Bloom confirm surface uses.
   *
   * It is a FUNCTION of the surface's controls, which is the one place this
   * diverges from {@link ../dialog/types#DialogProps}: a plain `DialogAction[]`
   * can only ask the underlying `Dialog` to close, and a close resolves the
   * `present()` promise with `undefined`. Taking the controls lets a button
   * resolve it with a VALUE (`surface.dismiss(true)`), which is what `confirm`
   * needs and what a static array cannot express.
   *
   * Such a button should carry `shouldCloseOnPress: false` and dismiss through
   * the surface: the store then resolves IMMEDIATELY on the press and flips the
   * entry to `'closing'`, so the exit animation plays without the caller
   * waiting on it.
   *
   * The second argument is the locale in effect where the surface renders
   * (`BloomProvider locale`), so default button words can follow it.
   */
  actions?: (surface: SurfaceControls, locale?: string) => DialogAction[];
}

/** Options accepted by `present` / `SurfaceControls.present`. */
export type PresentOptions = SurfacePresentation;

/** Options for presenting a surface whose owner can cancel it. */
export interface CancelablePresentOptions extends SurfacePresentation {
  /** Cancels this surface only, resolving its promise with `undefined`. */
  signal: AbortSignal;
  /**
   * Called once asynchronously after stack removal and after all mounted host
   * layers unmount, including abort or reset before mounting. This does not
   * guarantee a painted frame or close independently stacked children.
   */
  onClosed?: () => void;
}

/**
 * Controls handed to a presented surface — both as the argument to its render
 * function AND via {@link ../surfaces/useSurface#useSurface}. This is the DEPTH
 * axis only: a surface can dismiss ITSELF (resolving its own `present()`
 * promise) or `present` a CHILD surface stacked above it. Navigation WITHIN a
 * surface (route history / drill-in) is deliberately NOT here — that is the
 * SDK's route layer, which composes on top of this stack.
 */
export interface SurfaceControls {
  /**
   * Dismiss THIS surface, resolving the promise returned by the `present` call
   * that created it with `result` (or `undefined`). Resolves immediately; the
   * exit animation is cosmetic.
   */
  dismiss: (result?: unknown) => void;
  /**
   * Stack a CHILD surface directly above this one. Resolves with the child's
   * dismissal result. The child paints above (higher layer) and captures
   * backdrop/Escape/back until it is dismissed.
   */
  present: <Result = unknown>(render: SurfaceRenderFn, opts?: PresentOptions) => Promise<Result>;
}

/** A surface's content factory — receives its own {@link SurfaceControls}. */
export type SurfaceRenderFn = (surface: SurfaceControls) => ReactNode;

/** Lifecycle status of a stacked surface. */
export type SurfaceStatus = 'open' | 'closing';

/**
 * One entry in the surface stack. `resolve` fulfils the `present()` promise; the
 * `settled` guard makes resolution idempotent (resolve-once); `generation` is
 * the per-entry stale-callback guard (carried from `BottomSheetBase`'s
 * `closeGenerationRef`, keyed per entry id) so a completion callback from a
 * superseded close cycle can never tear down the wrong state.
 */
export interface SurfaceEntry {
  id: string;
  render: SurfaceRenderFn;
  presentation: SurfacePresentation;
  status: SurfaceStatus;
  resolve: (result: unknown) => void;
  settled: boolean;
  generation: number;
}

/** Visual treatment of an {@link AlertButton}. */
export type AlertButtonStyle = 'default' | 'cancel' | 'destructive';

/** One button of the built-in {@link ../surfaces/prompts#alert} surface. */
export interface AlertButton {
  /** Button label. Required. */
  text: string;
  /**
   * Tap handler. Runs on the press, as the surface animates out — not after the
   * animation settles. Every built-in surface resolves on the press; waiting on
   * a cosmetic animation would only delay the caller.
   */
  onPress?: () => void;
  /** Visual treatment. Defaults to `'default'`. */
  style?: AlertButtonStyle;
}

/** Options for the built-in {@link ../surfaces/prompts#confirm} surface. */
export interface SurfaceConfirmOptions {
  /** Headline. */
  title: string;
  /** Supporting copy. */
  description?: string;
  /** Drawn above the title: the application's icon, or a caution symbol. */
  icon?: ReactNode;
  /** Confirm button label (`'Confirm'` in English). */
  confirmLabel?: string;
  /** Cancel button label (`'Cancel'` in English). */
  cancelLabel?: string;
  /** Style the confirm button as destructive (negative color). */
  destructive?: boolean;
  /** Hide the cancel button (a single-action acknowledgement). */
  hideCancel?: boolean;
  /**
   * Backdrop / Escape / back dismiss (resolving `false`). Defaults to `true`;
   * pass `false` for a blocking confirm that must be answered by a button.
   */
  dismissible?: boolean;
  /** Abort this confirmation only; resolves as cancelled, even when non-dismissible. */
  signal?: AbortSignal;
  /**
   * Called once asynchronously after stack removal and after all mounted host
   * layers unmount. Does not guarantee a painted frame or close other surfaces.
   */
  onClosed?: () => void;
  /** Placement override. Defaults to `'center'`. */
  placement?: ResponsiveDialogPlacement;
}

/**
 * Options for {@link ../surfaces/prompts#confirmWithSuppression}: a confirm
 * with a "Don't ask again" checkbox under its description — what a desktop
 * alert calls its suppression button.
 */
export interface SurfaceSuppressibleConfirmOptions extends SurfaceConfirmOptions {
  /** The checkbox's label, e.g. "Don't ask again". */
  suppressionLabel: string;
  /** Whether the checkbox starts checked. Defaults to `false`. */
  suppressed?: boolean;
}

/** What {@link ../surfaces/prompts#confirmWithSuppression} resolves. */
export interface SurfaceSuppressibleConfirmResult {
  /** `true` on confirm; `false` on cancel or a backdrop/Escape/back dismissal. */
  confirmed: boolean;
  /** The checkbox's state when the surface closed, whichever way it closed. */
  suppressed: boolean;
}

/** Options for the built-in {@link ../surfaces/prompts#prompt} surface. */
export interface SurfacePromptOptions {
  /** Headline. */
  title: string;
  /** Supporting copy. */
  description?: string;
  /** Input placeholder. */
  placeholder?: string;
  /** Initial input value. */
  defaultValue?: string;
  /** Accessibility label for the input. Defaults to the `title`. */
  inputLabel?: string;
  /** Submit button label (`'OK'` in English). */
  confirmLabel?: string;
  /** Cancel button label (`'Cancel'` in English). */
  cancelLabel?: string;
  /**
   * Backdrop / Escape / back dismiss (resolving `null`). Defaults to `true`;
   * pass `false` for a blocking prompt.
   */
  dismissible?: boolean;
  /** Placement override. Defaults to `'center'`. */
  placement?: ResponsiveDialogPlacement;
}
