import { avatarViewBox } from './vector-viewbox';
import { svgA11yProps } from '../styles/svg-a11y';
import { useSvgIdPrefix } from '../styles/svg-id';
import { Platform, View } from 'react-native';
import { AvatarSilhouetteContext, AvatarSnapshotObserver } from './context';
import { AvatarGroupFramesContext, usePublishAvatarSilhouette } from './avatar-group-frames';
import { memo, useContext, useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { haloSurfaceStyle, vectorSilhouettePath, withHalo } from './vector-halo';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';
import type { AgentAvatarProps } from './types';
import type { VectorFrame } from './vector-types';

type Props = Pick<
  AgentAvatarProps,
  'size' | 'style' | 'testID' | 'onReady' | 'accessibilityLabel' | 'label' | 'halo'
> & { frame?: VectorFrame; bodyColor?: string };
/** Offline projected portrait: no asset fetch, animation clock or runtime canvas. */
function StaticPortrait({ frame: plain, size = 64, bodyColor, onReady, halo, ...props }: Props) {
  const haloColor = halo?.color;
  const haloWidth = halo?.width;
  const frame = useMemo(
    () =>
      plain && haloColor !== undefined && haloWidth
        ? withHalo(plain, size, { color: haloColor, width: haloWidth })
        : plain,
    [plain, size, haloColor, haloWidth],
  );
  const host = useRef<ComponentRef<typeof View> | null>(null);
  const svg = useRef<Svg | null>(null);
  const observe = useContext(AvatarSnapshotObserver);
  const silhouette = useContext(AvatarSilhouetteContext);
  const groupFrames = useContext(AvatarGroupFramesContext);
  usePublishAvatarSilhouette(groupFrames, silhouette?.outlineId, frame);
  useEffect(() => {
    observe?.(async () => {
      if (Platform.OS === 'web') {
        const element = (host.current as unknown as HTMLElement | null)?.querySelector('svg');
        return element
          ? {
              uri:
                'data:image/svg+xml;charset=utf-8,' +
                encodeURIComponent(new XMLSerializer().serializeToString(element)),
            }
          : null;
      }
      return svg.current
        ? new Promise((resolve) =>
            svg.current!.toDataURL((data) => resolve({ uri: 'data:image/png;base64,' + data })),
          )
        : null;
    });
    return () => observe?.(null);
  }, [observe]);
  const prefix = useSvgIdPrefix('bloom-vector');
  const ready = useRef(false);
  useEffect(() => {
    if (frame && !ready.current) {
      ready.current = true;
      onReady?.();
    }
  }, [frame, onReady]);
  const paths = frame?.paths.map((path) => (
    <Path
      key={path.id}
      d={path.d}
      fill={bodyColor ?? path.fill}
      opacity={path.opacity}
      fillOpacity={path.fillOpacity}
      fillRule="nonzero"
      stroke={path.stroke}
      strokeWidth={path.stroke ? (path.strokeWidth ?? 1.5) : undefined}
      clipPath={path.clip !== undefined ? `url(#${prefix}-${path.id})` : undefined}
    />
  ));
  return (
    <View
      ref={host}
      {...(Platform.OS === 'web' ? { dataSet: { bloomVectorPortrait: '' } } : {})}
      style={[{ width: size, height: size }, props.style]}
      testID={props.testID}
      accessible={props.accessibilityLabel !== ''}
      accessibilityRole="image"
      accessibilityLabel={(props.accessibilityLabel ?? props.label) || undefined}
    >
      {frame ? (
        <Svg
          ref={svg}
          width={haloSurfaceStyle(size, halo).width}
          height={haloSurfaceStyle(size, halo).height}
          style={halo ? haloSurfaceStyle(size, halo) : undefined}
          viewBox={avatarViewBox(frame.viewBox)}
          {...svgA11yProps()}
        >
          <Defs>
            {silhouette?.maskDefinition}
            {!groupFrames && silhouette?.outlineId ? (
              <Path id={silhouette.outlineId} d={vectorSilhouettePath(frame)} />
            ) : null}
            {frame.paths
              .filter((path) => path.clip !== undefined)
              .map((path) => (
                <ClipPath
                  key={path.id}
                  id={`${prefix}-${path.id}`}
                  {...{ clipPathUnits: 'userSpaceOnUse' }}
                >
                  <Path d={path.clip} />
                </ClipPath>
              ))}
          </Defs>
          {silhouette?.maskId ? <G mask={`url(#${silhouette.maskId})`}>{paths}</G> : paths}
        </Svg>
      ) : null}
    </View>
  );
}

/** Geometry-only previews ignore recipe/animation props passed through shared callers. */
export const VectorStaticPortrait = memo(
  StaticPortrait,
  (a, b) =>
    a.frame === b.frame &&
    a.bodyColor === b.bodyColor &&
    a.size === b.size &&
    a.halo?.color === b.halo?.color &&
    a.halo?.width === b.halo?.width &&
    a.style === b.style &&
    a.testID === b.testID &&
    a.onReady === b.onReady &&
    a.accessibilityLabel === b.accessibilityLabel &&
    a.label === b.label,
);
