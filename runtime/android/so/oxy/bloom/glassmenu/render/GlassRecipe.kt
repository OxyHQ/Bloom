package so.oxy.bloom.glassmenu.render

class GlassRecipe(
  val saturation: Float,
  val black: Float,
  val white: Float,
  val rollOff: Float,
  val fillAlpha: Float,
  val tint: Float = 0f,
  val tintAlpha: Float = 0f,
) {
  companion object {
    // A control's glass is Bloom's one glass (`GlassTokens`, spec.glass): its veil, the theme's background, is the trigger's tint.
    val ControlDark = GlassTokens.Dark
    val ControlLight = GlassTokens.Light
    // A menu's panel: the same body, its own veil.
    val MenuDark = GlassRecipe(ControlDark.saturation, ControlDark.black, ControlDark.white, .65f, 0f, tint = .042f, tintAlpha = .7f)
    val MenuLight = GlassRecipe(ControlLight.saturation, ControlLight.black, ControlLight.white, 0f, .2f, tint = .975f, tintAlpha = .5f)
  }
}
