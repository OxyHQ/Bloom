import { type ComponentRef, type RefObject, useEffect, useRef } from 'react';
import type { View } from 'react-native';

import { hasOpenFloatingSurface } from '../floating/escape-stack';
import { useOverlayLayerContext } from '../overlay/Overlay';
import { initialFocusWithin, tabbablesWithin } from '../overlay/modal-keyboard';
import { isTopmostOverlayLayer } from '../overlay/stack';

/**
 * Enter and exit belong to ModalKeyboard. Changing panes or switching between
 * the rail and compact views can unmount a focused row or Back button.
 * Give it to the new page or the row that opened it, unless its content or a
 * child overlay has already taken focus.
 */
export function CompactPageFocus({
  active,
  pane,
  page,
  panelRef,
}: {
  active: boolean;
  pane: 'rail' | 'list' | 'page';
  page?: string;
  panelRef: RefObject<ComponentRef<typeof View> | null>;
}) {
  const layer = useOverlayLayerContext();
  const previous = useRef({ active, pane, page });
  useEffect(() => {
    const before = previous.current;
    previous.current = { active, pane, page };
    const changed = before.pane !== pane || (pane === 'page' && before.page !== page);
    if (!active || !before.active || !changed || typeof document === 'undefined') return;
    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current as unknown as HTMLElement | null;
      if (
        !panel?.isConnected ||
        document.activeElement !== document.body ||
        hasOpenFloatingSurface() ||
        !isTopmostOverlayLayer(layer)
      )
        return;
      const row =
        pane !== 'page' && page
          ? tabbablesWithin(panel).find((item) => item.dataset.bloomSettingsPage === page)
          : null;
      if (row) row.focus();
      else initialFocusWithin(panel).focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [active, layer, pane, page, panelRef]);
  return null;
}
