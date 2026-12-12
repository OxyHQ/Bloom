// `SocialButton("oxy")` on Compose: a provider's sign-in button, the DOM's `social-button.ts` one to one. The provider's mark and
// "Continue with Oxy" on Bloom's button geometry (the control's height, 12 in from each side at `md`, 10 at `sm`), 300 wide at
// `md` and 250 at `sm`, the mark 18 or 16 and 8 from the label.
//
//   colorful  filled with the provider's colour, its mark and label white; a provider with none (Google, Oxy) is the accent button.
//   black     the same in near-black.
//   white     the outlined neutral button with the provider's full-colour mark (a one-colour mark in its colour where it has none).
//
// Oxy's mark is two-tone: the mark in the glyph's colour, its letters in the button's fill (white on the outlined one).
package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** `.style(…)` of a `SocialButton`: the provider's fill, near-black, or the outlined button with the full-colour mark. */
enum class SocialButtonStyle { colorful, black, white }

/** `.intent(…)`: the label's verb, "Continue with", "Sign in with", "Sign up with". */
enum class SocialIntent { `continue`, signIn, signUp }

/** The marks drawn white on a dark theme (black marks that would vanish on it). */
private val INVERTED_ON_DARK = setOf("apple", "github", "x")

/**
 * `SocialButton(brand, title)`: [brand] a provider (`"oxy"`, `"google"`, `"apple"`, `"github"`…), [title] the label in place of the
 * [intent]'s phrase. [iconOnly] draws a circle with the mark alone (the label its name), [fullWidth] fills the width, [link] is opened
 * after [onPress] (an OAuth start is a navigation).
 */
