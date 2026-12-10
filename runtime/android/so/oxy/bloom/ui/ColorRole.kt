// A colour role held as a value (`let tint: ColorRole`, `LegalPolicy(tint: .success)`): the role, as the DOM holds its token, and
// its colour read where it is drawn, in the scheme drawn there (`color`). A constant of the program built outside any view can hold
// one; `Colors` reads the theme and is only read in a composition.
package so.oxy.bloom.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.graphics.Color

@Suppress("EnumEntryName")
enum class ColorRole {
  foreground, muted, textTertiary, primary, primaryText, onPrimary, secondary, onSecondary, tertiary, onTertiary, background, surface, popover, border, input, success, successText, warning, warningText, error, onError, info, mutedFill, card, destructive, white, black, transparent, onSurface, accent, errorText, infoText, vivid, onVivid, secondaryText, tertiaryText, primarySubtle, secondarySubtle, tertiarySubtle, successSubtle, warningSubtle, errorSubtle, infoSubtle, page, surfaceFill, raisedFill, mediaScrim, wash;

  /** The role's colour in the scheme it is drawn in. */
  val color: Color
    @Composable @ReadOnlyComposable get() = when (this) {
    foreground -> Colors.foreground
    muted -> Colors.muted
    textTertiary -> Colors.textTertiary
    primary -> Colors.primary
    primaryText -> Colors.primaryText
    onPrimary -> Colors.onPrimary
    secondary -> Colors.secondary
    onSecondary -> Colors.onSecondary
    tertiary -> Colors.tertiary
    onTertiary -> Colors.onTertiary
    background -> Colors.background
    surface -> Colors.surface
    popover -> Colors.popover
    border -> Colors.border
    input -> Colors.input
    success -> Colors.success
    successText -> Colors.successText
    warning -> Colors.warning
    warningText -> Colors.warningText
    error -> Colors.error
    onError -> Colors.onError
    info -> Colors.info
    mutedFill -> Colors.mutedFill
    card -> Colors.card
    destructive -> Colors.destructive
    white -> Colors.white
    black -> Colors.black
    transparent -> Colors.transparent
    onSurface -> Colors.onSurface
    accent -> Colors.accent
    errorText -> Colors.errorText
    infoText -> Colors.infoText
    vivid -> Colors.vivid
    onVivid -> Colors.onVivid
    secondaryText -> Colors.secondaryText
    tertiaryText -> Colors.tertiaryText
    primarySubtle -> Colors.primarySubtle
    secondarySubtle -> Colors.secondarySubtle
    tertiarySubtle -> Colors.tertiarySubtle
    successSubtle -> Colors.successSubtle
    warningSubtle -> Colors.warningSubtle
    errorSubtle -> Colors.errorSubtle
    infoSubtle -> Colors.infoSubtle
    page -> Colors.page
    surfaceFill -> Colors.surfaceFill
    raisedFill -> Colors.raisedFill
    mediaScrim -> Colors.mediaScrim
    wash -> Colors.wash
    }
}
