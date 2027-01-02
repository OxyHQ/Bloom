import type { ReactNode } from 'react';
import { ClipPath, Defs, G, Rect } from 'react-native-svg';
import { useSvgIdPrefix } from '../../styles/svg-id';

interface SeriesRevealProps {
  width: number;
  height: number;
  visibleWidth: number;
  children: ReactNode;
}

/**
 * Android can keep the first (empty) path when only a Rect inside Defs
 * changes. Move a fixed clip on the painted group and countertranslate
 * its contents so the data stays aligned with the axes and scrubber.
 * Settled and reduced-motion charts need no mask.
 */
export function SeriesReveal({ width, height, visibleWidth, children }: SeriesRevealProps) {
  const id = useSvgIdPrefix('bloom-series');
  const hidden = Math.max(0, width - Math.max(0, visibleWidth));
  const moving = hidden > 0;
  // SVG accepts a translation matrix on both platforms. The translateX
  // shorthand also leaks onto the DOM as an unsupported attribute.
  return (
    <>
      {moving ? (
        <Defs>
          <ClipPath id={id}>
            <Rect width={width} height={height} />
          </ClipPath>
        </Defs>
      ) : null}
      <G
        clipPath={moving ? `url(#${id})` : undefined}
        transform={moving ? [1, 0, 0, 1, -hidden, 0] : undefined}
      >
        <G transform={moving ? [1, 0, 0, 1, hidden, 0] : undefined}>{children}</G>
      </G>
    </>
  );
}
