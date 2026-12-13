package so.oxy.bloom.ui

// The TV host (`docs/tv.mdx` §1 and §3): what the generated `MainActivity` of the TV bundle (`bloom build android --tv`) puts around the
// app. A TV may crop the edges of the picture (overscan), so inside the host [TvScreen.overscan] of each side is part of the safe area
// ([bloomSafeDrawing]): every `.safeAreaPadding()` and every read of the safe area keeps content inside it, while the page's colour
// reaches the edges.

import android.view.KeyEvent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.focus.focusProperties
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.union
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import so.oxy.bloom.std.preferredLocale

/**
 * The safe area as Bloom reads it (`.safeAreaPadding()`, `@Environment(\.safeAreaInsets)`): the window's (bars, cutout, keyboard) and, in
 * the TV host, the TV's overscan, [TvScreen.overscan] of the window on each side (48 × 27 dp on a 1080p TV). It is computed from the
 * window's size, never from what the platform reports, which a TV leaves at none and some TVs' Android never dispatches: content stays
 * inside what every TV shows, while a page's colour and a row's scroll still reach the screen's edges.
 */
val bloomSafeDrawing: WindowInsets
  @Composable get() {
    val window = WindowInsets.safeDrawing
    if (!LocalTv.current) return window
    val screen = LocalConfiguration.current
    val x = (screen.screenWidthDp * TvScreen.overscan).dp
    val y = (screen.screenHeightDp * TvScreen.overscan).dp
    return window.union(WindowInsets(left = x, top = y, right = x, bottom = y))
  }

/** Inside the TV host: what is drawn is the TV's (the player's remote, §4). The host chooses it, never the app. */
val LocalTv = staticCompositionLocalOf { false }

/**
 * The TV bundle's page: [Colors.page] to the screen's edges, overscan and all, with the app on it, and no system bars (a TV draws none;
 * a device that has them, a tablet running the TV bundle, shows them while a swipe asks for them).
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomTvHost(content: @Composable () -> Unit) {
  val view = androidx.compose.ui.platform.LocalView.current
  androidx.compose.runtime.DisposableEffect(view) {
    val window = view.context.activity()?.window
    if (window != null) {
      androidx.core.view.WindowCompat.getInsetsController(window, view).apply {
        systemBarsBehavior = androidx.core.view.WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        hide(androidx.core.view.WindowInsetsCompat.Type.systemBars())
      }
    }
    onDispose {}
  }
  CompositionLocalProvider(LocalTv provides true) {
    // The focus a window starts with is the system's pick of the first view drawn (the rail, while the page's rows are still read): on a
    // TV it waits for the app's start instead (a `.defaultFocus()` that starts every section, `BloomFocusStart`), or the first key, so no
    // section remembers a place the person never chose.
    Box(
      Modifier.fillMaxSize().background(Colors.page)
        .focusProperties { onEnter = { if (!BloomFocusStart.moved && !BloomFocusStart.taking) cancelFocusChange() } }
        .focusGroup(),
    ) {
      // Drawn before the app, so its Back is the last to be asked: everything the app's views take first (a row, a player, a stack).
      TvBack()
      content()
    }
  }
}

/**
 * The TV's Back where nothing in the app takes it (`docs/tv.mdx` §2), a TV app's: the focus moves one step towards the screen's leading
 * edge (from a row's first card, into the rail, which opens); with nowhere to go, the app asks before it closes ([TvExitDialog]). A row's
 * own Back ([RowBack]), a player's, an `.onBack` and a stack's pushed screen come first.
 */
@Composable @androidx.compose.ui.UiComposable
private fun TvBack() {
  val keys = androidx.compose.ui.platform.LocalInputModeManager.current.inputMode == androidx.compose.ui.input.InputMode.Keyboard
  val focus = androidx.compose.ui.platform.LocalFocusManager.current
  val rtl = androidx.compose.ui.platform.LocalLayoutDirection.current == androidx.compose.ui.unit.LayoutDirection.Rtl
  val view = androidx.compose.ui.platform.LocalView.current
  var asking by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
  androidx.activity.compose.BackHandler(enabled = keys) {
    val leading = if (rtl) androidx.compose.ui.focus.FocusDirection.Right else androidx.compose.ui.focus.FocusDirection.Left
    if (!focus.moveFocus(leading)) asking = true
  }
  if (asking) TvExitDialog(onStay = { asking = false }, onExit = { view.context.activity()?.finish() })
}

