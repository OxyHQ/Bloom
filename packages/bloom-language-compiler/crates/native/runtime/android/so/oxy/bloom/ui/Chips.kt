// Bloom's `Chip` and `ChipRow` for the kotlin-compose backend (ADR 0003), drawn as Bloom's React
// Native components draw them on Android (`src/chip/Chip.tsx`, `src/chip/ChipRow.tsx`): the rung
// table and the paint recipe of `src/chip/shared.ts`, the data hues of `src/chip/hue-colors.ts`.
@file:Suppress("EnumEntryName")

package so.oxy.bloom.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalViewConfiguration
import androidx.compose.ui.platform.ViewConfiguration
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.constrainWidth
import androidx.compose.ui.unit.offset
import so.oxy.bloom.std.Binding
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.sin
import kotlin.math.sqrt

/** `.style()` of a chip (spec `chipStyle`): Bloom's appearances, and `inverted`. */
enum class ChipStyle { solid, subtle, outline, plain, inverted }

/** `.size()` of a chip (spec `chipSize`): 20 / 24 / 24 / 28 / 32 / 44 tall. */
enum class ChipSize { xs, sm, md, lg, xl, _2xl }

/** `.hue()` of a chip (spec `chipHue`): a data hue, over its tone and style. */
enum class ChipHue { lime, rose, yellow, cyan, blue, purple, orange, brown, pink, neutral, gray, soft }

/** `.keyboardTaps()` of a chip row (spec `keyboardTaps`). */
enum class KeyboardTaps { always, never, handled }

// ---- geometry -----------------------------------------------------------------------------

/** One rung of `CHIP_GEOMETRY` (`src/chip/shared.ts`). */
private class ChipGeometry(
  val height: Dp,
  val type: TextStyle,
  val paddingX: Dp,
  val gap: Dp,
  /** The icon slot's box: 1.15 of the label's font size, rounded. */
  val icon: Dp,
  /** A floor on the pill's width, or 0; a rung with one centres its content. */
  val minWidth: Dp,
)

private val CHIP_GEOMETRY = mapOf(
  ChipSize.xs to ChipGeometry(20.dp, Font.caption2Semibold, 4.dp, 3.dp, 13.dp, 0.dp),
  ChipSize.sm to ChipGeometry(24.dp, Font.caption1Medium, 6.dp, 4.dp, 14.dp, 0.dp),
  ChipSize.md to ChipGeometry(24.dp, Font.bodyMedium, 6.dp, 4.dp, 16.dp, 0.dp),
  ChipSize.lg to ChipGeometry(28.dp, Font.bodyMedium, 6.dp, 4.dp, 16.dp, 0.dp),
  ChipSize.xl to ChipGeometry(32.dp, Font.bodyMedium, 12.dp, 8.dp, 16.dp, 0.dp),
  ChipSize._2xl to ChipGeometry(44.dp, Font.bodyMedium, 16.dp, 8.dp, 18.dp, 48.dp),
)

/** How far a disabled pill dims (`DISABLED_DIM`): native dims the whole pill. */
private const val CHIP_DISABLED_DIM = 0.5f

/** The close glyph's side (`CLOSE_ICON`, Remix's `close-line`). */
private val CHIP_CLOSE_ICON = 16.dp

/**
 * The side a glyph handed to the chip draws at: Bloom's icon component given no size draws at its
 * `md` rung (`useCommonSVGProps`), centred in the rung's slot, and in the theme's primary.
 */
private val CHIP_GLYPH = 20.dp

/**
 * React Native's `Pressability` keeps a press shown at least this long (`DEFAULT_MIN_PRESS_DURATION`),
 * so a quick tap still flashes the pressed fill.
 */
private const val MIN_PRESS_MS = 130L

// ---- paint --------------------------------------------------------------------------------

/** What a chip paints (`ChipPaint`). */
private class ChipPaint(
  val background: Color,
  val foreground: Color,
  val border: Color,
  val borderWidth: Dp,
  /** What the surface becomes while the chip is held. */
  val pressed: Color,
)

