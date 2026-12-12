// `PhoneInput` on Android: Bloom's phone number field, as the DOM draws it (`runtime/web/src/phone-input.ts`). The countries
// and their flags are the DOM runtime's own tables, which the build packs into the app's assets (`bloom/phone/`).
package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import so.oxy.bloom.std.Binding

/** A country of the list: ISO 3166-1 alpha-2 (`US`), its English name, its first calling code without `+` (`1`). */
data class PhoneCountry(val iso2: String, val name: String, val dial: String)

/** Wording of the app's own for the field's names (`.labels({ phoneNumber:, countryCode:, required: })`). */
data class PhoneInputLabels(val phoneNumber: String? = null, val countryCode: String? = null, val required: String? = null)

/** One shape of a flag: a path, a circle or an ellipse, its fill and its paint, in the flag's view box. */
private class FlagShape(
  val path: Path,
  val fill: Color?,
  val stroke: Color?,
  val strokeWidth: Float,
  val strokeMiter: Float,
  val roundJoin: Boolean,
  val alpha: Float,
)

private class FlagArt(val x: Float, val y: Float, val width: Float, val height: Float, val shapes: List<FlagShape>)

/** The countries and flags of the app's assets, read once. */
private object CountryData {
  @Volatile private var countries: List<PhoneCountry>? = null
  @Volatile private var flags: org.json.JSONObject? = null
  private val drawn = HashMap<String, FlagArt?>()

  fun countries(context: android.content.Context): List<PhoneCountry> = countries ?: run {
    val list = runCatching {
      val array = org.json.JSONArray(context.assets.open("bloom/phone/countries.json").bufferedReader().use { it.readText() })
      List(array.length()) { i ->
        val row = array.getJSONArray(i)
        PhoneCountry(row.getString(0), row.getString(1), row.getString(2))
      }
    }.getOrDefault(emptyList())
    countries = list
    list
  }

  fun flag(context: android.content.Context, iso2: String): FlagArt? = synchronized(drawn) {
    drawn.getOrPut(iso2) { parse(table(context)?.optJSONArray(iso2)) }
  }

  private fun table(context: android.content.Context): org.json.JSONObject? = flags ?: runCatching {
    org.json.JSONObject(context.assets.open("bloom/phone/flags.json").bufferedReader().use { it.readText() })
  }.getOrNull()?.also { flags = it }

  /** `[viewBox, shapes]`: the view box `0` for `0 0 513 342`; each shape `[kind, fill, geometry, paint?]`. */
  private fun parse(art: org.json.JSONArray?): FlagArt? {
    if (art == null) return null
    val box = (art.opt(0) as? String)?.split(' ')?.map { it.toFloat() } ?: listOf(0f, 0f, 513f, 342f)
    val shapes = art.getJSONArray(1)
    return FlagArt(box[0], box[1], box[2], box[3], List(shapes.length()) { i -> shape(shapes.getJSONArray(i)) })
  }

  private fun shape(s: org.json.JSONArray): FlagShape {
    val paint = s.optJSONObject(3)
    val path = when (s.getInt(0)) {
      0 -> PathParser().parsePathString(s.getString(2)).toPath()
      else -> {
        val g = s.getJSONArray(2)
        val cx = g.getDouble(0).toFloat()
        val cy = g.getDouble(1).toFloat()
        val rx = g.getDouble(2).toFloat()
        val ry = if (s.getInt(0) == 1) rx else g.getDouble(3).toFloat()
        Path().apply { addOval(androidx.compose.ui.geometry.Rect(cx - rx, cy - ry, cx + rx, cy + ry)) }
      }
    }
    if (paint?.optString("fillRule") == "evenodd") path.fillType = PathFillType.EvenOdd
    return FlagShape(
      path = path,
      fill = color(s.getString(1)),
      stroke = paint?.optString("stroke")?.takeIf { it.isNotEmpty() }?.let(::color),
      strokeWidth = paint?.optDouble("strokeWidth", 1.0)?.toFloat() ?: 1f,
      strokeMiter = paint?.optDouble("strokeMiterlimit", 4.0)?.toFloat() ?: 4f,
      roundJoin = paint?.optString("strokeLinejoin") == "round",
      alpha = paint?.optDouble("opacity", 1.0)?.toFloat() ?: 1f,
    )
  }

