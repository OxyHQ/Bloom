/**
 * The trigger side of every anchored Bloom surface — the counterpart of
 * `overlay/OverlayRoot`, and the reason `Popover`, `DropdownMenu`,
 * `ContextMenu` and `Menubar` no longer each carry their own render-prop
 * trigger.
 *
 * `asChild` is Radix/shadcn's composition escape hatch and this is a faithful
 * port of it: with `asChild`, the caller's SINGLE element child becomes the
 * trigger and receives the open handler plus the a11y props; without it, the
 * children render inside Bloom's own `Pressable`. Handlers the child already
 * carries are COMPOSED, not replaced — `<Trigger asChild><Button onPress={log}
 * /></Trigger>` still logs, then opens.
 *
 * Internal: reachable only through `floating/index.ts`, which is itself absent
 * from `package.json#exports` and from the root barrel, for the same reason as
 * `overlay/dropdown-placement` — the families build on it and it is not public
 * API.
 *
 * The anchor ref goes on a WRAPPER `View`, never on the child. Merging a ref
 * into a cloned element means owning ref composition for an element type we
 * know nothing about; wrapping measures the same box and costs one node.
 * `alignSelf: 'flex-start'` keeps that wrapper from stretching across its
 * parent, which would anchor the surface to the row rather than to the control.
 */
import React, {
  type ComponentRef,
  Children,
  cloneElement,
  Fragment,
  isValidElement,
  useRef,
  useContext,
  useEffect,
} from 'react';
import { StyleSheet, type PointerEvent, View, type StyleProp, type ViewStyle } from 'react-native';

import { useRestoreAccessibilityFocus } from '../hooks/use-accessibility-focus';
import { mergeRefs } from '../hooks/merge-refs';
import { AriaPressable } from '../styles/aria-hosts';
import type { OverlayTriggerProps, TriggerHandleProps } from './types';
import { PrimaryTriggerStateContext } from './context';

