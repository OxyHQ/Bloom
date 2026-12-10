package so.oxy.bloom.glassmenu.render

/** A glass's body (`GlassTokens`, spec.glass): what is behind it saturated, its luminance lifted from [black] to [white], a bright backdrop held back by [rollOff]. */
class GlassRecipe(
  val saturation: Float,
  val black: Float,
  val white: Float,
  val rollOff: Float,
)
