// BloomUI's text inputs and form furniture for the kotlin-compose backend (ADR 0003): `TextField`,
// `SecureField`, `Field`, `Label`, `InputOtp`, `Admonition` and a labelled `Divider`, drawn as
// Bloom's React Native components draw them on Android (src/text-field, src/field, src/label,
// src/input-otp, src/admonition, src/divider): the same geometry, palette and states, with the
// platform's own text input underneath (its IME actions, autofill and secure entry).
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import so.oxy.bloom.std.Binding
import kotlin.math.roundToInt
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isAltPressed
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import kotlinx.coroutines.launch
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.InterceptPlatformTextInput
import androidx.compose.ui.platform.PlatformTextInputInterceptor
import androidx.compose.ui.platform.PlatformTextInputMethodRequest
import kotlinx.coroutines.flow.first

// ---- the tokens the inputs take (spec `enums`) ------------------------------------------------

/** `.keyboard()`: the keyboard a text input asks for (React Native's `keyboardType`). */
enum class Keyboard { default, emailAddress, numeric, numberPad, decimalPad, phonePad, url, webSearch }

/** The top toolbar and its search share presentation while the text remains the caller's binding. */
internal val LocalTopToolbarSearch = androidx.compose.runtime.staticCompositionLocalOf<androidx.compose.runtime.MutableState<Boolean>?> { null }

/**
 * `Search($query)`: Bloom's search field (src/search), the field presentation: a [TextField] shell
 * that is a pill, 44 tall under a finger (Bloom's touch target; 36 is its look on a pointer), the
 * magnifying glass first, and the ✕ while it has text, which clears the binding (or calls `.onClearText`) and keeps the
 * focus. Its name is `.label()` (Bloom's localized "Search" by default), its placeholder too unless
 * `.placeholder()` says otherwise. The return key is the search key: it runs `.onSubmit` and leaves
 * the field. No autocorrect and no capitals unless asked; a press that focuses it selects its text.
 *
 * `.collapsible()` draws the top toolbar's search button until `.presented` (or the button) opens
 * the field, and in a bottom toolbar or a button group the field is the toolbar's own plate.
 */
@Composable @androidx.compose.ui.UiComposable
fun Search(
  text: Binding<String>,
  label: String? = null,
  placeholder: String? = null,
  size: ControlSize = ControlSize.md,
  disabled: Boolean = false,
  keyboard: Keyboard? = null,
  inputMode: InputMode? = null,
  autocapitalize: Autocapitalize? = null,
  autocorrect: Boolean? = null,
  submitLabel: SubmitLabel? = null,
  onSubmit: (() -> Unit)? = null,
  onClearText: (() -> Unit)? = null,
  autoFocus: Boolean = false,
  maxLength: Long? = null,
  focused: Binding<Boolean>? = null,
  editable: Boolean = true,
  collapsible: Boolean = false,
  presented: Binding<Boolean>? = null,
  modifier: Modifier = Modifier,
  caret: Binding<Long>? = null,
) {
  val topToolbar = LocalTopToolbarSearch.current
  val local = topToolbar ?: androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
  val open = collapsible && (presented?.value ?: local.value)
  if (topToolbar != null && presented != null) androidx.compose.runtime.SideEffect { topToolbar.value = open }
  val change: (Boolean) -> Unit = { value -> if (presented != null) presented.set(value) else local.value = value }
  val searchName = label ?: so.oxy.bloom.std.BloomWords.search
  val clearQuery = onClearText ?: { text.set("") }
  val trigger = remember { FocusRequester() }
  var restore by remember { mutableStateOf(false) }
  val dismiss = { restore = true; change(false) }
  androidx.activity.compose.BackHandler(open) { dismiss() }
  if (collapsible && !open) {
    Box(modifier.focusRequester(trigger)) { TopToolbarIconButton(Icons.search, searchName, !disabled) { change(true) } }
    if (restore) LaunchedEffect(Unit) { trigger.requestFocus(); restore = false }
    return
  }
  val inBottomToolbar = LocalFloatingBottomToolbarInput.current
  val inGroup = LocalButtonGroup.current
  if (!open && !inBottomToolbar && !inGroup) {
    FieldInput(
      text, searchName, placeholder ?: searchName, size, disabled, invalid = false, icon = Icons.search,
      trailingIcon = null, keyboard = keyboard, inputMode = inputMode, autocapitalize = autocapitalize,
      autocorrect = autocorrect, contentType = null, submitLabel = submitLabel, onSubmit = onSubmit,
      autoFocus = autoFocus, maxLength = maxLength, focused = focused, editable = editable,
      revealable = false, secure = false, shape = CircleShape, minHeight = SEARCH_TOUCH_HEIGHT,
      search = true, onClearText = clearQuery, modifier = modifier, caret = caret,
    )
    return
  }
  val ownsPlate = inBottomToolbar && !inGroup
  val editor = remember { FocusRequester() }
  var editing by remember { mutableStateOf(false) }
  val focusManager = LocalFocusManager.current
  val focusBinding = if (ownsPlate) Binding({ focused?.get() ?: editing }, { value ->
    editing = value
    if (focused != null && focused.get() != value) focused.set(value)
  }) else focused
  Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.sm)) {
    val plate = when {
      !ownsPlate -> Modifier.weight(1f)
      adaptiveTouch -> Modifier.weight(1f).heightIn(min = chromeControl).bloomGlass(GlassValue.regular)
      else -> Modifier.weight(1f).bloomGlass(GlassValue.regular).padding(vertical = Space.xs)
    }
    CompositionLocalProvider(LocalButtonGroup provides (inGroup || ownsPlate), LocalBottomToolbarSearchControls provides ownsPlate) {
      Row(plate, verticalAlignment = Alignment.CenterVertically) {
        if (open && !ownsPlate) TopToolbarIconButton(Icons.close, so.oxy.bloom.std.BloomWords.close, dismiss)
        TextField(
          text, label = searchName, placeholder = placeholder ?: searchName, size = size,
          disabled = disabled, keyboard = keyboard, inputMode = inputMode, autocapitalize = autocapitalize ?: Autocapitalize.none,
          autocorrect = autocorrect ?: false, submitLabel = submitLabel ?: SubmitLabel.search, onSubmit = onSubmit,
          autoFocus = autoFocus || open, maxLength = maxLength, focused = focusBinding, editable = editable,
          modifier = Modifier.weight(1f).focusRequester(editor), caret = caret,
          icon = if (inBottomToolbar) Icons.search else null, bare = inBottomToolbar || inGroup,
        )
        // While editing, a floating toolbar already presents Cancel outside the field.
        if ((!ownsPlate || !editing) && text.value.isNotEmpty()) {
          TopToolbarIconButton(Icons.close, so.oxy.bloom.std.BloomWords.clearSearch, !disabled && editable) {
            clearQuery()
            runCatching { editor.requestFocus() }
          }
        }
      }
    }
    if (ownsPlate && editing) {
      TopToolbarIconButton(Icons.close, so.oxy.bloom.std.BloomWords.cancel, !disabled && editable) {
        clearQuery()
        focusManager.clearFocus()
        if (open) dismiss()
      }
    }
  }
}

/** `.inputMode()`: the kind of text it takes; it wins over `.keyboard()`, as in React Native. */
enum class InputMode { none, text, decimal, numeric, tel, search, email, url }

/** `.autocapitalize()`. */
enum class Autocapitalize { none, sentences, words, characters }

/** `.contentType()`: what the input holds, for the platform's autofill (`autoComplete`). */
// A class of tokens, not an enum: `name` is one of them.
class ContentType private constructor(val token: String) {
  override fun toString() = token

  companion object {
    val off = ContentType("off")
    val email = ContentType("email")
    val username = ContentType("username")
    val password = ContentType("password")
    val newPassword = ContentType("newPassword")
    val currentPassword = ContentType("currentPassword")
    val oneTimeCode = ContentType("oneTimeCode")
    val name = ContentType("name")
    val givenName = ContentType("givenName")
    val familyName = ContentType("familyName")
    val tel = ContentType("tel")
    val postalCode = ContentType("postalCode")
    val streetAddress = ContentType("streetAddress")
    val url = ContentType("url")
  }
}

/**
 * `.textContentType()`: iOS's autofill kinds. Android takes `.contentType()` alone, as React
 * Native does, so these are accepted and draw nothing here.
 */
class TextContentType private constructor(val token: String) {
  override fun toString() = token

