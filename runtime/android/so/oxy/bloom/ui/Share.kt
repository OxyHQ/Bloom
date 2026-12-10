// Bloom's share on Android: `shareUrl` and `useShare` (src/hooks/share.ts), written as React
// Native's `Share.share` sends a link there: an `ACTION_SEND` of plain text in the system's chooser,
// the link after any message (Android's sheet takes only text), the title as the subject. Where
// nothing can take it, or starting the chooser throws, the link goes to the clipboard instead.
package so.oxy.bloom.ui

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import so.oxy.bloom.std.BloomPlatform

/**
 * What became of a share here (the language's own is the standard library's `ShareOutcome`, `share(url:)`'s). `Shared`: the chooser opened; Android does not
 * say whether the person then picked an app, as React Native's `sharedAction` does not. `Copied`:
 * there was no chooser and the link went to the clipboard. `Failed`: neither was possible.
 * `Dismissed` is never Android's answer; it is here for Bloom's other platforms' callers.
 */
enum class ShareResult(val value: String) {
  Shared("shared"),
  Copied("copied"),
  Dismissed("dismissed"),
  Failed("failed"),
}

/** A link to share (Bloom's `ShareUrlInput`). `copyText` is what the clipboard fallback writes. */
data class ShareUrlInput(
  val url: String,
  val title: String? = null,
  val message: String? = null,
  val copyText: String = url,
)

/** The text Android's sheet carries: the link alone, or after the message on its own line. */
internal fun shareText(input: ShareUrlInput): String =
  input.message?.takeIf { it.isNotEmpty() }?.let { "$it\n${input.url}" } ?: input.url

/**
 * Shares a link through the system's chooser, from [context] (an `Activity`'s for the chooser to
 * open over it; the application's, by default, starts it in a task of its own). Never throws.
 */
fun shareUrl(input: ShareUrlInput, context: Context = BloomPlatform.context): ShareResult {
  val send = Intent(Intent.ACTION_SEND).apply {
    type = "text/plain"
    putExtra(Intent.EXTRA_TEXT, shareText(input))
    input.title?.let { putExtra(Intent.EXTRA_SUBJECT, it) }
  }
  val chooser = Intent.createChooser(send, null)
  if (context !is Activity) chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
  return runCatching { context.startActivity(chooser) }.fold(
    onSuccess = { ShareResult.Shared },
    onFailure = { copy(context, input.copyText) },
  )
}

private fun copy(context: Context, text: String): ShareResult =
  runCatching {
    val clipboard = context.getSystemService(ClipboardManager::class.java) ?: error("no clipboard")
    clipboard.setPrimaryClip(ClipData.newPlainText(null, text))
  }.fold(onSuccess = { ShareResult.Copied }, onFailure = { ShareResult.Failed })

/** Bloom's `useShare()` in a composable: [shareUrl] from its activity, and the last [outcome]. */
class BloomShare internal constructor(
  private val context: Context,
  private val last: androidx.compose.runtime.MutableState<ShareResult?>,
) {
  /** The last share's outcome, `null` before one or after [reset]. */
  val outcome: ShareResult? get() = last.value

  /** Whether the last share went to the clipboard (the caller's "Link copied" toast). */
  val copied: Boolean get() = last.value == ShareResult.Copied

  fun shareUrl(input: ShareUrlInput): ShareResult = shareUrl(input, context).also { last.value = it }

  fun reset() {
    last.value = null
  }
}

@androidx.compose.runtime.Composable
fun useShare(): BloomShare {
  val context = androidx.compose.ui.platform.LocalContext.current
  val last = androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf<ShareResult?>(null) }
  return androidx.compose.runtime.remember(context) { BloomShare(context, last) }
}
