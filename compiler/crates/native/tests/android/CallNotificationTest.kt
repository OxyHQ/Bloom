package org.oxy.robolectric

import android.app.Notification
import android.app.NotificationManager
import android.os.Looper
import java.time.Duration
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import so.oxy.bloom.std.BloomCallEnd
import so.oxy.bloom.std.BloomCallNotifications
import so.oxy.bloom.std.BloomPlatform

/** Android handles the two actions through separate immutable intents. A previous call owns neither action. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CallNotificationTest {
  private var returned = 0
  private var ended = 0

  private fun show() = BloomCallNotifications.show(
    "Local preview", "Calls", 1_700_000_000.0, "Return", "End",
    { returned++ }, { ended++ },
  )

  @Test fun deniedPermissionAndStaleActionsCannotTakeOverTheCall() {
    val app = RuntimeEnvironment.getApplication()
    BloomPlatform.install(app)
    val service = checkNotNull(app.getSystemService(NotificationManager::class.java))
    val host = Robolectric.buildActivity(MainActivity::class.java).setup()
    shadowOf(service).setNotificationsEnabled(false)
    assertNull(show())
    assertTrue(service.activeNotifications.isEmpty())
    shadowOf(service).setNotificationsEnabled(true)
    val previous = checkNotNull(show())
    val old = service.activeNotifications.single().notification
    assertNotNull(show())
    BloomCallNotifications.hide(previous)
    host.newIntent(shadowOf(old.contentIntent).savedIntent)
    BloomCallEnd().onReceive(app, shadowOf(old.actions[1].actionIntent).savedIntent)
    assertEquals(0, returned)
    assertEquals(0, ended)
    val call = service.activeNotifications.single().notification
    assertEquals(Notification.CATEGORY_CALL, call.category)
    assertEquals(Notification.VISIBILITY_PRIVATE, call.visibility)
    assertTrue(call.flags and Notification.FLAG_LOCAL_ONLY != 0)
    assertTrue(call.flags and Notification.FLAG_ONGOING_EVENT != 0)
    assertTrue(call.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
    assertTrue(call.timeoutAfter > 0)
    assertNull(call.fullScreenIntent)
    assertEquals(listOf("Return", "End"), call.actions.map { it.title.toString() })
    host.pause().stop().start().resume()
    val resumed = service.activeNotifications.single().notification
    assertEquals(call.`when`, resumed.`when`)
    assertEquals(call.contentIntent, resumed.contentIntent)
    val open = call.actions[0].actionIntent
    val end = call.actions[1].actionIntent
    assertEquals(call.contentIntent, open)
    assertTrue(open.isActivity && open.isImmutable)
    assertTrue(end.isBroadcast && end.isImmutable)
    assertEquals(BloomCallEnd::class.java.name, shadowOf(end).savedIntent.component?.className)
    host.newIntent(shadowOf(open).savedIntent)
    assertEquals(1, returned)
    end.send()
    shadowOf(Looper.getMainLooper()).idle()
    assertTrue(service.activeNotifications.isEmpty())
    assertEquals(1, ended)
    host.newIntent(shadowOf(open).savedIntent)
    BloomCallEnd().onReceive(app, shadowOf(end).savedIntent)
    assertEquals(1, returned)
    assertEquals(1, ended)
    host.pause().stop().destroy()
  }

  @Test fun aDismissedNotificationStaysDismissed() {
    val app = RuntimeEnvironment.getApplication()
    BloomPlatform.install(app)
    val service = checkNotNull(app.getSystemService(NotificationManager::class.java))
    shadowOf(service).setNotificationsEnabled(true)
    assertNotNull(show())
    val notice = service.activeNotifications.single()
    val clock = shadowOf(Looper.getMainLooper())
    val lifetime = Duration.ofMillis(notice.notification.timeoutAfter)
    clock.idleFor(lifetime)
    assertEquals(1, service.activeNotifications.size)
    service.cancel(notice.tag, notice.id)
    clock.idleFor(lifetime)
    assertTrue(service.activeNotifications.isEmpty())
    assertEquals(0, returned)
    assertEquals(0, ended)
  }

  @Test fun finishingTheActivityEndsAnActiveCallExactlyOnce() {
    val app = RuntimeEnvironment.getApplication()
    BloomPlatform.install(app)
    val service = checkNotNull(app.getSystemService(NotificationManager::class.java))
    val host = Robolectric.buildActivity(MainActivity::class.java).setup()
    shadowOf(service).setNotificationsEnabled(true)
    val first = checkNotNull(show())
    BloomCallNotifications.hide(first)
    assertTrue(service.activeNotifications.isEmpty())
    assertEquals(0, ended)
    assertNotNull(show())
    host.get().finish()
    host.pause().stop().destroy()
    assertTrue(service.activeNotifications.isEmpty())
    assertEquals(1, ended)
  }
}
