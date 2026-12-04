import type { ComponentProps } from 'react';
import { Pressable } from 'react-native';

export function DrawerBack({
  open: _open,
  reveal: _reveal,
  reducedMotion: _reducedMotion,
  onCommit: _onCommit,
  onClosed: _onClosed,
  ...press
}: ComponentProps<typeof import('./DrawerBack').DrawerBack>) {
  return <Pressable {...press} />;
}