  /** An SVG colour as the flags write them: `#rgb`, `#rrggbb`, a few names, or `none`. */
  private fun color(text: String): Color? = when {
    text == "none" -> null
    text.startsWith("#") -> {
      val hex = text.drop(1).let { if (it.length == 3) it.map { c -> "$c$c" }.joinToString("") else it }
      Color(("FF" + hex.take(6)).toLong(16))
    }
    text == "red" -> Color(0xFFFF0000)
    text == "green" -> Color(0xFF008000)
    text == "gold" -> Color(0xFFFFD700)
    else -> Color.Black
  }
}

/** The flag's width (`w-[18px]`); it is 3:2, so 12 high, with a 2 corner. */
private val COUNTRY_FLAG_WIDTH = 18.dp

/** A country's (or a supported region's, `ES-CT`) 3:2 flag, decorative; an unknown code draws nothing. */
@Composable @androidx.compose.ui.UiComposable
fun CountryFlag(iso2: String, width: Dp = COUNTRY_FLAG_WIDTH, modifier: Modifier = Modifier) {
  val context = LocalContext.current
  val art = remember(iso2) { CountryData.flag(context, iso2.uppercase()) } ?: return
  Canvas(modifier.size(width, width * 2 / 3).clip(RoundedCornerShape(2.dp)).clearAndSetSemantics {}) {
    // The view box fitted and centred, as SVG's `xMidYMid meet`.
    val k = minOf(size.width / art.width, size.height / art.height)
    translate((size.width - art.width * k) / 2 - art.x * k, (size.height - art.height * k) / 2 - art.y * k) {
      scale(k, k, pivot = Offset.Zero) {
        for (shape in art.shapes) {
          if (shape.fill != null) drawPath(shape.path, shape.fill, alpha = shape.alpha)
          if (shape.stroke != null) {
            drawPath(
              shape.path,
              shape.stroke,
              alpha = shape.alpha,
              style = Stroke(
                width = shape.strokeWidth,
                miter = shape.strokeMiter,
                join = if (shape.roundJoin) StrokeJoin.Round else StrokeJoin.Miter,
              ),
            )
          }
        }
      }
    }
  }
}

/** Bloom's select chevron: a 16-unit box, a 2-unit round-capped stroke. */
@Composable @androidx.compose.ui.UiComposable
private fun SelectChevron(side: Dp, color: Color) {
  val path = remember { PathParser().parsePathString("M4 7L7.29289 10.2929C7.68342 10.6834 8.31658 10.6834 8.70711 10.2929L12 7").toPath() }
  Canvas(Modifier.size(side)) {
    scale(size.width / 16f, size.height / 16f, pivot = Offset.Zero) {
      drawPath(path, color, style = Stroke(width = 2f, cap = StrokeCap.Round))
    }
  }
}

/**
 * `PhoneInput($number, "Phone")`: the title above (the error's asterisk with `.required()`, a 16 info glyph with
 * `.showsInfo()`, 2 apart, 4 above the field), the number in Bloom's text field (the phone keyboard and autofill, no placeholder
 * unless `.placeholder()` names one) with the country select in its leading slot, and `.description()` 4 under it, the error's
 * when invalid and said at once. The select is the select trigger's chrome at an 8 corner and 6 by 4 in, the 18 by 12 flag and
 * `+dial` 8 apart, 6 before the 18 chevron; it opens the list in Bloom's sheet, each row the flag, the name and the calling
 * code, the chosen one highlighted. The binding holds the number without the calling code; `.country($iso)` the chosen ISO code
 * (`US` until one is chosen).
 */
