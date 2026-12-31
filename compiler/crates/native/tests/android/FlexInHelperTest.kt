package org.oxy.robolectric

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.Axis
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.Divider
import so.oxy.bloom.ui.HAlign
import so.oxy.bloom.ui.HStack
import so.oxy.bloom.ui.Space
import so.oxy.bloom.ui.Text
import so.oxy.bloom.ui.VStack
import so.oxy.bloom.ui.bloomGrow

/**
 * A helper's root view weighted in the stack that calls it (`func way(_:) -> View { VStack { … }.flex(1) }`, called as
 * `HStack { way("a"); Divider().axis(.vertical); way("b") }`). The helper's own function has no RowScope or ColumnScope, so
 * the emitter writes the weight as the stacks' own parent data (`bloomGrow`, golden `flex_in_helper`): Bloom's row and
 * column read it as they read a lexical `weight`, and the two ways share the row equally whatever their content, as the
 * web's flex items do. Before, the weight was dropped and each way was as wide as its text (oxy's device sign-in).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w412dp-h915dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class FlexInHelperTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Before fun installPlatform() = BloomPlatform.install(RuntimeEnvironment.getApplication())

  private fun show(content: @Composable () -> Unit) {
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent { BloomThemeProvider { content() } }
    compose.waitForIdle()
  }

  /** In pixels, as laid out. */
  private fun bounds(tag: String) = compose.onNodeWithTag(tag, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot

  /** As the emitter writes a helper: its own composable function, outside the caller's stack scope. */
  @Composable private fun way(option: String, tag: String) {
    VStack(alignment = HAlign.center, spacing = Space.xl, modifier = Modifier.bloomGrow(1f).testTag(tag)) {
      Text(option)
    }
  }

  @Composable private fun share(weight: Float, tag: String) {
    VStack(modifier = Modifier.bloomGrow(weight).testTag(tag)) { Text(tag) }
  }

  @Test fun twoHelperWaysShareTheirRowEqually() {
    show {
      Box(Modifier.width(300.dp).testTag("box")) {
        HStack(modifier = Modifier.testTag("row")) {
          way("a", "short")
          Divider(axis = Axis.vertical, modifier = Modifier.testTag("divider"))
          way("Sign in with a much longer option", "long")
        }
      }
    }
    val row = bounds("row")
    val short = bounds("short")
    val long = bounds("long")
    val divider = bounds("divider")
    assertEquals("the row takes its room", bounds("box").width, row.width, 1f)
    assertEquals("the ways share the room left equally", short.width, long.width, 1f)
    assertEquals("the ways and the divider fill the row", row.width, short.width + divider.width + long.width, 1f)
  }

  @Test fun helperWeightsShareTheirColumnByWeight() {
    show {
      Box(Modifier.height(300.dp)) {
        VStack(modifier = Modifier.testTag("column")) {
          share(2f, "two")
          share(1f, "one")
        }
      }
    }
    val two = bounds("two")
    val one = bounds("one")
    assertEquals("the column's height is shared two to one", 2 * one.height, two.height, 2f)
    assertEquals("the shares fill the column", bounds("column").height, two.height + one.height, 1f)
  }
}
