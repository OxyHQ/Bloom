import type { EdgeInsets } from 'react-native-safe-area-context';
import type { Box } from './quick-hold';

export const FACE = 48;
export const GAP = 8;
const EDGE = 10;
const OFFSET = 6;

/** Center the leading option on the pressed action. Prefer above the hand,
 * flip at the top and wrap before shrinking a touch target in split view. */
export function recipientLayout(
  trigger: Box,
  count: number,
  viewport: { width: number; height: number },
  safe: EdgeInsets,
  rtl: boolean,
) {
  const step = FACE + GAP;
  const available = viewport.width - safe.left - safe.right - EDGE * 2;
  const columns = Math.min(count, Math.max(1, Math.floor((available - GAP) / step)));
  const width = columns * step + GAP;
  const height = Math.ceil(count / columns) * step + GAP;
  const center = trigger.x + trigger.width / 2;
  const leading = GAP + FACE / 2;
  const left = Math.max(
    safe.left + EDGE,
    Math.min(
      center - (rtl ? width - leading : leading),
      viewport.width - width - safe.right - EDGE,
    ),
  );
  const above = trigger.y - height - OFFSET;
  const top = Math.max(
    safe.top + EDGE,
    Math.min(
      above >= safe.top + EDGE ? above : trigger.y + trigger.height + OFFSET,
      viewport.height - height - safe.bottom - EDGE,
    ),
  );
  return { start: rtl ? viewport.width - width - left : left, top, width, height };
}