@Composable @androidx.compose.ui.UiComposable
fun PhoneInput(
  number: Binding<String>,
  title: String? = null,
  country: Binding<String>? = null,
  countries: List<PhoneCountry>? = null,
  placeholder: String? = null,
  description: String? = null,
  required: Boolean = false,
  showsInfo: Boolean = false,
  size: ControlSize = ControlSize.md,
  invalid: Boolean = false,
  disabled: Boolean = false,
  trailingIcon: IconData? = null,
  labels: PhoneInputLabels? = null,
  modifier: Modifier = Modifier,
) {
  val context = LocalContext.current
  val palette = BloomTheme.palette
  val choosable = countries ?: remember { CountryData.countries(context) }
  var localIso by remember { mutableStateOf("US") }
  val iso = (country?.get() ?: localIso).ifEmpty { "US" }.uppercase()
  val choose: (String) -> Unit = { next -> if (country != null) country.set(next) else localIso = next }
  val current = choosable.firstOrNull { it.iso2 == iso }
  val countryName = labels?.countryCode ?: "Country code"
  var open by remember { mutableStateOf(false) }

  Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
    if (!title.isNullOrEmpty()) {
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        BasicText(title, style = rampStyle(Font.bodyMedium, palette.foreground))
        if (required) {
          BasicText(
            "*",
            Modifier.semantics { contentDescription = labels?.required ?: "required" },
            style = rampStyle(Font.bodyMedium, palette.errorText),
          )
        }
        if (showsInfo) Icon(Icons.informationFill, IconSize.sm, palette.mutedForeground, Modifier.clearAndSetSemantics {})
      }
    }
    FieldInput(
      number, title?.takeIf { it.isNotEmpty() } ?: labels?.phoneNumber ?: "Phone number", placeholder, size, disabled, invalid,
      null, trailingIcon, Keyboard.phonePad, null, null, null, ContentType.tel, null, null, false, null, null, true, false, false,
      leadingAddon = {
        val shape = RoundedCornerShape(8.dp)
        Row(
          Modifier
            .clip(shape)
            .bloomMaterial(shape, surfaceFillOn(Colors.surfaceFill))
            .border(1.dp, palette.border, shape)
            .clickable(enabled = !disabled, interactionSource = null, indication = null) { open = true }
            .semantics {
              contentDescription = countryName
              role = Role.Button
            }
            .padding(horizontal = 6.dp, vertical = 4.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
          Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (current != null) CountryFlag(current.iso2)
            BasicText(current?.let { "+${it.dial}" } ?: "", style = rampStyle(Font.bodyMedium, palette.mutedForeground))
          }
          SelectChevron(18.dp, palette.mutedForeground)
        }
      },
    )
    if (!description.isNullOrEmpty()) {
      BasicText(
        description,
        Modifier.padding(top = 1.dp).then(if (invalid) Modifier.semantics { liveRegion = LiveRegionMode.Assertive } else Modifier),
        style = rampStyle(Font.caption1Medium, if (invalid) palette.errorText else tertiaryTextOn(Colors.surfaceFill)),
      )
    }
  }

  BloomSheet(open = open, onOpenChange = { open = it }, label = countryName) {
    LazyColumn(Modifier.fillMaxWidth().heightIn(max = 480.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      items(choosable, key = { it.iso2 }) { c ->
        val chosen = c.iso2 == iso
        Row(
          Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .then(if (chosen) Modifier.bloomMaterial(RoundedCornerShape(10.dp), palette.muted) else Modifier)
            .clickable(interactionSource = null, indication = null) {
              choose(c.iso2)
              open = false
            }
            .semantics(mergeDescendants = true) {
              contentDescription = c.name
              selected = chosen
            }
            .heightIn(min = 44.dp)
            .padding(horizontal = 8.dp, vertical = 4.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          CountryFlag(c.iso2)
          Box(Modifier.weight(1f)) {
            BasicText(c.name, style = rampStyle(Font.bodyRegular, palette.foreground), maxLines = 1)
          }
          BasicText("+${c.dial}", style = rampStyle(Font.bodyMedium, palette.mutedForeground))
        }
      }
    }
  }
}
