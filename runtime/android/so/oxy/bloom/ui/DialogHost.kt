// `Dialogs.bloom`'s confirm, choose and alert on Android: the host's dialogs (`bloomDialogs`), drawn as
// Bloom's surfaces draw `confirm()` and `alert()` (src/surfaces/prompts.tsx) on a phone: a centred
// card over the dimmed backdrop, the title and the message, the buttons stacked full width.
package so.oxy.bloom.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.mutableFloatStateOf
import kotlinx.coroutines.launch
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import so.oxy.bloom.std.DialogQueue
import so.oxy.bloom.std.DialogRequest
import so.oxy.bloom.std.bloomDialogs
import so.oxy.bloom.std.preferredLocale

/**
 * The app's dialogs, placed once at its root (inside `BloomThemeProvider`): while it is composed,
 * a program's `await confirm(...)` and `await alert(...)` show here. One dialog shows at a time,
 * the newest on top; the one under it shows again once it is answered. Leaving, it answers every
 * open dialog false.
 */
@Composable @androidx.compose.ui.UiComposable
fun DialogHost() {
  val queue = remember { DialogQueue() }
  DisposableEffect(queue) {
    bloomDialogs = queue
    onDispose {
      if (bloomDialogs === queue) bloomDialogs = null
      queue.dismissAll()
    }
  }
  val pending by queue.pending.collectAsState()
  val top = pending.lastOrNull() ?: return
  key(top) {
    WindowOverlayColors {
      DialogCard(top, onAlternate = { queue.answerAlternate(top) }) { confirmed -> queue.answer(top, confirmed) }
    }
  }
}

/** Bloom's centred card (`CenteredCard`): 20 from the window's sides, at most 480 wide, 28 round. */
private val CARD_GUTTER = 20.dp
private val CARD_MAX_WIDTH = 480.dp
private val CARD_RADIUS = 28.dp
private val CARD_PADDING = 20.dp

/**
 * One request as `DialogContent` draws it on a phone: the title (22/30 semibold), the message
 * (16/22 in the muted text), then the buttons at lg, full width, 8 apart: confirm (the accent,
 * or danger when destructive) over cancel (subtle neutral), or an alert's lone OK. Back and a
 * press on the backdrop answer false.
 */
