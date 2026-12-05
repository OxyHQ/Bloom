import { useContext, useLayoutEffect, useState, type ComponentRef, type RefObject } from 'react';
import { Platform, type View } from 'react-native';
import { ToolbarActionsHostContext } from './context';

type Node = ComponentRef<typeof View>;
type Box = { x: number; width: number };

export function remainingActionWidth(
  action: Box,
  actions: Box,
  boundary: Box,
  gap: number,
  rtl: boolean,
  trailingEdge?: number,
) {
  // On a panel resize flex can initially place the old actions past the bar's
  // trailing edge. That overflow is unavailable even if the title shrank to zero.
  const overflow =
    trailingEdge === undefined
      ? 0
      : Math.max(0, rtl ? trailingEdge - actions.x : actions.x + actions.width - trailingEdge);
  const room = rtl
    ? boundary.x - (actions.x + actions.width)
    : actions.x - (boundary.x + boundary.width);
  return Math.max(0, Math.floor(action.width + room - gap - overflow + 0.01));
}

/** Place the unclipped title at its normal start edge or centred in its owning bar. */
export function protectedTitleBox(
  rendered: Box,
  width: number,
  rtl: boolean,
  bar?: Box | null,
): Box {
  if (bar) {
    const visualCenter = rendered.x + rendered.width / 2;
    const barCenter = bar.x + bar.width / 2;
    // A leading cluster can push the title towards the actions. Preserve that clearance too.
    const center = rtl ? Math.min(visualCenter, barCenter) : Math.max(visualCenter, barCenter);
    return { x: center - width / 2, width };
  }
  return { x: rtl ? rendered.x + rendered.width - width : rendered.x, width };
}

function nativeBox(node: Node): Promise<Box> {
  return new Promise((resolve) => node.measureInWindow((x, _y, width) => resolve({ x, width })));
}

function webBox(node: Node): Box {
  return (node as unknown as HTMLElement).getBoundingClientRect();
}

/** Maximum total width for an action before it takes space from the visible title or its peers.
 * Outside TopToolbar's actions, or until measured, let the control keep its intrinsic width. */
export function useTopToolbarActionWidth(
  actionRef: RefObject<Node | null>,
  enabled = true,
): number | undefined {
  const host = useContext(ToolbarActionsHostContext);
  const [space, setSpace] = useState<{ host: typeof host; width: number } | null>(null);
  useLayoutEffect(() => {
    if (!host || !enabled) {
      setSpace((previous) => (previous === null ? previous : null));
      return;
    }
    const { geometry } = host;
    let active = true;
    let version = 0;
    let lastWidth: number | undefined;
    let frame: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const measure = async () => {
      const seq = ++version;
      const action = actionRef.current,
        end = geometry.actions.current;
      const title = geometry.title.current,
        start = geometry.start.current;
      const boundary = title ?? start;
      if (!action || !end || !boundary) return;
      const bar = geometry.bar.current;
      const [control, group, protectedBox, barBox] =
        Platform.OS === 'web'
          ? ([webBox(action), webBox(end), webBox(boundary), bar && webBox(bar)] as const)
          : await Promise.all([
              nativeBox(action),
              nativeBox(end),
              nativeBox(boundary),
              bar && nativeBox(bar),
            ]);
      if (!active || seq !== version || !control.width || !group.width) return;
      if (title) {
        // A flex-reduced, ellipsized title has already yielded some of its width.
        // On the web the clipped text retains its intrinsic scroll extent.
        let overflow = 0;
        if (Platform.OS === 'web') {
          const node = title as unknown as HTMLElement;
          for (const text of node.querySelectorAll<HTMLElement>(
            '[role="heading"],h1,h2,h3,h4,h5,h6,span,p',
          )) {
            overflow = Math.max(overflow, text.scrollWidth - text.clientWidth);
          }
        }
        geometry.preferredTitleWidth = Math.max(
          geometry.preferredTitleWidth,
          protectedBox.width + overflow,
        );
      }
      const leading = !title && geometry.leading > 0;
      const edge = title
        ? protectedTitleBox(
            protectedBox,
            geometry.preferredTitleWidth,
            geometry.rtl,
            geometry.centered ? barBox : null,
          )
        : {
            width: geometry.leading,
            x: geometry.rtl
              ? protectedBox.x + protectedBox.width - geometry.leading
              : protectedBox.x,
          };
      const width = remainingActionWidth(
        control,
        group,
        edge,
        (title || leading ? geometry.gap : 0) + (title ? geometry.titlePadding : 0),
        geometry.rtl,
        barBox
          ? geometry.rtl
            ? barBox.x + geometry.trailingInset
            : barBox.x + barBox.width - geometry.trailingInset
          : undefined,
      );
      if (lastWidth === width) return;
      lastWidth = width;
      setSpace((prev) => (prev?.host === host && prev.width === width ? prev : { host, width }));
    };
    const schedule = () => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        void measure();
      });
    };
    // Yoga reports a row resize even when the changing item is the subscriber itself.
    // Coalesce a width animation into one final check; host resizes still schedule immediately.
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(schedule, 80);
    };
    const unsubscribe = host.subscribeLayout((rowOnly) => {
      if (Platform.OS !== 'web' && rowOnly) settle();
      else if (!rowOnly) schedule();
    });
    let resize: ResizeObserver | undefined;
    let mutations: MutationObserver | undefined;
    if (Platform.OS === 'web' && typeof ResizeObserver !== 'undefined') {
      resize = new ResizeObserver((entries) => {
        const title = geometry.title.current as unknown as HTMLElement | null;
        // The restored title can grow on every tick while the action shrinks.
        // Its known natural width already set that target, so there is no new budget.
        if (
          entries.some(
            (entry) =>
              entry.target !== title || entry.contentRect.width >= geometry.preferredTitleWidth,
          )
        )
          schedule();
      });
      const observe = () => {
        resize!.disconnect();
        mutations?.disconnect();
        const end = geometry.actions.current as unknown as HTMLElement | null;
        const action = actionRef.current as unknown as HTMLElement | null;
        if (end && action && end.contains(action)) {
          // Observe the siblings, not the animated control or its containing flex rows.
          for (let node = action; node !== end && node.parentElement; node = node.parentElement) {
            for (const peer of node.parentElement.children)
              if (peer !== node) resize!.observe(peer);
            mutations?.observe(node.parentElement, { childList: true });
          }
        }
        const title = geometry.title.current as unknown as HTMLElement | null;
        if (title) {
          resize!.observe(title);
          mutations?.observe(title, { childList: true, subtree: true, characterData: true });
        }
      };
      mutations =
        typeof MutationObserver === 'undefined'
          ? undefined
          : new MutationObserver((entries) => {
              const title = geometry.title.current as unknown as HTMLElement | null;
              if (title && entries.some((entry) => title.contains(entry.target)))
                geometry.preferredTitleWidth = 0;
              observe();
              schedule();
            });
      // Descendant layout effects can precede attachment of the actions-row ref.
      frame = requestAnimationFrame(() => {
        frame = undefined;
        observe();
        void measure();
      });
    }
    schedule();
    return () => {
      active = false;
      clearTimeout(timer);
      if (frame !== undefined) cancelAnimationFrame(frame);
      mutations?.disconnect();
      resize?.disconnect();
      unsubscribe();
    };
  }, [host, actionRef, enabled]);
  return enabled && space?.host === host ? space?.width : undefined;
}