/** The TV's exit dialog's size, a TV app's (a 1080p TV is 960 × 540): the card's width and its buttons'. */
internal object TvExitGeometry {
  val width = 326.dp
  val button = 221.dp
  /** How far it rises as it fades in. */
  val rise = 12.dp
}

/**
 * "Exit <app>?" (`docs/tv.mdx` §2): a card on the surface in the middle of the screen over the backdrop, the app's name in its title and
 * two buttons stacked, **Keep watching** first and focused, then **Exit**. It fades in on the `dismiss` motion (150 ms) rising a little;
 * Back, like Keep watching, closes it.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun TvExitDialog(onStay: () -> Unit, onExit: () -> Unit) {
  val context = androidx.compose.ui.platform.LocalContext.current
  val app = androidx.compose.runtime.remember(context) { context.applicationInfo.loadLabel(context.packageManager).toString() }
  val words = tvExitMessages(preferredLocale())
  Dialog(
    onDismissRequest = onStay,
    properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
  ) {
    val window = presentationWindow(lightBars = !LocalDark.current)
    val view = androidx.compose.ui.platform.LocalView.current
    // A TV draws no system bars ([BloomTvHost]): its dialog's window hides them too, as the app's own window does.
    androidx.compose.runtime.LaunchedEffect(window) {
      window ?: return@LaunchedEffect
      window.setDimAmount(0f)
      androidx.core.view.WindowCompat.getInsetsController(window, view).apply {
        systemBarsBehavior = androidx.core.view.WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        hide(androidx.core.view.WindowInsetsCompat.Type.systemBars())
      }
    }
    val shown = androidx.compose.runtime.remember { androidx.compose.animation.core.Animatable(0f) }
    val stay = androidx.compose.runtime.remember { androidx.compose.ui.focus.FocusRequester() }
    androidx.compose.runtime.LaunchedEffect(Unit) {
      runCatching { stay.requestFocus() }
      shown.animateTo(1f, TvMotion.dismiss)
    }
    val density = androidx.compose.ui.platform.LocalDensity.current
    Box(Modifier.fillMaxSize().bloomBackdrop { shown.value }, contentAlignment = androidx.compose.ui.Alignment.Center) {
      androidx.compose.foundation.layout.Column(
        Modifier
          .graphicsLayer {
            alpha = shown.value
            translationY = with(density) { TvExitGeometry.rise.toPx() } * (1f - shown.value)
          }
          .width(TvExitGeometry.width)
          .background(Colors.raisedFill, androidx.compose.foundation.shape.RoundedCornerShape(Corner.lg))
          .semantics { paneTitle = words.title(app) }
          .padding(vertical = Space.xl, horizontal = Space.lg),
        horizontalAlignment = androidx.compose.ui.Alignment.CenterHorizontally,
        verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(Space.sm),
      ) {
        androidx.compose.foundation.text.BasicText(
          words.title(app),
          style = Font.title3Semibold.copy(
            color = Colors.foreground, fontFamily = BloomFonts.sans(), textAlign = androidx.compose.ui.text.style.TextAlign.Center,
          ),
          modifier = Modifier.padding(bottom = Space.md).semantics { heading() },
        )
        Button(
          words.stay, onPress = onStay, size = ButtonSize.lg, style = ButtonStyle.subtle, tint = Tone.neutral,
          modifier = Modifier.width(TvExitGeometry.button).focusRequester(stay),
        )
        // The app's screensaver, where it has one for this device (`app.screensaver.on`): shown now, as a TV app's gallery is.
        if (BloomScreensaver.hosts > 0) {
          Button(
            words.screensaver, onPress = { onStay(); BloomScreensaver.show() }, size = ButtonSize.lg, style = ButtonStyle.subtle,
            tint = Tone.neutral, modifier = Modifier.width(TvExitGeometry.button),
          )
        }
        Button(
          words.exit, onPress = onExit, size = ButtonSize.lg, style = ButtonStyle.subtle, tint = Tone.neutral,
          modifier = Modifier.width(TvExitGeometry.button),
        )
      }
    }
  }
}

/** The exit dialog's words in one language: its title (the app's name in it), stay and leave. */
internal class TvExitMessages(private val titleFormat: String, val stay: String, val exit: String, val screensaver: String) {
  fun title(app: String): String = titleFormat.replace("%s", app)
}

