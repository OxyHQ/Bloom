import { useEffect, useRef } from 'react';

import { useMessages } from '../locale/messages';
import { toast } from '../toast';
import { CONNECTION_STATUS_MESSAGES } from './messages';

/** One id for the whole lifecycle, so the toast updates in place. */
const TOAST_ID = 'bloom-connection-status';

export interface ConnectionStatusToastsProps {
  /** The language of the default messages; the nearest `LocaleProvider`'s by default. */
  locale?: string;
  /** Shown as soon as the device reports no connection. */
  offlineMessage?: string;
  /** Replaces `offlineMessage` once the outage has lasted `reconnectingDelayMs`. */
  reconnectingMessage?: string;
  /** Shown briefly when the connection comes back. */
  restoredMessage?: string;
  /** How long an outage must last before it reads as "reconnecting". */
  reconnectingDelayMs?: number;
  /** How long the restored toast stays up. */
  restoredDurationMs?: number;
}

const DEFAULTS = {
  reconnectingDelayMs: 3000,
  restoredDurationMs: 2500,
} as const;

/**
 * Drive the connection toast from an `isOnline` signal.
 *
 * Platform-agnostic half of `ConnectionStatusToasts`: the forks differ only in
 * where the signal comes from (NetInfo on native, `navigator.onLine` on web),
 * never in what the user sees.
 *
 * `isOnline === null` means "not determined yet" and shows nothing — a first
 * paint must not accuse the user of being offline.
 */
export function useConnectionStatusToasts(
  isOnline: boolean | null,
  {
    locale,
    offlineMessage: offlineProp,
    reconnectingMessage: reconnectingProp,
    restoredMessage: restoredProp,
    reconnectingDelayMs = DEFAULTS.reconnectingDelayMs,
    restoredDurationMs = DEFAULTS.restoredDurationMs,
  }: ConnectionStatusToastsProps = {},
): void {
  const { messages } = useMessages(CONNECTION_STATUS_MESSAGES, locale);
  const offlineMessage = offlineProp ?? messages.offline;
  const reconnectingMessage = reconnectingProp ?? messages.reconnecting;
  const restoredMessage = restoredProp ?? messages.restored;
  // Keep dismissal scoped to this outage. A late close callback must not
  // silence a later outage, and a locale change must not revive this one.
  const outage = useRef<{ dismissed: boolean } | null>(null);

  useEffect(() => {
    return () => {
      if (outage.current && !outage.current.dismissed) toast.dismiss(TOAST_ID);
      outage.current = null;
    };
  }, []);

  useEffect(() => {
    if (isOnline === null) return undefined;

    if (!isOnline) {
      outage.current ??= { dismissed: false };
      const current = outage.current;
      if (current.dismissed) return undefined;
      const notice = {
        id: TOAST_ID,
        duration: Infinity,
        dismissible: true,
        closeButton: true,
        onDismiss: () => {
          current.dismissed = true;
        },
      };
      toast.error(offlineMessage, notice);
      const escalate = setTimeout(() => {
        if (!current.dismissed) toast.warning(reconnectingMessage, notice);
      }, reconnectingDelayMs);
      return () => clearTimeout(escalate);
    }

    if (outage.current && !outage.current.dismissed) {
      toast.success(restoredMessage, { id: TOAST_ID, duration: restoredDurationMs });
    }
    outage.current = null;
    return undefined;
  }, [
    isOnline,
    offlineMessage,
    reconnectingMessage,
    restoredMessage,
    reconnectingDelayMs,
    restoredDurationMs,
  ]);
}