  companion object {
    val none = TextContentType("none")
    val URL = TextContentType("URL")
    val addressCity = TextContentType("addressCity")
    val addressCityAndState = TextContentType("addressCityAndState")
    val addressState = TextContentType("addressState")
    val countryName = TextContentType("countryName")
    val creditCardNumber = TextContentType("creditCardNumber")
    val creditCardExpiration = TextContentType("creditCardExpiration")
    val creditCardExpirationMonth = TextContentType("creditCardExpirationMonth")
    val creditCardExpirationYear = TextContentType("creditCardExpirationYear")
    val creditCardSecurityCode = TextContentType("creditCardSecurityCode")
    val creditCardType = TextContentType("creditCardType")
    val creditCardName = TextContentType("creditCardName")
    val creditCardGivenName = TextContentType("creditCardGivenName")
    val creditCardMiddleName = TextContentType("creditCardMiddleName")
    val creditCardFamilyName = TextContentType("creditCardFamilyName")
    val emailAddress = TextContentType("emailAddress")
    val familyName = TextContentType("familyName")
    val fullStreetAddress = TextContentType("fullStreetAddress")
    val givenName = TextContentType("givenName")
    val jobTitle = TextContentType("jobTitle")
    val location = TextContentType("location")
    val middleName = TextContentType("middleName")
    val name = TextContentType("name")
    val namePrefix = TextContentType("namePrefix")
    val nameSuffix = TextContentType("nameSuffix")
    val nickname = TextContentType("nickname")
    val organizationName = TextContentType("organizationName")
    val postalCode = TextContentType("postalCode")
    val streetAddressLine1 = TextContentType("streetAddressLine1")
    val streetAddressLine2 = TextContentType("streetAddressLine2")
    val sublocality = TextContentType("sublocality")
    val telephoneNumber = TextContentType("telephoneNumber")
    val username = TextContentType("username")
    val password = TextContentType("password")
    val newPassword = TextContentType("newPassword")
    val oneTimeCode = TextContentType("oneTimeCode")
    val birthdate = TextContentType("birthdate")
    val birthdateDay = TextContentType("birthdateDay")
    val birthdateMonth = TextContentType("birthdateMonth")
    val birthdateYear = TextContentType("birthdateYear")
    val cellularEID = TextContentType("cellularEID")
    val cellularIMEI = TextContentType("cellularIMEI")
    val dateTime = TextContentType("dateTime")
    val flightNumber = TextContentType("flightNumber")
    val shipmentTrackingNumber = TextContentType("shipmentTrackingNumber")
  }
}

/** `.submitLabel()`: the return key's action (`returnKeyType`). */
enum class SubmitLabel { done, go, next, search, send }

/** `InputOtp(…).characters()`. */
enum class OtpCharacters { numeric, alphanumeric }

/** `Divider().lineStyle()`: one hairline, two framing hairlines, a soft strip. */
enum class DividerStyle { single, double, fill }

/** `Divider().align()`: where a label sits on the line. */
enum class DividerAlign { start, center, end }

/** `Admonition().style()`. */
enum class AdmonitionStyle { info, tip, warning, error, apology }

// ---- colour arithmetic (src/styles/color-contrast.ts, src/styles/surface-levels.ts) -----------

/** `mixColors`: `top` over `base` at `alpha`, per 8-bit channel, opaque. */
internal fun mixColors(base: Color, top: Color, alpha: Float): Color {
  fun ch(x: Float, y: Float) = ((y * 255f) * alpha + (x * 255f) * (1f - alpha)).roundToInt().coerceIn(0, 255)
  return Color(ch(base.red, top.red), ch(base.green, top.green), ch(base.blue, top.blue))
}

private fun channel(v: Float): Double {
  val c = (v * 255f).roundToInt() / 255.0
  return if (c <= 0.03928) c / 12.92 else Math.pow((c + 0.055) / 1.055, 2.4)
}

internal fun relativeLuminance(c: Color): Double = 0.2126 * channel(c.red) + 0.7152 * channel(c.green) + 0.0722 * channel(c.blue)

internal fun contrastRatio(a: Color, b: Color): Double {
  val la = relativeLuminance(a)
  val lb = relativeLuminance(b)
  return (maxOf(la, lb) + 0.05) / (minOf(la, lb) + 0.05)
}

/** `quietText`: the quietest blend of `text` over `surface` that still clears `minRatio`. */
internal fun quietText(surface: Color, text: Color, minRatio: Double): Color {
  if (contrastRatio(surface, text) <= minRatio) return text
  var lo = 0f
  var hi = 1f
  repeat(16) {
    val mid = (lo + hi) / 2
    if (contrastRatio(mixColors(surface, text, mid), surface) >= minRatio) hi = mid else lo = mid
  }
  var t = hi
  while (t <= 1f) {
    val candidate = mixColors(surface, text, t)
    if (contrastRatio(candidate, surface) >= minRatio) return candidate
    t += 1f / 255f
  }
  return text
}

/**
 * `surfaceFillOn`: the next surface up from `parent` (a text field's fill, [Colors.raisedFill]),
 * the theme's text over it at 7% (light) or 10% (dark).
 */
@Composable @androidx.compose.ui.UiComposable
@ReadOnlyComposable
fun surfaceFillOn(parent: Color): Color {
  val amount = if (LocalDark.current) 0.1f else 0.07f
  val step = mixColors(parent, Colors.foreground, amount)
  return if (contrastRatio(step, Colors.foreground) >= 4.5) step else mixColors(parent, Colors.background, amount * 2f)
}

/** `surfaceTextOn(…).textTertiary`: the quietest text rung legible on `parent` (AA, 4.5:1). */
@Composable @androidx.compose.ui.UiComposable
@ReadOnlyComposable
internal fun tertiaryTextOn(parent: Color): Color = quietText(parent, Colors.foreground, 4.5)

/** Bloom's sans face (Inter) over a ramp style, with Android's font padding off (`includeFontPadding: false`). */
@Composable @androidx.compose.ui.UiComposable
internal fun inputStyle(style: TextStyle, color: Color): TextStyle =
  style.copy(
    color = color,
    fontFamily = BloomFonts.sans(),
    lineHeight = TextUnit.Unspecified,
    platformStyle = PlatformTextStyle(includeFontPadding = false),
  )

/** A glyph at any size (an [Icon] is on the icon scale). */
@Composable @androidx.compose.ui.UiComposable
private fun Glyph(icon: IconData, size: Dp, color: Color) {
  androidx.compose.foundation.Canvas(Modifier.size(size)) {
    val s = this.size.width / icon.width
    scale(s, s, pivot = androidx.compose.ui.geometry.Offset.Zero) {
      for (p in icon.parsed) drawPath(p, color)
    }
  }
}

/** A ramp style drawn as Bloom's `Text` draws it (its line height, Inter or the display face). */
@Composable @androidx.compose.ui.UiComposable
internal fun rampStyle(style: TextStyle, color: Color): TextStyle =
  textStyleOf(style, TextUnit.Unspecified).let { it.copy(color = color, fontFamily = BloomFonts.of(it)) }

// ---- the field a control is in (src/field/context.ts) -----------------------------------------

/** What a `Field` hands its control: its label (the control's name), invalid and disabled. */
class FieldControl(val label: String?, val invalid: Boolean, val disabled: Boolean, val required: Boolean)

val LocalFieldControl = staticCompositionLocalOf<FieldControl?> { null }

// ---- TextField ----------------------------------------------------------------------------------

/** `TEXT_FIELD_GEOMETRY`: the shell's height and side padding by size. */
internal fun fieldHeight(size: ControlSize): Dp = when (size) {
  ControlSize.xs -> 24.dp
  ControlSize.sm -> 32.dp
  ControlSize.md -> 36.dp
  ControlSize.lg -> 44.dp
  ControlSize.xl -> 56.dp
}

internal fun fieldPadding(size: ControlSize): Dp = when (size) {
  ControlSize.xs -> 4.dp
  ControlSize.sm -> 6.dp
  ControlSize.md -> 8.dp
  ControlSize.lg, ControlSize.xl -> 10.dp
}

/** A floating-label field's text: Bloom's 14 on 1.2 (the kit's `FloatingLabelInput`), with its Android room above and under it. */
internal val FLOAT_FIELD_LINE = 16.8.sp
internal val FLOAT_FIELD_TOP = 24.dp
internal val FLOAT_FIELD_BOTTOM = 6.dp

