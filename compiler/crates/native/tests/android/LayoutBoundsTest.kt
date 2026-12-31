package org.oxy.robolectric

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import so.oxy.bloom.std.Binding
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.Button
import so.oxy.bloom.ui.ButtonGroup
import so.oxy.bloom.ui.ButtonSize
import so.oxy.bloom.ui.ContentTransition
import so.oxy.bloom.ui.ControlSize
import so.oxy.bloom.ui.Edge
import so.oxy.bloom.ui.HStack
import so.oxy.bloom.ui.Justify
import so.oxy.bloom.ui.Length
import so.oxy.bloom.ui.VStack
import so.oxy.bloom.ui.bloomFrame
import so.oxy.bloom.ui.bloomPadding
import so.oxy.bloom.ui.Icon
import so.oxy.bloom.ui.GroupedSection
import so.oxy.bloom.ui.GroupedSectionItem
import so.oxy.bloom.ui.Icons
import so.oxy.bloom.ui.LocalBloomControlSize
import so.oxy.bloom.ui.LocalSheetFitsContent
import so.oxy.bloom.ui.Meter
import so.oxy.bloom.ui.ScrollView
import so.oxy.bloom.ui.Pager
import so.oxy.bloom.ui.Table
import so.oxy.bloom.ui.Text
import so.oxy.bloom.ui.TextAlignment
import so.oxy.bloom.ui.TopToolbarIconButton

