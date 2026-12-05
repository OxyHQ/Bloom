package so.oxy.bloom

import android.content.ContentResolver
import android.net.Uri
import android.view.inputmethod.InputMethodManager
import androidx.appcompat.widget.AppCompatEditText
import androidx.core.view.ContentInfoCompat
import androidx.core.view.ViewCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.uimanager.IllegalViewOperationException
import com.facebook.react.uimanager.UIManagerHelper
import java.io.IOException
import java.util.WeakHashMap
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

internal class KeyboardContentModule(private val react: ReactApplicationContext) : ReactContextBaseJavaModule(react) {
  override fun getName() = "BloomKeyboardContentV1"

  private val advertised = WeakHashMap<AppCompatEditText, Boolean>()
  private val editors = mutableMapOf<Int, AppCompatEditText>()
  private val worker = ThreadPoolExecutor(0, 1, 30, TimeUnit.SECONDS, ArrayBlockingQueue<Runnable>(16))

  @ReactMethod fun bind(editorTag: Double, receiverId: Double) {
    UiThreadUtil.runOnUiThread { bindEditor(editorTag.toInt(), receiverId.toInt()) }
  }

  private fun bindEditor(tag: Int, id: Int) {
    val ui = UIManagerHelper.getUIManagerForReactTag(react, tag) ?: return
    val editor = try {
      ui.resolveView(tag) as? AppCompatEditText
    } catch (_: IllegalViewOperationException) {
      null
    } ?: return
    editors.entries.firstOrNull { it.value === editor }?.let { remove(it.key) }
    editors[id] = editor
    ViewCompat.setOnReceiveContentListener(editor, KeyboardImageCache.mimeTypes) { _, payload ->
      if (payload.source != ContentInfoCompat.SOURCE_INPUT_METHOD ||
          !payload.clip.description.hasMimeType("image/*")) {
        payload
      } else {
        val parts = payload.partition { it.uri?.scheme == ContentResolver.SCHEME_CONTENT }
        parts.first?.let { accepted ->
          // The granted URIs remain readable while we retain the payload on the worker.
          try {
            worker.execute { receive(id, accepted) }
          } catch (_: RejectedExecutionException) {
            return@setOnReceiveContentListener payload
          }
        }
        parts.second
      }
    }
    syncInput(editor)
  }

  @ReactMethod fun unbind(receiverId: Double) {
    UiThreadUtil.runOnUiThread { remove(receiverId.toInt()) }
  }

  private fun remove(id: Int) {
    val editor = editors.remove(id) ?: return
    ViewCompat.setOnReceiveContentListener(editor, null, null)
    syncInput(editor)
  }

  private fun syncInput(editor: AppCompatEditText) {
    // A reused editor can switch drafts within one commit without restarting the IME.
    editor.postOnAnimation {
      val enabled = ViewCompat.getOnReceiveContentMimeTypes(editor) != null
      if ((advertised[editor] == true) == enabled) return@postOnAnimation
      if (enabled) advertised[editor] = true else advertised.remove(editor)
      if (editor.hasFocus() && editor.isAttachedToWindow) {
        editor.context.getSystemService(InputMethodManager::class.java)?.restartInput(editor)
      }
    }
  }

  private fun receive(id: Int, payload: ContentInfoCompat) {
    for (i in 0 until payload.clip.itemCount) {
      val uri = payload.clip.getItemAt(i).uri ?: continue
      try {
        // A keyboard cannot offer one of the receiving app's own private provider paths.
        val authority = uri.authority ?: throw IOException("Missing content provider")
        val provider = react.packageManager.resolveContentProvider(authority.substringAfterLast('@'), 0)
        if (provider?.applicationInfo?.uid == react.applicationInfo.uid) throw IOException("Private content provider")
        val image = react.contentResolver.openInputStream(uri)?.use { KeyboardImageCache.copy(react.cacheDir, it) }
          ?: throw IOException("Image unavailable")
        UiThreadUtil.runOnUiThread {
          if (id !in editors || !react.hasActiveReactInstance()) {
            image.file.delete()
            return@runOnUiThread
          }
          val data = Arguments.createMap().apply {
            putString("uri", Uri.fromFile(image.file).toString())
            putString("name", image.name)
            putString("mimeType", image.mime)
            putDouble("size", image.file.length().toDouble())
          }
          react.emitDeviceEvent("bloomKeyboardImage", Arguments.createMap().apply {
            putInt("receiverId", id)
            putMap("image", data)
          })
        }
      } catch (e: Exception) {
        val reason = if (e is KeyboardImageTooLarge) "too-large" else "unreadable"
        UiThreadUtil.runOnUiThread {
          if (id in editors && react.hasActiveReactInstance()) {
            react.emitDeviceEvent("bloomKeyboardImageError", Arguments.createMap().apply {
              putInt("receiverId", id)
              putString("reason", reason)
            })
          }
        }
      }
    }
  }

  override fun invalidate() {
    UiThreadUtil.runOnUiThread { editors.keys.toList().forEach(::remove) }
    worker.shutdown()
    super.invalidate()
  }
}