export interface TriggerSlotProps {
  /** An optional native surface inside the measured anchor. It follows the anchor's layout. */
  renderSurface?: (control: React.ReactElement) => React.ReactElement;
  /** Optional independent press wrapper around the merged control, never another control. */
  pressTrigger?: React.ReactElement<OverlayTriggerProps>;
  onPrimaryOpenChange?: (open: boolean) => void;
  /** Render the single child as the trigger instead of wrapping it. */
  asChild?: boolean;
  children?: React.ReactNode;
  /** Open handler + a11y state, merged onto whatever ends up rendering. */
  handle: TriggerHandleProps;
  /**
   * The wrapper, measured by the web forks to position the surface, and on
   * native the anchor of a platform popup.
   */
  anchorRef?: React.RefObject<ComponentRef<typeof View> | null>;
  /**
   * A W3C pointer press anywhere in the trigger, heard on the wrapper as it
   * bubbles: native `ContextMenu` opens on the secondary button.
   */
  onPointerDown?: (event: PointerEvent) => void;
  /**
   * The pointer moving anywhere in the trigger, heard on the wrapper as it
   * bubbles: a menu bar's title opens its menu when the pointer crosses onto it
   * while another of the bar's menus is open.
   */
  onPointerMove?: (event: PointerEvent) => void;
  /**
   * The pointer coming onto the trigger and leaving it, heard on the wrapper: a menu that opens on
   * hover (`DropdownMenu`'s `activation="hover"`) opens as the pointer rests on its trigger.
   */
  onPointerEnter?: (event: PointerEvent) => void;
  onPointerLeave?: (event: PointerEvent) => void;
  /**
   * Whether the trigger's surface is open, when the trigger does not say so
   * itself through `aria-expanded`: a context menu's area is no disclosure, and
   * claims no expanded state, but its surface opens and closes all the same.
   */
  open?: boolean;
  /**
   * Whether the screen reader's focus comes back here as the surface closes
   * (default). A menu bar's title closing because the next menu opened in its
   * place leaves it to that menu.
   */
  restoreFocus?: boolean;
  /** Style for the wrapper box. The child styles itself. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Merge `handle` into the caller's element. `Children.only` throws on zero or
 * several children, which is the right failure: `asChild` has no meaning for a
 * fragment, and silently picking the first child is how a trigger ends up
 * un-pressable with nothing logged.
 *
 * ── A FRAGMENT PASSES `isValidElement` AND DROPS EVERY PROP ─────────────────
 *
 * `Children.only` accepts `<>{child}</>` — a fragment IS one child, and it IS a
 * valid element — and `cloneElement` on it succeeds, returning a fragment
 * carrying an `onPress` and an `aria-expanded` that React then discards,
 * because a fragment renders no host node to put them on. Nothing throws. The
 * trigger is simply dead, and the caller's most likely next move is to wrap it
 * in another fragment. So it is rejected here, by name, with the fix in the
 * message.
 */
function cloneTrigger(children: React.ReactNode, handle: TriggerHandleProps): React.ReactElement {
  const child = Children.only(children);
  if (!isValidElement<TriggerHandleProps>(child)) {
    throw new Error(
      'A trigger with `asChild` needs a single React element child. Drop `asChild` to let Bloom render the pressable.',
    );
  }
  if (child.type === Fragment) {
    throw new Error(
      'A trigger with `asChild` cannot clone a fragment — it renders no element, so the press handler and the a11y state would be dropped silently. Pass the control itself as the single child.',
    );
  }
  const childProps = child.props;
  // A disabled trigger must not OPEN, and the child's own `disabled` is where a
  // caller most naturally writes that — a disabled `Pressable` child rather than
  // the family's trigger. Composing unconditionally left the guard to whatever
  // element the caller passed: a real `Pressable` swallows the press, a plain
  // `View` or a custom control that forwards `onPress` does not, so `disabled`
  // held or leaked depending on the child's type. Read both sides here instead.
  const isDisabled = handle.disabled === true || childProps.disabled === true;
  // A child that states what it is (a list's item, a list) stays that: a
  // region that opens a context menu is not a button because it does, and has
  // none of a menu button's state (`aria-haspopup`, `aria-expanded`) either.
  const ownRole =
    childProps.accessibilityRole !== undefined && childProps.accessibilityRole !== 'button';
  const { 'aria-haspopup': _popup, 'aria-expanded': _expanded, ...buttonless } = handle;
  return cloneElement(child, {
    ...(ownRole ? buttonless : handle),
    // Compose rather than overwrite: the child's own handler runs first, then
    // ours opens the surface.
    //
    // ── AND THE CHILD'S HANDLER CAN CANCEL THE OPEN ─────────────────────────
    //
    // `event.preventDefault()` in the child's own handler stops the surface
    // from opening. Composition needs an answer to "what if the first handler
    // decides this press should not do the second thing" — a trigger that has
    // just discovered the form is dirty, or that the row it belongs to was
    // removed — and without one the only way to express it is to stop using
    // `asChild` and rebuild the control.
    //
    // It is `preventDefault` rather than a Bloom-specific return value because
    // the event already carries it on BOTH platforms and both mean the same
    // thing by it: on web `onPress` is handed React's synthetic `click` event,
    // and on native the responder event is a React synthetic event too. One
    // consequence worth knowing on web: the same call also suppresses the
    // browser's own default for that click, so cancelling the open on an
    // anchor child cancels its navigation as well.
    onPress:
      handle.onPress === undefined || isDisabled
        ? childProps.onPress
        : (event) => {
            childProps.onPress?.(event);
            if (event?.defaultPrevented) return;
            handle.onPress?.(event);
          },
    onLongPress:
      handle.onLongPress === undefined || isDisabled
        ? childProps.onLongPress
        : (event) => {
            childProps.onLongPress?.(event);
            if (event?.defaultPrevented) return;
            handle.onLongPress?.(event);
          },
    ...composeAccessibilityActions(childProps, handle, isDisabled),
    // A label the caller already wrote is more specific than the family's.
    accessibilityLabel: childProps.accessibilityLabel ?? handle.accessibilityLabel,
    accessibilityRole: childProps.accessibilityRole ?? handle.accessibilityRole,
    accessibilityValue: childProps.accessibilityValue ?? handle.accessibilityValue,
    disabled: isDisabled ? true : childProps.disabled,
  });
}

/**
 * The child's own accessibility actions, then the family's that the child does
 * not declare by name: a list's item keeps its Rename, and gains the context
 * menu's `longpress`. An action is answered by whoever declared it — the
 * child's handler hears every action, the family's only its own, and not
 * while the trigger is disabled.
 */
function composeAccessibilityActions(
  childProps: TriggerHandleProps,
  handle: TriggerHandleProps,
  isDisabled: boolean,
): Pick<TriggerHandleProps, 'accessibilityActions' | 'onAccessibilityAction'> {
  const own = childProps.accessibilityActions ?? [];
  const added = isDisabled
    ? []
    : (handle.accessibilityActions ?? []).filter(
        (action) => !own.some((mine) => mine.name === action.name),
      );
  if (added.length === 0) {
    return {
      accessibilityActions: childProps.accessibilityActions,
      onAccessibilityAction: childProps.onAccessibilityAction,
    };
  }
  return {
    accessibilityActions: [...own, ...added],
    onAccessibilityAction: (event) => {
      const name = event.nativeEvent.actionName;
      if (added.some((action) => action.name === name)) handle.onAccessibilityAction?.(event);
      else childProps.onAccessibilityAction?.(event);
    },
  };
}

export function TriggerSlot({
  renderSurface,
  asChild = false,
  pressTrigger,
  onPrimaryOpenChange,
  children,
  handle,
  anchorRef,
  onPointerDown,
  onPointerMove,
  onPointerEnter,
  onPointerLeave,
  open,
  restoreFocus = true,
  style,
  testID,
}: TriggerSlotProps) {
  // Every family tells the trigger whether its surface is open — through
  // `aria-expanded`, or `open` for a trigger that is no disclosure (a context
  // menu's) — so the screen-reader focus restore is wired ONCE here rather than
  // in each of the native forks, and any family added later gets it by
  // construction. Native-only inside the hook; on web the browser owns focus.
  const reportPrimary = useContext(PrimaryTriggerStateContext);
  const expanded = open ?? handle['aria-expanded'] === true;
  useEffect(() => {
    reportPrimary?.(expanded);
  }, [reportPrimary, expanded]);
  useEffect(() => () => reportPrimary?.(false), [reportPrimary]);
  const ownRef = useRef<ComponentRef<typeof View> | null>(null);
  useRestoreAccessibilityFocus(expanded, ownRef, restoreFocus);

  const control = asChild ? (
    cloneTrigger(children, handle)
  ) : (
    <AriaPressable {...handle}>{children}</AriaPressable>
  );
  const content = pressTrigger ? (
    <PrimaryTriggerStateContext.Provider value={onPrimaryOpenChange ?? null}>
      {cloneElement(pressTrigger, {
        asChild: true,
        style: [{ minWidth: 0, alignSelf: 'stretch' }, pressTrigger.props.style],
        children: control,
      })}
    </PrimaryTriggerStateContext.Provider>
  ) : (
    control
  );
  return (
    <View
      ref={mergeRefs([ownRef, anchorRef])}
      collapsable={false}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      style={[styles.wrap, style]}
      testID={testID}
    >
      {renderSurface ? renderSurface(content) : content}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'flex-start',
  },
});
