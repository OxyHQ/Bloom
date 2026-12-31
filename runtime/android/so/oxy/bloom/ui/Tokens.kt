// BloomUI's token types for Compose that are not values: edges, alignments, control sizes and
// styles. The values (space, corner, sizes, the type ramp, colour roles, tones and every
// preset's palette) are generated from the spec and Bloom's colour engine into
// BloomTheme.generated.kt; none is typed here.
@file:Suppress("EnumEntryName")

package so.oxy.bloom.ui

import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import bloom.bloomthemeengine.colorengine.SchemeVariant
import bloom.bloomthemeengine.colorengine.SeedThemeOptions
import bloom.bloomthemeengine.colorengine.seedTokens
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.text.style.TextOverflow

/** A frame's length relative to its parent: `full` fills it, `auto` is the content's own. */
object Length {
  val full: Dp = Dp.Infinity
  val auto: Dp = Dp.Unspecified
  /** CSS's `fit-content`: as wide (or tall) as what it holds, within the room it has, never stretched to its parent's. */
  val fit: LengthFit = LengthFit
}

/** `.scale(.swell)`: the spec's scale tokens, the factor the view is drawn at (`tokens.scale`). */
object Scale {
  const val _95 = 0.95
  const val _99 = 0.99
  const val _103 = 1.03
  const val _105 = 1.05
  const val _110 = 1.1
  const val dip = 0.7
  const val pressed = 0.98
  const val full = 1.0
  const val swell = 1.2
}

/** `.frame(width: .fit)`: the length of what the view holds (`Length.fit`). */
object LengthFit

/** A length that is a fraction of the parent's (`.frame(width: "3/4")`, React's `75%`). */
data class LengthFraction(val fraction: Float)

/**
 * A height that is a share of the window's (`.frame(height: .window(0.75))`, the web's `75dvh`): that share of the window's height in dp
 * ([so.oxy.bloom.std.BloomWindow.heightDp], given by the root before the first frame and followed as the window changes).
 */
data class LengthWindow(val share: Float) {
  /** The height it is now; read in a composition, which is drawn again when the window's height changes. */
  val dp: Dp get() = Dp(so.oxy.bloom.std.BloomWindow.heightDp * share)
}

enum class Edge { all, horizontal, vertical, top, bottom, leading, trailing }

/** A VStack's alignment of its children across. */
enum class HAlign { leading, center, trailing, start, end, stretch }

/** An HStack's alignment of its children across; `stretch` makes each as tall as the row (CSS's `align-items: stretch`). */
enum class VAlign { top, center, bottom, start, end, baseline, stretch }

/** Bloom's control scale: 24, 32, 36, 44 and `xl` 56 (docs/control-sizing.mdx), the circle buttons of a profile. */
enum class ControlSize { xs, sm, md, lg, xl }

/** A follow button's sizes (the spec's `followButtonSize`), each a control size's rung. */
enum class FollowButtonSize(val control: ControlSize) { sm(ControlSize.sm), md(ControlSize.md), lg(ControlSize.lg) }
/** A Button's shape (ADR 0015): a capsule, a circle, a squircle (Bloom's superellipse) or a rounded box (30 % of its height); `fit` hugs its label. */
enum class ButtonShape { pill, circle, squircle, rounded, fit }

/**
 * A Button's size (ADR 0015, the spec's `buttonSize`): `compact` 28, `regular` 44 (a touch screen's; every button's unless it says) and `large`
 * 52, then the older rungs it still draws (24, 32, 36, 44, 56).
 */
enum class ButtonSize { compact, regular, large, xs, sm, md, lg, xl }
/** `TextField(…).shape(…)`: the field's 12 corners, or a pill's (the kit's `radius={999}`). */
enum class FieldShape { rounded, pill }

enum class ButtonStyle { solid, subtle, outline, plain, glass, glassProminent }

/**
 * A Button's tint as a value (the spec's `buttonTint`, `mine ? .inverse : .accent`): a tone, or `inverse`, the theme's text colour as the fill
 * and its background as the label (the Button's `inverted`). The emitter hands the Button its `tone` and `inverted`.
 */
enum class ButtonTint(val tone: Tone, val inverted: Boolean = false) {
  neutral(Tone.neutral),
  accent(Tone.accent),
  vivid(Tone.vivid),
  support(Tone.support),
  action(Tone.action),
  success(Tone.success),
  warning(Tone.warning),
  danger(Tone.danger),
  info(Tone.info),
  inverse(Tone.primary, inverted = true),
}

/**
 * `.linkTone(…)`: a plain button drawn as a link (Bloom's `ButtonLinkTone`), its label in the
 * primary colour, the secondary text or the text colour on no fill.
 */
enum class LinkTone { primary, secondary, text }

