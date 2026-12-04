import { PROGRESSIVE_EDGE_STOPS } from '../src/design-tokens/progressive-edge';

const positions = PROGRESSIVE_EDGE_STOPS.map(([position]) => position);
const opacity = PROGRESSIVE_EDGE_STOPS.map(([, alpha]) => alpha);
const notice = '// Generated from src/design-tokens/progressive-edge.ts.';

function kotlinRamp(packageName: string): string {
  return `${notice}
package ${packageName}

internal object ProgressiveEdgeRamp {
  val stops = floatArrayOf(${positions.map((x) => x + 'f').join(', ')})
  val colors = intArrayOf(${opacity.map((x) => (Math.round(x * 255) << 24).toString()).join(', ')})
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

static const CGFloat BloomMaskStops[] = {${positions.join(', ')}};
static const CGFloat BloomMaskGrayAlpha[] = {${opacity.flatMap((x) => [0, x]).join(', ')}};
`,
  };
}