@Composable @androidx.compose.ui.UiComposable
fun SocialButton(
  brand: String,
  title: String? = null,
  onPress: (() -> Unit)? = null,
  size: ControlSize = ControlSize.md,
  style: SocialButtonStyle = SocialButtonStyle.colorful,
  intent: SocialIntent = SocialIntent.`continue`,
  iconOnly: Boolean = false,
  fullWidth: Boolean = false,
  link: String? = null,
  disabled: Boolean = false,
  modifier: Modifier = Modifier,
) {
  val provider = socialProviders[brand]
  val brandLabel = provider?.label ?: brand
  val fill = provider?.brand?.let { Color(it) }
  val small = size == ControlSize.sm || size == ControlSize.xs
  val h = if (small) 32.dp else 36.dp
  val width = if (small) 250.dp else 300.dp
  val padX = if (small) 10.dp else 12.dp
  val glyph = if (small) 16.dp else 18.dp
  val phrase = when (intent) {
    SocialIntent.`continue` -> "Continue with $brandLabel"
    SocialIntent.signIn -> "Sign in with $brandLabel"
    SocialIntent.signUp -> "Sign up with $brandLabel"
  }
  val label = title ?: phrase
  val outlined = style == SocialButtonStyle.white
  // The button's fill and label: the outlined neutral button (`outline`), the provider's colour or near-black, else the accent.
  val body: Color? = when {
    outlined -> null
    style == SocialButtonStyle.black -> Color(0xFF0A0A0A)
    fill != null -> fill
    else -> Colors.primary
  }
  val ink = when {
    outlined -> Colors.foreground
    style == SocialButtonStyle.black || fill != null -> Color.White
    else -> Colors.onPrimary
  }
  val markInk = if (outlined) (fill ?: Colors.primary) else ink
  val uri = LocalUriHandler.current
  val press: () -> Unit = {
    onPress?.invoke()
    if (link != null) runCatching { uri.openUri(link) }
  }
  val shape = RoundedCornerShape(50)
  val material = if (body == null) {
    Modifier.bloomMaterial(shape, fill = null).border(1.dp, Colors.border, shape)
  } else {
    Modifier.bloomMaterial(shape, body)
  }
  val geometry = when {
    iconOnly -> Modifier.size(h)
    fullWidth -> Modifier.fillMaxWidth().height(h)
    else -> Modifier.width(width).height(h)
  }
  Box(
    modifier.then(geometry).then(material)
      // A press of its own, or a link; a chain's `.onPress` is the modifier around it (`bloomOnPress`).
      .then(
        if (onPress == null && link == null) Modifier
        else Modifier.clickable(enabled = !disabled, interactionSource = null, indication = null, onClick = press),
      )
      .semantics {
        role = Role.Button
        if (iconOnly) contentDescription = label
        if (disabled) this.disabled()
      }
      .then(if (disabled) Modifier.alpha(0.5f) else Modifier),
    contentAlignment = Alignment.Center,
  ) {
    Row(
      Modifier.padding(horizontal = if (iconOnly) 0.dp else padX),
      horizontalArrangement = Arrangement.spacedBy(8.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      SocialMark(brand, glyph, outlined, markInk, letters = if (outlined) Color.White else (body ?: Colors.primary))
      if (!iconOnly) {
        BasicText(
          label,
          style = wholePx(Font.body.copy(color = ink, fontWeight = androidx.compose.ui.text.font.FontWeight.Medium)),
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
        )
      }
    }
  }
}

/** The provider's mark at [side]: Oxy's two-tone one, the full-colour one on the outlined button, else the one-colour glyph in [ink]. */
@Composable @androidx.compose.ui.UiComposable
private fun SocialMark(brand: String, side: Dp, outlined: Boolean, ink: Color, letters: Color) {
  if (brand == "oxy") {
    val parts = remember { listOf(OXY_MARK_OUTER, OXY_MARK_INNER, OXY_MARK_LETTERS).map { PathParser().parsePathString(it).toPath() } }
    val box = viewBox(OXY_MARK_VIEW_BOX)
    Canvas(Modifier.size(side)) {
      fitted(box) {
        drawPath(parts[0], ink)
        translate(465f, 188f) {
          clipRect(0f, 0f, 1427f, 1151f) {
            drawPath(parts[1], ink)
            drawPath(parts[2], letters)
          }
        }
      }
    }
    return
  }
  val logo = if (outlined) socialColorLogos[brand] else null
  if (logo != null) {
    val inverted = LocalDark.current && brand in INVERTED_ON_DARK
    val shapes = remember(brand) { logo.nodes.map { node -> node.d?.let { PathParser().parsePathString(it).toPath() } } }
    val box = viewBox(logo.viewBox)
    Canvas(Modifier.size(side)) {
      fitted(box) {
        logo.nodes.forEachIndexed { index, node ->
          val path = shapes[index]
          val gradient = node.gradient?.let { id -> logo.gradients.firstOrNull { it.id == id } }
          if (path != null) {
            val bounds = path.getBounds()
            when {
              inverted -> drawPath(path, Color.White)
              gradient != null -> drawPath(
                path,
                Brush.linearGradient(
                  colorStops = gradient.stops.map { (at, argb) -> at to Color(argb) }.toTypedArray(),
                  start = Offset(bounds.left + gradient.x1 * bounds.width, bounds.top + gradient.y1 * bounds.height),
                  end = Offset(bounds.left + gradient.x2 * bounds.width, bounds.top + gradient.y2 * bounds.height),
                ),
              )
              else -> drawPath(path, Color(node.fill))
            }
          } else {
            val c = node.circle ?: return@forEachIndexed
            drawCircle(Color(node.fill), radius = c[2], center = Offset(c[0], c[1]))
          }
        }
      }
    }
    return
  }
  val provider = socialProviders[brand] ?: return
  val path = remember(brand) { PathParser().parsePathString(provider.path).toPath() }
  val box = viewBox(provider.viewBox)
  Canvas(Modifier.size(side)) { fitted(box) { drawPath(path, ink) } }
}

/** A view box's four numbers (`min-x min-y width height`). */
private fun viewBox(text: String): List<Float> {
  val parts = text.trim().split(Regex("[ ,]+")).mapNotNull { it.toFloatOrNull() }
  return if (parts.size == 4 && parts[2] > 0f && parts[3] > 0f) parts else listOf(0f, 0f, 24f, 24f)
}

/** Draws [draw] in [box]'s coordinates, scaled to fit the canvas and centred, as an `<svg>` does. */
private inline fun DrawScope.fitted(box: List<Float>, crossinline draw: DrawScope.() -> Unit) {
  val s = minOf(size.width / box[2], size.height / box[3])
  translate((size.width - box[2] * s) / 2f - box[0] * s, (size.height - box[3] * s) / 2f - box[1] * s) {
    scale(s, s, pivot = Offset.Zero) { draw() }
  }
}
