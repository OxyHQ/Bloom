// Bloom's Dialog on the Kotlin runtime, as React Native presents it on a phone (`dialog/Dialog.tsx`):
// the centred placement is a detached sheet and the bottom placement Bloom's flush bottom sheet
// (`DialogBottomSheet`), both through `BottomSheetBase` ([SheetWindow]).
package so.oxy.bloom.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import so.oxy.bloom.std.Binding

/** Where a dialog is presented (`DialogPlacement`). A phone draws `center` as a floating sheet. */
enum class DialogPlacement { center, left, right, start, end, bottom }

/** Bloom's dialog geometry on a phone (`placement.ts`, `SURFACE_SHAPES.dialog`, `Dialog.tsx`). */
internal object DialogGeometry {
  /** `DEFAULT_DIALOG_CONTENT_PADDING`. */
  val contentPadding = 20.dp

  /** `SURFACE_SHAPES.dialog` / `dialogSheet`: `radius-28`. */
  val corner = 28.dp

  /** The centred dialog's sheet on a phone: 500 wide at most, dimmed at 0.7 as a stacked sheet is. */
  val centerMaxWidth = 500.dp
  const val CENTER_DIM = 0.7f

  /** The bottom placement: `SHEET_MAX_WIDTH`, `BACKDROP_DIM_OPACITY`, `DEFAULT_MAX_HEIGHT_RATIO`. */
  val bottomMaxWidth = 800.dp
  const val BOTTOM_DIM = 0.28f
  const val BOTTOM_MAX_HEIGHT_RATIO = 0.9f
}

/**
 * `Dialog(…children).presented($open)`: Bloom's dialog while [presented] holds. On a phone the
 * `center` placement (the default) is a floating sheet 16dp in from the sides and above the
 * navigation bar, and `bottom` ([presentAt]; a phone is below every tier of
 * `.presentAt(.bottom, { md: "center" })`) Bloom's bottom sheet hanging from the bottom edge (up to
 * [maxHeightRatio] of the window, 0.9 by default), with the navigation bar's height under its body;
 * [detached] floats it as the centred one floats. Either way the card has a 28dp corner and
 * BottomSheet's pill, rises on the sheet's spring over the blurred, dimmed app, and closes from a
 * press outside, Back or a pull down, which set [presented] false; [onDismissed] is called once it
 * has left. [dismissOnBackdrop] false keeps it open against those (the app closes it).
 *
 * The body ([padding] in, 20 by default) is the declarative [title] (22/30 semibold, 16 below or 4
 * above a [message]), the [message] (16/22 in the quiet ink, 16 below), then [content]; it
 * scrolls in the card once the card is at its tallest, unless [scrollable] is false. [label] (or
 * the title) names it to assistive technology.
 */
@Composable
fun Dialog(
  presented: Binding<Boolean>,
  title: String? = null,
  message: String? = null,
  label: String? = null,
  presentAt: DialogPlacement = DialogPlacement.center,
  padding: Dp = DialogGeometry.contentPadding,
  maxHeightRatio: Double? = null,
  dismissOnBackdrop: Boolean = true,
  scrollable: Boolean = true,
  detached: Boolean = false,
  onDismissed: (() -> Unit)? = null,
  testID: String? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit = {},
) {
  val bottom = presentAt == DialogPlacement.bottom
  val floating = !bottom || detached
  SheetWindow(
    open = presented.get(),
    onOpenChange = { if (!it) presented.set(false) },
    onClosed = onDismissed,
    label = label ?: title,
    detached = floating,
    dim = if (bottom) DialogGeometry.BOTTOM_DIM else DialogGeometry.CENTER_DIM,
    corner = DialogGeometry.corner,
    maxWidth = if (bottom) DialogGeometry.bottomMaxWidth else DialogGeometry.centerMaxWidth,
    // The centred placement passes no ratio to its sheet on a phone (the window's top gap caps it).
    maxHeightRatio = if (bottom) (maxHeightRatio?.toFloat() ?: DialogGeometry.BOTTOM_MAX_HEIGHT_RATIO) else 1f,
    dismissible = dismissOnBackdrop,
    scrollable = scrollable,
    handle = SheetHandleKind.sheet,
  ) {
    Column(
      modifier
        .fillMaxWidth()
        .then(if (testID != null) Modifier.testTag(testID) else Modifier)
        .padding(padding),
    ) {
      if (title != null && title.isNotEmpty()) {
        Text(
          title,
          font = Font.title1Semibold.copy(fontSize = 22.sp, lineHeight = 30.sp),
          foreground = Colors.foreground,
          modifier = Modifier.padding(bottom = if (message.isNullOrEmpty()) 16.dp else 4.dp),
        )
      }
      if (message != null && message.isNotEmpty()) {
        Text(
          message,
          font = Font.headlineRegular,
          foreground = Colors.muted,
          modifier = Modifier.padding(bottom = 16.dp),
        )
      }
      content()
      // A flush sheet keeps its last row above the gesture bar (folded while the keyboard is up,
      // which covers the bar).
      if (!floating) {
        val density = LocalDensity.current
        val ime = WindowInsets.ime.getBottom(density)
        val bar = with(density) { WindowInsets.navigationBars.getBottom(this).toDp() }
        if (ime == 0 && bar > 0.dp) Spacer(Modifier.height(bar))
      }
    }
  }
}