/**
 * A tone's four members (`tonePalette`, `src/theme/accent-colors.ts`): the opaque fill and what
 * reads on it, the translucent tint and the accent that reads on it and on the page.
 */
private class TonePalette(val fill: Color, val fillForeground: Color, val tint: Color, val accent: Color)

@Composable
@ReadOnlyComposable
private fun tonePalette(tone: Tone): TonePalette {
  val p = BloomTheme.palette
  val white = Color(0xFFFFFFFF)
  return when (tone) {
    Tone.neutral -> TonePalette(p.mutedForeground, p.background, p.muted, p.mutedForeground)
    Tone.accent, Tone.primary -> TonePalette(p.primary, p.primaryForeground, p.primarySubtle, p.primaryText)
    Tone.vivid -> TonePalette(p.vivid, p.vividForeground, p.primarySubtle, p.primaryText)
    Tone.support, Tone.secondary -> TonePalette(p.secondary, p.secondaryForeground, p.secondarySubtle, p.secondaryText)
    Tone.action, Tone.tertiary -> TonePalette(p.tertiary, p.tertiaryForeground, p.tertiarySubtle, p.tertiaryText)
    Tone.success -> TonePalette(p.success, white, p.successSubtle, p.successText)
    Tone.warning -> TonePalette(p.warning, white, p.warningSubtle, p.warningText)
    Tone.danger, Tone.error -> TonePalette(p.error, white, p.errorSubtle, p.errorText)
    Tone.info -> TonePalette(p.info, white, p.infoSubtle, p.infoText)
  }
}

/** `resolveBloomColors(colors, tone, appearance)`: background, foreground and border. */
@Composable
@ReadOnlyComposable
private fun bloomColors(tone: Tone, style: ChipStyle): Triple<Color, Color, Color> {
  val t = tonePalette(tone)
  val clear = Color.Transparent
  return when (style) {
    ChipStyle.solid -> Triple(t.fill, t.fillForeground, t.fill)
    ChipStyle.subtle -> Triple(t.tint, t.accent, clear)
    ChipStyle.outline, ChipStyle.inverted -> Triple(clear, t.accent, t.accent)
    ChipStyle.plain -> Triple(clear, t.accent, clear)
  }
}

/**
 * `resolveChipPaint`: `inverted` turns the page's reading pair over when selected and is a hairline
 * at rest; every other style goes through the shared accent recipe, a selected chip promoted to the
 * brand tone, a hue painting its own pair until it is selected.
 */
@Composable
@ReadOnlyComposable
private fun chipPaint(style: ChipStyle, tone: Tone, selected: Boolean, hue: ChipHue?): ChipPaint {
  val p = BloomTheme.palette
  if (style == ChipStyle.inverted) {
    val text = p.foreground
    return if (selected) {
      ChipPaint(text, p.background, text, 1.dp, pressedSurface(text, p.background))
    } else {
      ChipPaint(Color.Transparent, text, p.input, 1.dp, p.surface)
    }
  }
  val (background, foreground, border) = if (hue == null || selected) {
    bloomColors(if (selected) Tone.accent else tone, style)
  } else {
    val (fill, ink) = chipHueColors(hue, p.background)
    Triple(fill, ink, Color.Transparent)
  }
  val width = if (style == ChipStyle.outline && !(hue != null && !selected)) 1.dp else 0.dp
  return ChipPaint(background, foreground, border, width, pressedSurface(background, foreground))
}

/** Material 3's pressed state layer (`PRESS_LAYER_ALPHA`). */
private const val PRESS_LAYER_ALPHA = 0.12

/**
 * `pressedSurface(colors, surface, layer)`: the rest fill with a 12% state layer of its own label,
 * the fill's alpha carried through (Porter-Duff source-over, each channel rounded to 8 bits); a
 * control with no fill of its own presses to `muted` (`contrast50`).
 */
