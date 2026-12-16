// `AvatarPaint.bloom`'s on the web (and in a test): the runtime's own paint of an agent avatar (`agent-avatar-bav.ts`), the one
// mapping from an account colour to a body paint, so what an editor stores is what `AgentAvatar` draws.
import { avatarAccountPaint, avatarSkinColor } from '@oxy.so/bloom-language/dom';

export function avatarPaintSkin(hex: string): string {
  return avatarSkinColor(hex);
}

export function avatarPaintAccount(color: string): string | undefined {
  return avatarAccountPaint(color);
}
