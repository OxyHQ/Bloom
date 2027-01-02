import { useCallback, useRef, useSyncExternalStore } from 'react';

import type { DismissAttemptReason } from '../bottom-sheet/types';
import type { DialogHeaderController } from './DialogHeader';
import type { DialogHeaderConfig } from './types';

export interface DismissPolicy {
  /** A tap outside the panel and a drag down may close it. */
  dismissOnBackdrop: boolean;
  /** Android Back and Escape may close it. */
  dismissOnBack: boolean;
  /** The back the dialog's header shows, if any: the system's back goes there first. */
  headerBack?: () => void;
}

/**
 * Whether a user dismissal closes the dialog. The system's back (Android Back, Escape) first
 * does what the header's back button does when the header shows one (a step back inside the
 * dialog, as Android's Back does in a screen), and closes it only when it has none and
 * `dismissOnBack` allows. A tap outside and a drag follow `dismissOnBackdrop`.
 */
export function resolveDismissAttempt(
  reason: DismissAttemptReason,
  policy: DismissPolicy,
): boolean {
  if (reason !== 'back') return policy.dismissOnBackdrop;
  if (policy.headerBack) {
    policy.headerBack();
    return false;
  }
  return policy.dismissOnBack;
}

/**
 * The back a header-mode dialog shows now: the base `header`'s `onBack` merged with a mounted
 * screen's `useDialogHeader` contribution, exactly as the nav bar resolves it (a custom `left`
 * slot replaces the back button, so it has none).
 */
export function currentHeaderBack(
  header: DialogHeaderConfig | undefined,
  controller: DialogHeaderController,
): (() => void) | undefined {
  if (!header) return undefined;
  const override = controller.store.getSnapshot();
  const config = override ? { ...header, ...override } : header;
  return config.left ? undefined : config.onBack;
}

/**
 * A stable `onDismissAttempt` for a Dialog placement. It reads the policy at the moment of the
 * attempt, so a header back a screen sets later is honoured without re-registering the sheet's
 * listeners.
 */
export function useDismissAttempt(
  dismissOnBackdrop: boolean,
  dismissOnBack: boolean,
  header: DialogHeaderConfig | undefined,
  controller: DialogHeaderController,
) {
  const headerBackShown = useHeaderBackShown(header, controller);
  const latest = useRef({ dismissOnBackdrop, dismissOnBack, header, controller });
  latest.current = { dismissOnBackdrop, dismissOnBack, header, controller };
  const onDismissAttempt = useCallback((reason: DismissAttemptReason) => {
    const now = latest.current;
    return resolveDismissAttempt(reason, {
      dismissOnBackdrop: now.dismissOnBackdrop,
      dismissOnBack: now.dismissOnBack,
      headerBack: currentHeaderBack(now.header, now.controller),
    });
  }, []);
  // A page gesture may only run a page action. If its owner changed
  // before Android delivered the commit, never fall through to dismissal.
  const requestStep = useCallback(() => {
    const now = latest.current;
    currentHeaderBack(now.header, now.controller)?.();
    // The page can veto Back or remain mounted with another step.
    return false;
  }, []);
  return {
    onDismissAttempt,
    previewBackDismissal: dismissOnBack && !headerBackShown,
    backStep: { enabled: headerBackShown, onRequestClose: requestStep },
  };
}

/** Read the policy without executing it. A preview must never pop a step. */
function useHeaderBackShown(
  header: DialogHeaderConfig | undefined,
  controller: DialogHeaderController,
) {
  const readShown = () => currentHeaderBack(header, controller) !== undefined;
  return useSyncExternalStore(controller.store.subscribe, readShown, readShown);
}

/**
 * The system's back on the web (Escape) for a dialog that draws its own backdrop: whether Escape
 * is the dialog's at all (`dismissible`, re-read when a screen sets or clears the header's back),
 * and what it does (`back`: the header's back, else close when `dismissOnBack` allows).
 */
export function useEscapeBack(
  dismissOnBack: boolean,
  header: DialogHeaderConfig | undefined,
  controller: DialogHeaderController,
  close: () => void,
): { dismissible: boolean; back: () => void } {
  const headerBackShown = useHeaderBackShown(header, controller);
  const latest = useRef({ dismissOnBack, header, controller, close });
  latest.current = { dismissOnBack, header, controller, close };
  const back = useCallback(() => {
    const now = latest.current;
    const closes = resolveDismissAttempt('back', {
      dismissOnBackdrop: false,
      dismissOnBack: now.dismissOnBack,
      headerBack: currentHeaderBack(now.header, now.controller),
    });
    if (closes) now.close();
  }, []);
  return { dismissible: dismissOnBack || headerBackShown, back };
}