@Composable
@ReadOnlyComposable
private fun pressedSurface(surface: Color, layer: Color): Color {
  val base = Rgba.of(surface)
  if (base.a == 0.0) return BloomTheme.palette.muted
  val top = Rgba.of(layer)
  val a = PRESS_LAYER_ALPHA
  val outA = a + base.a * (1 - a)
  fun mix(l: Int, b: Int) = jsRoundInt((l * a + b * base.a * (1 - a)) / outA)
  return Rgba(mix(top.r, base.r), mix(top.g, base.g), mix(top.b, base.b), if (outA >= 1) 1.0 else outA).color
}

// ---- the data hues ------------------------------------------------------------------------

/**
 * `resolveChipHueColors(theme, hue, surface)`: a data hue's fill and label. Light mode paints the
 * ramp's 200 under its 800; dark mixes the 950 over the page (`surface`) under a light stop. The
 * ramps are Bloom's: OKLCH stops around a theme role (`colorRamp`), or a role re-anchored onto a
 * Tailwind hue the theme has no role for (`reanchored`, `fromPrimary`).
 */
@Composable
@ReadOnlyComposable
private fun chipHueColors(hue: ChipHue, surface: Color): Pair<Color, Color> {
  val p = BloomTheme.palette
  val dark = LocalDark.current
  val page = Rgba.of(surface)
  return when (hue) {
    ChipHue.neutral -> p.popover to p.mutedForeground
    ChipHue.gray -> p.surface to p.foreground
    ChipHue.soft -> p.surface to p.mutedForeground
    ChipHue.purple -> {
      val primary = Rgba.of(p.primary)
      fun stop(s: Int) = HueMath.fromPrimary(primary, HueMath.PURPLE.getValue(s))
      if (dark) mixColors(page, stop(900), 0.5).color to stop(300).color else stop(100).color to stop(600).color
    }
    ChipHue.orange, ChipHue.brown, ChipHue.pink -> {
      val ramp = if (hue == ChipHue.pink) {
        HueMath.colorRamp(HueMath.reanchored(Rgba.of(p.error), HueMath.RED_500, HueMath.PINK_500), HueMath.DANGER_TABLE)
      } else {
        val target = if (hue == ChipHue.orange) HueMath.ORANGE_500 else HueMath.BROWN_500
        HueMath.colorRamp(HueMath.reanchored(Rgba.of(p.warning), HueMath.AMBER_500, target), HueMath.ACCENT_TABLE)
      }
      if (!dark) {
        ramp.getValue(200).color to ramp.getValue(800).color
      } else {
        val ink = if (hue == ChipHue.pink) ramp.getValue(500) else ramp.getValue(300)
        mixColors(page, ramp.getValue(950), 0.6).color to ink.color
      }
    }
    else -> {
      val ramp = when (hue) {
        ChipHue.lime -> HueMath.colorRamp(Rgba.of(p.success), HueMath.ACCENT_TABLE)
        ChipHue.rose -> HueMath.colorRamp(Rgba.of(p.error), HueMath.DANGER_TABLE)
        ChipHue.yellow -> HueMath.colorRamp(Rgba.of(p.warning), HueMath.ACCENT_TABLE)
        ChipHue.cyan -> HueMath.colorRamp(Rgba.of(p.info), HueMath.ACCENT_TABLE)
        else -> HueMath.colorRamp(Rgba.of(p.primary), HueMath.ACCENT_TABLE)
      }
      if (!dark) {
        ramp.getValue(200).color to ramp.getValue(800).color
      } else {
        val ink = when (hue) {
          ChipHue.blue -> ramp.getValue(300)
          ChipHue.cyan -> ramp.getValue(400)
          else -> ramp.getValue(500)
        }
        mixColors(page, ramp.getValue(950), 0.6).color to ink.color
      }
    }
  }
}

/** An 8-bit sRGB colour and its alpha, as Bloom's colour strings carry one. */
internal class Rgba(val r: Int, val g: Int, val b: Int, val a: Double = 1.0) {
  val color: Color get() = Color(r, g, b, jsRoundInt(a * 255).coerceIn(0, 255))