/** Each Bloom language's, by its language subtag (`DialogHost`'s set); English otherwise. */
private val TV_EXIT_MESSAGES = mapOf(
  "en" to TvExitMessages("Exit %s?", "Keep watching", "Exit", "Screensaver"),
  "ar" to TvExitMessages("هل تريد الخروج من %s؟", "متابعة المشاهدة", "خروج", "شاشة التوقف"),
  "bn" to TvExitMessages("%s থেকে বের হবেন?", "দেখা চালিয়ে যান", "বের হন", "স্ক্রিনসেভার"),
  "ca" to TvExitMessages("Vols sortir de %s?", "Continua mirant", "Surt", "Estalvi de pantalla"),
  "de" to TvExitMessages("%s beenden?", "Weiterschauen", "Beenden", "Bildschirmschoner"),
  "es" to TvExitMessages("¿Salir de %s?", "Seguir viendo", "Salir", "Salvapantallas"),
  "fr" to TvExitMessages("Quitter %s ?", "Continuer à regarder", "Quitter", "Économiseur d’écran"),
  "hi" to TvExitMessages("%s से बाहर निकलें?", "देखना जारी रखें", "बाहर निकलें", "स्क्रीनसेवर"),
  "id" to TvExitMessages("Keluar dari %s?", "Lanjut menonton", "Keluar", "Screensaver"),
  "it" to TvExitMessages("Uscire da %s?", "Continua a guardare", "Esci", "Salvaschermo"),
  "ja" to TvExitMessages("%sを終了しますか？", "視聴を続ける", "終了", "スクリーンセーバー"),
  "pt" to TvExitMessages("Sair do %s?", "Continuar assistindo", "Sair", "Protetor de tela"),
  "ru" to TvExitMessages("Выйти из %s?", "Продолжить просмотр", "Выйти", "Заставка"),
  "tr" to TvExitMessages("%s uygulamasından çıkılsın mı?", "İzlemeye devam et", "Çık", "Ekran koruyucu"),
  "zh" to TvExitMessages("要退出%s吗？", "继续观看", "退出", "屏保"),
)

/** The exit dialog's words for [locale] (a BCP 47 tag): its language's, else English. */
internal fun tvExitMessages(locale: String): TvExitMessages =
  TV_EXIT_MESSAGES[locale.substringBefore('-').substringBefore('_').lowercase()] ?: TV_EXIT_MESSAGES.getValue("en")

/** What a key of the remote does to the TV player (`docs/tv.mdx` §4). */
internal enum class RemoteAction { playPause, play, pause, back, forward, previous, next, captions, actions, shelf, show }

/**
 * The TV player's remote (`docs/tv.mdx` §4): what [keyCode] does, or none where the key is not the player's (the focus moves, the volume
 * changes, a control of the chrome takes it). The media keys are the player's wherever its focus is; the D-pad only on the picture
 * ([onPicture]): the centre plays or pauses, left and right seek. Up and down depend on whether it [playing]: playing, they are the
 * queue's previous and next video (a vertical pager), or show the chrome where the app has none; paused, up goes to the app's actions
 * ([hasActions]) and down to its shelf ([hasShelf]), or show the chrome where it has none.
 */
internal fun remoteAction(
  keyCode: Int,
  onPicture: Boolean,
  playing: Boolean,
  hasPrevious: Boolean,
  hasNext: Boolean,
  hasActions: Boolean,
  hasShelf: Boolean,
): RemoteAction? {
  when (keyCode) {
    KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK -> return RemoteAction.playPause
    KeyEvent.KEYCODE_MEDIA_PLAY -> return RemoteAction.play
    KeyEvent.KEYCODE_MEDIA_PAUSE -> return RemoteAction.pause
    KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> return RemoteAction.forward
    KeyEvent.KEYCODE_MEDIA_REWIND -> return RemoteAction.back
    KeyEvent.KEYCODE_MEDIA_NEXT -> return if (hasNext) RemoteAction.next else null
    KeyEvent.KEYCODE_MEDIA_PREVIOUS -> return if (hasPrevious) RemoteAction.previous else null
    KeyEvent.KEYCODE_CAPTIONS -> return RemoteAction.captions
  }
  if (!onPicture) return null
  return when (keyCode) {
    KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> RemoteAction.playPause
    KeyEvent.KEYCODE_DPAD_LEFT -> RemoteAction.back
    KeyEvent.KEYCODE_DPAD_RIGHT -> RemoteAction.forward
    KeyEvent.KEYCODE_DPAD_UP -> when {
      playing -> if (hasPrevious) RemoteAction.previous else RemoteAction.show
      hasActions -> RemoteAction.actions
      else -> RemoteAction.show
    }
    KeyEvent.KEYCODE_DPAD_DOWN -> when {
      playing -> if (hasNext) RemoteAction.next else RemoteAction.show
      hasShelf -> RemoteAction.shelf
      else -> RemoteAction.show
    }
    else -> null
  }
}