/**
 * `.floatingLabel()`'s label (the old kit's `FloatingLabelInput`): drawn over the input where its text starts, 6 in from the shell's edge ([start] from where it is placed),
 * Bloom's 14 (medium) in the placeholder's colour 16 down at rest, and the hint's 12 caption 5 from the top while the field has focus or
 * text, over the kit's fast 150 ms (the system's animation scale applies). An invalid field's label is the error's, a disabled one's the
 * disabled text's. Not in the accessibility tree: the field is named by the label.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun FloatingFieldLabel(label: String, floated: Boolean, invalid: Boolean, disabled: Boolean, palette: FieldPalette, start: Dp) {
  val motion = androidx.compose.animation.core.tween<Float>(150)
  val progress by androidx.compose.animation.core.animateFloatAsState(if (floated) 1f else 0f, motion, label = "floating label")
  val rest = when {
    invalid -> palette.placeholderInvalid
    disabled -> palette.textDisabled
    else -> palette.placeholder
  }
  val up = when {
    invalid -> palette.error
    disabled -> palette.textDisabled
    else -> palette.hint
  }
  BasicText(
    label,
    style = Font.caption1Medium.copy(
      color = androidx.compose.ui.graphics.lerp(rest, up, progress),
      fontFamily = BloomFonts.sans(),
      fontSize = (14f - 2f * progress).sp,
      lineHeight = TextUnit.Unspecified,
    ),
    maxLines = 1,
    overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
    modifier = Modifier
      .offset(x = start, y = (16f - 11f * progress).dp)
      .then(Modifier.clearAndSetSemantics {}),
  )
}

/** `TEXT_FIELD_RADIUS` (`radius-12`). */
internal val FIELD_RADIUS = 12.dp

/** The palette of `resolveTextFieldPalette`, on the surface in scope. */
internal class FieldPalette(
  val restBorder: Color,
  val background: Color,
  val backgroundInvalid: Color,
  val ringFocus: Color,
  val text: Color,
  val textDisabled: Color,
  val placeholder: Color,
  val placeholderInvalid: Color,
  val icon: Color,
  val iconDisabled: Color,
  val iconInvalid: Color,
  val hint: Color,
  val error: Color,
)

@Composable @androidx.compose.ui.UiComposable
internal fun fieldPalette(): FieldPalette {
  val surface = Colors.surfaceFill
  val background = surfaceFillOn(surface)
  val p = BloomTheme.palette
  return FieldPalette(
    restBorder = p.input,
    background = background,
    backgroundInvalid = p.errorSubtle,
    ringFocus = p.primary,
    text = p.foreground,
    textDisabled = p.faintForeground,
    placeholder = tertiaryTextOn(background),
    placeholderInvalid = p.errorText,
    icon = p.mutedForeground,
    iconDisabled = p.faintForeground,
    iconInvalid = p.errorText,
    hint = tertiaryTextOn(surface),
    error = p.errorText,
  )
}

internal fun Keyboard.compose(): KeyboardType = when (this) {
  Keyboard.default, Keyboard.webSearch -> KeyboardType.Text
  Keyboard.emailAddress -> KeyboardType.Email
  Keyboard.numeric, Keyboard.decimalPad -> KeyboardType.Decimal
  Keyboard.numberPad -> KeyboardType.Number
  Keyboard.phonePad -> KeyboardType.Phone
  Keyboard.url -> KeyboardType.Uri
}

private fun InputMode.compose(): KeyboardType = when (this) {
  InputMode.none, InputMode.text, InputMode.search -> KeyboardType.Text
  InputMode.decimal -> KeyboardType.Decimal
  InputMode.numeric -> KeyboardType.Number
  InputMode.tel -> KeyboardType.Phone
  InputMode.email -> KeyboardType.Email
  InputMode.url -> KeyboardType.Uri
}

private fun SubmitLabel.compose(): ImeAction = when (this) {
  SubmitLabel.done -> ImeAction.Done
  SubmitLabel.go -> ImeAction.Go
  SubmitLabel.next -> ImeAction.Next
  SubmitLabel.search -> ImeAction.Search
  SubmitLabel.send -> ImeAction.Send
}

internal fun Autocapitalize.compose(): KeyboardCapitalization = when (this) {
  Autocapitalize.none -> KeyboardCapitalization.None
  Autocapitalize.sentences -> KeyboardCapitalization.Sentences
  Autocapitalize.words -> KeyboardCapitalization.Words
  Autocapitalize.characters -> KeyboardCapitalization.Characters
}

/** React Native's `autoComplete` on Android: the autofill hint each content type sets. */
private fun ContentType.autofill(): androidx.compose.ui.autofill.ContentType? = when (this) {
  ContentType.email -> androidx.compose.ui.autofill.ContentType.EmailAddress
  ContentType.username -> androidx.compose.ui.autofill.ContentType.Username
  ContentType.password, ContentType.currentPassword -> androidx.compose.ui.autofill.ContentType.Password
  ContentType.newPassword -> androidx.compose.ui.autofill.ContentType.NewPassword
  ContentType.oneTimeCode -> androidx.compose.ui.autofill.ContentType.SmsOtpCode
  ContentType.name -> androidx.compose.ui.autofill.ContentType.PersonFullName
  ContentType.givenName -> androidx.compose.ui.autofill.ContentType.PersonFirstName
  ContentType.familyName -> androidx.compose.ui.autofill.ContentType.PersonLastName
  ContentType.tel -> androidx.compose.ui.autofill.ContentType.PhoneNumber
  ContentType.postalCode -> androidx.compose.ui.autofill.ContentType.PostalCode
  ContentType.streetAddress -> androidx.compose.ui.autofill.ContentType.AddressStreet
  else -> null
}

/**
 * `TextField($text, label)`: Bloom's `TextFieldInput` in its `TextField` shell (src/text-field):
 * the filled shell on the surface in scope (36 tall at `md`, 12 round, or a pill with `.shape(.pill)`), its 1 px resting outline
 * and the 2 px ring in the primary colour while it has focus; an invalid field is tinted with the
 * error's subtle fill. `label` names it and is its placeholder unless `.placeholder()` says
 * otherwise (`.placeholder(nil)`: none).
 *
 * The return key runs `.onSubmit` and then leaves the field (React Native's blur-and-submit), but
 * `.submitLabel(.next)` without `.onSubmit` moves to the next field. `.maxLength(n)` stops the
 * text at `n` UTF-16 units, as React Native's does. `.contentType()` is the platform's autofill.
 */
@Composable @androidx.compose.ui.UiComposable
fun TextField(
  text: Binding<String>,
  label: String = "",
  placeholder: String? = label,
  size: ControlSize = ControlSize.md,
  disabled: Boolean = false,
  invalid: Boolean = false,
  icon: IconData? = null,
  trailingIcon: IconData? = null,
  keyboard: Keyboard? = null,
  inputMode: InputMode? = null,
  autocapitalize: Autocapitalize? = null,
  autocorrect: Boolean? = null,
  contentType: ContentType? = null,
  textContentType: TextContentType? = null,
  submitLabel: SubmitLabel? = null,
  onSubmit: (() -> Unit)? = null,
  autoFocus: Boolean = false,
  maxLength: Long? = null,
  focused: Binding<Boolean>? = null,
  editable: Boolean = true,
  revealable: Boolean = false,
  secure: Boolean = false,
  shape: FieldShape = FieldShape.rounded,
  // `.floatingLabel()`: the label in the field, floating up as a caption while it has focus or text ([FloatingFieldLabel]).
  floatingLabel: Boolean = false,
  modifier: Modifier = Modifier,
  bare: Boolean = false,
  // `.caret($at)`: the caret's UTF-16 offset, both ways.
  caret: Binding<Long>? = null,
  // `.onKeyCommand { key in … }`: a hardware ArrowUp, ArrowDown, Enter, Tab, Escape or Backspace before the field; `true` takes it.
  onKeyCommand: ((String) -> Boolean)? = null,
  // `.prefix("@")`: words before the input, in the field's text (the DOM's `bl-tf-affix`, 14 on 20).
  prefix: String? = null,
  // `.suffix("%")`: words after the input (a unit, a domain), in the field's text (the DOM's `bl-tf-affix bl-tf-end`).
  suffix: String? = null,
  // `.multiline()`: the text over several lines, the field growing with it (the DOM's textarea); Return is a new line.
  multiline: Boolean = false,
  // `.font("24")`, `.font(.mono)`: the words typed and the placeholder in that size and face (a code typed into a box of its own),
  // the size's own 14 by default; `.textAlign(.center)`: where they sit in the field.
  font: androidx.compose.ui.text.TextStyle? = null,
  textAlign: TextAlignment? = null,
  // `.tracking(.widest)` (in em of the words' size) or `.tracking(2)` (points): the letter spacing of the words typed and the placeholder
  // (a code box's wide tracking), as a text's; the DOM's input reads the same tracking.
  tracking: Double? = null,
  trackingPoints: Double? = null,
) = FieldInput(
  text, label, placeholder, size, disabled, invalid, icon, trailingIcon, keyboard, inputMode,
  autocapitalize, autocorrect, contentType, submitLabel, onSubmit, autoFocus, maxLength, focused,
  editable, revealable, secure, shape = if (shape == FieldShape.pill) CircleShape else RoundedCornerShape(FIELD_RADIUS),
  modifier = modifier, bare = bare, caret = caret, onKeyCommand = onKeyCommand, floatingLabel = floatingLabel, prefix = prefix,
  suffix = suffix, multiline = multiline && !secure, font = font, textAlign = textAlign, tracking = tracking, trackingPoints = trackingPoints,
)

