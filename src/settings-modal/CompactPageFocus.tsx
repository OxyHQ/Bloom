import { type ComponentRef, type RefObject, useEffect, useRef } from 'react';
import type { View } from 'react-native';

import { hasOpenFloatingSurface } from '../floating/escape-stack';
import { useOverlayLayerContext } from '../overlay/Overlay';
import { initialFocusWithin, tabbablesWithin } from '../overlay/modal-keyboard';
import { isTopmostOverlayLayer } from '../overlay/stack';

/**
 * Enter and exit belong to ModalKeyboard. Inside a compact dialog the focused
 * row (or Back button) unmounts when the pane changes, leaving focus on body.
 * Give it to the new page or the row that opened it, unless its content or a
 * child overlay has already taken focus.
 */
export function CompactPageFocus({
  active,
  page,
  panelRef,
}: {
  active: boolean;
  page?: string;
  panelRef: RefObject<ComponentRef<typeof View> | null>;
}) {
  const layer = useOverlayLayerContext();
  const previous = useRef({ active, page });
  useEffect(() => {
    const before = previous.current;
    previous.current = { active, page };
    if (!active || !before.active || before.page === page || typeof document === 'undefined')
      return;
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
        !page && before.page
          ? tabbablesWithin(panel).find((item) => item.dataset.bloomSettingsPage === before.page)
          : null;
      if (row) row.focus();
      else initialFocusWithin(panel).focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [active, layer, page, panelRef]);
  return null;
}
