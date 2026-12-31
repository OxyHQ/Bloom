package org.oxy.robolectric

import android.view.inspector.WindowInspector
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.InputModeManager
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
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
import so.oxy.bloom.std.GalleryMedia
import so.oxy.bloom.ui.BloomCoverHost
import so.oxy.bloom.ui.BloomImage
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.ContentFit
import so.oxy.bloom.ui.GallerySourceScope
import so.oxy.bloom.ui.GallerySources
import so.oxy.bloom.ui.GalleryCover
import so.oxy.bloom.ui.PresentInWindow

/** One Android window for an image and its source. A second window forces an
 * extra relayout and surface allocation at the most expensive frame. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w412dp-h915dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class GalleryCoverTest {
  @get:Rule val compose = createEmptyComposeRule()
  private lateinit var activity: MainActivity
  private var mounts = 0
  private var disposals = 0

  @Before fun setup() {
    BloomPlatform.install(RuntimeEnvironment.getApplication())
    activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
  }

  private fun show(content: @Composable () -> Unit) {
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent {
      BloomThemeProvider {
        BloomCoverHost {
          DisposableEffect(Unit) {
            mounts++
            onDispose { disposals++ }
          }
          Box(Modifier.fillMaxSize().testTag("page"))
          content()
        }
      }
    }
    compose.waitForIdle()
  }

  @Test fun singlePhotoAndAlbumReuseTheWindowAndRestoreThePage() {
    val open = mutableStateOf(false)
    val count = mutableStateOf(1)
    show {
      GalleryCover(
        open = Binding({ open.value }, { open.value = it }),
        items = { List(count.value) { GalleryMedia("", alt = "Image $it") } },
        adaptive = true,
        closeLabel = "Close photo",
        shareLabel = "Share photo",
      )
    }
    val windows = WindowInspector.getGlobalWindowViews().toSet()
    assertTrue(windows.isNotEmpty())
    for (n in 1..2) {
      compose.runOnIdle { count.value = n; open.value = true }
      compose.waitForIdle()
      compose.onNodeWithContentDescription("Close photo").assertIsDisplayed()
      compose.onNodeWithTag("page").assertDoesNotExist()
      assertEquals(windows, WindowInspector.getGlobalWindowViews().toSet())
      if (n == 1) compose.onNodeWithContentDescription("Close photo").performClick()
      else compose.runOnIdle { activity.onBackPressedDispatcher.onBackPressed() }
      compose.waitForIdle()
      compose.onNodeWithContentDescription("Close photo").assertDoesNotExist()
      compose.onNodeWithTag("page").assertIsDisplayed()
      assertEquals(false, open.value)
      assertEquals(1, mounts)
      assertEquals(0, disposals)
    }
  }

  @Test fun selectingAnAlbumDoesNotRecomposeThePresentingRow() {
    val open = mutableStateOf(false)
    val album = mutableStateOf(emptyList<GalleryMedia>())
    var rows = 0
    var reads = 0
    show {
      SideEffect { rows++ }
      GalleryCover(
        open = Binding({ open.value }, { open.value = it }),
        items = { reads++; album.value },
        adaptive = true,
        closeLabel = "Close photo",
      )
    }
    assertEquals(0, reads)
    val initial = rows
    compose.runOnIdle {
      album.value = listOf(GalleryMedia("", alt = "First"), GalleryMedia("", alt = "Second"))
      open.value = true
    }
    compose.waitForIdle()
    compose.onNodeWithContentDescription("Close photo").assertIsDisplayed().performClick()
    compose.waitForIdle()
    assertTrue(reads > 0)
    assertEquals(initial, rows)
  }

  @Test fun aPortraitDoesNotChangeCourseWhenTheThumbnailStripAppears() = portraitFlight(2)

  @Test fun aPortraitReservesItsWrappingCaptionFromTheStart() = portraitFlight(1)

  private fun portraitFlight(count: Int) {
    val caption = if (count == 1) "A portrait with a long description that wraps over multiple lines. ".repeat(4) else "Slide"
    val open = mutableStateOf(false)
    show {
      GalleryCover(
        open = Binding({ open.value }, { open.value = it }),
        items = { List(count) { GalleryMedia("", alt = "$caption $it", aspectRatio = 0.4) } },
        adaptive = true,
        thumbnails = true,
      )
    }
    val window = compose.onNodeWithTag("page").fetchSemanticsNode().boundsInRoot
    val centres = mutableListOf<Float>()
    compose.mainClock.autoAdvance = false
    open.value = true
    repeat(25) {
      compose.mainClock.advanceTimeByFrame()
      compose.waitForIdle()
      val slides = compose.onAllNodesWithContentDescription("$caption 0", useUnmergedTree = true)
      val photo = slides.fetchSemanticsNodes().firstOrNull { it.boundsInRoot.height > window.height / 2 }
      if (photo != null) centres.add(photo.boundsInRoot.center.y - window.center.y)
    }
    compose.mainClock.autoAdvance = true
    // With no source the picture starts centred. Allow the spring's small
    // overshoot, never a detour towards a footer which has not mounted yet.
    assertTrue("missing the flight: $centres", centres.size > 12)
    val tolerance = kotlin.math.abs(centres.last()) * 0.06f + 2f
    val low = minOf(0f, centres.last()) - tolerance
    val high = maxOf(0f, centres.last()) + tolerance
    assertTrue("the destination moved: $centres", centres.all { it in low..high })
  }

  @Test fun backBeforeFirstDrawAndDuringZoomLeavesAReusableSource() {
    val open = mutableStateOf(false)
    val sources = GallerySources()
    val uri = "blob:visible"
    val bitmap = ImageBitmap(40, 40)
    var closes = 0
    show {
      GallerySourceScope(sources) {
        BloomImage(uri, ContentFit.cover, Modifier.size(80.dp), preview = bitmap)
        GalleryCover(
          open = Binding({ open.value }, { open.value = it; if (!it) closes++ }),
          items = { listOf(GalleryMedia(uri, alt = "Photo", aspectRatio = 1.0)) },
          adaptive = true,
          sources = sources,
          closeLabel = "Close photo",
        )
      }
    }
    val original = sources.pictures.single()
    val windows = WindowInspector.getGlobalWindowViews().toSet()
    // Exercise both the registration frame and a running flight.
    for (frames in listOf(1, 6)) {
      compose.mainClock.autoAdvance = false
      open.value = true
      androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
      repeat(frames) {
        compose.mainClock.advanceTimeByFrame()
        compose.waitForIdle()
      }
      if (frames > 1) assertSame(original, sources.hidden)
      compose.runOnIdle { activity.onBackPressedDispatcher.onBackPressed() }
      compose.mainClock.autoAdvance = true
      compose.waitForIdle()
      assertEquals(false, open.value)
      assertNull(sources.hidden)
      assertSame(original, sources.pictures.single())
      assertEquals(windows, WindowInspector.getGlobalWindowViews().toSet())
      compose.onNodeWithTag("page").assertIsDisplayed()
    }
    assertEquals(2, closes)
    assertEquals(1, mounts)
    assertEquals(0, disposals)
  }

  @Test fun aDetachedOwnerCannotStrandAHiddenThumbnail() {
    val shown = mutableStateOf(false)
    val thumbnail = ImageBitmap(40, 40)
    val sources = GallerySources()
    // The high-resolution URL is unavailable. The displayed pixels must
    // still be usable without a new request, and never outlive this owner.
    val url = "blob:preview"
    show {
      GallerySourceScope(sources) {
        BloomImage(url, ContentFit.cover, Modifier.size(96.dp), preview = thumbnail)
        if (shown.value) {
          GalleryCover(
            open = Binding({ true }, {}),
            items = { listOf(GalleryMedia(url, aspectRatio = 1.0)) },
            sources = sources,
            adaptive = true,
          )
        }
      }
    }
    val original = sources.pictures.single()
    assertSame(thumbnail, original.image)
    compose.runOnIdle { shown.value = true }
    compose.waitForIdle()
    assertSame(original, sources.hidden)
    assertEquals(1, sources.pictures.size)
    compose.runOnIdle { shown.value = false }
    compose.waitForIdle()
    assertNull(sources.hidden)
    assertSame(original, sources.pictures.single())
    compose.onNodeWithTag("page").assertIsDisplayed()
  }

  @Test fun pagingHidesOnlyTheCurrentPhotoEvenWhenTheListChanges() {
    val open = mutableStateOf(false)
    val page = mutableStateOf(0L)
    val second = mutableStateOf("blob:second")
    val sources = GallerySources()
    val firstImage = ImageBitmap(40, 40)
    val secondImage = ImageBitmap(40, 40)
    show {
      GallerySourceScope(sources) {
        Row {
          BloomImage("blob:first", ContentFit.cover, Modifier.size(60.dp), preview = firstImage)
          BloomImage(second.value, ContentFit.cover, Modifier.size(60.dp), preview = secondImage)
        }
        GalleryCover(
          open = Binding({ open.value }, { open.value = it }),
          page = Binding({ page.value }, { page.value = it }),
          items = { listOf(GalleryMedia("blob:first", alt = "First"), GalleryMedia("blob:second", alt = "Second")) },
          sources = sources,
          thumbnails = true,
          adaptive = true,
          closeLabel = "Close photo",
        )
      }
    }
    val (a, b) = sources.pictures
    val windows = WindowInspector.getGlobalWindowViews().toSet()
    compose.runOnIdle { open.value = true }
    compose.waitForIdle()
    assertSame(a, sources.hidden)
    compose.onNodeWithContentDescription("Second").performClick()
    compose.waitForIdle()
    assertEquals(1L, page.value)
    assertSame(b, sources.hidden)
    // The page behind the cover reuses its cell for another photo.
    // That replacement must not inherit the previous photo's invisibility.
    compose.runOnIdle { second.value = "blob:replacement" }
    compose.waitForIdle()
    assertSame(b, sources.pictures.last())
    assertNull(sources.hidden)
    compose.onNodeWithContentDescription("Close photo").performClick()
    compose.waitForIdle()
    assertEquals(false, open.value)
    assertNull(sources.hidden)
    assertEquals(windows, WindowInspector.getGlobalWindowViews().toSet())
    assertEquals(1, mounts)
  }

  @Test fun keyboardFocusReturnsToTheOpenerAfterEscape() {
    val opened = mutableStateOf(false)
    lateinit var mode: InputModeManager
    show {
      mode = LocalInputModeManager.current
      Box(Modifier.size(80.dp).testTag("opener").clickable { opened.value = true })
      GalleryCover(
        open = Binding({ opened.value }, { opened.value = it }),
        items = { listOf(GalleryMedia("", alt = "Photo")) },
        adaptive = true,
        closeLabel = "Close photo",
      )
    }
    compose.runOnIdle { mode.requestInputMode(InputMode.Keyboard) }
    val opener = compose.onNodeWithTag("opener")
    opener.performSemanticsAction(SemanticsActions.RequestFocus)
    opener.assertIsFocused().performClick()
    compose.waitForIdle()
    compose.onNodeWithContentDescription("Close photo").assertIsFocused().performKeyInput { pressKey(Key.Escape) }
    compose.waitForIdle()
    assertEquals(false, opened.value)
    opener.assertIsFocused()
  }

  @Test fun aViewerInASheetDoesNotMoveBehindItsWindow() {
    val opened = mutableStateOf(false)
    show {
      Dialog(onDismissRequest = {}) {
        Box(Modifier.size(96.dp).testTag("sheet"))
        GalleryCover(
          open = Binding({ opened.value }, { opened.value = it }),
          items = { listOf(GalleryMedia("", alt = "Photo")) },
          adaptive = true,
          closeLabel = "Close photo",
        )
      }
    }
    compose.onNodeWithTag("sheet").assertIsDisplayed()
    val windows = WindowInspector.getGlobalWindowViews().toSet()
    compose.runOnIdle { opened.value = true }
    compose.waitForIdle()
    assertTrue((WindowInspector.getGlobalWindowViews().toSet() - windows).isNotEmpty())
    compose.onNodeWithContentDescription("Close photo").assertIsDisplayed().performClick()
    compose.waitForIdle()
    compose.onNodeWithTag("sheet").assertIsDisplayed()
    assertEquals(windows, WindowInspector.getGlobalWindowViews().toSet())
  }

  @Test fun aCoverFollowsItsOwnersEnvironmentAndLifetime() {
    val label = staticCompositionLocalOf { "missing" }
    val name = mutableStateOf("first")
    val visible = mutableStateOf(true)
    show {
      if (visible.value) CompositionLocalProvider(label provides name.value) {
        val owner = LocalView.current
        val hosted = PresentInWindow(dark = true, blur = null, dismiss = {}) {
          assertSame(owner, LocalView.current)
          Box(Modifier.fillMaxSize().testTag(label.current))
        }
        assertTrue(hosted)
      }
    }
    compose.onNodeWithTag("first").assertIsDisplayed()
    compose.runOnIdle { name.value = "second" }
    compose.onNodeWithTag("first").assertDoesNotExist()
    compose.onNodeWithTag("second").assertIsDisplayed()
    compose.runOnIdle { visible.value = false }
    compose.onNodeWithTag("second").assertDoesNotExist()
    compose.onNodeWithTag("page").assertIsDisplayed()
  }
}
