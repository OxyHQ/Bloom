import { render } from '@testing-library/react-native';
import { useContext } from 'react';
import { Circle, G, Mask, Path } from 'react-native-svg';
import {
  AvatarGroupFramesContext,
  createAvatarGroupFrames,
  usePublishAvatarSilhouette,
} from '../../agent-avatar/avatar-group-frames';
import { AvatarSilhouetteContext } from '../../agent-avatar/context';
import { VectorStaticPortrait } from '../../agent-avatar/VectorStaticPortrait';
import type { VectorFrame } from '../../agent-avatar/vector-types';
import { VECTOR_AVATAR_VIEWBOX } from '../../agent-avatar/vector-viewbox';
import { renderLocalAvatarGroupMask } from '../AvatarGroupLocalMask';
import type { AvatarGroupMaskCell } from '../mask-geometry';

const cells = [
  { maskId: 'photo', x: 0, y: 0, diameter: 40, inner: 36 },
  { maskId: 'front', silhouetteId: 'front-shape', x: 8, y: 5, diameter: 40, inner: 36 },
  { maskId: 'back', silhouetteId: 'back-shape', x: 16, y: 8, diameter: 40, inner: 36 },
] satisfies [AvatarGroupMaskCell, AvatarGroupMaskCell, AvatarGroupMaskCell];
const frame = (d: string): VectorFrame => ({
  viewBox: VECTOR_AVATAR_VIEWBOX,
  paths: [{ id: '0', d, fill: '#fff', opacity: 1, fillOpacity: 1 }],
});
const firstPose = frame('M0 0H60V60H0Z');
const secondPose = frame('M10 -10H70V60H0Z');

function UpperAvatar({ pose }: { pose: VectorFrame }) {
  const frames = useContext(AvatarGroupFramesContext);
  usePublishAvatarSilhouette(frames, 'front-shape', pose, 0.75);
  return null;
}

it('uses the exact current pose in another native SVG and clears it when the upper avatar leaves', () => {
  const frames = createAvatarGroupFrames();
  const view = (pose?: VectorFrame) => (
    <AvatarGroupFramesContext value={frames}>
      {pose ? <UpperAvatar pose={pose} /> : null}
      <AvatarSilhouetteContext
        value={{
          outlineId: 'back-shape',
          maskId: 'back',
          maskDefinition: renderLocalAvatarGroupMask(cells, 2, 2),
        }}
      >
        <VectorStaticPortrait frame={firstPose} size={36} />
      </AvatarSilhouetteContext>
    </AvatarGroupFramesContext>
  );
  const result = render(view(firstPose));
  const blackPath = () =>
    result.UNSAFE_getAllByType(Path).find((path) => path.props.stroke === 'black');
  expect(result.UNSAFE_getByType(Mask).props).toMatchObject({ id: 'back', maskType: 'luminance' });
  expect(result.UNSAFE_getByType(Circle).props).toMatchObject({ fill: 'black', r: 120 });
  expect(result.UNSAFE_getAllByType(G).map((group) => group.props)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ transform: expect.stringContaining('translate('), opacity: 0.75 }),
      expect.objectContaining({ mask: 'url(#back)' }),
    ]),
  );
  expect(blackPath()?.props).toMatchObject({ d: firstPose.paths[0]?.d, strokeWidth: 24 });

  result.rerender(view(secondPose));
  expect(blackPath()?.props.d).toBe(secondPose.paths[0]?.d);
  result.rerender(view());
  expect(blackPath()).toBeUndefined();
  expect(result.UNSAFE_getByType(Circle).props.r).toBe(120);
});

it('gets real static silhouette paths from a portrait and draws them onto a lower round cell', () => {
  const frames = createAvatarGroupFrames();
  const photoBehindCharacter = [cells[1], cells[0]];
  const result = render(
    <AvatarGroupFramesContext value={frames}>
      <AvatarSilhouetteContext value={{ outlineId: 'front-shape' }}>
        <VectorStaticPortrait frame={secondPose} size={36} />
      </AvatarSilhouetteContext>
      {renderLocalAvatarGroupMask(photoBehindCharacter, 1, 2)}
    </AvatarGroupFramesContext>,
  );
  expect(result.UNSAFE_getByType(Mask).props.id).toBe('photo');
  const punch = result.UNSAFE_getAllByType(Path).find((path) => path.props.fill === 'black');
  expect(punch?.props).toMatchObject({ d: secondPose.paths[0]?.d, strokeWidth: 24 });
});
