import { useCallback, useContext, useSyncExternalStore } from 'react';
import { Circle, G, Mask, Path, Rect } from 'react-native-svg';
import { AvatarGroupFramesContext } from '../agent-avatar/avatar-group-frames';
import { avatarGroupMaskGeometry, type AvatarGroupMaskCell } from './mask-geometry';

const noSubscription = () => {};

function SilhouettePunch({
  outlineId,
  transform,
  strokeWidth,
}: {
  outlineId: string;
  transform: string;
  strokeWidth: number;
}) {
  const frames = useContext(AvatarGroupFramesContext);
  const subscribe = useCallback(
    (notify: () => void) => frames?.subscribe(outlineId, notify) ?? noSubscription,
    [frames, outlineId],
  );
  const read = useCallback(() => frames?.read(outlineId), [frames, outlineId]);
  const frame = useSyncExternalStore(subscribe, read, read);
  if (!frame) return null;
  return (
    <G transform={transform} opacity={frame.opacity}>
      <Path
        d={frame.d}
        fill="black"
        stroke="black"
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    </G>
  );
}

/** Paint the exact outlines of higher cells into the mask of a lower cell's own SVG. */
export function renderLocalAvatarGroupMask(
  cells: AvatarGroupMaskCell[],
  index: number,
  gap: number,
) {
  const geometry = avatarGroupMaskGeometry(cells, index, gap);
  if (!geometry) return null;
  const { id, x, y, extent, punches } = geometry;
  return (
    <Mask
      id={id}
      x={x}
      y={y}
      width={extent}
      height={extent}
      maskUnits="userSpaceOnUse"
      maskContentUnits="userSpaceOnUse"
      maskType="luminance"
    >
      <Rect x={x} y={y} width={extent} height={extent} fill="white" />
      {punches.map((punch) =>
        punch.kind === 'circle' ? (
          <Circle key={punch.id} cx={punch.x} cy={punch.y} r={punch.radius} fill="black" />
        ) : (
          <SilhouettePunch
            key={punch.id}
            outlineId={punch.silhouetteId}
            transform={punch.transform}
            strokeWidth={punch.strokeWidth}
          />
        ),
      )}
    </Mask>
  );
}
