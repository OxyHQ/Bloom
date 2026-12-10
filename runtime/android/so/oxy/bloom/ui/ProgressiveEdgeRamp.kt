// The lengths of src/design-tokens/progressive-edge.ts (the web's toolbar edges).
package so.oxy.bloom.ui

/** A toolbar edge's ramp (ADR 0015: a plain gradient of the surface, no blur): the top edge's `min(48, its box)`, the bottom's 72 above it. */
internal object ProgressiveEdgeRamp {
  const val lengthDp = 48f
  const val bottomLengthDp = 72f
}
