import type { ViewStyle } from 'react-native';

export const BAR_RADIUS = 24;
export const BAR_PADDING = 6;
export const CONTROL_SIZE = 36;
export const CHAT_DISC_SIZE = 44;
export const CHAT_FIELD_RADIUS = CHAT_DISC_SIZE / 2;
export const CHAT_INSET = (CHAT_DISC_SIZE - CONTROL_SIZE) / 2;

export const chatFieldSlot = {
  flexGrow: 1,
  flexShrink: 1,
  minWidth: 0,
  minHeight: CONTROL_SIZE,
  justifyContent: 'center',
  paddingLeft: 6,
  paddingRight: 6,
} satisfies ViewStyle;

/** Sized to the buttons' touch row; only additional lines grow the capsule. */
export const separatedChatFieldSlot = {
  ...chatFieldSlot,
  minHeight: CHAT_DISC_SIZE,
  alignSelf: 'stretch',
  paddingVertical: CHAT_INSET,
} satisfies ViewStyle;