/** The keys `.onKeyCommand` is asked about, by the name the DOM gives them (`KeyboardEvent.key`); none for the rest. */
internal fun keyCommandName(key: Key): String? = when (key) {
  Key.DirectionUp -> "ArrowUp"
  Key.DirectionDown -> "ArrowDown"
  Key.Enter, Key.NumPadEnter -> "Enter"
  Key.Tab -> "Tab"
  Key.Escape -> "Escape"
  Key.Backspace -> "Backspace"
  else -> null
}

/** `.onKeyCommand`: a hardware list key, without a modifier key held, offered to [handler] before the field; `true` takes it. */
internal fun Modifier.keyCommands(handler: ((String) -> Boolean)?): Modifier =
  if (handler == null) this else onPreviewKeyEvent { event ->
    if (event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
    if (event.isShiftPressed || event.isAltPressed || event.isCtrlPressed || event.isMetaPressed) return@onPreviewKeyEvent false
    val name = keyCommandName(event.key) ?: return@onPreviewKeyEvent false
    handler(name)
  }

/** Whether `s[i]` is the second half of a surrogate pair (a caret never stands between the halves). */
private fun lowSurrogate(s: String, i: Int): Boolean = i in s.indices && s[i].isLowSurrogate()

/**
 * Where the UTF-16 offset [at] in [before] stands in [after] (the web's `mapOffset`): the same place in the text both share before
 * the change, the same place from the end in the text both share after it, else just after the changed text; the end stays the end.
 */
internal fun mapOffset(before: String, after: String, at: Int): Int {
  if (before == after) return at.coerceIn(0, after.length)
  if (at >= before.length) return after.length
  val most = minOf(before.length, after.length)
  var prefix = 0
  while (prefix < most && before[prefix] == after[prefix]) prefix++
  if (prefix in 1 until most && lowSurrogate(before, prefix)) prefix--
  var suffix = 0
  while (suffix < most - prefix && before[before.length - 1 - suffix] == after[after.length - 1 - suffix]) suffix++
  if (suffix > 0 && lowSurrogate(after, after.length - suffix)) suffix--
  return when {
    at <= prefix -> at
    at >= before.length - suffix -> at + after.length - before.length
    else -> after.length - suffix
  }
}

/**
 * The field's text and selection once the binding holds [text]: [state] itself while it shows that text (its selection and an input
 * method's composition kept), else [text] with the selection where it was in the text around the change (`mapOffset`). A field
 * rebuilt from the binding's `String` put the caret at the end: a letter typed at the start of a query the binding changed (a
 * limit, a rule of its own) or a change from code jumped it there.
 */
internal fun keptSelection(state: TextFieldValue, text: String): TextFieldValue {
  if (state.text == text) return state
  val before = state.text
  return TextFieldValue(
    text,
    TextRange(mapOffset(before, text, state.selection.start), mapOffset(before, text, state.selection.end)),
  )
}

/**
 * `.caret($at)`: [base] with its caret where the binding says (a selection's end is the caret), clamped to the text; [base] as it
 * is without a binding or when it is there already.
 */
internal fun withCaret(base: TextFieldValue, caret: Binding<Long>?): TextFieldValue {
  val want = caret?.get()?.coerceIn(0L, base.text.length.toLong())?.toInt() ?: return base
  val at = if (want > 0 && lowSurrogate(base.text, want) && base.text[want - 1].isHighSurrogate()) want - 1 else want
  return if (base.selection.end == at || base.composition != null) base else base.copy(selection = TextRange(at))
}

/**
 * The text field Bloom's `TextField` shell draws, for [TextField], [SecureField] and [Search]: a
 * search is a pill (`shape`) at least `minHeight` tall (the touch target), with the ✕ that clears
 * it while it has text (`clearable`), the search key and no autocorrect or capitals by default,
 * and a press that focuses it selects its text (`selectOnPress`).
 */
@Composable @androidx.compose.ui.UiComposable
internal fun FieldInput(
  text: Binding<String>,
  label: String,
  placeholder: String?,
  size: ControlSize,
  disabled: Boolean,
  invalid: Boolean,
  icon: IconData?,
  trailingIcon: IconData?,
  keyboard: Keyboard?,
  inputMode: InputMode?,
  autocapitalize: Autocapitalize?,
  autocorrect: Boolean?,
  contentType: ContentType?,
  submitLabel: SubmitLabel?,
  onSubmit: (() -> Unit)?,
  autoFocus: Boolean,
  maxLength: Long?,
  focused: Binding<Boolean>?,
  editable: Boolean,
  revealable: Boolean,
  secure: Boolean,
  shape: Shape = RoundedCornerShape(FIELD_RADIUS),
  minHeight: Dp = 0.dp,
  search: Boolean = false,
  onClearText: (() -> Unit)? = null,
  modifier: Modifier = Modifier,
  bare: Boolean = false,
  // A control inside the field before its input (`TextField`'s `leadingAddon`: a phone number's country), 2 before it, the
  // shell 4 in from its start.
  leadingAddon: (@Composable () -> Unit)? = null,
  caret: Binding<Long>? = null,
  onKeyCommand: ((String) -> Boolean)? = null,
  floatingLabel: Boolean = false,
  prefix: String? = null,
  suffix: String? = null,
  multiline: Boolean = false,
  font: androidx.compose.ui.text.TextStyle? = null,
  textAlign: TextAlignment? = null,
  tracking: Double? = null,
  trackingPoints: Double? = null,
) {
  val field = LocalFieldControl.current
  // In an `InputGroup` the group paints the one shell (`InputGroup.kt`): the field draws bare, at the group's size, and takes its
  // invalid and disabled states.
  val group = LocalInputGroup.current
  val bare = bare || group != null
  val size = group?.size ?: size
  val isInvalid = invalid || field?.invalid == true || group?.invalid == true
  val isDisabled = disabled || field?.disabled == true || group?.disabled == true
  val palette = fieldPalette()
  var hasFocus by remember { mutableStateOf(false) }
  var revealed by remember { mutableStateOf(false) }
  val requester = remember { FocusRequester() }
  val focusManager = LocalFocusManager.current
  val inPlate = bare && LocalBottomToolbarSearchControls.current
  val touch = adaptiveTouch && (!bare || inPlate || group != null)
  val target = when {
    !touch -> 0.dp
    inPlate -> dockControlEdge.dp
    else -> ChromeMetrics.touchTarget
  }
  val h = maxOf(fieldHeight(size), minHeight, target)
  val scope = rememberCoroutineScope()
  // The text and its selection, the binding's text kept (Compose's `String` field's own state): a text the binding changed keeps
  // the selection in place (`keptSelection`).
  val value = text.get()
  var state by remember { mutableStateOf(TextFieldValue(value, TextRange(value.length))) }
  val shown = withCaret(keptSelection(state, value), caret)
  SideEffect { if (state != shown) state = shown }
  // Search's select-on-press: a press that focuses it selects its text once, after the press has
  // put the caret; a focus from code (`.autoFocus`, the ✕) selects nothing.
  var pressed by remember { mutableStateOf(false) }

  // Navigation retains the page behind the current one. It can participate in
  // measurement and predictive Back but must not reopen an old IME connection.
  val front = LocalBackInFront.current
  AutoFocusOnce(autoFocus && front, requester)
  val wanted = focused?.get()
  LaunchedEffect(front, wanted) {
    if (front && wanted == true && !hasFocus) runCatching { requester.requestFocus() }
    if ((!front || wanted == false) && hasFocus) focusManager.clearFocus()
  }

  val hidden = secure && !revealed
  val keyboardType = when {
    // A secure field keeps the password keyboard while revealed: no suggestions learn it.
    secure -> KeyboardType.Password
    inputMode != null -> inputMode.compose()
    keyboard != null -> keyboard.compose()
    else -> KeyboardType.Text
  }
  // A multiline field's Return is a new line, unless the app names what it does (`.submitLabel`).
  val defaultIme = if (search) ImeAction.Search else if (multiline) ImeAction.Default else ImeAction.Done
  // React Native's `autoCorrect`: on, the keyboard corrects; off, it suggests nothing either
  // (`TYPE_TEXT_FLAG_NO_SUGGESTIONS`), which Compose's `autoCorrectEnabled = false` does not set.
  val correct = autocorrect ?: !(secure || search)
  val submit: () -> Unit = {
    if (onSubmit != null) onSubmit()
    if (submitLabel == SubmitLabel.next && onSubmit == null) {
      focusManager.moveFocus(FocusDirection.Next)
    } else if (submitLabel != SubmitLabel.next) {
      focusManager.clearFocus()
    }
  }
  val fill = if (isInvalid) palette.backgroundInvalid else palette.background
  val ring = if (!isInvalid && !isDisabled && hasFocus) palette.ringFocus else Colors.transparent
  val textColor = if (isDisabled) palette.textDisabled else palette.text
  val placeholderColor = when {
    isInvalid -> palette.placeholderInvalid
    isDisabled -> palette.textDisabled
    hasFocus -> palette.text
    else -> palette.placeholder
  }
  val iconColor = when {
    isInvalid -> palette.iconInvalid
    isDisabled -> palette.iconDisabled
    else -> palette.icon
  }
  val ownStyle = if (touch) {
    inputStyle(Font.headlineRegular, textColor)
  } else if (inPlate) {
    textStyleOf(Font.body, TextUnit.Unspecified).copy(color = textColor, fontFamily = BloomFonts.sans())
  } else inputStyle(if (size == ControlSize.xs) Font.caption1Regular else Font.bodyRegular, textColor)
  // The field's `.font`: its size (or ramp step) over the size's own, in the face it names (Bloom's display face, the monospace one),
  // on the font's natural line as the DOM's input draws it; `.textAlign` lines the words up.
  val valueStyle = (if (font == null) ownStyle else ownStyle.merge(font).copy(fontFamily = BloomFonts.of(font), lineHeight = TextUnit.Unspecified))
    .let { if (textAlign != null) it.copy(textAlign = textAlign.compose) else it }
    // `.tracking`: the words' letter spacing, an em of their size or points, over the type's own (as `Text` takes it).
    .let { if (tracking != null) it.copy(letterSpacing = tracking.em) else it }
    .let { if (trackingPoints != null) it.copy(letterSpacing = trackingPoints.trackingSp()) else it }
  val name = field?.label ?: label
  val autofill = contentType?.autofill()
    ?: if (secure && contentType == null) androidx.compose.ui.autofill.ContentType.Password else null
  // `.floatingLabel()`: the field is as tall as its caption and line need (the kit's Android geometry: 24 above the text, 6 under it).
  val floats = floatingLabel && !search && !bare
  val lineStyle = if (floats) valueStyle.copy(lineHeight = FLOAT_FIELD_LINE) else valueStyle
  var shell = modifier.fillMaxWidth()
  // A decoration (notably Search's magnifier) belongs to the field. Observe
  // only unconsumed taps so selection, scrolling and trailing buttons win.
  if (front && !isDisabled && (group != null || icon != null)) {
    val ime = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    shell = shell.pointerInput(requester, editable, inputMode, ime) {
      detectTapGestures {
        if (hasFocus) {
          if (editable && inputMode != InputMode.none) ime?.show()
        } else {
          requester.requestFocus()
        }
      }
    }
  }
  if (group == null && bare) {
    shell = shell.heightIn(min = h)
  } else if (group == null) {
    shell = (if (floats || multiline || touch) shell.heightIn(min = h) else shell.height(h)).bloomMaterial(shape, fill)
    if (!isInvalid) shell = shell.border(1.dp, palette.restBorder, shape)
    shell = shell.border(2.dp, ring, shape)
  }
  Row(
    shell.padding(
      start = if (group != null) 0.dp else if (leadingAddon != null) 4.dp else fieldPadding(size),
      end = if (group != null || touch && ((search && value.isNotEmpty()) || (secure && revealable))) 0.dp else fieldPadding(size),
    ),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (leadingAddon != null) {
      Box(Modifier.padding(end = 2.dp)) { leadingAddon() }
    }
    if (icon != null) {
      Icon(icon, if (touch) 22.dp else IconSize.md.dp, iconColor, Modifier.padding(end = 2.dp))
    }
    if (!prefix.isNullOrEmpty()) {
      Text(
        prefix, font = fontOfSize(14.0), leading = leadingOf(20.0), lines = 1L,
        foreground = if (isDisabled) palette.textDisabled else palette.text, modifier = Modifier.padding(end = 2.dp),
      )
    }
    // A multiline field grows with its lines: its first line where a single-line field's sits, the same room under its last.
    val lineHeight = with(LocalDensity.current) { lineStyle.lineHeight.takeIf { it.isSp }?.toDp() ?: 20.dp }
    val contentHeight = when {
      inPlate -> Modifier.padding(vertical = Space.sm)
      multiline && !floats -> Modifier.padding(vertical = ((h - lineHeight) / 2).coerceAtLeast(0.dp))
      // A touch field has a minimum target, not a fixed height. Filling the
      // proposal here steals the entire pane from siblings in a bounded stack.
      bare || floats || touch -> Modifier
      else -> Modifier.fillMaxHeight()
    }
    Box(Modifier.weight(1f).then(contentHeight).padding(start = 4.dp), contentAlignment = if (floats || multiline) Alignment.TopStart else Alignment.CenterStart) {
      if (floats) {
        // 6 in from the shell's edge: the row's padding and the text's 4 put the text at 12.
        FloatingFieldLabel(name, floated = hasFocus || value.isNotEmpty(), invalid = isInvalid, disabled = isDisabled, palette = palette, start = 6.dp - fieldPadding(size) - 4.dp)
      } else if (value.isEmpty() && placeholder != null) {
        // Lined up as the words typed are: across the field's width when they are aligned.
        BasicText(
          placeholder, style = valueStyle.copy(color = placeholderColor), maxLines = 1,
          modifier = if (textAlign != null) Modifier.fillMaxWidth() else Modifier,
        )
      }
      NoSuggestions(!correct) {
        BasicTextField(
          value = shown,
          onValueChange = { next ->
            val limit = maxLength?.toInt()
            val capped = if (limit != null && next.text.length > limit) {
              val t = next.text.take(limit)
              next.copy(text = t, selection = TextRange(minOf(next.selection.start, limit), minOf(next.selection.end, limit)))
            } else next
            state = capped
            if (capped.text != value) text.set(capped.text)
            if (caret != null && caret.get() != capped.selection.end.toLong()) caret.set(capped.selection.end.toLong())
          },
          enabled = !isDisabled,
          readOnly = !editable,
          singleLine = !multiline,
          textStyle = lineStyle,
          decorationBox = { inner ->
            if (floats) Box(Modifier.padding(top = FLOAT_FIELD_TOP, bottom = FLOAT_FIELD_BOTTOM)) { inner() } else inner()
          },
          cursorBrush = SolidColor(palette.ringFocus),
          visualTransformation = if (hidden) PasswordVisualTransformation() else VisualTransformation.None,
          keyboardOptions = KeyboardOptions(
            capitalization = autocapitalize?.compose()
              ?: if (keyboardType == KeyboardType.Text && !search) KeyboardCapitalization.Sentences else KeyboardCapitalization.None,
              autoCorrectEnabled = correct,
            keyboardType = keyboardType,
            imeAction = submitLabel?.compose() ?: defaultIme,
          ),
          keyboardActions = KeyboardActions(
            onDone = { submit() }, onGo = { submit() }, onNext = { submit() },
            onSearch = { submit() }, onSend = { submit() },
          ),
          modifier = Modifier
            .fillMaxWidth()
            .focusProperties { canFocus = front }
            .focusRequester(requester)
            .keyCommands(onKeyCommand)
            .then(
              if (search) {
                Modifier.pointerInput(Unit) {
                  awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                    pressed = true
                  }
                }
              } else Modifier,
            )
            .onFocusChanged {
              if (it.isFocused && !hasFocus && search) {
                val byPress = pressed
                pressed = false
                if (byPress) scope.launch {
                  withFrameNanos { }
                  val n = state.text.length
                  if (n > 0) state = state.copy(selection = TextRange(0, n))
                }
              }
              hasFocus = it.isFocused
              if (focused != null && focused.get() != it.isFocused) focused.set(it.isFocused)
            }
            .semantics {
              if (name.isNotEmpty()) contentDescription = name
              if (isInvalid) error(name)
              if (autofill != null) this.contentType = autofill
            },
        )
      }
    }
    if (!suffix.isNullOrEmpty()) {
      Text(
        suffix, font = fontOfSize(14.0), leading = leadingOf(20.0), lines = 1L,
        foreground = if (isDisabled) palette.textDisabled else palette.text, modifier = Modifier.padding(start = 2.dp),
      )
    }
    if (search && value.isNotEmpty()) {
      // The clear action keeps the keyboard and selection under the editor's control.
      val canClear = !isDisabled && editable
      Button(
        content = { Icon(Icons.close) },
        disabled = !canClear,
        onPress = {
          if (canClear) {
            onClearText?.invoke()
            runCatching { requester.requestFocus() }
          }
        },
        size = ButtonSize.compact,
        style = ButtonStyle.plain,
        tint = Tone.neutral,
        iconOnly = true,
        label = so.oxy.bloom.std.BloomWords.clearSearch,
        modifier = Modifier.padding(start = 8.dp),
      )
    }
    if (secure && revealable) {
      // The reveal button: Bloom's Button, plain neutral, compact and round, on the trailing icon's 8 px gap (ADR 0015).
      Button(
        content = { Icon(if (revealed) Icons.eyeOff else Icons.eye, if (touch) null else IconSize.md) },
        disabled = isDisabled,
        onPress = { if (!isDisabled) revealed = !revealed },
        size = ButtonSize.compact,
        style = ButtonStyle.plain,
        tint = Tone.neutral,
        iconOnly = true,
        label = if (revealed) so.oxy.bloom.std.BloomWords.hidePassword else so.oxy.bloom.std.BloomWords.showPassword,
        modifier = Modifier.padding(start = 4.dp),
      )
    } else if (trailingIcon != null) {
      Icon(trailingIcon, IconSize.md, iconColor, Modifier.padding(start = 8.dp))
    }
  }
}