@Composable @androidx.compose.ui.UiComposable
private fun DialogCard(request: DialogRequest, onAlternate: () -> Unit, onAnswer: (Boolean) -> Unit) {
  val messages = dialogMessages(preferredLocale())
  // The window the card's glass samples: the app's, which the dialog's own window covers.
  val presenter = LocalView.current
  Dialog(
    onDismissRequest = { onAnswer(false) },
    properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
  ) {
    // The card's backdrop is every overlay's (`bloomBackdrop`, the scrim, the window's blur and the fade): no platform dim under it.
    // Edge to edge (`PresentationWindow`): the backdrop covers the whole screen, the bars drawn over it.
    val window = presentationWindow(lightBars = !LocalDark.current)
    val instant = Environment.accessibilityReduceMotion
    LaunchedEffect(window) {
      window?.setDimAmount(0f)
      window?.setWindowAnimations(0)
    }
    val fade = remember { androidx.compose.animation.core.Animatable(0f) }
    LaunchedEffect(instant) {
      fade.animateTo(
        1f,
        androidx.compose.animation.core.tween(if (instant) 0 else SheetGeometry.FADE_MS, easing = androidx.compose.animation.core.FastOutSlowInEasing),
      )
    }
    var retreat by remember { mutableFloatStateOf(0f) }
    var reset by remember { mutableStateOf<kotlinx.coroutines.Job?>(null) }
    val scope = rememberCoroutineScope()
    PresentationBack(
      window, true,
      begin = { reset?.cancel() },
      progress = { if (!instant) retreat = it },
      cancel = {
        reset = scope.launch { androidx.compose.animation.core.Animatable(retreat).animateTo(0f, androidx.compose.animation.core.tween(135)) { retreat = value } }
      },
      commit = { onAnswer(false) },
    )
    val presence = { fade.value * (1f - 0.8f * retreat) }
    val wash = { presence() * 0.36f }
    if (window != null) BloomWindowBlur(window, presenter) { presence() * 0.26f }
    Box(Modifier.fillMaxSize()) {
      Box(
        Modifier
          .fillMaxSize()
          .bloomBackdrop(wash)
          .clickable(interactionSource = null, indication = null) { onAnswer(false) },
      )
      val shape = RoundedCornerShape(CARD_RADIUS)
      var glassOrigin by remember { mutableStateOf<Offset?>(null) }
      Column(
        Modifier
          .align(Alignment.Center)
          .windowInsetsPadding(WindowInsets.systemBars)
          .padding(horizontal = CARD_GUTTER)
          .widthIn(max = CARD_MAX_WIDTH)
          .fillMaxWidth()
          // A floating panel: Bloom's one glass at the overlay's veil, as the web's dialog (`glass(panel, true, 'overlay')`).
          .graphicsLayer {
            alpha = presence()
            scaleX = 0.9f + 0.1f * alpha
            scaleY = scaleX
          }
          .onGloballyPositioned { glassOrigin = it.localToScreen(Offset.Zero) }
          .clip(shape)
          .bloomSheetGlass(presenter, CARD_RADIUS, true, wash) { glassOrigin }
          .semantics { paneTitle = request.title }
          .padding(CARD_PADDING),
      ) {
        val sans = BloomFonts.sans()
        BasicText(
          request.title,
          style = TextStyle(fontSize = 22.sp, lineHeight = 30.sp, fontWeight = FontWeight.SemiBold, color = Colors.foreground, fontFamily = sans),
          modifier = Modifier.padding(bottom = if (request.message != null) 4.dp else 16.dp).semantics { heading() },
        )
        request.message?.let { message ->
          BasicText(
            message,
            style = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, color = Colors.muted, fontFamily = sans),
            modifier = Modifier.padding(bottom = 16.dp),
          )
        }
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          val wide = Modifier.fillMaxWidth()
          if (request.confirm) {
            Button(
              request.confirmLabel ?: messages.confirm,
              onPress = { onAnswer(true) },
              size = ButtonSize.lg,
              tint = if (request.destructive) Tone.danger else Tone.accent,
              modifier = wide,
            )
            // A choice's second way on (`choose`), between confirm and cancel: danger when it destroys, else outlined.
            request.alternateLabel?.let { alternate ->
              Button(
                alternate,
                onPress = onAlternate,
                size = ButtonSize.lg,
                style = if (request.destructiveAlternate) ButtonStyle.solid else ButtonStyle.outline,
                tint = if (request.destructiveAlternate) Tone.danger else Tone.neutral,
                modifier = wide,
              )
            }
            Button(
              request.cancelLabel ?: messages.cancel,
              onPress = { onAnswer(false) },
              size = ButtonSize.lg,
              style = ButtonStyle.subtle,
              tint = Tone.neutral,
              modifier = wide,
            )
          } else {
            Button(messages.ok, onPress = { onAnswer(true) }, size = ButtonSize.lg, tint = Tone.accent, modifier = wide)
          }
        }
      }
    }
  }
}

// ---- strings (src/surfaces/messages.ts, COMMON_MESSAGES.cancel, src/locale/translations/*.ts) ----

/** The default button words in one language: `SURFACES_MESSAGES`' confirm and ok, the common cancel. */
private class DialogMessages(val confirm: String, val cancel: String, val ok: String)

/** Each Bloom language's, by its language subtag; English otherwise. */
private val DIALOG_MESSAGES = mapOf(
  "en" to DialogMessages("Confirm", "Cancel", "OK"),
  "ar" to DialogMessages("تأكيد", "إلغاء", "حسنًا"),
  "bn" to DialogMessages("নিশ্চিত করুন", "বাতিল", "ঠিক আছে"),
  "ca" to DialogMessages("Confirma", "Cancel·la", "D'acord"),
  "de" to DialogMessages("Bestätigen", "Abbrechen", "Okay"),
  "es" to DialogMessages("Confirmar", "Cancelar", "Aceptar"),
  "fr" to DialogMessages("Confirmer", "Annuler", "D’accord"),
  "hi" to DialogMessages("पुष्टि करें", "रद्द करें", "ठीक है"),
  "id" to DialogMessages("Konfirmasi", "Batal", "Oke"),
  "it" to DialogMessages("Conferma", "Annulla", "Va bene"),
  "ja" to DialogMessages("確認", "キャンセル", "了解"),
  "pt" to DialogMessages("Confirmar", "Cancelar", "Certo"),
  "ru" to DialogMessages("Подтвердить", "Отмена", "ОК"),
  "tr" to DialogMessages("Onayla", "İptal", "Tamam"),
  "zh" to DialogMessages("确认", "取消", "确定"),
)

private fun dialogMessages(locale: String): DialogMessages =
  DIALOG_MESSAGES[locale.substringBefore('-').substringBefore('_').lowercase()] ?: DIALOG_MESSAGES.getValue("en")
