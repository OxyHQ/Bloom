import {
  PROGRESSIVE_EDGE_LENGTH,
  PROGRESSIVE_EDGE_RADIUS,
  PROGRESSIVE_EDGE_STOPS,
  PROGRESSIVE_TOP_EDGE_STOPS,
} from '../src/design-tokens/progressive-edge';

const positions = PROGRESSIVE_EDGE_STOPS.map(([position]) => position);
const opacity = PROGRESSIVE_EDGE_STOPS.map(([, alpha]) => alpha);
// The reading foreground disappears into the wallpaper. The convolution contributes
// only between the two fully resolved endpoints, with its peak halfway through.
const transitionColors = opacity.map((a) => Math.round(4 * a * (1 - a) * 255) << 24);
// The top toolbar's edge lives inside its own box (no tail) on a smoothstep: its own stops, the bottom's untouched.
const topPositions = PROGRESSIVE_TOP_EDGE_STOPS.map(([position]) => position);
const topCovered = PROGRESSIVE_TOP_EDGE_STOPS.map(([, alpha]) => alpha);
const topTransitionColors = topCovered.map((a) => Math.round(4 * a * (1 - a) * 255) << 24);
const notice = '// Generated from src/design-tokens/progressive-edge.ts.';

function kotlinRamp(packageName: string): string {
  return `${notice}
package ${packageName}

internal object ProgressiveEdgeRamp {
  const val lengthDp = ${PROGRESSIVE_EDGE_LENGTH}f
  const val radiusDp = ${PROGRESSIVE_EDGE_RADIUS}f
  val stops = floatArrayOf(${positions.map((x) => x + 'f').join(', ')})
  val transitionColors = intArrayOf(${transitionColors.join(', ')})
  val colors = intArrayOf(${opacity.map((x) => (Math.round(x * 255) << 24).toString()).join(', ')})
  // The top toolbar's edge: no tail past its row, a smoothstep ramp inside its box. [topCovered] is how much of the
  // reading content the toolbar covers at each of [topStops] (1 at the screen's top, 0 at the row's foot).
  val topStops = floatArrayOf(${topPositions.map((x) => x + 'f').join(', ')})
  val topCovered = floatArrayOf(${topCovered.map((x) => x + 'f').join(', ')})
  val topTransitionColors = intArrayOf(${topTransitionColors.join(', ')})
}
`;
}

export function nativeProgressiveEdgeFiles(): Record<string, string> {
  return {
    'android/src/main/java/so/oxy/bloom/ProgressiveEdgeRamp.kt': kotlinRamp('so.oxy.bloom'),
    'packages/bloom-language-compiler/crates/native/runtime/android/so/oxy/bloom/ui/ProgressiveEdgeRamp.kt':
      kotlinRamp('so.oxy.bloom.ui'),
    'ios/progressive-blur/BloomProgressiveEdgeRamp.h': `${notice}
#import <CoreGraphics/CoreGraphics.h>

static const CGFloat BloomProgressiveEdgeLength = ${PROGRESSIVE_EDGE_LENGTH};
static const CGFloat BloomMaskStops[] = {${positions.join(', ')}};
static const CGFloat BloomMaskGrayAlpha[] = {${opacity.flatMap((x) => [0, x]).join(', ')}};
`,
  };
}
