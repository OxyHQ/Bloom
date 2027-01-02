import type { AvatarRect } from './types';

export { measureWindow as measureAvatar } from '../layout/measure-window';

/** The box and size at `progress` (0…1) of a flight; `arc` bows it above the straight line. */
export function avatarFlightPoint(
  from: AvatarRect,
  to: AvatarRect,
  progress: number,
  arc: boolean,
) {
  'worklet';
  const t = arc ? progress * progress * (3 - 2 * progress) : progress;
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const control = {
    x: from.x + (to.x - from.x) * 0.3,
    y: Math.min(from.y, to.y) - Math.min(110, distance * 0.22),
  };
  return {
    x: arc
      ? (1 - t) ** 2 * from.x + 2 * (1 - t) * t * control.x + t * t * to.x
      : from.x + (to.x - from.x) * t,
    y: arc
      ? (1 - t) ** 2 * from.y + 2 * (1 - t) * t * control.y + t * t * to.y
      : from.y + (to.y - from.y) * t,
    width: from.width + (to.width - from.width) * t,
    height: from.height + (to.height - from.height) * t,
  };
}

/** A landing that shrinks to a `size` square at the centre of the target: for an avatar that merges into another. */
export function centeredLanding(size: number) {
  return (target: AvatarRect): AvatarRect => ({
    x: target.x + (target.width - size) / 2,
    y: target.y + (target.height - size) / 2,
    width: size,
    height: size,
  });
}