  companion object {
    fun of(c: Color): Rgba =
      Rgba(jsRoundInt(c.red * 255.0), jsRoundInt(c.green * 255.0), jsRoundInt(c.blue * 255.0), c.alpha.toDouble())
  }
}

/** JavaScript's `Math.round` as an `Int`: half up, toward positive infinity. Private, so another file's `jsRound` (`TrustBadge.kt`, the colour engine's) never clashes with it. */
private fun jsRoundInt(x: Double): Int = floor(x + 0.5).toInt()

/** `mixColors(base, top, alpha)`: `top` at `alpha` over `base`, per channel (CSS `color-mix`). */
internal fun mixColors(base: Rgba, top: Rgba, alpha: Double): Rgba {
  fun ch(x: Int, y: Int) = jsRoundInt(y * alpha + x * (1 - alpha))
  return Rgba(ch(base.r, top.r), ch(base.g, top.g), ch(base.b, top.b))
}

/** WCAG relative luminance (`relativeLuminance`, `src/styles/color-contrast.ts`). */
internal fun relativeLuminance(c: Rgba): Double {
  fun channel(v: Int): Double {
    val x = v / 255.0
    return if (x <= 0.03928) x / 12.92 else StrictMath.pow((x + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b)
}

/** WCAG contrast ratio (`contrastRatio`). */
internal fun contrastRatio(a: Rgba, b: Rgba): Double {
  val la = relativeLuminance(a)
  val lb = relativeLuminance(b)
  val hi = maxOf(la, lb)
  val lo = minOf(la, lb)
  return (hi + 0.05) / (lo + 0.05)
}

/**
 * `quietText(surface, text, minRatio)`: the quietest blend of `text` over `surface` that still
 * clears `minRatio` as rendered (bisected, then nudged up a step at a time after 8-bit rounding).
 */
internal fun quietText(surface: Rgba, text: Rgba, minRatio: Double): Rgba {
  if (contrastRatio(surface, text) <= minRatio) return text
  var lo = 0.0
  var hi = 1.0
  repeat(16) {
    val mid = (lo + hi) / 2
    if (contrastRatio(mixColors(surface, text, mid), surface) >= minRatio) hi = mid else lo = mid
  }
  var t = hi
  while (t <= 1) {
    val candidate = mixColors(surface, text, t)
    if (contrastRatio(candidate, surface) >= minRatio) return candidate
    t += 1.0 / 255
  }
  return text
}

/**
 * `quietTextOver(surfaces, text, minRatio)`: one quiet colour for several surfaces. Each surface
 * proposes its own rung (`quietText`) and the one with the best worst case over all of them wins;
 * `text` when none clears `minRatio` on every surface.
 */
internal fun quietTextOver(surfaces: List<Rgba>, text: Rgba, minRatio: Double): Rgba {
  var best = text
  var bestWorstCase = -1.0
  for (surface in surfaces) {
    val candidate = quietText(surface, text, minRatio)
    val worstCase = surfaces.minOf { contrastRatio(candidate, it) }
    if (worstCase > bestWorstCase) {
      bestWorstCase = worstCase
      best = candidate
    }
  }
  return if (bestWorstCase >= minRatio) best else text
}

/**
 * `surfaceFillOn(theme, parent)` (`src/styles/surface-levels.ts`): the next surface up from
 * `parent`, the theme's text mixed in at `FILL_STEP` (7% light, 10% dark).
 */
internal fun surfaceFillOn(parent: Rgba, text: Rgba, dark: Boolean): Rgba =
  mixColors(parent, text, if (dark) 0.1 else 0.07)

/** Bloom's OKLCH ramps (`src/theme/color-space.ts`, `src/button/shared.ts`, `src/stat-cards/tones.ts`). */
internal object HueMath {
  class Oklch(val l: Double, val c: Double, val h: Double)

  /** Tailwind v4 `blue-*` (`ACCENT_TABLE`): each stop's lightness and chroma. */
  val ACCENT_TABLE: Map<Int, Pair<Double, Double>> = mapOf(
    50 to (0.97 to 0.014), 100 to (0.932 to 0.032), 200 to (0.882 to 0.059), 300 to (0.809 to 0.105),
    400 to (sqrt(0.5) to 0.165), 500 to (0.623 to 0.214), 600 to (0.546 to 0.245), 700 to (0.488 to 0.243),
    800 to (0.424 to 0.199), 900 to (0.379 to 0.146), 950 to (0.282 to 0.091),
  )

  /** Tailwind v4 `red-*` (`DANGER_TABLE`). */
  val DANGER_TABLE: Map<Int, Pair<Double, Double>> = mapOf(
    50 to (0.971 to 0.013), 100 to (0.936 to 0.032), 200 to (0.885 to 0.062), 300 to (0.808 to 0.114),
    400 to (0.704 to 0.191), 500 to (0.637 to 0.237), 600 to (0.577 to 0.245), 700 to (0.505 to 0.213),
    800 to (0.444 to 0.177), 900 to (0.396 to 0.141), 950 to (0.258 to 0.092),
  )

  val AMBER_500 = Oklch(0.769, 0.188, 70.08)
  val ORANGE_500 = Oklch(0.705, 0.213, 47.604)
  val RED_500 = Oklch(0.637, 0.237, 25.331)
  val PINK_500 = Oklch(0.656, 0.241, 354.308)
  val BROWN_500 = Oklch(0.705, 0.213 * 0.4, 47.604)
  private val BLUE_500 = Oklch(0.623, 0.214, 259.815)

  /** Tailwind v4 `purple-*`, the stops a purple chip paints (`ai-profile-hues.ts`). */
  val PURPLE: Map<Int, Oklch> = mapOf(
    100 to Oklch(0.946, 0.033, 307.174),
    300 to Oklch(0.827, 0.119, 306.383),
    600 to Oklch(0.558, 0.288, 302.321),
    900 to Oklch(0.381, 0.176, 304.987),
  )

  private val STOPS = intArrayOf(50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950)
  private val RELATIVE = setOf(400, 600, 700)

  /** `colorRamp(color, table)`: the 500 is the colour; the others at the table's lightness and chroma ratio. */
  fun colorRamp(color: Rgba, table: Map<Int, Pair<Double, Double>>): Map<Int, Rgba> {
    val base = toOklch(color)
    val (baseL, baseC) = table.getValue(500)
    return STOPS.associateWith { stop ->
      if (stop == 500) {
        color
      } else {
        val (l, c) = table.getValue(stop)
        val lightness = if (stop in RELATIVE) base.l + (l - baseL) else l
        toRgb(Oklch(lightness.coerceIn(0.05, 0.99), base.c * (c / baseC), base.h))
      }
    }
  }

  /** `reanchored(color, anchor, target)`: the colour moved as far as `anchor` is from `target`. */
  fun reanchored(color: Rgba, anchor: Oklch, target: Oklch): Rgba {
    val base = toOklch(color)
    return toRgb(
      Oklch(
        (base.l + (target.l - anchor.l)).coerceIn(0.05, 0.99),
        base.c * (target.c / anchor.c),
        jsMod(jsMod(base.h + (target.h - anchor.h), 360.0) + 360.0, 360.0),
      ),
    )
  }

  /** `fromPrimary(primary, target)`: a Tailwind stop at its lightness, turned with the brand. */
  fun fromPrimary(primary: Rgba, target: Oklch): Rgba {
    val base = toOklch(primary)
    return toRgb(
      Oklch(target.l, base.c * (target.c / BLUE_500.c), jsMod(jsMod(base.h + (target.h - BLUE_500.h), 360.0) + 360.0, 360.0)),
    )
  }

  /** JavaScript's `%`: the remainder takes the dividend's sign. */
  private fun jsMod(a: Double, b: Double): Double = a.rem(b)

  private fun gamma(x: Double): Double = if (x <= 0.0031308) 12.92 * x else 1.055 * StrictMath.pow(x, 1 / 2.4) - 0.055

  private fun linear(x: Double): Double = if (x <= 0.04045) x / 12.92 else StrictMath.pow((x + 0.055) / 1.055, 2.4)

  private fun toSrgb(o: Oklch): Rgba {
    val hr = o.h * PI / 180
    val a = o.c * cos(hr)
    val b2 = o.c * sin(hr)
    val l_ = o.l + 0.3963377774 * a + 0.2158037573 * b2
    val m_ = o.l - 0.1055613458 * a - 0.0638541728 * b2
    val s_ = o.l - 0.0894841775 * a - 1.291485548 * b2
    val lc = StrictMath.pow(l_, 3.0)
    val mc = StrictMath.pow(m_, 3.0)
    val sc = StrictMath.pow(s_, 3.0)
    val lr = 4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc
    val lg = -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc
    val lb = -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc
    fun ch(v: Double) = jsRoundInt(gamma(v).coerceIn(0.0, 1.0) * 255)
    return Rgba(ch(lr), ch(lg), ch(lb))
  }

  fun toOklch(c: Rgba): Oklch {
    val lr = linear(c.r / 255.0)
    val lg = linear(c.g / 255.0)
    val lb = linear(c.b / 255.0)
    val l_ = StrictMath.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
    val m_ = StrictMath.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
    val s_ = StrictMath.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
    val l = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_
    val a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_
    val bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_
    val h = atan2(bb, a) * 180 / PI
    return Oklch(l, sqrt(a * a + bb * bb), if (h < 0) h + 360 else h)
  }

  /** `oklchToRgbString`: chroma reduced until the round trip holds lightness and chroma within 0.01. */
  fun toRgb(o: Oklch): Rgba {
    var chroma = o.c
    repeat(24) {
      val rgb = toSrgb(Oklch(o.l, chroma, o.h))
      val back = toOklch(rgb)
      if (abs(back.l - o.l) < 0.01 && abs(back.c - chroma) < 0.01) return rgb
      chroma *= 0.9
    }
    return toSrgb(Oklch(o.l, chroma, o.h))
  }
}

// ---- Chip ---------------------------------------------------------------------------------

/**
 * `Chip("All")`, `Chip(Icon(.link), Text("Links"))`: Bloom's pill (`src/chip/Chip.tsx`). Its text is
 * the label (one line, ellipsised); a glyph before the text leads it, one after trails it, each in
 * the rung's icon slot; any other view before or after is drawn in that slot as it is.
 *
 * `.style()` (`subtle` by default), `.tint()` (`neutral`), `.size()` (`md`) and `.hue()` paint it by
 * `resolveChipPaint`; `.selected()` or a `.toggle($on)` binding promotes it to the brand tone (or
 * turns an `inverted` pill over). The fill is the surface material ([bloomMaterial]: the body and
 * the native edge), inside the outline's border. A press is the background alone (no scale, no
 * ripple): the rest fill with a 12% layer of its label colour while held, shown at once and for at
 * least React Native's 130 ms. A toggle's press writes its binding's opposite, then `.onPress` runs.
 * `.onClose(action, label)` adds the close button beside the selection, a sibling control, never a
 * nested one. `.disabled()` dims the whole pill to 0.5 and takes no press.
 */
@Composable
fun Chip(
  text: String? = null,
  leadingIcon: IconData? = null,
  trailingIcon: IconData? = null,
  leading: (@Composable () -> Unit)? = null,
  trailing: (@Composable () -> Unit)? = null,
  style: ChipStyle = ChipStyle.subtle,
  tint: Tone = Tone.neutral,
  size: ChipSize = ChipSize.md,
  hue: ChipHue? = null,
  toggle: Binding<Boolean>? = null,
  selected: Boolean = false,
  onPress: (() -> Unit)? = null,
  onLongPress: (() -> Unit)? = null,
  onClose: (() -> Unit)? = null,
  closeLabel: String? = null,
  disabled: Boolean = false,
  label: String? = null,
  modifier: Modifier = Modifier,
) {
  val on = toggle?.get() ?: selected
  val g = CHIP_GEOMETRY.getValue(size)
  val paint = chipPaint(style, tint, on, hue)
  val interactive = onPress != null || onLongPress != null || toggle != null
  var pressed by remember { mutableStateOf(false) }
  val fill = if (pressed && !disabled) paint.pressed else paint.background
  val shape = RoundedCornerShape(50)
  val run by rememberUpdatedState {
    if (!disabled) {
      toggle?.set(!on)
      onPress?.invoke()
    }
  }
  val hold by rememberUpdatedState(onLongPress)
  val tick = rememberLongPressTick()

  // The pill: its height, its border (the outline's, inside the height as React Native's border
  // box), the material inside the border, then the rung's padding.
  fun Modifier.pill(): Modifier = this
    .height(g.height)
    .widthIn(min = g.minWidth)
    .clip(shape)
    .then(if (paint.borderWidth > 0.dp) Modifier.border(paint.borderWidth, paint.border, shape).padding(paint.borderWidth) else Modifier)
    .then(if (fill.alpha == 0f) Modifier else Modifier.bloomMaterial(shape, fill))
    .padding(horizontal = g.paddingX)
  val dim = modifier.then(if (disabled) Modifier.alpha(CHIP_DISABLED_DIM) else Modifier)

  val press = if (!interactive || disabled) {
    Modifier
  } else {
    Modifier.pointerInput(hold != null) {
      detectTapGestures(
        onPress = {
          val start = android.os.SystemClock.uptimeMillis()
          pressed = true
          tryAwaitRelease()
          val held = android.os.SystemClock.uptimeMillis() - start
          if (held < MIN_PRESS_MS) kotlinx.coroutines.delay(MIN_PRESS_MS - held)
          pressed = false
        },
        onLongPress = if (hold != null) {
          {
            tick()
            hold?.invoke()
          }
        } else {
          null
        },
        onTap = { run() },
      )
    }
  }
  val semantics = Modifier.semantics(mergeDescendants = true) {
    if (label != null) contentDescription = label
    if (interactive) {
      role = Role.Button
      this.selected = on
      if (disabled) disabled() else onClick { run(); true }
    }
  }
  val arrangement = if (g.minWidth > 0.dp) Arrangement.spacedBy(g.gap, Alignment.CenterHorizontally) else Arrangement.spacedBy(g.gap)

  val content: @Composable () -> Unit = {
    if (leading != null) ChipSlot(g.icon, leading)
    else if (leadingIcon != null) ChipSlot(g.icon) { ChipGlyph(leadingIcon) }
    if (text != null) Text(text, font = g.type, foreground = paint.foreground, lines = 1L)
    if (trailing != null) ChipSlot(g.icon, trailing)
    else if (trailingIcon != null) ChipSlot(g.icon) { ChipGlyph(trailingIcon) }
  }

  if (onClose == null) {
    PressTiming {
      Row(
        dim.then(semantics).then(press).pill(),
        horizontalArrangement = arrangement,
        verticalAlignment = Alignment.CenterVertically,
      ) { content() }
    }
    return
  }
  // Selection and removal are sibling controls: the pill owns the paint, the selection its press
  // (the pill's full height, as its `alignSelf: 'stretch'`).
  val remove = closeLabel ?: text?.let { "Remove $it" } ?: "Remove"
  val close by rememberUpdatedState(onClose)
  PressTiming {
    Row(
      dim.pill(),
      horizontalArrangement = arrangement,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Row(
        Modifier.fillMaxHeight().then(semantics).then(press),
        horizontalArrangement = Arrangement.spacedBy(g.gap),
        verticalAlignment = Alignment.CenterVertically,
      ) { content() }
      Box(
        Modifier
          .size(g.icon)
          .semantics(mergeDescendants = true) {
            contentDescription = remove
            role = Role.Button
            if (disabled) disabled() else onClick { close(); true }
          }
          .then(if (disabled) Modifier else Modifier.pointerInput(Unit) { detectTapGestures { close() } }),
        contentAlignment = Alignment.Center,
      ) {
        Icon(Icons.close, IconSize.sm, paint.foreground, Modifier.wrapContentSize(unbounded = true).size(CHIP_CLOSE_ICON))
      }
    }
  }
}

/**
 * React Native's press timing for what is inside: a hold is a long press after 500 ms
 * (`Pressability`'s `DEFAULT_LONG_PRESS_DELAY_MS`), not Android's own timeout.
 */
@Composable
private fun PressTiming(content: @Composable () -> Unit) {
  val base = LocalViewConfiguration.current
  val timing = remember(base) {
    object : ViewConfiguration by base {
      override val longPressTimeoutMillis: Long get() = 500L
    }
  }
  CompositionLocalProvider(LocalViewConfiguration provides timing, content = content)
}

/** The rung's icon slot: a fixed box its content is centred in, and may overflow, as in React Native. */
@Composable
private fun ChipSlot(side: Dp, content: @Composable () -> Unit) {
  Box(Modifier.size(side), contentAlignment = Alignment.Center) {
    Box(Modifier.wrapContentSize(unbounded = true)) { content() }
  }
}

/** A glyph handed to a chip, as Bloom's icon component draws one given no size or colour. */
@Composable
private fun ChipGlyph(icon: IconData) {
  Icon(icon, IconSize.md, Colors.primary, Modifier.size(CHIP_GLYPH))
}

// ---- ChipRow ------------------------------------------------------------------------------

/**
 * `ChipRow { Chip(…) … }`: Bloom's sideways-scrolling row of pills (`src/chip/ChipRow.tsx`) as React
 * Native draws it on Android. `.spacing()` is the gap between pills (8 by default), `.contentInset()`
 * the room before the first and after the last (in the layout's direction), and `.ringInset()` (4)
 * the room kept on every side for a pill's focus ring, taken back out again so the row lines up with
 * what is above it: the scroller reaches that far past the row, and clips there. No scroll bar.
 * `.fade()` paints the web's edge fades, which native does not draw, and `.keyboardTaps()` is React
 * Native's `keyboardShouldPersistTaps`: Compose already lets a tap reach a pill while the keyboard
 * is open, as `handled` does. `.disabled()` says the row is disabled to assistive technology only.
 */
@Suppress("UNUSED_PARAMETER")
@Composable
fun ChipRow(
  spacing: Dp = 8.dp,
  contentInset: Dp = 0.dp,
  ringInset: Dp = 4.dp,
  fade: Color? = null,
  keyboardTaps: KeyboardTaps = KeyboardTaps.handled,
  disabled: Boolean = false,
  label: String? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  Box(
    modifier.fillMaxWidth().semantics {
      if (label != null) contentDescription = label
      if (disabled) disabled()
    },
  ) {
    Row(
      Modifier
        .ringBleed(ringInset)
        .horizontalScroll(rememberScrollState())
        .padding(start = contentInset + ringInset, end = contentInset + ringInset, top = ringInset, bottom = ringInset),
      horizontalArrangement = Arrangement.spacedBy(spacing),
      verticalAlignment = Alignment.CenterVertically,
    ) { content() }
  }
}

/** React Native's negative margins: the view laid out `ring` past its box on every side. */
private fun Modifier.ringBleed(ring: Dp): Modifier = layout { measurable, constraints ->
  val r = ring.roundToPx()
  val placeable = measurable.measure(constraints.offset(horizontal = 2 * r, vertical = 2 * r))
  val width = constraints.constrainWidth(placeable.width - 2 * r)
  val height = constraints.constrainHeight(placeable.height - 2 * r)
  layout(width, height) { placeable.place(-r, -r) }
}