/** `.textAlign(…)`: a text's lines in its box (`start`/`end` follow the layout direction). */
enum class TextAlignment(val compose: androidx.compose.ui.text.style.TextAlign) {
  start(androidx.compose.ui.text.style.TextAlign.Start),
  center(androidx.compose.ui.text.style.TextAlign.Center),
  end(androidx.compose.ui.text.style.TextAlign.End),
  justify(androidx.compose.ui.text.style.TextAlign.Justify),
  left(androidx.compose.ui.text.style.TextAlign.Left),
  right(androidx.compose.ui.text.style.TextAlign.Right),
}

/**
 * `.wordBreak(…)`: where a line may break inside a word. `all` fills each line before it breaks (Compose's greedy `LineBreak.Simple`),
 * a word broken where the line ends, as the web's `break-all` draws a hash or a key; `words` is the platform's own breaking, which
 * already breaks only a word too long for its line (the web's `break-word`).
 */
enum class WordBreak {
  all, words;

  fun apply(style: androidx.compose.ui.text.TextStyle): androidx.compose.ui.text.TextStyle =
    if (this == all) style.copy(lineBreak = androidx.compose.ui.text.style.LineBreak.Simple) else style
}

/**
 * `.textBoxTrim(.cap)`: a text's box from its capitals' top to its alphabetic baseline (CSS's `text-box: trim-both cap
 * alphabetic`), so the padding round a one-line label spaces its glyphs evenly. `Text` measures it from the face it draws in
 * ([capTrimmed]): the face's cap height and the laid-out text's baselines.
 */
enum class TextBoxTrim { cap }

/**
 * `.truncation(…)`: where a text cut by `lines` loses its characters: an ellipsis at its start, in its middle or at its end, or none
 * (`clip`: cut where its box ends, mid-glyph on one line, as CSS's `text-overflow: clip`).
 */
enum class Truncation {
  head, middle, tail, clip;

  val overflow: TextOverflow
    get() = when (this) {
      head -> TextOverflow.StartEllipsis
      middle -> TextOverflow.MiddleEllipsis
      tail -> TextOverflow.Ellipsis
      clip -> TextOverflow.Clip
    }
}

/** `.textCase(…)`: the text upper- or lower-cased, or each word capitalised (CSS's `text-transform`). */
enum class TextCase {
  uppercase, lowercase, capitalize;

  fun apply(text: String): String = when (this) {
    uppercase -> text.uppercase()
    lowercase -> text.lowercase()
    capitalize -> text.split(' ').joinToString(" ") { word -> word.replaceFirstChar { it.uppercase() } }
  }
}

/** `.tracking(…)`: the spec's tracking scale, letter spacing in em (CSS's `letter-spacing`). */
object Tracking {
  const val tight = -0.025
  const val wide = 0.025
  const val wider = 0.05
  const val widest = 0.1
  /** `"-0.02em"`, `"-0.01em"`, `"0.04em"`, `"0.06em"`. */
  const val _0_02em = -0.02
  const val _0_01em = -0.01
  const val _0_04em = 0.04
  const val _0_06em = 0.06
}

enum class ContentFit { cover, contain, fill, none, scaleDown }

/** Bloom's default preset, the one an app draws with before it chooses. */
const val DEFAULT_PRESET = "oxy"

internal val LocalPalette = staticCompositionLocalOf<BloomPalette?> { null }

/** Whether the theme in scope is dark (its material's edge is the dark one). */
val LocalDark = staticCompositionLocalOf { false }

/** The preset in scope, by name: a scope that sets only the scheme keeps the colour. */
private val LocalPreset = staticCompositionLocalOf { DEFAULT_PRESET }

/**
 * The seed recipe in scope (`.seed(…)`, `.secondarySeed(…)`, `.tertiarySeed(…)`, `.colorVariant(…)`, `.contrast(…)`), kept by a scope that sets only the scheme
 * and tuned by one that sets only some of it.
 */
private data class SeedRecipe(
  val seed: String? = null,
  val secondary: String? = null,
  val tertiary: String? = null,
  val variant: ColorVariant? = null,
  val contrast: Double? = null,
)

private val LocalRecipe = staticCompositionLocalOf { SeedRecipe() }

// Activity overlays are siblings of App(), outside its ColorScope. Relay
// the resolved window palette, including the foremost screen's colour claim.
// A local panel colour never changes an unrelated window or a sibling panel.
private data class WindowColors(
  val palette: BloomPalette?,
  val dark: Boolean,
  val preset: String,
  val recipe: SeedRecipe,
  val colors: Map<String, Long>,
  val backing: Color?,
)
private val LocalWindowColors = staticCompositionLocalOf<androidx.compose.runtime.MutableState<WindowColors?>?> { null }

@Composable @androidx.compose.ui.UiComposable
private fun PublishWindowColors() {
  val window = LocalWindowColors.current ?: return
  val colors = WindowColors(LocalPalette.current, LocalDark.current, LocalPreset.current,
    LocalRecipe.current, LocalThemeColors.current, LocalBacking.current)
  DisposableEffect(window, colors) {
    window.value = colors
    onDispose { if (window.value === colors) window.value = null }
  }
}