/** `SecureField($text, label)`: a [TextField] whose text is hidden; `.revealable()` lets the reader show it. */
@Composable @androidx.compose.ui.UiComposable
fun SecureField(
  text: Binding<String>,
  label: String = "",
  placeholder: String? = label,
  size: ControlSize = ControlSize.md,
  disabled: Boolean = false,
  invalid: Boolean = false,
  icon: IconData? = null,
  trailingIcon: IconData? = null,
  keyboard: Keyboard? = null,
  inputMode: InputMode? = null,
  autocapitalize: Autocapitalize? = null,
  autocorrect: Boolean? = null,
  contentType: ContentType? = null,
  textContentType: TextContentType? = null,
  submitLabel: SubmitLabel? = null,
  onSubmit: (() -> Unit)? = null,
  autoFocus: Boolean = false,
  maxLength: Long? = null,
  focused: Binding<Boolean>? = null,
  editable: Boolean = true,
  revealable: Boolean = false,
  shape: FieldShape = FieldShape.rounded,
  floatingLabel: Boolean = false,
  modifier: Modifier = Modifier,
  font: androidx.compose.ui.text.TextStyle? = null,
  textAlign: TextAlignment? = null,
  tracking: Double? = null,
  trackingPoints: Double? = null,
) = TextField(
  text, label, placeholder, size, disabled, invalid, icon, trailingIcon, keyboard, inputMode,
  autocapitalize, autocorrect, contentType, textContentType, submitLabel, onSubmit, autoFocus,
  maxLength, focused, editable, revealable, secure = true, shape = shape, floatingLabel = floatingLabel, modifier = modifier,
  font = font, textAlign = textAlign, tracking = tracking, trackingPoints = trackingPoints,
)