/**
 * Bloom's layouts where a parent leaves them no bound: asked their width (`IntrinsicSize.Max` and `Min`, a `FlowRow`) and in a scroll's
 * direction. A layout that lays out at `constraints.maxWidth` or `maxHeight` there throws ("Size(318 x 2147483647) is out of range"):
 * a profile's `ButtonGroup`, asked its width in its header, closed Mention 2.3.0.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w412dp-h915dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class LayoutBoundsTest {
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

  @Test fun aSheetScrollFitsItsContentWithoutShrinkingARegularScreen() {
    val fits = mutableStateOf(true)
    val tall = mutableStateOf(false)
    show {
      // The activity passes tight window bounds to its root. The inner box
      // supplies the same loose height ceiling that a sheet gives its child.
      Box {
        Box(Modifier.width(300.dp).height(420.dp).testTag("window")) {
          CompositionLocalProvider(LocalSheetFitsContent provides fits.value) {
            ScrollView(Modifier.testTag("viewport")) {
              Box(Modifier.width(168.dp).height(if (tall.value) 840.dp else 84.dp).testTag("body"))
            }
          }
        }
      }
    }
    fun height(tag: String) = compose.onNodeWithTag(tag).fetchSemanticsNode().boundsInRoot.height
    assertEquals(height("body"), height("viewport"), 1f)
    compose.runOnIdle { tall.value = true }
    assertEquals(height("window"), height("viewport"), 1f)
    compose.runOnIdle { tall.value = false; fits.value = false }
    assertEquals(height("window"), height("viewport"), 1f)
  }

  @Test fun numericTransitionCentersTheWholeLine() {
    show {
      Text("42", modifier = Modifier.width(240.dp).testTag("figure"),
        textAlign = TextAlignment.center, contentTransition = ContentTransition.numeric)
    }
    val figure = compose.onNodeWithTag("figure").fetchSemanticsNode().boundsInRoot
    fun glyph(value: String) = compose.onNodeWithText(value, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
    assertEquals(figure.center.x, (glyph("4").left + glyph("2").right) / 2f, 1f)
  }

  @Test fun numericPriceKeepsCurrencyInItsOwnSlot() {
    val price = mutableStateOf("$5.99")
    show { Text(price.value, contentTransition = ContentTransition.numeric) }
    fun symbolId() = compose.onNodeWithText("$", useUnmergedTree = true).fetchSemanticsNode().id
    val symbol = symbolId()
    compose.mainClock.autoAdvance = false
    for (next in listOf("$57.50", "$5.99")) {
      price.value = next
      Snapshot.sendApplyNotifications()
      compose.mainClock.advanceTimeBy(80)
      compose.onNodeWithText(next).assertExists()
      assertEquals(symbol, symbolId())
      compose.mainClock.advanceTimeBy(500)
      assertEquals(symbol, symbolId())
    }
  }

  /** Every layout of the runtime that fills its room, each in turn. */
  private val layouts: List<Pair<String, @Composable () -> Unit>> = listOf(
    "ButtonGroup" to {
      ButtonGroup {
        TopToolbarIconButton(Icons.accessibility, "One") {}
        TopToolbarIconButton(Icons.accountCircle, "Two") {}
      }
    },
    "Meter" to { Meter(0.4, segments = listOf(0.2, 0.3)) },
    "GroupedSection" to {
      GroupedSection(title = "Section") {
        GroupedSectionItem("First")
        GroupedSectionItem("Second")
      }
    },
    "Table" to { Table({ Text("A row") }, { Text("Another row") }) },
    "Pager" to { Pager(Binding({ 0L }, {}), 2L) { index -> Text("Page $index") } },
  )

  @OptIn(ExperimentalLayoutApi::class)
  private val parents: List<Pair<String, @Composable (@Composable () -> Unit) -> Unit>> = listOf(
    "IntrinsicSize.Max" to { child -> Box(Modifier.width(IntrinsicSize.Max)) { child() } },
    "IntrinsicSize.Min" to { child -> Box(Modifier.width(IntrinsicSize.Min)) { child() } },
    "a FlowRow" to { child -> FlowRow { child() } },
    "a column that scrolls" to { child -> Column(Modifier.verticalScroll(rememberScrollState())) { child() } },
    "a row that scrolls" to { child -> Row(Modifier.horizontalScroll(rememberScrollState())) { child() } },
    // Asked its width with no height either: a profile's header in its page's scroll (the 2.3.0 crash's shape).
    "IntrinsicSize.Max in a column that scrolls" to { child ->
      Column(Modifier.verticalScroll(rememberScrollState())) { Box(Modifier.width(IntrinsicSize.Max)) { child() } }
    },
    "a FlowRow in a column that scrolls" to { child ->
      Column(Modifier.verticalScroll(rememberScrollState())) { Box(Modifier.width(IntrinsicSize.Max)) { FlowRow { child() } } }
    },
  )

  @Test fun noLayoutThrowsWhereItsParentLeavesItNoBound() {
    val failed = mutableListOf<String>()
    for ((parent, wrap) in parents) {
      for ((name, layout) in layouts) {
        val tag = "$name in $parent"
        try {
          show { Box(Modifier.testTag(tag)) { wrap(layout) } }
          compose.onNodeWithTag(tag).fetchSemanticsNode()
        } catch (e: IllegalStateException) {
          failed += "$name in $parent: ${e.message}"
        } catch (e: IllegalArgumentException) {
          failed += "$name in $parent: ${e.message}"
        }
      }
    }
    assertTrue(failed.joinToString("\n"), failed.isEmpty())
  }

  /** The group in a profile's header: its height is its own (the control's), never the unbounded one an intrinsic query passes. */
  @Test fun aButtonGroupAskedItsWidthKeepsItsHeight() {
    show {
      Column(Modifier.verticalScroll(rememberScrollState())) {
        Box(Modifier.width(IntrinsicSize.Max)) {
          ButtonGroup(Modifier.testTag("group")) {
            TopToolbarIconButton(Icons.accessibility, "One") {}
            TopToolbarIconButton(Icons.accountCircle, "Two") {}
          }
        }
      }
    }
    val bounds = compose.onNodeWithTag("group").fetchSemanticsNode().boundsInRoot
    assertTrue("the group is ${bounds.height} px high", bounds.height > 0f && bounds.height < 200f)
  }

  private fun heightOf(tag: String): Float = compose.onNodeWithTag(tag, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot.height

  /**
   * One Button at one size is one height, whatever it holds: a text Button and an icon Button side by side in a row, at each of the three
   * sizes (Mention's profile: Edit Profile was taller than the icon Buttons beside it on Android).
   */
  @Test fun aTextButtonAndAnIconButtonOfOneSizeAreOneHigh() {
    for ((name, size) in listOf("compact" to ButtonSize.compact, "regular" to ButtonSize.regular, "large" to ButtonSize.large)) {
      show {
        Row {
          Button("Edit Profile", size = size, modifier = Modifier.testTag("text-$name"))
          Button({ Icon(Icons.accessibility) }, size = size, iconOnly = true, label = "Insights", modifier = Modifier.testTag("icon-$name"))
        }
      }
      assertEquals("$name: text vs icon", heightOf("text-$name"), heightOf("icon-$name"), 0.5f)
    }
  }

  /** A group's island stands as high as a regular Button beside it (the profile's Edit Profile and Insights, Settings, "…"). */
  @Test fun aButtonGroupIsAsHighAsARegularButtonBesideIt() {
    show {
      Row {
        Button("Edit Profile", modifier = Modifier.testTag("alone"))
        ButtonGroup(Modifier.testTag("island")) {
          Button({ Icon(Icons.accessibility) }, iconOnly = true, label = "Insights")
          Button({ Icon(Icons.accountCircle) }, iconOnly = true, label = "Settings")
        }
      }
    }
    assertEquals("Edit Profile vs the group", heightOf("alone"), heightOf("island"), 0.5f)
  }

  @Test fun oneControlSizeReachesSiblingButtonsAndTheWholeGroup() {
    show {
      CompositionLocalProvider(LocalBloomControlSize provides ControlSize.lg) {
        Column {
          Row {
            Button("Play", modifier = Modifier.testTag("play"))
            Button({ Icon(Icons.accessibility) }, iconOnly = true, label = "Share", modifier = Modifier.testTag("share"))
            ButtonGroup(Modifier.testTag("inherited")) {
              Button("Info", modifier = Modifier.testTag("info"))
            }
          }
          ButtonGroup(Modifier.testTag("small"), size = ControlSize.sm) {
            Button("Save", modifier = Modifier.testTag("save"))
            Button({ Icon(Icons.accountCircle) }, size = ButtonSize.compact, iconOnly = true, label = "Profile", modifier = Modifier.testTag("profile"))
          }
        }
      }
    }
    for (tag in listOf("share", "inherited", "info")) {
      assertEquals("the surrounding size reaches $tag", heightOf("play"), heightOf(tag), 0.5f)
    }
    assertTrue("the group's own size wins", heightOf("small") < heightOf("inherited"))
    for (tag in listOf("save", "profile")) {
      assertEquals("the group sizes $tag", heightOf("small"), heightOf(tag), 0.5f)
    }
  }

  private fun boundsOf(tag: String) = compose.onNodeWithTag(tag, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot

  /**
   * `.justify(.end)` beside `.frame(minHeight:)` in a page that scrolls, as CSS's `justify-content: flex-end` beside `min-height`: the
   * children sit at the bottom of the least height (Mention's TV hero, whose words stayed at the top of its 300 points). The same for a
   * row's least width in a row that scrolls.
   */
  @Test fun aStackJustifiesOverItsLeastLengthInAScroll() {
    show {
      Column(Modifier.verticalScroll(rememberScrollState())) {
        VStack(spacing = 8.dp, justify = Justify.end,
          modifier = Modifier.bloomFrame(width = Length.full, minHeight = 300.dp).bloomPadding(Edge.horizontal, 12.dp).testTag("column")) {
          Box(Modifier.size(40.dp).testTag("top"))
          Box(Modifier.size(40.dp).testTag("bottom"))
        }
      }
    }
    val column = boundsOf("column")
    val density = RuntimeEnvironment.getApplication().resources.displayMetrics.density
    assertEquals("the column is its least height", 300f * density, column.height, 1f)
    assertEquals("the last child ends at the column's bottom", column.bottom, boundsOf("bottom").bottom, 1f)
    assertEquals("the spacing stays between them", 8f * density, boundsOf("bottom").top - boundsOf("top").bottom, 1f)
    show {
      Row(Modifier.horizontalScroll(rememberScrollState())) {
        HStack(spacing = 8.dp, justify = Justify.end, modifier = Modifier.bloomFrame(minWidth = 300.dp).testTag("row")) {
          Box(Modifier.size(40.dp).testTag("first"))
          Box(Modifier.size(40.dp).testTag("last"))
        }
      }
    }
    val row = boundsOf("row")
    assertEquals("the row is its least width", 300f * density, row.width, 1f)
    assertEquals("the last child ends at the row's end", row.right, boundsOf("last").right, 1f)
  }
}