@Composable @androidx.compose.ui.UiComposable
internal fun WindowOverlayColors(content: @Composable () -> Unit) {
  val colors = LocalWindowColors.current?.value
  if (colors == null) content() else CompositionLocalProvider(
    LocalPalette provides colors.palette, LocalDark provides colors.dark,
    LocalPreset provides colors.preset, LocalRecipe provides colors.recipe,
    LocalThemeColors provides colors.colors, LocalBacking provides colors.backing,
    content = content,
  )
}

/** `.colorVariant(…)`: how the engine turns a seed's tones into roles (`vivid` is every preset's). */
enum class ColorVariant { vivid, vibrant, expressive, tonalSpot, neutral, monochrome }

/** `.colorScope(…)`: the scheme a screen or an app is drawn in. */
enum class ColorScopeMode { light, dark }

/**
 * What the app's activity gives the app's root, so the system bars (the status bar's clock and the
 * navigation bar's icons) are drawn for the scheme the app is in, not the device's.
 */
fun interface SystemBars {
  fun scheme(dark: Boolean)
  /** A full-width toolbar may draw in another scope. A dialog has its own window. */
  fun status(owner: Any, view: android.view.View, dark: Boolean?) {}
  /** A full-screen cover controls both sets of glyphs until it leaves. */
  fun cover(owner: Any, view: android.view.View, dark: Boolean?) {}
}

val LocalSystemBars = staticCompositionLocalOf<SystemBars?> { null }

/** The generated activity's [SystemBars]: edge to edge, the bars transparent and their icons for the scheme. */
fun androidx.activity.ComponentActivity.bloomSystemBars(): SystemBars = WindowSystemBars(window) { dark ->
  val style = androidx.activity.SystemBarStyle.auto(
    android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT,
  ) { dark }
  enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
}

/** The activity and a full-screen presentation each own their system bar
 * contrast. An image in the player must not recolour the window under it. */
internal class WindowSystemBars(
  private val window: android.view.Window,
  private val configure: ((Boolean) -> Unit)? = null,
) : SystemBars {
  private val controller = androidx.core.view.WindowCompat.getInsetsController(window, window.decorView)
  private var appDark = !controller.isAppearanceLightStatusBars
  private var applied = false
  private val screens = linkedMapOf<Any, Boolean>()
  private val covers = linkedMapOf<Any, Boolean>()

  override fun scheme(dark: Boolean) {
    // Recomposition of an app root must not reset a screen's contrast or
    // restart edge-to-edge setup on every frame of a route change.
    if (applied && dark == appDark) return
    applied = true
    appDark = dark
    configure?.invoke(dark)
    applyStatus()
  }

  override fun status(owner: Any, view: android.view.View, dark: Boolean?) {
    if (dark == null) {
      if (screens.remove(owner) == null) return
    } else {
      if (view.rootView !== window.decorView || screens[owner] == dark) return
      screens[owner] = dark
    }
    applyStatus()
  }

  override fun cover(owner: Any, view: android.view.View, dark: Boolean?) {
    if (dark == null) covers.remove(owner)
    else if (view.rootView === window.decorView) covers[owner] = dark else return
    applyStatus()
    if (covers.isEmpty() && controller.isAppearanceLightNavigationBars != !appDark) {
      controller.isAppearanceLightNavigationBars = !appDark
    }
  }

  private fun applyStatus() {
    val cover = covers.values.lastOrNull()
    val light = !(cover ?: screens.values.lastOrNull() ?: appDark)
    if (controller.isAppearanceLightStatusBars != light) controller.isAppearanceLightStatusBars = light
    if (cover != null && controller.isAppearanceLightNavigationBars != !cover) {
      controller.isAppearanceLightNavigationBars = !cover
    }
  }
}

/** The theme in scope: the palette every colour role reads. */
object BloomTheme {
  val palette: BloomPalette
    @Composable @ReadOnlyComposable get() = LocalPalette.current ?: defaultPalette(isSystemInDarkTheme())

  private val light by lazy { requireNotNull(BloomPresets.palette(DEFAULT_PRESET, dark = false)) }
  private val dark by lazy { requireNotNull(BloomPresets.palette(DEFAULT_PRESET, dark = true)) }

  internal fun defaultPalette(isDark: Boolean): BloomPalette = if (isDark) dark else light
}