/**
 * The platform keyboard with no suggestions for the text input inside (`enabled`): React Native's
 * `autoCorrect={false}` on Android, `TYPE_TEXT_FLAG_NO_SUGGESTIONS` on the editor.
 *
 * The interceptor is one object for every field, never a new lambda per composition: Compose restarts the input session whenever the
 * interceptor it is given changes (`snapshotFlow { interceptor }.collectLatest`), and a restarted session shows the keyboard again. A search
 * whose keyboard the person had put away came back up at each recomposition of its field (the keyboard leaving, results arriving, a scroll).
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable @androidx.compose.ui.UiComposable
private fun NoSuggestions(enabled: Boolean, content: @Composable () -> Unit) {
  if (!enabled) return content()
  InterceptPlatformTextInput(interceptor = NoSuggestionsInterceptor, content = content)
}

@OptIn(ExperimentalComposeUiApi::class)
private val NoSuggestionsInterceptor = PlatformTextInputInterceptor { request, next ->
  next.startInputMethod(
    object : PlatformTextInputMethodRequest {
      override fun createInputConnection(outAttributes: android.view.inputmethod.EditorInfo): android.view.inputmethod.InputConnection {
        val connection = request.createInputConnection(outAttributes)
        val type = outAttributes.inputType
        if (type and android.text.InputType.TYPE_MASK_CLASS == android.text.InputType.TYPE_CLASS_TEXT) {
          outAttributes.inputType = type or android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
        }
        return connection
      }
    },
  )
}

/** `BUTTON_TOUCH_TARGET`: a search's height under a finger (`touch && { minHeight: 44 }`). */
private val SEARCH_TOUCH_HEIGHT = 44.dp

// ---- Field and Label ----------------------------------------------------------------------------

/**
 * `Label(text)`: Bloom's form label (src/label): `body-medium` in the text colour (the quiet
 * placeholder colour when disabled), a ` *` in the error colour when required, 4 above the control.
 * `.size(.xs)` is `body-2-medium`, `.md` and `.lg` `headline-medium`.
 */
@Composable @androidx.compose.ui.UiComposable
fun Label(
  text: String,
  size: ControlSize = ControlSize.sm,
  required: Boolean = false,
  disabled: Boolean = false,
  modifier: Modifier = Modifier,
) {
  val palette = fieldPalette()
  val ramp = when (size) {
    ControlSize.xs -> Font.body2Medium
    ControlSize.sm -> Font.bodyMedium
    ControlSize.md, ControlSize.lg, ControlSize.xl -> Font.headlineMedium
  }
  val color = if (disabled) palette.placeholder else palette.text
  Row(modifier.padding(bottom = 4.dp).semantics { heading() }) {
    BasicText(text, style = rampStyle(ramp, color))
    if (required) BasicText(" *", style = rampStyle(ramp, palette.error))
  }
}

/**
 * `Field(label) { control }`: Bloom's `Field` (src/field): the label above its control, then the
 * error (an alert, said when it appears) or the description below, `caption-1-medium`, 4 under
 * it. The control inside takes the field's label as its name, and its invalid and disabled state.
 */
@Composable @androidx.compose.ui.UiComposable
fun Field(
  label: String? = null,
  description: String? = null,
  error: String? = null,
  required: Boolean = false,
  disabled: Boolean = false,
  multiple: Boolean = false,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val palette = fieldPalette()
  val enclosing = LocalFieldControl.current
  val hasError = !error.isNullOrEmpty()
  val isDisabled = disabled || enclosing?.disabled == true
  val control = FieldControl(
    label = if (multiple) null else label,
    invalid = hasError || enclosing?.invalid == true,
    disabled = isDisabled,
    required = required || enclosing?.required == true,
  )
  Column(modifier.fillMaxWidth()) {
    if (label != null) Label(label, required = required, disabled = isDisabled)
    CompositionLocalProvider(LocalFieldControl provides control) { content() }
    val hint = Modifier.padding(top = 4.dp + 1.dp)
    if (hasError) {
      BasicText(
        error!!,
        hint.semantics { liveRegion = LiveRegionMode.Assertive },
        style = rampStyle(Font.caption1Medium, palette.error),
      )
    } else if (description != null) {
      BasicText(
        description,
        hint,
        style = rampStyle(Font.caption1Medium, if (isDisabled) palette.placeholder else palette.hint),
      )
    }
  }
}

// ---- InputOtp -----------------------------------------------------------------------------------

private fun cleanOtp(raw: String, characters: OtpCharacters, length: Int): String {
  val kept = if (characters == OtpCharacters.alphanumeric) {
    raw.filter { it in 'A'..'Z' || it in 'a'..'z' || it in '0'..'9' }.uppercase()
  } else {
    raw.filter { it in '0'..'9' }
  }
  return kept.take(length)
}

