// Bloom's `TrustBadge` (src/trust-badge/TrustBadge.tsx) on Compose: the check-seal beside a
// person's name, tinted and shaped by the account's reputation level, as React Native draws it.
package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlin.math.floor

/** The highest level: the verified blue (`TRUST_MAX_LEVEL`). */
internal const val TRUST_MAX_LEVEL = 4

/** The colour of level 4 in both modes (`TRUST_BLUE`, `#0095F6`). */
internal val TrustBlue = Color(0xFF0095F6)

/** Share of the mark's side the seal takes; the rest is room for the level 4 ring (`SEAL_SHARE`). */
private const val SEAL_SHARE = 0.84

/** JavaScript's `Math.round`: halves round up, toward positive infinity. */
private fun jsRound(x: Double): Double = floor(x + 0.5)

/** `clampTrustLevel`: any number rounded and clamped to 0..4; a non-finite one is 0. */
internal fun clampTrustLevel(level: Number): Int {
  val d = level.toDouble()
  if (!d.isFinite()) return 0
  return jsRound(d).coerceIn(0.0, TRUST_MAX_LEVEL.toDouble()).toInt()
}

/** The mark's side in points (`TRUST_BADGE_SIZE`): `xs` 14, `sm` 16, `md` 18, `lg` 22. */
internal fun trustBadgeSide(size: ControlSize): Int = when (size) {
  ControlSize.xs -> 14
  ControlSize.sm -> 16
  ControlSize.md -> 18
  ControlSize.lg -> 22
}

/**
 * Bloom's `mixColors(base, top, alpha)`: each sRGB channel `round(top * alpha + base * (1 - alpha))`
 * in 0..255, opaque (as Bloom's `rgb(…)` is). Not Compose's `lerp`, which mixes in Oklab.
 */
internal fun mixColors(base: Color, top: Color, alpha: Double): Color {
  fun ch(x: Float, y: Float): Int = jsRound(y * 255.0 * alpha + x * 255.0 * (1 - alpha)).toInt().coerceIn(0, 255)
  return Color(ch(base.red, top.red), ch(base.green, top.green), ch(base.blue, top.blue))
}

/**
 * `trustBadgeColor`: the theme's secondary text grey (`textSecondary`, the language's `.muted`) at
 * level 1, stepping in thirds toward the verified blue, which is exactly `#0095F6` at level 4.
 */
internal fun trustBadgeColor(level: Int, textSecondary: Color): Color {
  val clamped = level.coerceIn(1, TRUST_MAX_LEVEL)
  if (clamped == TRUST_MAX_LEVEL) return TrustBlue
  return mixColors(textSecondary, TrustBlue, (clamped - 1).toDouble() / (TRUST_MAX_LEVEL - 1))
}

/** `TRUST_BADGE_MESSAGES.level`: "Trust level N of 4", in the locale's language (Bloom's catalogs). */
internal fun trustBadgeLabel(level: Int, locale: String): String {
  val max = TRUST_MAX_LEVEL
  return when (locale.substringBefore('-').substringBefore('_').lowercase()) {
    "es" -> "Nivel de confianza $level de $max"
    "de" -> "Vertrauensstufe $level von $max"
    "ca" -> "Nivell de confiança $level de $max"
    "pt" -> "Nível de confiança $level de $max"
    "it" -> "Livello di fiducia $level di $max"
    "zh" -> "信任等级 $level/$max"
    "bn" -> "বিশ্বাস স্তর $max এর মধ্যে $level"
    "hi" -> "विश्वास स्तर $max में से $level"
    "fr" -> "Niveau de confiance $level sur $max"
    "ru" -> "Уровень доверия $level из $max"
    "ar" -> "مستوى الثقة $level من $max"
    "id" -> "Tingkat kepercayaan $level dari $max"
    "ja" -> "信頼レベル $level / $max"
    "tr" -> "Güven düzeyi $level / $max"
    else -> "Trust level $level of $max"
  }
}

/** A glyph of the 24-point Remix set, `seal` px wide, centred in the draw scope. */
private fun DrawScope.drawSeal(icon: IconData, seal: Float, color: Color) {
  val inset = (size.width - seal) / 2f
  translate(inset, inset) {
    val s = seal / icon.width
    scale(s, s, pivot = Offset.Zero) {
      for (p in icon.parsed) drawPath(p, color)
    }
  }
}

/**
 * The check-seal next to a person's name, tinted by the account's reputation level (1 grey to 4
 * the verified blue). Level 0 draws nothing. The shape steps with the level too, so colour is
 * never the only signal:
 *
 *   1  outlined seal
 *   2  outlined seal over a pale fill (the fill at opacity 0.3)
 *   3  solid seal
 *   4  solid seal inside a 1-point ring of the colour, the size of the box
 *
 * The box is the size's side; the seal `round(side * 0.84)` of it. It is an image named "Trust
 * level N of 4" (`label` replaces the name); `onPress` makes it a button, whose tap the row
 * around it does not get.
 */
@Composable
fun TrustBadge(
  level: Number,
  size: ControlSize = ControlSize.md,
  label: String? = null,
  onPress: (() -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  val clamped = clampTrustLevel(level)
  if (clamped == 0) return
  val side = trustBadgeSide(size)
  val sealSide = jsRound(side * SEAL_SHARE).toFloat()
  val color = trustBadgeColor(clamped, Colors.muted)
  val name = label ?: trustBadgeLabel(clamped, Environment.localeIdentifier)
  val box = modifier.size(side.dp)
  val drawn = if (onPress == null) {
    box.semantics {
      contentDescription = name
      role = Role.Image
    }
  } else {
    box.semantics { contentDescription = name }.clickable(
      interactionSource = null,
      indication = null,
      role = Role.Button,
      onClick = onPress,
    )
  }
  Canvas(drawn) {
    val sealPx = sealSide.dp.toPx()
    when (clamped) {
      1 -> drawSeal(Icons.verifiedBadgeLine, sealPx, color)
      2 -> {
        drawSeal(Icons.verifiedBadgeFill, sealPx, color.copy(alpha = 0.3f))
        drawSeal(Icons.verifiedBadgeLine, sealPx, color)
      }
      else -> drawSeal(Icons.verifiedBadgeFill, sealPx, color)
    }
    if (clamped == TRUST_MAX_LEVEL) {
      // React Native's 1-point border, drawn inside the box: its stroke's centre half a point in.
      val stroke = 1.dp.toPx()
      drawCircle(color, radius = this.size.minDimension / 2f - stroke / 2f, style = Stroke(width = stroke))
    }
  }
}
