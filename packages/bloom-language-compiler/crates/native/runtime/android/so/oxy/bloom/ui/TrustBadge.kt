// Bloom's `TrustBadge` (src/trust-badge/TrustBadge.tsx) on Compose: the check-seal beside a
// person's name, tinted by the account's reputation score, as React Native draws it.
package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlin.math.floor

/** The highest score: the verified blue (`TRUST_MAX_SCORE`). */
internal const val TRUST_MAX_SCORE = 100.0

/** The colour of score 100 in both modes (`TRUST_BLUE`, `#0095F6`). */
internal val TrustBlue = Color(0xFF0095F6)

/** JavaScript's `Math.round`: halves round up, toward positive infinity. */
private fun jsRound(x: Double): Double = floor(x + 0.5)

/** `clampTrustScore`: any number clamped to 0..100; a non-finite one is 0. */
internal fun clampTrustScore(score: Number): Double {
  val d = score.toDouble()
  if (!d.isFinite()) return 0.0
  return d.coerceIn(0.0, TRUST_MAX_SCORE)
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
internal fun trustMix(base: Color, top: Color, alpha: Double): Color {
  fun ch(x: Float, y: Float): Int = jsRound(y * 255.0 * alpha + x * 255.0 * (1 - alpha)).toInt().coerceIn(0, 255)
  return Color(ch(base.red, top.red), ch(base.green, top.green), ch(base.blue, top.blue))
}

/**
 * `trustBadgeColor`: the theme's secondary text grey (`textSecondary`, the language's `.muted`) at
 * score 1, blending linearly in sRGB toward the verified blue, which is exactly `#0095F6` at 100.
 */
internal fun trustBadgeColor(score: Double, textSecondary: Color): Color {
  val clamped = maxOf(1.0, clampTrustScore(score))
  if (clamped >= TRUST_MAX_SCORE) return TrustBlue
  return trustMix(textSecondary, TrustBlue, (clamped - 1) / (TRUST_MAX_SCORE - 1))
}

/** `TRUST_BADGE_MESSAGES.score`: "Trust level N of 100", in the locale's language (Bloom's catalogs). */
internal fun trustBadgeLabel(score: Long, locale: String): String {
  val max = TRUST_MAX_SCORE.toLong()
  return when (locale.substringBefore('-').substringBefore('_').lowercase()) {
    "ar" -> "مستوى الثقة $score من $max"
    "bn" -> "বিশ্বাস স্তর $max এর মধ্যে $score"
    "ca" -> "Nivell de confiança $score de $max"
    "de" -> "Vertrauensstufe $score von $max"
    "es" -> "Nivel de confianza $score de $max"
    "fr" -> "Niveau de confiance $score sur $max"
    "hi" -> "विश्वास स्तर $max में से $score"
    "id" -> "Tingkat kepercayaan $score dari $max"
    "it" -> "Livello di fiducia $score di $max"
    "ja" -> "信頼レベル $score / $max"
    "pt" -> "Nível de confiança $score de $max"
    "ru" -> "Уровень доверия $score из $max"
    "tr" -> "Güven düzeyi $score / $max"
    "zh" -> "信任等级 $score/$max"
    else -> "Trust level $score of $max"
  }
}

/**
 * `TrustBadge(score)`: the check-seal next to a person's name, tinted by the account's reputation
 * score (0..100): grey at 1, blending to the verified blue at 100. Score 0 draws nothing. One plain
 * solid seal (`RiVerifiedBadgeFill`, even-odd, so its check is cut out) filling the box, which is
 * the size's side. It is an image named "Trust level N of 100", N the rounded score (`label`
 * replaces the name); `onPress` makes it a button, whose tap the row around it does not get.
 */
@Composable
fun TrustBadge(
  score: Number,
  size: ControlSize = ControlSize.md,
  label: String? = null,
  onPress: (() -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  val clamped = clampTrustScore(score)
  if (clamped == 0.0) return
  val side = trustBadgeSide(size)
  val color = trustBadgeColor(clamped, Colors.muted)
  val name = label ?: trustBadgeLabel(jsRound(clamped).toLong(), Environment.localeIdentifier)
  val seal = remember {
    Icons.verifiedBadgeFill.parsed.map { p -> Path().apply { addPath(p); fillType = PathFillType.EvenOdd } }
  }
  val box = modifier.size(side.dp)
  val drawn = if (onPress == null) {
    box.semantics {
      contentDescription = name
      role = Role.Image
    }
  } else {
    // Compose's `clickable` takes the tap where it lands, so the row around it never gets it
    // (React Native's `stopPropagation`); under 48 dp it widens the target as the `hitSlop` does.
    box.semantics { contentDescription = name }.clickable(
      interactionSource = null,
      indication = null,
      role = Role.Button,
      onClick = onPress,
    )
  }
  Canvas(drawn) {
    val s = this.size.width / Icons.verifiedBadgeFill.width
    scale(s, s, pivot = Offset.Zero) {
      for (p in seal) drawPath(p, color)
    }
  }
}