/**
 * `InputOtp($code)`: Bloom's one-time-code boxes (src/input-otp): `length` boxes of 48 with 8
 * between them (12 between groups of `.groupSize()`), each the field's 12-round fill with a 1 px
 * outline and the primary ring around the box being typed into; the characters in the mono face
 * at `title-3-medium`. It is one platform text input under the boxes, so a paste, the keyboard's
 * suggestion and the SMS code autofill (`SmsOtpCode`) fill every box at once. The binding holds
 * the raw characters (digits, or upper-cased letters and digits); `.onComplete` runs when the
 * last box is filled.
 */
@Composable @androidx.compose.ui.UiComposable
fun InputOtp(
  code: Binding<String>,
  length: Long = 6,
  characters: OtpCharacters = OtpCharacters.numeric,
  onComplete: ((String) -> Unit)? = null,
  invalid: Boolean = false,
  disabled: Boolean = false,
  groupSize: Long? = null,
  autoFocus: Boolean = false,
  modifier: Modifier = Modifier,
) {
  val field = LocalFieldControl.current
  val isInvalid = invalid || field?.invalid == true
  val isDisabled = disabled || field?.disabled == true
  val n = length.toInt().coerceAtLeast(1)
  val p = BloomTheme.palette
  val value = cleanOtp(code.get(), characters, n)
  var hasFocus by remember { mutableStateOf(false) }
  val requester = remember { FocusRequester() }
  AutoFocusOnce(autoFocus, requester)
  val shape = RoundedCornerShape(FIELD_RADIUS)
  val digit = inputStyle(Font.title3Medium, if (isDisabled) p.faintForeground else if (isInvalid) p.errorText else p.foreground)
    .copy(fontFamily = BloomMonoFont.family(), fontFeatureSettings = "tnum", textAlign = TextAlign.Center)
  val name = field?.label ?: "One-time code"
  BasicTextField(
    value = TextFieldValue(value, TextRange(value.length)),
    onValueChange = { next ->
      val cleaned = cleanOtp(next.text, characters, n)
      if (cleaned != value) {
        code.set(cleaned)
        if (cleaned.length == n) onComplete?.invoke(cleaned)
      }
    },
    enabled = !isDisabled,
    singleLine = true,
    cursorBrush = SolidColor(Colors.transparent),
    textStyle = digit.copy(color = Colors.transparent),
    keyboardOptions = if (characters == OtpCharacters.alphanumeric) {
      KeyboardOptions(capitalization = KeyboardCapitalization.Characters, autoCorrectEnabled = false, keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Done)
    } else {
      KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done)
    },
    modifier = modifier
      .focusRequester(requester)
      .onFocusChanged { hasFocus = it.isFocused }
      .semantics {
        contentDescription = name
        contentType = androidx.compose.ui.autofill.ContentType.SmsOtpCode
        if (isInvalid) error(name)
      },
    decorationBox = { inner ->
      androidx.compose.foundation.layout.BoxWithConstraints {
        // The platform's input, invisible under the boxes: it holds the caret and the IME.
        Box(Modifier.size(1.dp).alpha(0f)) { inner() }
        val group = groupSize?.toInt() ?: 0
        fun gapBefore(i: Int) = when {
          i == 0 -> 0.dp
          // `marginLeft: GROUP_GAP` on the box, beside the row's 8 gap.
          group > 0 && i % group == 0 -> 8.dp + 12.dp
          else -> 8.dp
        }
        // 48 wide, every box giving way alike when the row is narrower (`flexShrink: 1`, `minWidth: 0`).
        val gaps = (0 until n).fold(0.dp) { sum, i -> sum + gapBefore(i) }
        val boxWidth = if (maxWidth == Dp.Infinity) 48.dp else minOf(48.dp, ((maxWidth - gaps) / n).coerceAtLeast(0.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
          val active = value.length.coerceAtMost(n - 1)
          for (i in 0 until n) {
            val gap = gapBefore(i)
            // The layout Spacer: the runtime's `RowScope.Spacer` is a flexible one.
            if (gap > 0.dp) androidx.compose.foundation.layout.Spacer(Modifier.width(gap))
            val focusedBox = hasFocus && !isDisabled && i == active
            val border = when {
              focusedBox -> p.primary
              isInvalid -> p.errorText
              else -> p.input
            }
            val bg = when {
              isDisabled -> p.surface
              isInvalid -> p.errorSubtle
              else -> p.surface
            }
            // The focused box's ring is 2 px outside it (`0 0 0 2px`), a stroke so a translucent
            // fill (the invalid tint) does not show it through. The box's own surface is the
            // material's (its edge, as the Kotlin Button draws BUTTON_SHADOW's surface).
            var box = Modifier.width(boxWidth).height(48.dp)
            if (focusedBox) {
              box = box.drawBehind {
                val ring = 2.dp.toPx()
                drawRoundRect(
                  p.primary,
                  topLeft = androidx.compose.ui.geometry.Offset(-ring / 2, -ring / 2),
                  size = androidx.compose.ui.geometry.Size(size.width + ring, size.height + ring),
                  cornerRadius = androidx.compose.ui.geometry.CornerRadius(FIELD_RADIUS.toPx() + ring / 2),
                  style = androidx.compose.ui.graphics.drawscope.Stroke(width = ring),
                )
              }
            }
            Box(
              box.bloomMaterial(shape, bg).border(1.dp, border, shape),
              contentAlignment = Alignment.Center,
            ) {
              val ch = value.getOrNull(i)?.toString() ?: ""
              BasicText(ch, style = digit)
            }
          }
        }
      }
    },
  )
}

// ---- Admonition ---------------------------------------------------------------------------------

private class AdmonitionGeometry(val padding: Dp, val rowGap: Dp, val icon: Dp, val contentGap: Dp, val font: TextStyle)

private fun admonitionGeometry(size: ControlSize) = when (size) {
  ControlSize.xs -> AdmonitionGeometry(8.dp, 8.dp, 16.dp, 2.dp, TextStyle(fontSize = 12.sp, lineHeight = 18.sp))
  ControlSize.sm -> AdmonitionGeometry(12.dp, 10.dp, 18.dp, 3.dp, TextStyle(fontSize = 13.sp, lineHeight = 20.sp))
  ControlSize.md -> AdmonitionGeometry(16.dp, 12.dp, 20.dp, 4.dp, TextStyle(fontSize = 14.sp, lineHeight = 22.sp))
  ControlSize.lg, ControlSize.xl -> AdmonitionGeometry(20.dp, 16.dp, 24.dp, 6.dp, TextStyle(fontSize = 16.sp, lineHeight = 24.sp))
}

/**
 * `Admonition(Text(…)).style(.warning)`: Bloom's notice (src/admonition): the style's subtle tint,
 * 16 round, a 1 px edge of its solid colour at 30%, then its glyph (information, light bulb,
 * alert, forbid, unhappy face) in the tint's text colour beside the text, 14/22 at `md`.
 */
@Composable @androidx.compose.ui.UiComposable
fun Admonition(
  text: String? = null,
  style: AdmonitionStyle = AdmonitionStyle.info,
  size: ControlSize = ControlSize.md,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val p = BloomTheme.palette
  val g = admonitionGeometry(size)
  // TONE_MAP and resolveAccentColors: (tint, accent, solid fill) by style.
  val (tint, accent, solid) = when (style) {
    AdmonitionStyle.info -> Triple(p.infoSubtle, p.infoText, p.info)
    AdmonitionStyle.tip -> Triple(p.successSubtle, p.successText, p.success)
    AdmonitionStyle.warning -> Triple(p.warningSubtle, p.warningText, p.warning)
    AdmonitionStyle.error -> Triple(p.errorSubtle, p.errorText, p.error)
    AdmonitionStyle.apology -> Triple(p.muted, p.mutedForeground, p.mutedForeground)
  }
  val glyph = when (style) {
    AdmonitionStyle.info -> Icons.information
    AdmonitionStyle.tip -> Icons.lightbulb
    AdmonitionStyle.warning -> Icons.alert
    AdmonitionStyle.error -> Icons.forbid
    AdmonitionStyle.apology -> Icons.emotionUnhappy
  }
  val shape = RoundedCornerShape(16.dp)
  Box(
    modifier
      .fillMaxWidth()
      .bloomMaterial(shape, tint)
      .border(1.dp, solid.copy(alpha = solid.alpha * 0.3f), shape)
      .padding(g.padding),
  ) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(g.rowGap), verticalAlignment = Alignment.Top) {
      Glyph(glyph, g.icon, accent)
      Column(
        Modifier.weight(1f).heightIn(min = 20.dp),
        verticalArrangement = Arrangement.spacedBy(g.contentGap, Alignment.CenterVertically),
      ) {
        if (text != null) BasicText(text, style = textStyleOf(g.font, g.font.lineHeight).copy(color = p.foreground, fontFamily = BloomFonts.sans()))
        CompositionLocalProvider(LocalForeground provides p.foreground) { content?.invoke() }
      }
    }
  }
}

