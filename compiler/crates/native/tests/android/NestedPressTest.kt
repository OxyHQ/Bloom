package org.oxy.robolectric

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import so.oxy.bloom.std.Binding
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.Button
import so.oxy.bloom.ui.ContextMenu
import so.oxy.bloom.ui.FollowButton
import so.oxy.bloom.ui.Item
import so.oxy.bloom.ui.ListItem
import so.oxy.bloom.ui.Text
import so.oxy.bloom.ui.NavigationStack
import so.oxy.bloom.ui.Routable
import so.oxy.bloom.ui.RouteTable
import so.oxy.bloom.ui.bloomLink
import so.oxy.bloom.ui.bloomOnPress

/**
 * The nested-press rule on Android: a press on a control inside a pressable row is the control's alone, busy or not, as Compose
 * resolves nested `clickable`s (the control's consumes the touch before the row's sees it; a disabled one still keeps it from the
 * row). Search's person row (Mention's `ProfileCard`: a list row that opens the profile, Oxy's Follow in its trailing slot) is drawn
 * here as the compiler emits it, so a change to the runtime that lets a Follow's press reach the row fails here.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w412dp-h915dp")
class NestedPressTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Before fun installPlatform() = BloomPlatform.install(RuntimeEnvironment.getApplication())

  private fun show(content: @Composable () -> Unit): ComposeView {
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent { BloomThemeProvider { content() } }
    compose.waitForIdle()
    return view
  }

  private fun tap(tag: String) {
    compose.onNodeWithTag(tag, useUnmergedTree = true).performTouchInput { down(center); advanceEventTime(60); up() }
    compose.waitForIdle()
  }

  private enum class Page(override val routeSegments: List<String>) : Routable {
    Home(emptyList()), Detail(listOf("items", "one two"));

    override val routeTable: RouteTable get() = RouteTable { segments -> entries.firstOrNull { it.routeSegments == segments } }
  }

  @Test fun aCardFollowsItsLocalLinkWhenTheOptionalTapIsMissing() {
    var saved = 0
    show {
      NavigationStack(root = Page.Home) { page ->
        if (page == Page.Home) {
          Box(Modifier.size(220.dp).bloomOnPress(null, onLongPress = {}, link = "/items/one%20two").testTag("card")) {
            Box(Modifier.size(48.dp).bloomOnPress({ saved++ }).testTag("save"))
          }
        } else {
          Box(Modifier.size(32.dp).testTag("detail"))
        }
      }
    }
    tap("save")
    assertEquals(1, saved)
    compose.onNodeWithTag("detail").assertDoesNotExist()
    tap("card")
    compose.onNodeWithTag("detail", useUnmergedTree = true).assertExists()
    assertEquals(1, saved)
  }

  @Test fun aCustomPressOverridesTheLinkAndAnExternalLinkStillUsesThePlatform() {
    val events = mutableListOf<String>()
    val uri = object : UriHandler { override fun openUri(uri: String) { events.add(uri) } }
    show {
      CompositionLocalProvider(LocalUriHandler provides uri) {
        Row {
          Box(Modifier.size(72.dp).bloomOnPress({ events.add("custom") }, link = "https://other.example/").testTag("custom"))
          Box(Modifier.size(72.dp).bloomLink("https://example.org/").testTag("bare"))
          Box(Modifier.size(72.dp).bloomOnPress(null, link = "https://example.org/card").testTag("optional"))
        }
      }
    }
    tap("custom")
    tap("bare")
    tap("optional")
    assertEquals(listOf("custom", "https://example.org/", "https://example.org/card"), events)
  }

  @Test fun aContextMenuKeepsTheSwipeInTheListViewport() {
    var list: android.view.View? = null
    var trigger: android.view.View? = null
    var opened = 0
    show {
      list = LocalView.current
      Box(Modifier.padding(horizontal = 12.dp)) {
        ContextMenu(
          trigger = {
            trigger = LocalView.current
            // A swipe across the list inset, with a tap still owned by the row.
            Box(Modifier.offset(x = (-12).dp).size(72.dp).testTag("mail").bloomOnPress({ opened++ }))
          },
          content = { Item(title = "Archive") },
        )
      }
    }
    assertSame("An interop view around the trigger clips the row at its inset", list, trigger)
    assertEquals(0f, compose.onNodeWithTag("mail").fetchSemanticsNode().boundsInRoot.left, 1f)
    tap("mail")
    assertEquals(1, opened)
  }

  @Test fun followInAPersonRowFollowsAndNeverOpensTheProfileBusyOrNot() {
    var opened = 0
    var following by mutableStateOf(false)
    var busy by mutableStateOf(false)
    show {
      ListItem(
        title = "Nate",
        onPress = { opened++ },
        trailing = {
          FollowButton(
            Binding({ following }, { on -> busy = true; following = on }),
            disabled = busy,
            loading = busy,
            modifier = Modifier.testTag("follow"),
          )
        },
        modifier = Modifier.testTag("row"),
      )
    }
    tap("follow")
    assertEquals(true, following)
    assertEquals(0, opened)
    // Busy (the follow in flight, or the status still read): the press is still Follow's, which does nothing with it.
    tap("follow")
    assertEquals(true, following)
    assertEquals(0, opened)
    busy = false
    compose.waitForIdle()
    tap("follow")
    assertEquals(false, following)
    assertEquals(0, opened)
    // The row's own content still opens the profile.
    compose.onNodeWithTag("row").performTouchInput { down(centerLeft.copy(x = 20f)); advanceEventTime(60); up() }
    compose.waitForIdle()
    assertEquals(1, opened)
  }

  /** Follow's pill is 28 high; Compose widens its target to 48, so a finger just off the pill still follows, never opens the row. */
  @Test fun aTapJustOffFollowsPillIsStillFollows() {
    var opened = 0
    var following by mutableStateOf(false)
    show {
      ListItem(
        title = "Nate",
        onPress = { opened++ },
        trailing = { FollowButton(Binding({ following }, { on -> following = on }), modifier = Modifier.testTag("follow")) },
      )
    }
    compose.onNodeWithTag("follow", useUnmergedTree = true).performTouchInput {
      down(androidx.compose.ui.geometry.Offset(width / 2f, -8f * density)); advanceEventTime(60); up()
    }
    compose.waitForIdle()
    assertEquals(true, following)
    assertEquals(0, opened)
  }

  @Test fun aDisabledButtonInAPressableRowTakesThePressAndTheRowDoesNotRun() {
    var row = 0
    var inner = 0
    show {
      Row(Modifier.bloomOnPress({ row++ }, onLongPress = { row += 100 }).testTag("card")) {
        Box(Modifier.width(120.dp)) { Text("A post") }
        Button(label = "Like", onPress = { inner++ }, disabled = true, modifier = Modifier.testTag("like"))
      }
    }
    tap("like")
    compose.onNodeWithTag("like", useUnmergedTree = true).performTouchInput { down(center); advanceEventTime(900); up() }
    compose.waitForIdle()
    assertEquals(0, inner)
    assertEquals(0, row)
  }

  @Test fun anEnabledButtonInAPressableRowPressesAloneAndTheRowRunsForItsOwnContent() {
    var row = 0
    var liked = 0
    show {
      Row(Modifier.bloomOnPress({ row++ }).testTag("card")) {
        Box(Modifier.width(120.dp).testTag("body")) { Text("A post") }
        Button(label = "Like", onPress = { liked++ }, modifier = Modifier.testTag("like"))
      }
    }
    tap("like")
    tap("like")
    assertEquals(2, liked)
    assertEquals(0, row)
    tap("body")
    assertEquals(1, row)
  }
}
