import { BUTTON_GEOMETRY } from '../button/shared';
import type { NoteEditorToolbarProps } from './types';

/** Default icon-only widths. The live toolbar also accounts for touch and density. */
export const TOOLBAR_ITEM_SIZE: Record<NonNullable<NoteEditorToolbarProps['size']>, number> = {
  md: BUTTON_GEOMETRY.md.height,
  sm: BUTTON_GEOMETRY.sm.height,
};

/** The group paints its edge inside the frame, taking no extra layout width. */
export const TOOLBAR_GROUP_BORDER = 0;

/** The 1px hairline `Button.Group` draws BETWEEN items (never at the ends). */
export const TOOLBAR_DIVIDER = 1;
