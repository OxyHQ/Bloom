import { VECTOR_AVATAR_VIEWBOX } from '../agent-avatar/vector-viewbox';

export type AvatarGroupMaskCell = {
  silhouetteId?: string;
  maskId: string;
  x: number;
  y: number;
  diameter: number;
  inner: number;
};

const [viewX = 0, viewY = 0, viewWidth = 1] = VECTOR_AVATAR_VIEWBOX.split(' ').map(Number);
const innerX = (cell: AvatarGroupMaskCell) => cell.x + (cell.diameter - cell.inner) / 2;
const innerY = (cell: AvatarGroupMaskCell) => cell.y + (cell.diameter - cell.inner) / 2;

type Punch =
  | { kind: 'circle'; id: string; x: number; y: number; radius: number }
  | {
      kind: 'silhouette';
      id: string;
      silhouetteId: string;
      transform: string;
      strokeWidth: number;
    };

export function avatarGroupMaskGeometry(cells: AvatarGroupMaskCell[], index: number, gap: number) {
  const lower = cells[index];
  if (!lower || index === 0) return null;
  const lowerScale = lower.silhouetteId ? viewWidth / lower.inner : 1;
  const lowerX = lower.silhouetteId ? viewX : 0;
  const lowerY = lower.silhouetteId ? viewY : 0;
  const punches = cells.slice(0, index).flatMap<Punch>((upper) => {
    const dx = innerX(upper) - innerX(lower);
    const dy = innerY(upper) - innerY(lower);
    // The drawing is clipped to its own square. A distant member cannot punch a hole.
    if (dx >= lower.inner + gap || dx + upper.inner + gap <= 0) return [];
    if (dy >= lower.inner + gap || dy + upper.inner + gap <= 0) return [];
    const x = lowerX + dx * lowerScale;
    const y = lowerY + dy * lowerScale;
    if (!upper.silhouetteId) {
      const radius = (upper.inner * lowerScale) / 2;
      return [
        {
          kind: 'circle' as const,
          id: upper.maskId,
          x: x + radius,
          y: y + radius,
          radius: radius + gap * lowerScale,
        },
      ];
    }
    const scale = (upper.inner / viewWidth) * lowerScale;
    return [
      {
        kind: 'silhouette' as const,
        id: upper.maskId,
        silhouetteId: upper.silhouetteId,
        transform: `translate(${x} ${y}) scale(${scale}) translate(${-viewX} ${-viewY})`,
        strokeWidth: (gap * 2 * viewWidth) / upper.inner,
      },
    ];
  });
  return {
    id: lower.maskId,
    x: lowerX,
    y: lowerY,
    extent: lower.inner * lowerScale,
    punches,
  };
}
