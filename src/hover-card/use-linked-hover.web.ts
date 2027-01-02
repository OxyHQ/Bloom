import { useCallback, useId, useLayoutEffect, useMemo, useState } from 'react';

import { usePlacementBoundary } from '../overlay/placement-boundary';
import type { HoverCardContextValue } from './context';
import type { useHoverIntent } from './use-hover-intent';

type Intent = ReturnType<typeof useHoverIntent>;
interface Trigger {
  ref: HoverCardContextValue['anchorRef'];
  describe: (id: string | undefined) => void;
}
interface Session {
  id: string;
  owner: Trigger;
  target: Trigger;
  enter: (next: Trigger) => void;
  leave: () => void;
  close: () => void;
}

// One *open* preview per panel. Closed rows do not subscribe, and the active
// owner keeps its portal, request and content state as the anchor moves.
const sessions = new WeakMap<object, Session>();

export function useLinkedHover(
  groupId: string | undefined,
  anchorRef: Trigger['ref'],
  open: boolean,
  setOpen: HoverCardContextValue['setOpen'],
  intent: Intent,
): Pick<
  HoverCardContextValue,
  | 'show'
  | 'contentAnchorRef'
  | 'panelId'
  | 'linked'
  | 'describedBy'
  | 'leaveTrigger'
  | 'cancelTrigger'
> {
  const boundary = usePlacementBoundary();
  const scope = boundary ?? (typeof document === 'undefined' ? null : document);
  const id = useId();
  const [peerId, describe] = useState<string>();
  const [target, setTarget] = useState<Trigger>();
  const trigger = useMemo(() => ({ ref: anchorRef, describe }), [anchorRef]);
  const { hold, show, hide } = intent;
  const close = useCallback(() => {
    hold();
    setOpen(false);
  }, [hold, setOpen]);

  useLayoutEffect(() => {
    if (!groupId || !scope) return;
    return () => {
      hold();
      // A virtual list can recycle the active target before a pointerleave.
      const active = sessions.get(scope);
      if (active?.target === trigger && active.owner !== trigger) active.close();
    };
  }, [scope, trigger, groupId, hold]);

  useLayoutEffect(() => {
    if (!open || !groupId || !scope) return;
    const active: Session = {
      id: groupId,
      owner: trigger,
      target: trigger,
      leave: hide,
      close,
      enter(next) {
        hold();
        if (next === active.target) return;
        active.target.describe(undefined);
        active.target = next;
        if (next !== trigger) next.describe(id);
        setTarget(next);
      },
    };
    sessions.get(scope)?.close();
    sessions.set(scope, active);
    // A scroll inside the preview (or another column) is independent.
    function onScroll(event: Event) {
      const element = active.target.ref.current as unknown as Element | null;
      if (event.target instanceof Node && event.target.contains(element)) close();
    }
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    window.addEventListener('popstate', close);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('popstate', close);
      if (sessions.get(scope) === active) sessions.delete(scope);
      if (active.target !== trigger) {
        active.target.describe(undefined);
        setTarget(undefined);
      }
    };
  }, [scope, groupId, open, trigger, id, hold, hide, close]);

  return useMemo(() => {
    const active = () => (groupId && scope ? sessions.get(scope) : undefined);
    return {
      contentAnchorRef: target?.ref ?? anchorRef,
      panelId: id,
      linked: !!groupId,
      describedBy: open && (!target || target === trigger) ? id : peerId,
      show() {
        const session = active();
        if (session && session.id === groupId && session.owner.ref.current) {
          hold();
          session.enter(trigger);
        } else show();
      },
      leaveTrigger() {
        const session = active();
        if (session?.target === trigger) session.leave();
        else if (session?.owner !== trigger) hide();
      },
      cancelTrigger() {
        hold();
        const session = active();
        if (session && session.id === groupId) session.close();
        else if (open) close();
      },
    };
  }, [scope, groupId, trigger, target, anchorRef, id, peerId, open, hold, show, hide, close]);
}
