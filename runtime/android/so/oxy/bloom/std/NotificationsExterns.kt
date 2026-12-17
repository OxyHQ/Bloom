// `stdlib/Bloom/Notifications.bloom` for the kotlin-compose backend: Firebase Cloud Messaging (`com.google.firebase:firebase-messaging`,
// linked only into an app whose code names Notifications). Firebase starts from the resources the build writes out of the app's
// `google-services.json` (`app.googleServices`); an app built without them has no Firebase, and every answer here is "none" (no token,
// nothing to open) without an error. The manifest declares [BloomMessagingService] for FCM's events and names the channel `default`
// and the small icon FCM shows a notification with while the app is not in front; one that arrives while it is, FCM hands to the
// service, which shows it the same way once the app's `Notifications.onForeground` deciders, if any, let it. The activity hands every
// intent it is started or brought back with to [BloomNotifications.opened]: a tapped notification's is its data, which waits for the
// first observer when nothing observes yet (the cold start).
//
// Local notifications ([BloomLocalNotifications]) are the app's own, with no Firebase: each is kept in the app's preferences and set as
// an alarm ([BloomNotificationAlarm] shows it and sets a repeating one's next). The system drops an app's alarms when the device
// restarts and when the app is force-stopped: [BloomNotificationReschedule] sets them again at boot (the manifest declares it
// disabled, and it is enabled only while a notification is scheduled, so an app with none is never started at boot), and the app's
// first activity in a process sets them again as it starts.
package so.oxy.bloom.std

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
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
  internal const val SHOWN = "so.oxy.bloom.notification"

  /** FCM's own extras on a tapped notification's intent, which are not the server's data. */
  private val FCM_KEYS = setOf("from", "collapse_key")

  private val tokenObservers = CopyOnWriteArrayList<(String) -> Unit>()
  private val openObservers = CopyOnWriteArrayList<(Map<String, String>) -> Unit>()

  /** `Notifications.onForeground`: asked, on the main thread, before a push that arrives while the app is in front is shown. */
  private val arrivalDeciders = CopyOnWriteArrayList<(Map<String, String>) -> Boolean>()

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
    BloomLocalNotifications.restore(context)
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

  fun observeArrivals(decide: (Map<String, String>) -> Boolean): () -> Unit {
    arrivalDeciders.add(decide)
    return { arrivalDeciders.remove(decide) }
  }

  /**
   * A notification that arrived while the app is in front (FCM shows the others): shown as FCM would, its tap opening the app. With
   * `Notifications.onForeground` deciders, they are asked first on the main thread, every one of them (one may note the message as
   * announced), and a single `false` keeps it out of the shade.
   */
  internal fun received(context: Context, message: RemoteMessage) {
    val notification = message.notification ?: return
    val app = context.applicationContext
    if (arrivalDeciders.isEmpty()) {
      present(app, message, notification)
      return
    }
    val data = HashMap(message.data)
    BloomMain.post(
      Runnable {
        val answers = arrivalDeciders.map { decide -> decide(data) }
        if (answers.all { it }) present(app, message, notification)
      },
    )
  }

  private fun present(context: Context, message: RemoteMessage, notification: RemoteMessage.Notification) {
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

  /**
   * Shows a notification of the app's own (a local one), as [received] shows a push: in the channel `default`, its tap opening the
   * app with [data] as its extras and [shownId] (unique for each showing) as the mark [opened] reads. False when the person has not
   * allowed notifications.
   */
  internal fun show(context: Context, notificationId: Int, shownId: String, title: String, body: String, data: Map<String, String>): Boolean {
    if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false
    ensureChannel(context)
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return false
    launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    for ((key, value) in data) launch.putExtra(key, value)
    launch.putExtra(SHOWN, shownId)
    val tap =
      PendingIntent.getActivity(context, notificationId, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val shown =
      NotificationCompat
        .Builder(context, CHANNEL)
        .setSmallIcon(smallIcon(context))
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setAutoCancel(true)
        .setContentIntent(tap)
        .build()
    return try {
      NotificationManagerCompat.from(context).notify(notificationId, shown)
      true
    } catch (_: SecurityException) {
      // POST_NOTIFICATIONS withdrawn between the check and the post.
      false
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

/**
 * `Notifications.schedule`, `scheduled()`, `cancel` and `cancelAll`: the app's own notifications, each kept in the app's preferences
 * (its id, title, body, data, next time and repeat) and set as an alarm until it is shown, a repeating one until it is cancelled.
 *
 * The alarm is exact where the system lets the app set one (below Android 12, or where the person granted exact alarms): from
 * Android 12 the app declares no `SCHEDULE_EXACT_ALARM` (the person would grant it in the system's settings) and the alarm is the
 * inexact one that still fires while the device idles (`setAndAllowWhileIdle`), which the system holds back by an hour at most.
 */
object BloomLocalNotifications {
  private const val STORE = "so.oxy.bloom.notifications.scheduled"
  internal const val FIRE = "so.oxy.bloom.notification.FIRE"
  private const val SCHEME = "bloom-notification"

  /** One scheduled notification: when it is shown next ([at], ms since 1970), and every [everyMs] after when above 0. */
  internal data class Scheduled(
    val id: String,
    val title: String,
    val body: String,
    val data: Map<String, String>,
    val at: Long,
    val everyMs: Long,
  ) {
    fun json(): String =
      org.json
        .JSONObject()
        .put("title", title)
        .put("body", body)
        .put("data", org.json.JSONObject(data as Map<*, *>))
        .put("at", at)
        .put("every", everyMs)
        .toString()

    /** The time after [now] it is shown next: [at], or for a repeat the first of its times that has not passed. */
    fun next(now: Long): Long {
      if (everyMs <= 0 || at > now) return at
      val missed = (now - at) / everyMs + 1
      return at + missed * everyMs
    }
  }

  private fun store(context: Context) = context.getSharedPreferences(STORE, Context.MODE_PRIVATE)

  private fun read(id: String, text: String): Scheduled? =
    runCatching {
      val json = org.json.JSONObject(text)
      val data = LinkedHashMap<String, String>()
      json.optJSONObject("data")?.let { object_ -> object_.keys().forEach { key -> data[key] = object_.optString(key) } }
      Scheduled(id, json.optString("title"), json.optString("body"), data, json.optLong("at"), json.optLong("every"))
    }.getOrNull()

  @Synchronized
  internal fun all(context: Context): List<Scheduled> =
    store(context).all.mapNotNull { (id, text) -> (text as? String)?.let { read(id, it) } }.sortedBy { it.at }

  @Synchronized
  internal fun get(context: Context, id: String): Scheduled? = store(context).getString(id, null)?.let { read(id, it) }

  /** Whether this process has set the kept alarms again ([restore]). */
  @Volatile private var restored = false

  /** Once a process: the kept alarms set again, off the main thread (a force-stop dropped them; setting one again replaces it). */
  fun restore(context: Context) {
    if (restored) return
    restored = true
    Thread { rescheduleAll(context.applicationContext) }.start()
  }

  @Synchronized
  private fun keep(context: Context, scheduled: Scheduled) {
    store(context).edit().putString(scheduled.id, scheduled.json()).commit()
    rescheduleOnBoot(context, true)
  }

  @Synchronized
  private fun drop(context: Context, ids: Collection<String>) {
    val editor = store(context).edit()
    for (id in ids) editor.remove(id)
    editor.commit()
    rescheduleOnBoot(context, store(context).all.isNotEmpty())
  }

  /** The receiver that sets the alarms again after a restart or an update, enabled only while one is scheduled. */
  private fun rescheduleOnBoot(context: Context, on: Boolean) {
    val component = ComponentName(context, BloomNotificationReschedule::class.java)
    val state = if (on) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED
    runCatching {
      if (context.packageManager.getComponentEnabledSetting(component) != state) {
        context.packageManager.setComponentEnabledSetting(component, state, PackageManager.DONT_KILL_APP)
      }
    }
  }

  /** The alarm's intent: one per id (its address carries the id, so each is its own `PendingIntent`). */
  private fun alarm(context: Context, id: String, flags: Int): PendingIntent? {
    val intent =
      Intent(context, BloomNotificationAlarm::class.java)
        .setAction(FIRE)
        .setData(Uri.Builder().scheme(SCHEME).authority(context.packageName).appendPath(id).build())
    return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or flags)
  }

  /** Sets [scheduled]'s alarm for [at]: exact where the system lets the app, else the inexact one that fires while idle. */
  private fun setAlarm(context: Context, scheduled: Scheduled, at: Long) {
    val manager = context.getSystemService(AlarmManager::class.java) ?: return
    val pending = alarm(context, scheduled.id, PendingIntent.FLAG_UPDATE_CURRENT) ?: return
    val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
    try {
      if (exact) {
        manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
      } else {
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
      }
    } catch (_: SecurityException) {
      // Exact alarms withdrawn between the check and the call.
      manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
    }
  }

  private fun notificationId(id: String): Int = "local:$id".hashCode()

  /** Shows [scheduled] now; the mark of its tap is unique to this showing, so a repeat's taps each reach `onOpen`. */
  private fun show(context: Context, scheduled: Scheduled, at: Long): Boolean =
    BloomNotifications.show(context, notificationId(scheduled.id), "local:${scheduled.id}:$at", scheduled.title, scheduled.body, scheduled.data)

  /** `schedule`: shown now when [at] is 0 or has passed (its id, or "" when the person has not allowed notifications), else kept and set. */
  fun schedule(context: Context, title: String, body: String, data: Map<String, String>, at: Long, everyMs: Long): String {
    val id = java.util.UUID.randomUUID().toString()
    val now = System.currentTimeMillis()
    val scheduled = Scheduled(id, title, body, data, if (at <= 0) now else at, everyMs)
    if (everyMs <= 0 && scheduled.at <= now) return if (show(context, scheduled, now)) id else ""
    keep(context, scheduled)
    setAlarm(context, scheduled, scheduled.at)
    return id
  }

  @Synchronized
  fun cancel(context: Context, id: String) {
    alarm(context, id, PendingIntent.FLAG_NO_CREATE)?.let { pending ->
      context.getSystemService(AlarmManager::class.java)?.cancel(pending)
      pending.cancel()
    }
    drop(context, listOf(id))
  }

  @Synchronized
  fun cancelAll(context: Context) {
    val ids = all(context).map { it.id }
    for (id in ids) {
      alarm(context, id, PendingIntent.FLAG_NO_CREATE)?.let { pending ->
        context.getSystemService(AlarmManager::class.java)?.cancel(pending)
        pending.cancel()
      }
    }
    drop(context, ids)
  }

  /** The alarm of [id] went off: it is shown (if the person allows notifications), and a repeat is set for its next time. */
  @Synchronized
  internal fun fired(context: Context, id: String) {
    val scheduled = get(context, id) ?: return
    val now = System.currentTimeMillis()
    show(context, scheduled, now)
    if (scheduled.everyMs > 0) {
      val next = scheduled.copy(at = scheduled.next(maxOf(now, scheduled.at)))
      keep(context, next)
      setAlarm(context, next, next.at)
    } else {
      drop(context, listOf(id))
    }
  }

  /** After a restart or a force-stop: every kept notification's alarm is set again, one whose time passed going off at once. */
  internal fun rescheduleAll(context: Context) {
    val now = System.currentTimeMillis()
    for (scheduled in all(context)) setAlarm(context, scheduled, if (scheduled.everyMs > 0) scheduled.next(now) else scheduled.at)
  }
}

/** A local notification's alarm ([BloomLocalNotifications.fired]). */
class BloomNotificationAlarm : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != BloomLocalNotifications.FIRE) return
    val id = intent.data?.lastPathSegment ?: return
    BloomLocalNotifications.fired(context, id)
  }
}

