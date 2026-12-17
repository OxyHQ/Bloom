// `stdlib/Bloom/Notifications.bloom` for the kotlin-compose backend: Firebase Cloud Messaging (`com.google.firebase:firebase-messaging`,
// linked only into an app whose code names Notifications). Firebase starts from the resources the build writes out of the app's
// `google-services.json` (`app.googleServices`); an app built without them has no Firebase, and every answer here is "none" (no token,
// nothing to open) without an error. The manifest declares [BloomMessagingService] for FCM's events and names the channel `default`
// and the small icon FCM shows a notification with while the app is not in front; one that arrives while it is, FCM hands to the
// service, which shows it the same way. The activity hands every intent it is started or brought back with to [BloomNotifications.opened]:
// a tapped notification's is its data, which waits for the first observer when nothing observes yet (the cold start).
package so.oxy.bloom.std

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.coroutines.resume
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.suspendCancellableCoroutine

object BloomNotifications {
  /** The channel the server's notifications name (`android.notification.channelId`) and the manifest's default. */
  const val CHANNEL = "default"

  /** The extra that marks the intent of a notification this runtime showed (its value is the notification's id). */
  private const val SHOWN = "so.oxy.bloom.notification"

  /** FCM's own extras on a tapped notification's intent, which are not the server's data. */
  private val FCM_KEYS = setOf("from", "collapse_key")

  private val tokenObservers = CopyOnWriteArrayList<(String) -> Unit>()
  private val openObservers = CopyOnWriteArrayList<(Map<String, String>) -> Unit>()

  /** An open that arrived before anything observed (the app started by the tap), for the first observer. */
  private var waiting: Map<String, String>? = null

  /** The notifications already opened, by id: an intent given again (a recreated activity) never opens one twice. */
  private val handled = LinkedHashSet<String>()

  /** Whether the app has Firebase: its config resources were built in, and Firebase started from them. */
  val available: Boolean
    get() = runCatching { FirebaseApp.getApps(BloomPlatform.context).isNotEmpty() }.getOrDefault(false)

  /** The channel the app's notifications are shown in, named as the app, created once (Android keeps it). */
  fun ensureChannel(context: Context) {
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    if (manager.getNotificationChannel(CHANNEL) != null) return
    val name = context.applicationInfo.loadLabel(context.packageManager)
    val channel = NotificationChannel(CHANNEL, name, NotificationManager.IMPORTANCE_HIGH)
    channel.setShowBadge(true)
    manager.createNotificationChannel(channel)
  }

  /** The activity's intent (as it is created, and each new one): a tapped notification's data goes to the app. */
  fun opened(intent: Intent?) {
    val context = BloomPlatform.context
    if (available) ensureChannel(context)
    val extras = intent?.extras ?: return
    val id = extras.getString("google.message_id") ?: extras.getString(SHOWN) ?: return
    val data = dataOf(extras)
    synchronized(this) {
      if (!handled.add(id)) return
      while (handled.size > 64) handled.remove(handled.first())
      if (openObservers.isEmpty()) {
        waiting = data
        return
      }
    }
    BloomMain.post(Runnable { openObservers.forEach { it(data) } })
  }

  private fun dataOf(extras: Bundle): Map<String, String> {
    val data = LinkedHashMap<String, String>()
    for (key in extras.keySet()) {
      if (key == SHOWN || key in FCM_KEYS || key.startsWith("google.") || key.startsWith("gcm.")) continue
      val value = extras.getString(key) ?: continue
      data[key] = value
    }
    return data
  }

  fun observeOpens(onOpen: (Map<String, String>) -> Unit): () -> Unit {
    val pending: Map<String, String>?
    synchronized(this) {
      openObservers.add(onOpen)
      pending = waiting
      waiting = null
    }
    if (pending != null) BloomMain.post(Runnable { onOpen(pending) })
    return { openObservers.remove(onOpen) }
  }

  fun observeTokens(onChange: (String) -> Unit): () -> Unit {
    tokenObservers.add(onChange)
    return { tokenObservers.remove(onChange) }
  }

  internal fun tokenChanged(token: String) {
    BloomMain.post(Runnable { tokenObservers.forEach { it(token) } })
  }

