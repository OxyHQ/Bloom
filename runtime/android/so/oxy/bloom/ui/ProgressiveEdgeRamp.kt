// Generated from src/design-tokens/progressive-edge.ts.
package so.oxy.bloom.ui

internal object ProgressiveEdgeRamp {
  const val lengthDp = 48f
  const val radiusDp = 12f
  val stops = floatArrayOf(0f, 0.2f, 0.5f, 0.8f, 1f)
  val transitionColors = intArrayOf(0, 1543503872, -16777216, -1560281088, 0)
  val colors = intArrayOf(-16777216, -436207616, -2147483648, 855638016, 0)
  // The top toolbar's edge: no tail past its row, a smoothstep ramp inside its box. [topCovered] is how much of the
  // reading content the toolbar covers at each of [topStops] (1 at the screen's top, 0 at the row's foot).
  val topStops = floatArrayOf(0f, 0.0625f, 0.125f, 0.1875f, 0.25f, 0.3125f, 0.375f, 0.4375f, 0.5f, 0.5625f, 0.625f, 0.6875f, 0.75f, 0.8125f, 0.875f, 0.9375f, 1f)
  val topCovered = floatArrayOf(1f, 0.9888f, 0.957f, 0.9077f, 0.8438f, 0.7681f, 0.6836f, 0.5933f, 0.5f, 0.4067f, 0.3164f, 0.2319f, 0.1563f, 0.0923f, 0.043f, 0.0112f, 0f)
  val topTransitionColors = intArrayOf(0, 184549376, 704643072, 1426063360, -2046820352, -1241513984, -587202560, -167772160, -16777216, -167772160, -587202560, -1241513984, -2030043136, 1426063360, 704643072, 184549376, 0)
}