/**
 * `BloomThemeProvider(preset:)`: the subtree draws with a preset's palette, in the system's
 * scheme unless `dark` says. A colour scope (`ColorScope`) is the same provider, nested.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomThemeProvider(
  preset: String = DEFAULT_PRESET,
  dark: Boolean = isSystemInDarkTheme(),
  colors: Map<String, Long>? = null,
  seed: String? = null,
  secondarySeed: String? = null,
  tertiarySeed: String? = null,
  variant: ColorVariant? = null,
  contrast: Double? = null,
  content: @Composable () -> Unit,
) {
  // The window's width for `Viewport` and its height for `.window(_)` lengths, given before anything below reads them: the first frame is laid out for this window, and a resize is
  // seen in the composition it causes (a colour scope nested inside gives the same width again, which changes nothing).
  val window = androidx.compose.ui.platform.LocalConfiguration.current
  so.oxy.bloom.std.BloomWindow.follow(window.screenWidthDp, window.screenHeightDp)
  val preset0 = BloomPresets.palette(preset, dark) ?: BloomTheme.defaultPalette(dark)
  // A seed's theme (a colour the person picked, an ambient accent), resolved on the device by
  // Bloom's colour engine, the one the TypeScript engine's goldens hold. A preset that is only
  // tuned (a variant, a contrast, an accent) is its seed's recipe, solved the same way.
  val tuned = seed != null || variant != null || contrast != null || secondarySeed != null || tertiarySeed != null
  val recipe = remember(preset, seed, secondarySeed, tertiarySeed, variant, contrast) {
    if (!tuned) null else seedRecipeFor(preset, seed, secondarySeed, tertiarySeed, variant, contrast)
  }
  val base = if (recipe == null) preset0 else remember(preset0, recipe, dark) {
    preset0.with(seedPaletteColors(recipe.seed!!, dark, recipe.secondary, recipe.tertiary, recipe.variant?.engine(), recipe.contrast ?: 0.0))
  }
  // A theme resolved elsewhere (an island's host app: its accents, seed or ambient colour) wins
  // over the preset's own colours, token by token.
  val resolved = if (colors.isNullOrEmpty()) base else remember(base, colors) { base.with(colors) }
  // A nested palette retints its content without discarding the surface it sits on.
  val backing = colors?.get("backing")?.let { Color(it) } ?: LocalBacking.current
  val palette = remember(resolved, backing) { resolved.onSurface(backing) }
  // The app's language (`Locale.prefer`, else the device's), read here so a change of it reaches the whole tree as values, never as a new
  // tree: the layout's direction (right to left for Arabic, Hebrew, Persian…) and the configuration's locale follow it, and the screens and
  // their state stay as they are.
  val language = so.oxy.bloom.std.preferredLocale()
  val configuration = androidx.compose.ui.platform.LocalConfiguration.current
  val localized = remember(configuration, language) {
    val locale = java.util.Locale.forLanguageTag(language)
    if (configuration.locales.get(0) == locale) configuration
    else android.content.res.Configuration(configuration).apply { setLocale(locale) }
  }
  val direction = remember(language) {
    if (android.text.TextUtils.getLayoutDirectionFromLocale(java.util.Locale.forLanguageTag(language)) == android.view.View.LAYOUT_DIRECTION_RTL)
      androidx.compose.ui.unit.LayoutDirection.Rtl
    else androidx.compose.ui.unit.LayoutDirection.Ltr
  }
  CompositionLocalProvider(
    androidx.compose.ui.platform.LocalConfiguration provides localized,
    androidx.compose.ui.platform.LocalLayoutDirection provides direction,
    LocalWindowColors provides (LocalWindowColors.current ?: remember { androidx.compose.runtime.mutableStateOf<WindowColors?>(null) }),
    LocalPalette provides palette,
    LocalDark provides dark,
    LocalPreset provides preset,
    LocalRecipe provides (recipe ?: SeedRecipe()),
    LocalThemeColors provides (colors ?: emptyMap()),
    LocalBacking provides backing,
    content = content,
  )
}

private fun ColorVariant.engine(): SchemeVariant? = SchemeVariant.entries.firstOrNull { it.name == name }

/**
 * The seed recipe of a tuned scope. With a seed it is that seed's; with none, the preset's own seed (`BloomPresets.seed`: its hex, variant and accents) is
 * tuned, so a preset whose tokens are authored by hand has no seed and stays as it is. None of the five: no recipe.
 */
private fun seedRecipeFor(
  preset: String,
  seed: String?,
  secondary: String?,
  tertiary: String?,
  variant: ColorVariant?,
  contrast: Double?,
): SeedRecipe? {
  if (seed != null) return SeedRecipe(seed, secondary, tertiary, variant, contrast)
  val own = BloomPresets.seed(preset) ?: return null
  return SeedRecipe(
    own.hex,
    secondary ?: own.secondary,
    tertiary ?: own.tertiary,
    variant ?: ColorVariant.entries.firstOrNull { it.name == own.variant },
    contrast,
  )
}