  /** A notification that arrived while the app is in front (FCM shows the others): shown as FCM would, its tap opening the app. */
  internal fun received(context: Context, message: RemoteMessage) {
    val notification = message.notification ?: return
    if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return
    ensureChannel(context)
    val id = message.messageId ?: System.currentTimeMillis().toString()
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
    launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    for ((key, value) in message.data) launch.putExtra(key, value)
    launch.putExtra(SHOWN, id)
    val tap =
      PendingIntent.getActivity(context, id.hashCode(), launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    // The count the server gave it (FCM's `notification_count`), for a launcher that draws a number.
    val number = notification.notificationCount ?: 0
    val shown =
      NotificationCompat
        .Builder(context, notification.channelId ?: CHANNEL)
        .setNumber(number)
        .setSmallIcon(smallIcon(context))
        .setContentTitle(notification.title)
        .setContentText(notification.body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(notification.body))
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setAutoCancel(true)
        .setContentIntent(tap)
        .build()
    try {
      NotificationManagerCompat.from(context).notify(id.hashCode(), shown)
    } catch (_: SecurityException) {
      // POST_NOTIFICATIONS withdrawn between the check and the post: nothing is shown, as FCM shows nothing then.
    }
  }

  /**
   * `Notifications.setBadge(count)`. Android draws an app's badge from its notifications in the shade, through their channel
   * (`setShowBadge`: the channel `default` has it): a dot, or on a launcher that draws a number the sum of each notification's
   * `number` (one at least). There is no badge without a notification and no official call that sets one (no launcher's private
   * broadcast here), so the count is put on the notifications shown: the newest carries what the others (one each) do not, each
   * posted again without sound or vibration (`FLAG_ONLY_ALERT_ONCE`). With more notifications than [count], or [count] 0, each
   * counts one: the badge goes only with the notifications (the person dismissing them, the app cancelling them). A group's
   * summary is not counted (launchers skip it).
   */
  fun badge(context: Context, count: Int) {
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    val counted =
      runCatching { manager.activeNotifications.toList() }
        .getOrDefault(emptyList())
        .filter { it.packageName == context.packageName }
        .filter { it.notification.flags and android.app.Notification.FLAG_GROUP_SUMMARY == 0 }
        .sortedByDescending { it.postTime }
    counted.forEachIndexed { index, shown ->
      val number = if (count <= 0) 0 else if (index == 0) maxOf(1, count - (counted.size - 1)) else 1
      if (shown.notification.number == number) return@forEachIndexed
      val again = shown.notification.clone()
      again.number = number
      again.flags = again.flags or android.app.Notification.FLAG_ONLY_ALERT_ONCE
      try {
        manager.notify(shown.tag, shown.id, again)
      } catch (_: SecurityException) {
        // POST_NOTIFICATIONS withdrawn: the shade keeps what it has.
      }
    }
  }

  /** The icon the manifest names for FCM's notifications (the adaptive icon's monochrome layer), else the app's. */
  private fun smallIcon(context: Context): Int {
    val named =
      runCatching {
        context.packageManager
          .getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
          .metaData
          ?.getInt("com.google.firebase.messaging.default_notification_icon", 0) ?: 0
      }.getOrDefault(0)
    return if (named != 0) named else context.applicationInfo.icon
  }
}

/** FCM's events for the app: a new token, and a notification while the app is in front. */
class BloomMessagingService : FirebaseMessagingService() {
  override fun onNewToken(token: String) = BloomNotifications.tokenChanged(token)

  override fun onMessageReceived(message: RemoteMessage) = BloomNotifications.received(this, message)
}

internal suspend fun pushTokenNow(): String {
  if (!BloomNotifications.available) return ""
  BloomNotifications.ensureChannel(BloomPlatform.context)
  return try {
    suspendCancellableCoroutine { continuation ->
      FirebaseMessaging
        .getInstance()
        .token
        .addOnCompleteListener { task -> continuation.resume(if (task.isSuccessful) task.result.orEmpty() else "") }
    }
  } catch (failure: Exception) {
    if (failure is CancellationException) throw failure
    ""
  }
}

internal fun pushTokenService(): String = if (BloomNotifications.available) "fcm" else ""

internal fun observePushToken(onChange: (String) -> Unit): () -> Unit = BloomNotifications.observeTokens(onChange)

internal fun observePushOpens(onOpen: (Map<String, String>) -> Unit): () -> Unit = BloomNotifications.observeOpens(onOpen)

/** `Notifications.setBadge(_:)`: the count on the app's notifications in the shade ([BloomNotifications.badge]). */
internal suspend fun setAppBadge(count: Long) {
  kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main.immediate) {
    BloomNotifications.badge(BloomPlatform.context, count.coerceIn(0L, Int.MAX_VALUE.toLong()).toInt())
  }
}

/** Android's tokens are FCM's: none is a Web Push subscription. */
internal fun webPushParts(token: String): Map<String, String> = emptyMap()
