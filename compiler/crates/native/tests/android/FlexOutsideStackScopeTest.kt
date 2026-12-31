package org.oxy.robolectric

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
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
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.HStack
import so.oxy.bloom.ui.Justify
import so.oxy.bloom.ui.VStack
import so.oxy.bloom.ui.ZStack
import so.oxy.bloom.ui.bloomBasis
import so.oxy.bloom.ui.bloomGrow
import so.oxy.bloom.ui.flexShrink

/**
 * A view's place in its stack written where the emitter has no stack scope (the root of a view a helper function returns, a slot),
 * golden `flex_outside_stack_scope`: `.basis` is `bloomBasis` and takes the side of the stack that lays the view out, `.shrink` is a
 * row's factor (`flexShrink`) that a bounded column gives way by too, and a wrapping row (`HStack { … }.wrap()`, the runtime's
 * `FlexWrapRow`) shares each line's room by the children's weights, `bloomGrow` included. Before, the basis and the shrink were
 * dropped and Compose's FlowRow never read a `bloomGrow`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w412dp-h915dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class FlexOutsideStackScopeTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Before fun installPlatform() = BloomPlatform.install(RuntimeEnvironment.getApplication())

  // In a box that leaves its child its own size: the window's root gives its content the whole window as its least size.
  private fun show(content: @Composable () -> Unit) {
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent { BloomThemeProvider { Box { content() } } }
    compose.waitForIdle()
  }

  /** In pixels, as laid out. */
  private fun bounds(tag: String) = compose.onNodeWithTag(tag, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot

  private val density get() = compose.density.density

  /** A helper's root with a basis, as the emitter writes it: its own function, outside the caller's stack scope. */
  @Composable private fun side(tag: String) {
    VStack(modifier = Modifier.bloomBasis(80.dp).testTag(tag)) { Box(Modifier.width(20.dp).height(20.dp)) }
  }

  @Test fun aHelpersBasisIsItsLengthAlongTheStackThatDrawsIt() {
    show {
      VStack {
        HStack { side("in-row") }
        side("in-column")
        ZStack { side("alone") }
      }
    }
    assertEquals("a row's basis is its width", 80 * density, bounds("in-row").width, 1f)
    assertEquals("a column's basis is its height", 80 * density, bounds("in-column").height, 1f)
    assertEquals("outside a stack it sizes nothing", 20 * density, bounds("alone").width, 1f)
    assertEquals("outside a stack it sizes nothing", 20 * density, bounds("alone").height, 1f)
  }

  @Composable private fun giving(tag: String) {
    Box(Modifier.flexShrink(1f).testTag(tag)) { Box(Modifier.height(100.dp).width(20.dp)) }
  }

  @Test fun aHelpersShrinkGivesWayInABoundedColumn() {
    show {
      Box(Modifier.height(200.dp)) {
        VStack {
          giving("give")
          Box(Modifier.height(150.dp).width(20.dp).testTag("rigid"))
        }
      }
    }
    assertEquals("the rigid child keeps its height", 150 * density, bounds("rigid").height, 1f)
    assertEquals("the shrinking child takes the room left", 50 * density, bounds("give").height, 1f)
  }

  @Test fun aHelpersShrinkKeepsItsHeightInAScroll() {
    show {
      Box(Modifier.height(200.dp)) {
        VStack(modifier = Modifier.verticalScroll(rememberScrollState())) {
          giving("scrolled")
          Box(Modifier.height(150.dp).width(20.dp))
        }
      }
    }
    assertEquals("no room to give way in", 100 * density, bounds("scrolled").height, 1f)
  }

  @Composable private fun chip(tag: String) {
    Box(Modifier.bloomGrow(1f).testTag(tag)) { Box(Modifier.width(10.dp).height(10.dp)) }
  }

  @Test fun aWrappingRowSharesItsLineByWeight() {
    show {
      Box(Modifier.width(300.dp)) {
        HStack(wrap = true, modifier = Modifier.testTag("wrap")) {
          chip("one")
          Box(Modifier.width(100.dp).height(10.dp).testTag("fixed"))
          chip("two")
        }
      }
    }
    assertEquals("the row takes its room", 300 * density, bounds("wrap").width, 1f)
    assertEquals("the rigid child keeps its width", 100 * density, bounds("fixed").width, 1f)
    assertEquals("the growing children share the rest", 100 * density, bounds("one").width, 1f)
    assertEquals("the growing children share the rest", bounds("one").width, bounds("two").width, 1f)
    assertEquals("one line", bounds("one").top, bounds("two").top, 0.5f)
  }

  @Test fun aWrappingRowBreaksItsLinesAndJustifiesThem() {
    show {
      Box(Modifier.width(300.dp)) {
        VStack {
          HStack(wrap = true, spacing = 10.dp, verticalSpacing = 4.dp) {
            Box(Modifier.width(120.dp).height(20.dp).testTag("a"))
            Box(Modifier.width(120.dp).height(20.dp).testTag("b"))
            Box(Modifier.width(120.dp).height(20.dp).testTag("c"))
          }
          HStack(wrap = true, justify = Justify.end, modifier = Modifier.testTag("end")) {
            Box(Modifier.width(100.dp).height(20.dp).testTag("last"))
          }
        }
      }
    }
    val a = bounds("a")
    val b = bounds("b")
    val c = bounds("c")
    assertEquals("two fit on the first line", a.top, b.top, 0.5f)
    assertEquals("beside each other, the gap between", a.right + 10 * density, b.left, 1f)
    assertEquals("the third starts the next line, the line gap above it", a.bottom + 4 * density, c.top, 1f)
    assertEquals("at the line's start", a.left, c.left, 0.5f)
    assertEquals("`justify(.end)` puts the line against the row's end", bounds("end").right, bounds("last").right, 1f)
  }
}
