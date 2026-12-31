// CallNotification.bloom. An app-owned call can show controls without registering a phone account,
// changing audio focus, binding a foreground service or starting a call through the system dialer.
// Android rejects CallStyle outside an eligible service, job or full-screen intent. Use the ordinary
// call category with explicit actions. Do not request those capabilities to post a local notification.
package so.oxy.bloom.std

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.core.app.NotificationCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import java.util.UUID

/** A single local call. Actions from a previous call can never restore or end a new one. */
object BloomCallNotifications {
  private const val CHANNEL = "so.oxy.bloom.ongoing-call"
  private const val ID = 1
  // Bound a notice's lifetime if the OS kills the process without delivering onDestroy. While running,
  // renew the existing notification silently. The system chronometer never needs a per-second update.
  private const val EXPIRE_MS = 180_000L
  private val main = Handler(Looper.getMainLooper())
  private val manager get() = BloomPlatform.context.getSystemService(NotificationManager::class.java)
  private var active: Call? = null

  private class Call(
    val id: String,
    val notification: Notification,
    val onReturn: () -> Unit,
    val onEnd: () -> Unit,
  )

  /** The activity receives a tap directly. There is no notification trampoline or deep link. */
  fun attach(host: ComponentActivity) {
    if (active == null) manager?.cancel(CHANNEL, ID)
    host.addOnNewIntentListener { open(it) }
    host.lifecycle.addObserver(
      LifecycleEventObserver { _, event ->
        if (event == Lifecycle.Event.ON_DESTROY && host.isFinishing) active?.let { end(it.id) }
      },
    )
    open(host.intent)
  }

  private fun open(intent: Intent?) {
    val call = active ?: return
    if (intent?.action == "$CHANNEL.open.${call.id}") call.onReturn()
  }

  internal fun end(id: String) {
    val call = active
    if (call == null) {
      // A pending hang-up can start a new process after the system reclaimed the previous one.
      manager?.cancel(CHANNEL, ID)
      return
    }
    if (call.id != id) return
    hide(id)
    call.onEnd()
  }

  internal fun hide(id: String) {
    if (active?.id != id) return
    active = null
    main.removeCallbacks(renew)
    manager?.cancel(CHANNEL, ID)
  }

  private val renew = Runnable {
    val call = active ?: return@Runnable
    val present = runCatching { manager?.activeNotifications?.any { it.tag == CHANNEL && it.id == ID } }.getOrNull()
    // Respect a dismissal or a channel switched off while the call was running.
    if (present != true || !post(call)) hide(call.id)
  }

  private fun post(call: Call): Boolean {
    val service = manager ?: return false
    return try {
      if (!service.areNotificationsEnabled() || service.getNotificationChannel(CHANNEL)?.importance == NotificationManager.IMPORTANCE_NONE) {
        return false
      }
      service.notify(CHANNEL, ID, call.notification)
      active = call
      main.removeCallbacks(renew)
      main.postDelayed(renew, EXPIRE_MS / 3)
      true
    } catch (_: SecurityException) {
      // Permission may have been withdrawn after the check.
      false
    }
  }

  internal fun show(
    title: String, channel: String, startedAt: Double, returnToCall: String, endCall: String,
    onReturn: () -> Unit, onEnd: () -> Unit,
  ): String? {
    if (title.isBlank() || channel.isBlank() || returnToCall.isBlank() || endCall.isBlank()) return null
    val context = BloomPlatform.context
    val service = manager ?: return null
    if (!service.areNotificationsEnabled()) return null
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    val id = UUID.randomUUID().toString()
    launch.action = "$CHANNEL.open.$id"
    launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    val open = PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_IMMUTABLE)
    val stop = Intent(context, BloomCallEnd::class.java).setAction(id)
    val end = PendingIntent.getBroadcast(context, 0, stop, PendingIntent.FLAG_IMMUTABLE)
    service.createNotificationChannel(
      NotificationChannel(CHANNEL, channel, NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) },
    )
    val notification = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(android.R.drawable.ic_menu_call)
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setContentTitle(title)
      .setContentIntent(open)
      .setWhen((startedAt * 1000.0).toLong().coerceIn(0L, System.currentTimeMillis()))
      .setUsesChronometer(true)
      .setShowWhen(true)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setOngoing(true)
      .setLocalOnly(true)
      .setSilent(true)
      .setOnlyAlertOnce(true)
      .setTimeoutAfter(EXPIRE_MS)
      .addAction(android.R.drawable.ic_menu_call, returnToCall, open)
      .addAction(android.R.drawable.ic_menu_close_clear_cancel, endCall, end)
      .build()
    return if (post(Call(id, notification, onReturn, onEnd))) id else null
  }
}

/** Non-exported. Hang up in the background without opening an activity. */
class BloomCallEnd : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    BloomCallNotifications.end(intent.action ?: return)
  }
}

internal fun callNotificationSupported(): Boolean = true

internal fun callNotificationShow(
  title: String, channel: String, startedAt: Double, returnToCall: String, endCall: String,
  onReturn: () -> Unit, onEnd: () -> Unit,
): String? = BloomCallNotifications.show(title, channel, startedAt, returnToCall, endCall, onReturn, onEnd)

internal fun callNotificationHide(id: String) = BloomCallNotifications.hide(id)
