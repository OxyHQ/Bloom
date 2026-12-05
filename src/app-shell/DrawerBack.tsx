import { Pressable } from 'react-native';
import type { DrawerBackProps } from './drawer-back-types';

/**
 * Everywhere except the native hosts (Metro picks `DrawerBack.native.tsx` there): the drawer's
 * back control is an ordinary press. The native reveal gesture has no web counterpart.
 */
export function DrawerBack({
  open: _open,
  reveal: _reveal,
  reducedMotion: _reducedMotion,
  onCommit: _onCommit,
  onClosed: _onClosed,
  ...press
}: DrawerBackProps) {
  return <Pressable {...press} />;
}