/** The device restarted: the local notifications' alarms, which the system dropped, are set again. */
class BloomNotificationReschedule : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_BOOT_COMPLETED) BloomLocalNotifications.rescheduleAll(context)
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

/** `Notifications.onForeground`: [decide] is asked before a push in front is shown ([BloomNotifications.received]). */
internal fun observePushArrivals(decide: (Map<String, String>) -> Boolean): () -> Unit = BloomNotifications.observeArrivals(decide)

/** `Notifications.setBadge(_:)`: the count on the app's notifications in the shade ([BloomNotifications.badge]). */
internal suspend fun setAppBadge(count: Long) {
  kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main.immediate) {
    BloomNotifications.badge(BloomPlatform.context, count.coerceIn(0L, Int.MAX_VALUE.toLong()).toInt())
  }
}

/** Android's tokens are FCM's: none is a Web Push subscription. */
internal fun webPushParts(token: String): Map<String, String> = emptyMap()

/** `Notifications.schedule`: [atMs] 0 is now; [everySeconds] above 0 repeats ([BloomLocalNotifications.schedule]). */
internal suspend fun localNotificationSchedule(
  title: String,
  body: String,
  data: Map<String, String>,
  atMs: Double,
  everySeconds: Double,
): String =
  kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
    BloomLocalNotifications.schedule(BloomPlatform.context, title, body, data, atMs.toLong(), (everySeconds * 1000.0).toLong())
  }

/** The kept notifications, flat: id, title, body, next time (ms), repeat (seconds), the data's pair count, then its pairs. */
internal suspend fun localNotificationsPending(): List<String> =
  kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
    val now = System.currentTimeMillis()
    BloomLocalNotifications.all(BloomPlatform.context).flatMap { scheduled ->
      listOf(
        scheduled.id,
        scheduled.title,
        scheduled.body,
        scheduled.next(now).toString(),
        (scheduled.everyMs / 1000.0).toString(),
        scheduled.data.size.toString(),
      ) + scheduled.data.flatMap { (key, value) -> listOf(key, value) }
    }
  }

internal suspend fun localNotificationCancel(id: String) {
  kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { BloomLocalNotifications.cancel(BloomPlatform.context, id) }
}

internal suspend fun localNotificationsCancelAll() {
  kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { BloomLocalNotifications.cancelAll(BloomPlatform.context) }
}