/**
 * `.colorPreset(…)`, `.seed(…)`, `.imageSeed(…)`, `.secondarySeed(…)`, `.tertiarySeed(…)`, `.colorVariant(…)`, `.contrast(…)` and `.colorScope(…)`: the view and what is inside
 * it drawn in a colour recipe and a scheme of its own, the rest of the theme kept. A scope that names no preset
 * keeps the one in scope (and its seed); one that names a preset leaves the seed behind (a seed is
 * given over its preset). No scheme (`.colorScope(nil)`) is the scheme in scope: the device's at
 * the app's root. A value that changes (the person's accent or appearance, read from the app's
 * storage) draws the subtree again, with no activity of its own to restart.
 *
 * `systemBars` is the app's root: the status and navigation bars take its scheme (the host's
 * [LocalSystemBars]), so the icons stay readable when the person chose a scheme the device is not in.
 * It is also where a screen's colour cascades from: `claim` is a screen's own scope (`.colorPreset`
 * or `.seed` on a view with screen chrome, a profile's colour), which the root scope takes while
 * that screen is in front, outside a Deck panel and a sheet, as the web's screen claim (`theme.ts`)
 * does. The bars, the shell and the screen are then one colour, and the app's comes back with the
 * screen's leaving. A claim that names no colour (a profile with none) claims nothing.
 */
@Composable @androidx.compose.ui.UiComposable
fun ColorScope(
  preset: ColorPreset? = null,
  scope: ColorScopeMode? = null,
  seed: String? = null,
  secondarySeed: String? = null,
  tertiarySeed: String? = null,
  variant: ColorVariant? = null,
  contrast: Double? = null,
  imageSeed: String? = null,
  systemBars: Boolean = false,
  claim: Boolean = false,
  content: @Composable () -> Unit,
) {
  // `.imageSeed(url)`: the picture's colour is a seed like any other, once it is read (the colour around the view until then).
  val pictured = rememberImageSeed(imageSeed)
  val ownSeed = seed ?: pictured
  if (claim) ClaimColour(ColourClaim(preset, ownSeed, secondarySeed, tertiarySeed, variant, contrast))
  // The root scope's claims: the screen in front's colour is laid over the app's own (its preset and seed alike), the rest of the recipe with it.
  val claims = if (systemBars) remember { ColourClaims() } else null
  val over = claims?.top()
  val own = over ?: ColourClaim(preset, ownSeed, secondarySeed, tertiarySeed, variant, contrast)
  val dark = when (scope) {
    ColorScopeMode.dark -> true
    ColorScopeMode.light -> false
    null -> LocalDark.current
  }
  val name = own.preset?.token ?: LocalPreset.current
  // A scope that names a preset leaves the recipe of the one around it behind; one that names none keeps it and
  // tunes it with what it says (a seed given over its preset, an accent, a variant, a contrast).
  val inherited = if (own.preset == null && over == null) LocalRecipe.current else SeedRecipe()
  val recipe = SeedRecipe(
    own.seed ?: inherited.seed,
    own.secondarySeed ?: inherited.secondary,
    own.tertiarySeed ?: inherited.tertiary,
    own.variant ?: inherited.variant,
    own.contrast ?: inherited.contrast,
  )
  if (systemBars) {
    val bars = LocalSystemBars.current
    SideEffect { bars?.scheme(dark) }
  }
  val themed: @Composable () -> Unit = {
    BloomThemeProvider(
      preset = name,
      dark = dark,
      seed = recipe.seed,
      secondarySeed = recipe.secondary,
      tertiarySeed = recipe.tertiary,
      variant = recipe.variant,
      contrast = recipe.contrast,
      content = {
        if (systemBars) PublishWindowColors()
        content()
      },
    )
  }
  if (claims != null) CompositionLocalProvider(LocalColourClaims provides claims, content = themed) else themed()
}

/**
 * The seed Bloom's engine finds in a picture's pixels (ARGB), `#rrggbb`: its opaque colours quantized (Wu, 128), each given to its nearest
 * representative, and the best ranked, as the web's `seedHexFromImagePixels` and the Swift engine's do for the same pixels.
 */
fun seedHexFromImagePixels(pixels: List<Long>): String {
  val opaque = pixels.filter { bloom.bloomthemeengine.colorengine.alphaFromArgb(it) >= 255L }
  val counts = LinkedHashMap<Long, Long>()
  for (pixel in opaque) counts[pixel] = (counts[pixel] ?: 0L) + 1L
  val populations = bloom.bloomthemeengine.colorengine.assignToRepresentatives(
    bloom.bloomthemeengine.colorengine.quantizeWu(opaque, 128L),
    counts,
  )
  val best = bloom.bloomthemeengine.colorengine.score(populations, bloom.bloomthemeengine.colorengine.ScoreOptions(desired = 1L)).first()
  return bloom.bloomthemeengine.colorengine.hexFromArgb(best)
}

/** The seeds found in pictures, by address: a picture is read once, and a view drawn again has its colour at once. */
private val imageSeeds = java.util.concurrent.ConcurrentHashMap<String, String>()

/** How many pixels across a picture is read for its colour: its colours, not its detail (the engine quantizes to 128). */
private const val IMAGE_SEED_SAMPLE = 64

