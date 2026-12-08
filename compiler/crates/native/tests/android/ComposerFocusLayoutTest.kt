package so.oxy.editortest

import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.graphics.Insets
import android.view.WindowInsetsAnimationControlListener
import android.view.WindowInsetsAnimationController
import android.view.WindowInsets
import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.ui.layout.onSizeChanged
import java.util.concurrent.atomic.AtomicInteger
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imeAnimationSource
import androidx.compose.foundation.layout.imeAnimationTarget
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.InputModeManager
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import so.oxy.bloom.std.Binding
import so.oxy.bloom.ui.*

@RunWith(AndroidJUnit4::class)
class ComposerFocusLayoutTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Test fun focusReflowsOneEditorAndKeepsItsSelectionAndActions() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName)!!
    ActivityScenario.launch<ComponentActivity>(intent).use { scenario ->
      val draft = mutableStateOf("keep draft")
      var sent = ""
      var picked = 0
      lateinit var mode: InputModeManager
      scenario.onActivity { it.setContent {
        mode = LocalInputModeManager.current
        BloomThemeProvider {
          Column(Modifier.width(310.dp)) {
            PortableComposer(draft = Binding({ draft.value }, { draft.value = it }),
              layout = "pill", autoGrow = true, expandOnFocus = true, maxLines = 3,
              placeholder = "Message", sendLabel = "Send", stopLabel = "Stop",
              disabled = false, busy = false, onSubmit = { value -> sent = value }, onStop = null,
              accessoryLabel = "Tools", onAccessory = { picked++ }, modifier = Modifier.testTag("composer"))
            Button("Outside", onPress = {})
          }
        }
      }}
      compose.waitForIdle()
      compose.mainClock.autoAdvance = false
      val input = compose.onNode(hasSetTextAction())
      val capsule = compose.onNodeWithTag("composer", useUnmergedTree = true)
      fun height() = capsule.fetchSemanticsNode().boundsInRoot.height
      fun advance(ms: Long) { compose.mainClock.advanceTimeBy(ms); compose.waitForIdle() }
      val closed = height()
      val id = input.fetchSemanticsNode().id
      input.performClick()
      advance(80)
      val opening = height()
      input.performTextInputSelection(TextRange(1, 5))
      advance(250)
      val opened = height()
      assertTrue("closed=$closed opening=$opening open=$opened", opening > closed && opening < opened)
      input.assertIsFocused()
      assertEquals(TextRange(1, 5), input.fetchSemanticsNode().config[SemanticsProperties.TextSelectionRange])
      compose.runOnIdle { mode.requestInputMode(InputMode.Keyboard) }
      compose.onNodeWithText("Tools").performSemanticsAction(SemanticsActions.RequestFocus)
      advance(220)
      compose.onNodeWithText("Tools").assertIsFocused()
      assertEquals(opened, height())
      compose.onNodeWithText("Tools").performClick()
      compose.onNodeWithContentDescription("Send").performClick()
      assertEquals(1, picked)
      assertEquals("keep draft", sent)
      compose.onNodeWithText("Outside").performSemanticsAction(SemanticsActions.RequestFocus)
      advance(70)
      compose.onNodeWithText("Outside").assertIsFocused()
      val closing = height()
      assertTrue("closed=$closed closing=$closing open=$opened", closing > closed && closing < opened)
      input.performSemanticsAction(SemanticsActions.RequestFocus)
      advance(250)
      assertEquals(opened, height())
      assertEquals(id, input.fetchSemanticsNode().id)
      input.assertTextContains("keep draft")
      compose.onNodeWithText("Outside").performSemanticsAction(SemanticsActions.RequestFocus)
      advance(250)
      assertEquals(closed, height())
      android.util.Log.i("ComposerFocusTest", "closed=$closed opening=$opening open=$opened closing=$closing")
    }
  }

  @Test fun hardwareKeyboardBackPreviewsCancelsAndCommitsWithoutLeavingTheRoute() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName)!!
    ActivityScenario.launch<ComponentActivity>(intent).use { scenario ->
      var exits = 0
      val measured = AtomicInteger()
      lateinit var mode: InputModeManager
      scenario.onActivity { a ->
        a.onBackPressedDispatcher.addCallback(a, object : OnBackPressedCallback(true) {
          override fun handleOnBackPressed() { exits++ }
        })
        a.setContent { BloomThemeProvider {
          mode = LocalInputModeManager.current
          ComposerFocusLayout(
            editor = { Box(Modifier.testTag("hardware editor").size(66.dp, 44.dp).focusable()) },
            accessory = { Button("Tools", onPress = {}) },
            action = { Button("Send", onPress = {}) },
            modifier = Modifier.width(310.dp).onSizeChanged { measured.set(it.height) })
        } }
      }
      compose.waitForIdle()
      val compact = measured.get()
      compose.runOnIdle { mode.requestInputMode(InputMode.Keyboard) }
      val field = compose.onNodeWithTag("hardware editor")
      field.performSemanticsAction(SemanticsActions.RequestFocus)
      compose.waitForIdle()
      val expanded = measured.get()
      assertTrue("expanded=$expanded compact=$compact", expanded > compact)
      fun progress() {
        scenario.onActivity { a ->
          a.onBackPressedDispatcher.dispatchOnBackStarted(BackEventCompat(0f, 0f, 0f, BackEventCompat.EDGE_LEFT))
          a.onBackPressedDispatcher.dispatchOnBackProgressed(BackEventCompat(200f, 0f, .53f, BackEventCompat.EDGE_LEFT))
        }
        compose.waitUntil(3000) { measured.get() in (compact + 1) until expanded }
      }
      progress()
      scenario.onActivity { it.onBackPressedDispatcher.dispatchOnBackCancelled() }
      compose.waitForIdle()
      assertEquals(expanded, measured.get())
      field.assertIsFocused()
      progress()
      scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
      compose.waitUntil(3000) { measured.get() == compact }
      field.assertIsFocused()
      assertEquals(0, exits)
      scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
      assertEquals(1, exits)
    }
  }

  @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
  @Test fun systemImeBackTracksItsInsetsAndCancelKeepsTheSelection() {
    val instrument = InstrumentationRegistry.getInstrumentation()
    val context = instrument.targetContext
    org.junit.Assume.assumeTrue(android.os.Build.VERSION.SDK_INT >= 35 &&
      android.provider.Settings.Secure.getInt(context.contentResolver, "navigation_mode", 0) == 2 &&
      android.animation.ValueAnimator.areAnimatorsEnabled())
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName)!!
    ActivityScenario.launch<ComponentActivity>(intent).use { scenario ->
      val draft = mutableStateOf("select me")
      val measured = AtomicInteger()
      val actualIme = AtomicInteger()
      val endpoints = java.util.concurrent.atomic.AtomicReference("")
      lateinit var host: ComponentActivity
      scenario.onActivity { a ->
        host = a
        a.setContent { BloomThemeProvider {
          val density = LocalDensity.current
          val ime = androidx.compose.foundation.layout.WindowInsets.ime
          val origin = androidx.compose.foundation.layout.WindowInsets.imeAnimationSource
          val dest = androidx.compose.foundation.layout.WindowInsets.imeAnimationTarget
          LaunchedEffect(Unit) {
            snapshotFlow { Triple(origin.getBottom(density), ime.getBottom(density), dest.getBottom(density)) }.collect {
              actualIme.set(it.second)
              endpoints.set(it.toString())
            }
          }
          Box(Modifier.width(310.dp).onSizeChanged { measured.set(it.height) }) {
            PortableComposer(draft = Binding({ draft.value }, { draft.value = it }),
              layout = "pill", autoGrow = true, expandOnFocus = true,
              maxLines = 3L, placeholder = "Message", sendLabel = "Send", stopLabel = "Stop",
              busy = false, disabled = false, onSubmit = {}, onStop = null, accessoryLabel = "Tools", onAccessory = {})
          }
        } }
      }
      fun imeHeight(): Int {
        var height = 0
        scenario.onActivity { height = it.window.decorView.rootWindowInsets.getInsets(WindowInsets.Type.ime()).bottom }
        return height
      }
      compose.waitForIdle()
      val compact = measured.get()
      val input = compose.onNode(hasSetTextAction())
      input.performClick()
      compose.waitUntil(5000) { imeHeight() > 0 }
      compose.waitForIdle()
      input.performTextInputSelection(TextRange(1, 5))
      SystemClock.sleep(450)
      val expanded = measured.get()
      val shown = imeHeight()
      assertTrue(expanded > compact)
      // Drive a real IME WindowInsetsAnimationController to a known midpoint. Some
      // stock IMEs only publish the hide animation after committing a physical edge drag.
      val controller = java.util.concurrent.atomic.AtomicReference<WindowInsetsAnimationController>()
      scenario.onActivity { a ->
        a.window.insetsController!!.controlWindowInsetsAnimation(WindowInsets.Type.ime(), -1L, null, null,
          object : WindowInsetsAnimationControlListener {
            override fun onReady(c: WindowInsetsAnimationController, types: Int) { controller.set(c) }
            override fun onFinished(c: WindowInsetsAnimationController) = Unit
            override fun onCancelled(c: WindowInsetsAnimationController?) = Unit
          })
      }
      compose.waitUntil(3500) { controller.get() != null }
      val halfway = shown / 2
      scenario.onActivity { controller.get().setInsetsAndAlpha(Insets.of(0, 0, 0, halfway), 1f, .5f) }
      compose.waitUntil(3500) { kotlin.math.abs(actualIme.get() - halfway) <= 1 }
      val expected = compact + (expanded - compact) * halfway.toFloat() / shown
      compose.waitUntil(2500) { kotlin.math.abs(measured.get() - expected) <= 2f }
      android.util.Log.i("ComposerImeBack", "controlled IME $halfway/$shown composer ${measured.get()}/$expanded compact=$compact")
      scenario.onActivity { controller.get().finish(true) }
      compose.waitUntil(3500) { actualIme.get() == shown && measured.get() == expanded }
      val display = host.resources.displayMetrics
      val y = display.heightPixels * .32f
      fun drag(cancel: Boolean) {
        val start = SystemClock.uptimeMillis()
        fun touch(action: Int, x: Float) {
          val event = MotionEvent.obtain(start, SystemClock.uptimeMillis(), action, x, y, 0)
          event.source = InputDevice.SOURCE_TOUCHSCREEN
          try { assertTrue(instrument.uiAutomation.injectInputEvent(event, true)) } finally { event.recycle() }
        }
        touch(MotionEvent.ACTION_DOWN, 1f)
        for (step in 1..12) {
          SystemClock.sleep(12)
          touch(MotionEvent.ACTION_MOVE, 1f + display.widthPixels * .035f * step)
        }
        SystemClock.sleep(100)
        val partialIme = actualIme.get()
        val partialHeight = measured.get()
        android.util.Log.i("ComposerImeBack", "shown=$shown ime=$partialIme compact=$compact partial=$partialHeight expanded=$expanded insets=${endpoints.get()} cancel=$cancel")
        touch(if (cancel) MotionEvent.ACTION_CANCEL else MotionEvent.ACTION_UP, display.widthPixels * .42f)
        val expectedHeight = compact + (expanded - compact) * partialIme.toFloat() / shown
        assertTrue("The actual IME stayed at $partialIme of $shown", partialIme in 1 until shown)
        assertEquals("IME ${endpoints.get()} composer at $partialHeight", expectedHeight, partialHeight.toFloat(), 3f)
      }
      drag(true)
      compose.waitUntil(3500) { imeHeight() == shown && measured.get() == expanded }
      input.assertIsFocused()
      assertEquals(TextRange(1, 5), input.fetchSemanticsNode().config[SemanticsProperties.TextSelectionRange])
      drag(false)
      compose.waitUntil(3500) { imeHeight() == 0 && measured.get() == compact }
      compose.waitUntil(3500) { !input.fetchSemanticsNode().config[SemanticsProperties.Focused] }
      input.assertTextContains("select me")
      assertFalse(host.isFinishing)
    }
  }

  @Test fun thinkingWindowHandlesBackBeforeTheFocusedComposer() {
    val instrument = InstrumentationRegistry.getInstrumentation()
    val context = instrument.targetContext
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName)!!
    ActivityScenario.launch<ComponentActivity>(intent).use { scenario ->
      val draft = mutableStateOf("keep my draft")
      val presented = mutableStateOf(false)
      lateinit var host: ComponentActivity
      scenario.onActivity { a ->
        host = a
        a.setContent { BloomThemeProvider {
          Column(Modifier.width(310.dp)) {
            PortableComposer(draft = Binding({ draft.value }, { draft.value = it }),
              layout = "pill", autoGrow = true, expandOnFocus = true,
              maxLines = 3L, placeholder = "Message", sendLabel = "Send", stopLabel = "Stop",
              busy = false, disabled = false, onSubmit = {}, onStop = null,
              accessoryLabel = "Thinking", onAccessory = { presented.value = true })
            KeyboardOverlay(Binding({ presented.value }, { presented.value = it })) {
              Button("Level", onPress = {})
            }
          }
        } }
      }
      val input = compose.onNode(hasSetTextAction())
      input.performClick()
      fun keyboardVisible(): Boolean {
        var value = false
        scenario.onActivity { value = it.window.decorView.rootWindowInsets.isVisible(WindowInsets.Type.ime()) }
        return value
      }
      compose.waitUntil(3500) { keyboardVisible() }
      input.performTextInputSelection(TextRange(1, 4))
      compose.onNodeWithText("Thinking").performClick()
      compose.waitUntil(3500) { !host.hasWindowFocus() }
      instrument.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
      compose.waitUntil(3500) { !presented.value && host.hasWindowFocus() }
      assertTrue(keyboardVisible())
      input.assertIsFocused()
      input.assertTextContains("keep my draft")
      assertEquals(TextRange(1, 4), input.fetchSemanticsNode().config[SemanticsProperties.TextSelectionRange])
    }
  }
}
