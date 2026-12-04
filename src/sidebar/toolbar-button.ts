import { BUTTON_GEOMETRY, BUTTON_TOUCH_TARGET } from '../button/shared';
import { IS_WEB } from '../styles/platform';

const compact = {
  appearance: 'outline',
  tone: 'neutral',
  size: 'md',
  style: { width: '100%', height: BUTTON_GEOMETRY.md.height },
} as const;
const nativeTouch = {
  ...compact,
  style: { ...compact.style, height: BUTTON_TOUCH_TARGET },
} as const;

/** Search and its sibling actions share one material and one target. On touch web Button
 * draws the control inside its own 44px target. Native uses the whole toolbar height. */
export function sidebarToolbarButton(touch: boolean) {
  return touch && !IS_WEB ? nativeTouch : compact;
}