/** `.imageSeed(url)`'s seed: none until the picture is read, or when it cannot be (none, a failed picture). */
@Composable @androidx.compose.ui.UiComposable
private fun rememberImageSeed(url: String?): String? {
  if (url.isNullOrEmpty()) return null
  val context = androidx.compose.ui.platform.LocalContext.current
  val state = androidx.compose.runtime.produceState(imageSeeds[url], url) {
    if (value != null) return@produceState
    val picture = ImagePipeline.load(context, url, IMAGE_SEED_SAMPLE, IMAGE_SEED_SAMPLE) ?: return@produceState
    val seed = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
      val bitmap = picture.asAndroidBitmap()
      val scale = minOf(1f, IMAGE_SEED_SAMPLE.toFloat() / maxOf(bitmap.width, bitmap.height, 1))
      val sample = if (scale < 1f) android.graphics.Bitmap.createScaledBitmap(
        bitmap.copy(android.graphics.Bitmap.Config.ARGB_8888, false),
        maxOf(1, (bitmap.width * scale).toInt()),
        maxOf(1, (bitmap.height * scale).toInt()),
        true,
      ) else bitmap.copy(android.graphics.Bitmap.Config.ARGB_8888, false)
      val ints = IntArray(sample.width * sample.height)
      sample.getPixels(ints, 0, sample.width, 0, 0, sample.width, sample.height)
      runCatching { seedHexFromImagePixels(ints.map { it.toLong() and 0xffffffffL }) }.getOrNull()
    }
    if (seed != null) {
      imageSeeds[url] = seed
      value = seed
    }
  }
  return state.value
}

/** A screen's colour recipe as it claims the app's root scope (`ColorScope`'s `claim`). */
data class ColourClaim(
  val preset: ColorPreset? = null,
  val seed: String? = null,
  val secondarySeed: String? = null,
  val tertiarySeed: String? = null,
  val variant: ColorVariant? = null,
  val contrast: Double? = null,
) {
  /** Whether it names a colour (a preset or a seed): one that only tunes the colour around it claims nothing. */
  val names: Boolean get() = preset != null || seed != null
}

/** The claims on the app's root scope, the last laid the one drawn; each is taken back when its screen leaves the front. */
class ColourClaims {
  private class Entry(val claim: ColourClaim)
  private val entries = mutableStateListOf<Entry>()

  fun top(): ColourClaim? = entries.lastOrNull()?.claim

  internal fun lay(claim: ColourClaim): () -> Unit {
    val entry = Entry(claim)
    entries.add(entry)
    return { entries.remove(entry) }
  }
}

/** The app's root scope's claims, for a screen's scope inside it; none outside an app root (an island, a preview). */
val LocalColourClaims = staticCompositionLocalOf<ColourClaims?> { null }

/**
 * Lays a screen's colour on the root scope while the screen is in front, outside a Deck panel (a panel keeps its colour) and a sheet (it keeps
 * its colour to itself, as the web's dialog does), and takes it back when the screen leaves or the colour changes.
 */
@Composable @androidx.compose.ui.UiComposable
private fun ClaimColour(claim: ColourClaim) {
  val claims = LocalColourClaims.current ?: return
  val active = claim.names &&
    LocalRouteInFront.current &&
    LocalDeckPanelId.current == null &&
    !LocalSheetContent.current
  DisposableEffect(claims, claim, active) {
    val release = if (active) claims.lay(claim) else null
    onDispose { release?.invoke() }
  }
}

/**
 * An island's theme from Bloom's colour engine (ADR 0003): the preset's palette derived on the
 * device from its seed (`EngineThemes`), the host's colours only for what a palette does not hold
 * (an avatar's tints, `backing`). A preset with hand-authored tokens has no seed and keeps the
 * host's colours. `ThemeProof` holds the derived palette equal to React Native's on the device.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomEngineThemeProvider(
  preset: String = DEFAULT_PRESET,
  dark: Boolean = isSystemInDarkTheme(),
  hostColors: Map<String, Long>? = null,
  content: @Composable () -> Unit,
) {
  val engine = remember(preset, dark) { EngineThemes.palette(preset, dark) }
  if (engine == null) {
    BloomThemeProvider(preset = preset, dark = dark, colors = hostColors, content = content)
    return
  }
  // The host's resolved colours win: under a colour scope (a profile's own colour, which the
  // host's preset does not name) they are the scope's, and unscoped they equal the engine's
  // (the theme proof). The engine fills what the host does not send.
  val colors = remember(engine, hostColors) { engine + hostColors.orEmpty() }
  BloomThemeProvider(preset = preset, dark = dark, colors = colors, content = content)
}

/** Each preset's palette as Bloom's colour engine derives it on the device, solved once. */
object EngineThemes {
  private val solved = HashMap<String, Map<String, Long>>()

