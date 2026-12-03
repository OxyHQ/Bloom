import { type FC, memo, useMemo } from 'react';

import {
  AvatarGroupFramesContext,
  createAvatarGroupFrames,
} from '../agent-avatar/avatar-group-frames';
import { AvatarGroupBase } from './AvatarGroupBase';
import { renderLocalAvatarGroupMask } from './AvatarGroupLocalMask';
import type { AvatarGroupProps } from './types';

/**
 * Native `AvatarGroup` — {@link Avatar}s arranged as a horizontal facepile
 * (`stack`), an adjacent `row`, or a 2D magnetic `cluster`, with a trailing
 * `+N` overflow chip. See `layout` in {@link AvatarGroupProps}.
 *
 * Hover behavior is web-only; on native the `hoverCard` / `renderItemAction`
 * props are accepted for API parity but intentionally do nothing (no hover on
 * touch devices). The web fork (`AvatarGroup.web.tsx`) wires up the hover card.
 */
const AvatarGroupComponent: FC<AvatarGroupProps> = (props) => {
  const frames = useMemo(createAvatarGroupFrames, []);
  return (
    <AvatarGroupFramesContext value={frames}>
      <AvatarGroupBase {...props} renderLocalMask={renderLocalAvatarGroupMask} />
    </AvatarGroupFramesContext>
  );
};

export const AvatarGroup = memo(AvatarGroupComponent);
AvatarGroup.displayName = 'AvatarGroup';
