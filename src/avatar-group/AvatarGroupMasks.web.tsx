import { avatarGroupMaskGeometry, type AvatarGroupMaskCell } from './mask-geometry';

/** The masks live in the lower avatar's SVG coordinates, even when that avatar is a photo. */
export function renderAvatarGroupMasks(cells: AvatarGroupMaskCell[], gap: number) {
  return (
    <svg width={0} height={0} aria-hidden="true" style={{ position: 'absolute' }}>
      <defs>
        {cells.map((_, index) => {
          const geometry = avatarGroupMaskGeometry(cells, index, gap);
          if (!geometry) return null;
          const { id, x, y, extent, punches } = geometry;
          return (
            <mask
              key={id}
              id={id}
              x={x}
              y={y}
              width={extent}
              height={extent}
              maskUnits="userSpaceOnUse"
              maskContentUnits="userSpaceOnUse"
              style={{ maskType: 'luminance' }}
            >
              <rect x={x} y={y} width={extent} height={extent} fill="white" />
              {punches.map((punch) =>
                punch.kind === 'circle' ? (
                  <circle key={punch.id} cx={punch.x} cy={punch.y} r={punch.radius} fill="black" />
                ) : (
                  <use
                    key={punch.id}
                    href={`#${punch.silhouetteId}`}
                    transform={punch.transform}
                    fill="black"
                    stroke="black"
                    strokeWidth={punch.strokeWidth}
                    strokeLinejoin="round"
                  />
                ),
              )}
            </mask>
          );
        })}
      </defs>
    </svg>
  );
}