  /** The palette of `preset` in a scheme, by field name; none for a preset with no seed. */
  fun palette(preset: String, dark: Boolean): Map<String, Long>? {
    val key = "$preset/$dark"
    synchronized(solved) { solved[key]?.let { return it } }
    val seed = BloomPresets.seed(preset) ?: return null
    val variant = SchemeVariant.entries.firstOrNull { it.name == seed.variant }
    val colors = seedPaletteColors(seed.hex, dark, seed.secondary, seed.tertiary, variant)
    synchronized(solved) { solved[key] = colors }
    return colors
  }

  /** Solves `preset` off the main thread, so a composition finds it ready. */
  fun warm(preset: String, dark: Boolean) {
    Thread({ palette(preset, dark) }, "bloom-engine-theme").start()
  }
}

/**
 * A seed's palette colours by field name (`--primary-foreground` → `primaryForeground`), from the
 * colour engine's `seedTokens` (`runtime/theme-engine`, `SeedTheme.bloom`).
 */
fun seedPaletteColors(
  seed: String,
  dark: Boolean,
  secondarySeed: String? = null,
  tertiarySeed: String? = null,
  variant: SchemeVariant? = null,
  contrastLevel: Double = 0.0,
): Map<String, Long> {
  val tokens: Map<String, String> = seedTokens(
    SeedThemeOptions(
      seed = seed,
      isDark = dark,
      variant = variant,
      contrastLevel = contrastLevel,
      secondarySeed = secondarySeed,
      tertiarySeed = tertiarySeed,
    ),
  )
  val out = HashMap<String, Long>()
  for ((token, value) in tokens) {
    val argb = parseCssColor(value) ?: continue
    val name = token.removePrefix("--").split('-').mapIndexed { i, part ->
      if (i == 0) part else part.replaceFirstChar { it.uppercase() }
    }.joinToString("")
    out[name] = argb
  }
  return out
}

/**
 * The colours a host app handed over beyond the palette's tokens, by name: what its theme
 * resolves that the palette has no field for (an avatar's tints, `avatarBlue`, …, and `backing`,
 * the surface fill the island is drawn on).
 */
val LocalThemeColors = staticCompositionLocalOf<Map<String, Long>> { emptyMap() }

/** A flat surface owns its backing and adjusts quiet ink only if the current palette would lose AA. */
private fun BloomPalette.onSurface(fill: Color?): BloomPalette {
  if (fill == null) return this
  val muted = contrastRatio(fill, mutedForeground) < 4.5
  val faint = contrastRatio(fill, faintForeground) < 4.5
  if (!muted && !faint) return this
  return with(buildMap {
    if (muted) put("mutedForeground", quietText(fill, foreground, 7.0).toArgb().toLong())
    if (faint) put("faintForeground", quietText(fill, foreground, 4.5).toArgb().toLong())
  })
}

@Composable @androidx.compose.ui.UiComposable
internal fun SurfaceContent(fill: Color?, content: @Composable () -> Unit) {
  val parent = BloomTheme.palette
  val palette = remember(parent, fill) { parent.onSurface(fill) }
  CompositionLocalProvider(LocalBacking provides (fill ?: LocalBacking.current), LocalPalette provides palette, content = content)
}

/**
 * The page's fill, the language's `page` colour (`Colors.page`, `.screenBackground(.page)`): what a host paints its screens on (`colors["page"]`, Mention's panel `card`),
 * else, in the light scheme, the theme's `background`, and in the dark one its `card`: Bloom's first surface over the page is a
 * step off it in dark (`levelBackground`, src/styles/surface-levels.ts: `surfaceFillOn(page)`), and React Native paints its
 * screens on that surface (the `gemies` preset: `#203b19`, where `background` is `#001200`, near black), as the designs'
 * captures show. The stack's screens and the lenses over them read it; a sheet or a menu keeps the theme's `background`, as
 * Bloom's sheets draw on it. On a TV (`LocalTv`) it is the `background` in either scheme: a TV's page is near black, its pictures carry
 * the colour.
 */
@Composable @androidx.compose.ui.UiComposable
@ReadOnlyComposable
fun bloomPageFill(): Color =
  LocalThemeColors.current["page"]?.let { Color(it) } ?: if (LocalDark.current && !LocalTv.current) Colors.card else Colors.background

/**
 * A theme's colours as React Native's Bloom hands them over (`useColorTokens()`: `background` to
 * `#fff8f6`, `rgb(255 248 246)`, `rgba(…)`), as ARGB by field name. A value it cannot read is left
 * out, so the preset's colour stays.
 */
fun parseThemeColors(json: String?): Map<String, Long>? {
  if (json.isNullOrBlank()) return null
  val obj = try { org.json.JSONObject(json) } catch (_: org.json.JSONException) { return null }
  val out = HashMap<String, Long>()
  for (name in obj.keys()) {
    val argb = parseCssColor(obj.optString(name)) ?: continue
    out[name] = argb
  }
  return out
}

