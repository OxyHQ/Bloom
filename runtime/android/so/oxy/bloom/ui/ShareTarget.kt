// The app as a target of the system's share menu (`App(shareTarget:)`): the manifest offers it for `ACTION_SEND` of its types and
// `ACTION_SEND_MULTIPLE` of its file types, and the activity hands a share to the route the app named, as a deep link with its query:
// `text` (the text shared, a link included: Android's `EXTRA_TEXT`), `title` (its subject, `EXTRA_SUBJECT`), `files` (the shared
// files' `content:` addresses, one per line) and `fileTypes` (each file's MIME type, a line each in the same order: what its provider
// says, else the share's own type). The files are not read here: the activity holds the permission to read them while its
// task lives, and the app uploads them (`HTTPClient.upload(file:)` streams a `content:` URL).
package so.oxy.bloom.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build

object BloomShareTarget {
  /** The most files one share hands on: a share of fifty photos gives the route its first ten. */
  const val MAX_FILES = 10

  /**
   * The route a share opens (`path` with the share as its query), or null when [intent] is no share or the app is no share target
   * ([path] null). The address is an `https` one whose path is the route's, as `Navigation.open` reads a deep link.
   */
  fun route(context: Context, intent: Intent?, path: String?): Uri? {
    if (path == null || intent == null) return null
    if (intent.action != Intent.ACTION_SEND && intent.action != Intent.ACTION_SEND_MULTIPLE) return null
    val builder = Uri.Builder().scheme("https").authority("share").path(path)
    intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim()?.takeIf { it.isNotEmpty() }?.let {
      builder.appendQueryParameter("title", it)
    }
    intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.trim()?.takeIf { it.isNotEmpty() }?.let {
      builder.appendQueryParameter("text", it)
    }
    val files = streams(intent).filter { it.scheme == "content" || it.scheme == "file" }.take(MAX_FILES)
    if (files.isNotEmpty()) {
      builder.appendQueryParameter("files", files.joinToString("\n"))
      val types = files.map { runCatching { context.contentResolver.getType(it) }.getOrNull() ?: intent.type ?: "" }
      builder.appendQueryParameter("fileTypes", types.joinToString("\n"))
    }
    return builder.build()
  }

  /** The files a share carries (`EXTRA_STREAM`): one for `ACTION_SEND`, a list for `ACTION_SEND_MULTIPLE`. */
  @Suppress("DEPRECATION")
  private fun streams(intent: Intent): List<Uri> =
    if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
      if (Build.VERSION.SDK_INT >= 33) {
        intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
      } else {
        intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty()
      }
    } else {
      listOfNotNull(
        if (Build.VERSION.SDK_INT >= 33) {
          intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
          intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
        },
      )
    }
}
