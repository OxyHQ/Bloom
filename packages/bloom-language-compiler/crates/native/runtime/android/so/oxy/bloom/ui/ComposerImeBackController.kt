package so.oxy.bloom.ui

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.graphics.Insets
import android.os.CancellationSignal
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsAnimationControlListener
import android.view.WindowInsetsAnimationController
import android.view.animation.DecelerateInterpolator
import android.window.BackEvent
import android.window.OnBackAnimationCallback
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * One owner for an expanded editor and the real, docked IME in its window. Both surfaces use
 * the same insets. Connect on the main thread only while that editor is in front and focused.
 * Dialogs and keyboard overlays have their own focused window. Ordinary IMEs, hidden editors
 * and older devices keep the host's existing back handling.
 */
@RequiresApi(34)
class ComposerImeBackController(
  private val host: View,
  private val onProgress: (Float) -> Unit = {},
  private val onFinished: (committed: Boolean) -> Unit = {},
) : OnBackAnimationCallback {
  private var dispatcher: OnBackInvokedDispatcher? = null
  private var session: Session? = null

  fun connect(): Boolean {
    if (dispatcher != null) return true
    if (!host.hasWindowFocus() || (host.rootWindowInsets?.getInsets(WindowInsets.Type.ime())?.bottom ?: 0) <= 0) return false
    val owner = host.findOnBackInvokedDispatcher() ?: return false
    owner.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_OVERLAY, this)
    dispatcher = owner
    return true
  }

  fun disconnect() {
    dispatcher?.unregisterOnBackInvokedCallback(this)
    dispatcher = null
    session?.release(visible = true)
  }

  override fun onBackStarted(event: BackEvent) {
    session?.release(visible = true)
    val window = host.windowInsetsController ?: return
    val next = Session()
    session = next
    window.controlWindowInsetsAnimation(WindowInsets.Type.ime(), -1, null, next.signal, next)
  }

  override fun onBackProgressed(event: BackEvent) { session?.move(event.progress) }

  override fun onBackCancelled() {
    session?.settle(false) ?: onFinished(false)
  }

  override fun onBackInvoked() {
    val flight = session
    if (flight?.control != null) flight.settle(true)
    else {
      flight?.release(visible = true)
      // Key/back button, or an IME which did not grant animation control. Dismiss once.
      host.windowInsetsController?.hide(WindowInsets.Type.ime())
      onFinished(true)
    }
  }

  private inner class Session : WindowInsetsAnimationControlListener {
    val signal = CancellationSignal()
    var control: WindowInsetsAnimationController? = null
    var progress = 0f
    var animator: ValueAnimator? = null

    override fun onReady(controller: WindowInsetsAnimationController, types: Int) {
      if (session !== this) { if (controller.isReady) controller.finish(true); return }
      control = controller
      move(progress)
    }
    override fun onFinished(controller: WindowInsetsAnimationController) = detach()
    override fun onCancelled(controller: WindowInsetsAnimationController?) {
      if (session !== this) return
      detach()
      onFinished(false)
    }

    fun move(value: Float) {
      progress = value.coerceIn(0f, 1f)
      val c = control?.takeIf { it.isReady } ?: return
      val shown = c.shownStateInsets
      val hidden = c.hiddenStateInsets
      fun between(from: Int, to: Int) = from + ((to - from) * progress).roundToInt()
      c.setInsetsAndAlpha(Insets.of(
        between(shown.left, hidden.left), between(shown.top, hidden.top),
        between(shown.right, hidden.right), between(shown.bottom, hidden.bottom)
      ), 1f, progress)
      onProgress(progress)
    }

    fun settle(commit: Boolean) {
      val end = if (commit) 1f else 0f
      if (control == null || progress == end || !ValueAnimator.areAnimatorsEnabled()) {
        release(visible = !commit)
        onFinished(commit)
        return
      }
      animator = ValueAnimator.ofFloat(progress, end).apply {
        duration = (160 * abs(end - progress)).roundToInt().toLong().coerceAtLeast(1)
        interpolator = DecelerateInterpolator()
        addUpdateListener { if (session === this@Session) move(it.animatedValue as Float) }
        addListener(object : AnimatorListenerAdapter() {
          override fun onAnimationEnd(animation: Animator) {
            if (session !== this@Session) return
            release(visible = !commit)
            onFinished(commit)
          }
        })
        start()
      }
    }

    private fun detach() {
      if (session === this) session = null
      animator?.removeAllListeners()
      animator?.removeAllUpdateListeners()
      animator?.cancel()
      animator = null
      control = null
    }

    fun release(visible: Boolean) {
      val animation = control
      detach()
      if (animation?.isReady == true) animation.finish(visible) else signal.cancel()
    }
  }
}