// ---- Divider ------------------------------------------------------------------------------------

/**
 * `Divider()`: Bloom's `Divider` (src/divider): a 1 px line in the input outline colour across its
 * stack, upright in an `HStack` (the emitter writes `axis = Axis.vertical` for one there, or
 * `.axis(.vertical)` names it), as tall as the row's other children; `.lineStyle(.double)` two
 * framing lines 8 apart, `.fill` a soft 8 tall strip. With a label (`Divider(Text("or"))`) the
 * label sits on the line, `body-medium` in the secondary text colour, 12 from each side's line
 * (`.align()` drops the line before or after it), centred on an upright one with the line above
 * and below it. `.spacing()` is its margin along the stack.
 */
@Composable @androidx.compose.ui.UiComposable
fun Divider(
  label: String? = null,
  lineStyle: DividerStyle = DividerStyle.single,
  alignment: DividerAlign = DividerAlign.center,
  spacing: Dp = 0.dp,
  tint: Color? = null,
  axis: Axis = Axis.horizontal,
  modifier: Modifier = Modifier,
) {
  val labelColor = BloomTheme.palette.mutedForeground
  DividerDrawn(
    if (label == null) null else ({ BasicText(label, style = rampStyle(Font.bodyMedium, labelColor)) }),
    lineStyle, alignment, spacing, tint, axis, modifier,
  )
}

/** `Divider(view)`: a divider with a view of the app's on its line. */
@Composable @androidx.compose.ui.UiComposable
fun Divider(
  label: @Composable () -> Unit,
  lineStyle: DividerStyle = DividerStyle.single,
  alignment: DividerAlign = DividerAlign.center,
  spacing: Dp = 0.dp,
  tint: Color? = null,
  axis: Axis = Axis.horizontal,
  modifier: Modifier = Modifier,
) = DividerDrawn(label, lineStyle, alignment, spacing, tint, axis, modifier)

@Composable @androidx.compose.ui.UiComposable
private fun DividerDrawn(
  label: (@Composable () -> Unit)?,
  lineStyle: DividerStyle,
  alignment: DividerAlign,
  spacing: Dp,
  tint: Color?,
  axis: Axis,
  modifier: Modifier,
) {
  // In a menu, the line between rows: the menu's separator.
  if (LocalInMenu.current) {
    MenuSeparator(modifier.layoutId(MenuChild.divider))
    return
  }
  val p = BloomTheme.palette
  val line = tint ?: p.input
  if (axis == Axis.vertical) {
    // In a row, as tall as its other children (the DOM's `align-self: stretch`); elsewhere the height it is given.
    val upright = modifier.bloomRowStretch().padding(horizontal = spacing).fillMaxHeight()
    if (label == null) {
      Box(upright.width(1.dp).background(line))
      return
    }
    // The label on the line, centred across it, the line above and below it (`.align()` drops the one before or after).
    val box = when (lineStyle) {
      DividerStyle.double -> Modifier.drawFramingSides(line).padding(horizontal = 10.dp)
      DividerStyle.fill -> Modifier.background(p.surface, RoundedCornerShape(10.dp)).padding(horizontal = 10.dp, vertical = 16.dp)
      DividerStyle.single -> Modifier
    }
    val along = when (alignment) {
      DividerAlign.start -> Arrangement.spacedBy(12.dp, Alignment.Top)
      DividerAlign.center -> Arrangement.spacedBy(12.dp, Alignment.CenterVertically)
      DividerAlign.end -> Arrangement.spacedBy(12.dp, Alignment.Bottom)
    }
    Column(upright.then(box), verticalArrangement = along, horizontalAlignment = Alignment.CenterHorizontally) {
      val single = lineStyle == DividerStyle.single
      if (single && alignment != DividerAlign.start) Box(Modifier.weight(1f).width(1.dp).background(line))
      Box { label() }
      if (single && alignment != DividerAlign.end) Box(Modifier.weight(1f).width(1.dp).background(line))
    }
    return
  }
  if (label == null) {
    val shape = when (lineStyle) {
      DividerStyle.double -> Modifier.height(8.dp).drawFramingLines(line)
      DividerStyle.fill -> Modifier.height(8.dp).background(p.surface, CircleShape)
      DividerStyle.single -> Modifier.height(1.dp).background(line)
    }
    Box(modifier.padding(vertical = spacing).fillMaxWidth().then(shape))
    return
  }
  val container = when (lineStyle) {
    DividerStyle.double -> Modifier.drawFramingLines(line).padding(vertical = 10.dp)
    DividerStyle.fill -> Modifier.background(p.surface, RoundedCornerShape(10.dp)).padding(horizontal = 16.dp, vertical = 10.dp)
    DividerStyle.single -> Modifier
  }
  val arrangement = when (alignment) {
    DividerAlign.start -> Arrangement.spacedBy(12.dp, Alignment.Start)
    DividerAlign.center -> Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally)
    DividerAlign.end -> Arrangement.spacedBy(12.dp, Alignment.End)
  }
  Row(
    modifier.padding(vertical = spacing).fillMaxWidth().then(container),
    horizontalArrangement = arrangement,
    verticalAlignment = Alignment.CenterVertically,
  ) {
    val single = lineStyle == DividerStyle.single
    if (single && alignment != DividerAlign.start) Box(Modifier.weight(1f).height(1.dp).background(line))
    Box { label() }
    if (single && alignment != DividerAlign.end) Box(Modifier.weight(1f).height(1.dp).background(line))
  }
}

/** A line along the leading and the trailing edges (an upright `double` divider). */
private fun Modifier.drawFramingSides(color: Color): Modifier = this.then(
  Modifier.drawBehind {
    val w = 1.dp.toPx()
    drawRect(color, size = androidx.compose.ui.geometry.Size(w, size.height))
    drawRect(color, topLeft = androidx.compose.ui.geometry.Offset(size.width - w, 0f), size = androidx.compose.ui.geometry.Size(w, size.height))
  },
)

/** A line along the top and the bottom edges (the `double` divider). */
private fun Modifier.drawFramingLines(color: Color): Modifier = this.then(
  Modifier.drawBehind {
    val w = 1.dp.toPx()
    drawRect(color, size = androidx.compose.ui.geometry.Size(size.width, w))
    drawRect(color, topLeft = androidx.compose.ui.geometry.Offset(0f, size.height - w), size = androidx.compose.ui.geometry.Size(size.width, w))
  },
)

/**
 * Bloom's mono face (JetBrains Mono, `MONO_FONT_FAMILY`) from the app's assets
 * (`fonts/JetBrainsMono.ttf`), the platform's monospace where the app has none.
 */
object BloomMonoFont {
  @Volatile private var loaded: androidx.compose.ui.text.font.FontFamily? = null

  @Composable
  fun family(): androidx.compose.ui.text.font.FontFamily {
    loaded?.let { return it }
    val assets = androidx.compose.ui.platform.LocalContext.current.applicationContext.assets
    val path = "fonts/JetBrainsMono.ttf"
    val family = if (runCatching { assets.open(path).close() }.isSuccess) {
      androidx.compose.ui.text.font.FontFamily(androidx.compose.ui.text.font.Font(path, assets, FontWeight.Normal))
    } else {
      androidx.compose.ui.text.font.FontFamily.Monospace
    }
    return family.also { loaded = it }
  }
}

/**
 * `.autoFocus()`: the field takes the focus once, when its screen first shows it. Kept with the screen's saved state, so a field that leaves the
 * composition and comes back (a list's first row scrolled away and back, a toolbar drawn again) does not ask again and the keyboard stays as the
 * person left it. With [waitForSheet] (`.focusWhenPresented()`), in a sheet it waits for the sheet to finish opening ([LocalSheetSettled]): the
 * keyboard rises under a card at rest (a composer in a sheet, as the original's `useFocusWhenPresented`).
 */
@Composable @androidx.compose.ui.UiComposable
internal fun AutoFocusOnce(autoFocus: Boolean, requester: androidx.compose.ui.focus.FocusRequester, waitForSheet: Boolean = false) {
  if (!autoFocus) return
  var done by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
  val settled = if (waitForSheet) LocalSheetSettled.current else null
  if (!done) {
    LaunchedEffect(Unit) {
      if (settled != null) androidx.compose.runtime.snapshotFlow { settled.value }.first { it }
      runCatching { requester.requestFocus() }
      done = true
    }
  }
}
