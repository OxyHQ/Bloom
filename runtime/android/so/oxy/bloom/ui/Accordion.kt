// `Accordion($open) { AccordionItem("a") { AccordionTrigger("Shipping"); AccordionContent { … } } }` on Android, as the DOM's
// `accordion.ts` draws it: sections that open and close under their headings, a hairline under each. The binding says which are open:
// a `String` is the one open item's id (opening another closes it, pressing the open one closes it, "" is none); a `List<String>` holds
// every open item's id, each toggling on its own. The trigger is a button TalkBack reads as expanded or collapsed; the content grows
// and shrinks its height from what it holds (200 ms), and the chevron turns with it.
package so.oxy.bloom.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import so.oxy.bloom.std.Binding

/** What an accordion tells its items: whether an id is open, and the press that toggles it. */
private class AccordionScope(val isOpen: (String) -> Boolean, val toggle: (String) -> Unit)

/** What an item tells its trigger and content: whether it is open, and its press. */
private class AccordionItemScope(val open: Boolean, val toggle: () -> Unit)

private val LocalAccordion = staticCompositionLocalOf<AccordionScope?> { null }
private val LocalAccordionItem = staticCompositionLocalOf<AccordionItemScope?> { null }

/** `Accordion($open) { … }`: the items in a column, open as [selection] says (a `String` or a `List<String>` of ids). */
@Suppress("UNCHECKED_CAST")
@Composable @androidx.compose.ui.UiComposable
fun Accordion(selection: Binding<*>, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val binding = selection as Binding<Any?>
  val scope = AccordionScope(
    isOpen = { id ->
      when (val value = binding.value) {
        is List<*> -> value.contains(id)
        else -> value == id
      }
    },
    toggle = { id ->
      when (val value = binding.value) {
        is List<*> -> binding.set(if (value.contains(id)) value.filter { it != id } else value + id)
        else -> binding.set(if (value == id) "" else id)
      }
    },
  )
  CompositionLocalProvider(LocalAccordion provides scope) {
    Column(modifier.fillMaxWidth()) { content() }
  }
}

/** `AccordionItem(id) { … }`: one section, a hairline under it, open while the accordion's binding holds [id]. */
@Composable @androidx.compose.ui.UiComposable
fun AccordionItem(id: String, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val accordion = LocalAccordion.current
  val open = accordion?.isOpen?.invoke(id) ?: false
  val hairline = Colors.border
  CompositionLocalProvider(LocalAccordionItem provides AccordionItemScope(open) { accordion?.toggle?.invoke(id) }) {
    Column(
      modifier.fillMaxWidth().drawBehind {
        drawLine(hairline, Offset(0f, size.height - 0.5f), Offset(size.width, size.height - 0.5f), strokeWidth = 1.dp.toPx())
      },
    ) { content() }
  }
}

/** `AccordionTrigger("Shipping")`: the section's heading, a button that opens and closes it, its chevron turning as it does. */
@Composable @androidx.compose.ui.UiComposable
fun AccordionTrigger(label: String, modifier: Modifier = Modifier) {
  AccordionTrigger(
    {
      BasicText(
        label,
        style = TextStyle(color = Colors.foreground, fontSize = 15.sp, fontWeight = FontWeight.Medium, fontFamily = BloomFonts.sans()),
      )
    },
    modifier,
  )
}

/**
 * `AccordionTrigger(HStack { Icon(.sparkling); Text("Summary") })`: a heading titled by a view, drawn as it is in the title's place,
 * in the heading's ink.
 */
@Composable @androidx.compose.ui.UiComposable
fun AccordionTrigger(label: @Composable () -> Unit, modifier: Modifier = Modifier) {
  val item = LocalAccordionItem.current
  val open = item?.open ?: false
  val turn by animateFloatAsState(if (open) 225f else 45f, tween(200), label = "accordionChevron")
  val ink = Colors.muted
  Row(
    modifier
      .fillMaxWidth()
      .semantics {
        heading()
        stateDescription = if (open) "expanded" else "collapsed"
      }
      .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, role = Role.Button) { item?.toggle?.invoke() }
      .padding(vertical = 14.dp),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Box(Modifier.weight(1f)) { CompositionLocalProvider(LocalForeground provides Colors.foreground) { label() } }
    Box(
      Modifier.size(7.dp).rotate(turn).drawBehind {
        val w = 1.5.dp.toPx()
        drawLine(ink, Offset(size.width, 0f), Offset(size.width, size.height), strokeWidth = w, cap = StrokeCap.Square)
        drawLine(ink, Offset(0f, size.height), Offset(size.width, size.height), strokeWidth = w, cap = StrokeCap.Square)
      },
    )
  }
}

/** `AccordionContent { … }`: what the section holds, its height growing from nothing as it opens. */
@Composable @androidx.compose.ui.UiComposable
fun AccordionContent(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val open = LocalAccordionItem.current?.open ?: false
  AnimatedVisibility(
    visible = open,
    enter = expandVertically(tween(200)) + fadeIn(tween(200)),
    exit = shrinkVertically(tween(200)) + fadeOut(tween(150)),
  ) {
    CompositionLocalProvider(LocalForeground provides Colors.muted) {
      Column(modifier.fillMaxWidth().padding(bottom = 14.dp)) { content() }
    }
  }
}