/** `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(r g b)`, `rgb(r g b / a)`, `rgb(r, g, b)` and `rgba(r, g, b, a)`. */
internal fun parseCssColor(text: String): Long? {
  val t = text.trim().lowercase()
  if (t.startsWith("#")) {
    val hex = t.substring(1)
    val full = when (hex.length) {
      3 -> hex.map { "$it$it" }.joinToString("") + "ff"
      6 -> hex + "ff"
      8 -> hex
      else -> return null
    }
    val v = full.toLongOrNull(16) ?: return null
    val rgb = v ushr 8
    val a = v and 0xff
    return (a shl 24) or rgb
  }
  val open = t.indexOf('(')
  if (open < 0 || !t.endsWith(")") || !t.startsWith("rgb")) return null
  val parts = t.substring(open + 1, t.length - 1).replace("/", " ").replace(",", " ").split(' ').filter { it.isNotEmpty() }
  if (parts.size < 3) return null
  fun channel(p: String): Long? =
    if (p.endsWith("%")) p.dropLast(1).toDoubleOrNull()?.let { Math.round(it * 2.55).toLong() } else p.toDoubleOrNull()?.let { Math.round(it).toLong() }
  val r = channel(parts[0]) ?: return null
  val g = channel(parts[1]) ?: return null
  val b = channel(parts[2]) ?: return null
  val a = parts.getOrNull(3)?.let { p ->
    if (p.endsWith("%")) p.dropLast(1).toDoubleOrNull()?.div(100.0) else p.toDoubleOrNull()
  } ?: 1.0
  val alpha = Math.round(a.coerceIn(0.0, 1.0) * 255).toLong()
  return (alpha shl 24) or (r.coerceIn(0, 255) shl 16) or (g.coerceIn(0, 255) shl 8) or b.coerceIn(0, 255)
}

/**
 * `Color(red:green:blue:opacity:)` of a `.bloom` file with a computed channel (SwiftUI's sRGB
 * initializer): each channel from 0 to 1, clamped, as Compose's `Color` takes it. A channel
 * written out is a constant (`Color(0xAARRGGBB)`), which bloomc writes itself.
 */
fun bloomColor(red: Double, green: Double, blue: Double, opacity: Double = 1.0): Color {
    fun channel(value: Double): Float = if (value.isNaN()) 0f else value.coerceIn(0.0, 1.0).toFloat()
    return Color(red = channel(red), green = channel(green), blue = channel(blue), alpha = channel(opacity))
}

/**
 * `Color(mix: a, with: b, by: t)` of a `.bloom` file: `a` mixed toward `b` by `t` (0 is `a`, 1 is
 * `b`, clamped), channel by channel in sRGB as CSS's `color-mix(in srgb, …)` does it, premultiplied
 * by each alpha. Both colours are already resolved in the theme in scope (a role is read where the
 * view draws, so the mix follows the scheme). Compose's own `lerp` mixes in Oklab, which is not
 * what the web draws; this is one pass over the floats, a value class in and out.
 */
fun bloomColorMix(from: Color, to: Color, by: Double): Color {
    val share = if (by.isNaN()) 0f else by.coerceIn(0.0, 1.0).toFloat()
    val keep = 1f - share
    val alpha = from.alpha * keep + to.alpha * share
    if (alpha <= 0f) return Color.Transparent
    val fromWeight = from.alpha * keep
    val toWeight = to.alpha * share
    return Color(
        red = (from.red * fromWeight + to.red * toWeight) / alpha,
        green = (from.green * fromWeight + to.green * toWeight) / alpha,
        blue = (from.blue * fromWeight + to.blue * toWeight) / alpha,
        alpha = alpha,
    )
}

/**
 * `Color(light: a, dark: b)` of a `.bloom` file: `a` in the light scheme, `b` in the dark one,
 * chosen by the scheme in scope (`LocalDark`) where the view draws, so a colour scope that forces
 * a scheme is followed.
 */
@Composable @androidx.compose.ui.UiComposable
@ReadOnlyComposable
fun bloomColorPair(light: Color, dark: Color): Color = if (LocalDark.current) dark else light

/**
 * `Color(hex: s)` of a `.bloom` file with a computed `s`: a hex of 3, 4, 6 or 8 digits (CSS's
 * order, the alpha last), as the TypeScript runtime's `colorHex` reads it; anything else is
 * transparent, so a colour read from data never stops the view drawing.
 */
fun bloomHexColor(hex: String): Color {
    val digits = hex.removePrefix("#")
    if (!hex.startsWith("#") || digits.any { Character.digit(it, 16) < 0 }) return Color.Transparent
    val full = when (digits.length) {
        3, 4 -> digits.map { "$it$it" }.joinToString("")
        6, 8 -> digits
        else -> return Color.Transparent
    }
    val rgb = full.substring(0, 6).toLong(16)
    val alpha = if (full.length == 8) full.substring(6).toLong(16) else 0xFFL
    return Color((alpha shl 24) or rgb)
}
