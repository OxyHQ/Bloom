// `Command(CommandGroup("Go to") { CommandItem(…) … }, …).presented($open)` on Android, as the DOM's `command.ts` draws it (ADR 0004):
// the command palette, a search field over the commands it filters, presented as Bloom's dialog (a phone's sheet, [BloomSheet]) with no
// padding of its own, 560 wide at most:
//
//   search row      52 tall, the 20 search glyph and the field (16/24) in a row, 16 beside, a hairline under it
//   list            8 around, 360 tall at most, scrolling
//   group title     12/16 semibold in the muted ink, 8 above, 12 beside, 4 below; drawn only while a command of it is shown
//   command         44 tall at least, 8 / 12 inset, 12 between its glyph (muted), its label (14/20 medium) over its subtitle (13/18
//                   muted) and its shortcut's hint (12/16 muted, 2 / 6 inset, a 6 corner, a hairline); a 10 corner, the muted fill
//                   while pressed; a disabled one at half its ink, shown and skipped
//   empty           24 / 16 inset, 14/20 muted, centred: while no command is shown
//
// What is the palette's: typing hides the commands that do not match and the groups left empty (a case-insensitive substring of the
// label, the subtitle and the keywords; `.filter { item, query in … }` replaces it, `.query($q)` hands the text to the app), and both
// start over each time it opens. A press runs its command: the palette closes first and the action runs once it has, so the action finds
// the screen live. The keyboard's search key runs the first command shown that can run (the DOM's Enter on its active row). Everything is
// decided in the first frame: each command writes what it is as it composes, and the group titles and the empty line read that as they
// are measured, so nothing appears a frame late.
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import so.oxy.bloom.std.Binding

/** A command as `.filter` reads it (the DOM's `CommandRecord`; the kit's `description` is the subtitle, `group` the title it is under). */
data class CommandRecord(
  val id: String,
  val label: String,
  val description: String,
  val keywords: List<String>,
  val shortcut: String,
  val group: String?,
)

/** The palette's words when the app gives none (`COMMAND_MESSAGES`, English until a catalog by language replaces them). */
private object CommandWords {
  const val placeholder = "Type a command or search…"
  const val empty = "No results found."
  const val palette = "Command palette"
}

/** One command as it composed: what the filter reads, whether it can run, and what it runs. Written as it composes, not observed. */
private class CommandEntry(var record: CommandRecord, var disabled: Boolean, var action: (() -> Unit)?, val order: Int)

/** What a palette hands its commands: its query, its filter, the commands as they composed, and how a command is run. */
private class CommandPaletteState {
  var query by mutableStateOf("")
  var filter: ((CommandRecord, String) -> Boolean)? = null
  val entries = LinkedHashMap<Any, CommandEntry>()
  var next = 0
  var run: (CommandEntry) -> Unit = {}

  fun matches(record: CommandRecord, text: String = query): Boolean {
    filter?.let { return it(record, text) }
    val needle = text.trim().lowercase()
    if (needle.isEmpty()) return true
    return (listOf(record.label, record.description) + record.keywords).any { it.lowercase().contains(needle) }
  }

  /** The first command shown that can run, in the order the commands were given. */
  fun firstReachable(): CommandEntry? =
    entries.values.sortedBy { it.order }.firstOrNull { !it.disabled && matches(it.record) }
}

/** A group's commands, as they composed (its title is drawn while one of them is shown). */
private class CommandGroupState(val title: String) {
  val records = LinkedHashMap<Any, CommandRecord>()
}

private val LocalCommandPalette = staticCompositionLocalOf<CommandPaletteState?> { null }
private val LocalCommandGroup = staticCompositionLocalOf<CommandGroupState?> { null }

/**
 * A view drawn only while [shown] says so, decided when it is measured: [shown] reads what composed before it in the same frame (the
 * commands' records), and a change of what it reads measures it again.
 */
@Composable @androidx.compose.ui.UiComposable
private fun ShownWhile(shown: () -> Boolean, content: @Composable () -> Unit) {
  Layout(content) { measurables, constraints ->
    if (!shown()) return@Layout layout(0, 0) {}
    val placeables = measurables.map { it.measure(constraints) }
    val width = placeables.maxOfOrNull { it.width } ?: 0
    val height = placeables.maxOfOrNull { it.height } ?: 0
    layout(width, height) { placeables.forEach { it.place(0, 0) } }
  }
}

/** `Command(rows…)`: the palette, drawn while [presented] holds. */
@Composable @androidx.compose.ui.UiComposable
fun Command(
  vararg rows: @Composable () -> Unit,
  presented: Binding<Boolean>? = null,
  placeholder: String? = null,
  emptyLabel: String? = null,
  query: Binding<String>? = null,
  filter: ((CommandRecord, String) -> Boolean)? = null,
  modifier: Modifier = Modifier,
) {
  val open = presented?.value ?: false
  val palette = remember { CommandPaletteState() }
  palette.filter = filter
  val scope = rememberCoroutineScope()
  palette.run = { entry ->
    val action = entry.action
    presented?.set(false)
    // The action runs once the palette has closed, on the next frame, so it finds the screen live.
    if (action != null) scope.launch { withFrameNanos { }; action() }
  }
  // Each time it opens it starts over: nothing typed.
  var was by remember { mutableStateOf(false) }
  if (open && !was) {
    palette.query = ""
    query?.set("")
  }
  was = open
  // The app's text (`.query($q)`) is the field's.
  query?.value?.let { if (it != palette.query) palette.query = it }
  BloomSheet(
    open = open,
    onOpenChange = { presented?.set(it) },
    label = CommandWords.palette,
    bodyPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
    maxWidth = 560.dp,
  ) {
    CompositionLocalProvider(LocalCommandPalette provides palette) {
      Column(modifier.fillMaxWidth()) {
        CommandSearch(
          palette = palette,
          placeholder = placeholder ?: CommandWords.placeholder,
          open = open,
          onChange = { text ->
            palette.query = text
            query?.set(text)
          },
        )
        Column(
          Modifier
            .fillMaxWidth()
            .heightIn(max = 360.dp + 16.dp)
            .verticalScroll(rememberScrollState())
            .padding(8.dp),
        ) {
          rows.forEach { it() }
        }
        ShownWhile({ palette.entries.values.none { palette.matches(it.record) } }) {
          Text(
            emptyLabel ?: CommandWords.empty,
            font = fontOfSize(14.0),
            leading = leadingOf(20.0),
            foreground = Colors.muted,
            textAlign = TextAlignment.center,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 24.dp),
          )
        }
      }
    }
  }
}

/** The search row: the glyph and the field, a hairline under them; focused when the palette opens. */
@Composable @androidx.compose.ui.UiComposable
private fun CommandSearch(palette: CommandPaletteState, placeholder: String, open: Boolean, onChange: (String) -> Unit) {
  val focus = remember { FocusRequester() }
  LaunchedEffect(open) { if (open) runCatching { focus.requestFocus() } }
  val ink = Colors.foreground
  val quiet = Colors.muted
  val style = rampStyle(fontOfSize(16.0), ink).copy(lineHeight = leadingOf(24.0))
  Column(Modifier.fillMaxWidth()) {
    Row(
      Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(horizontal = 16.dp),
      horizontalArrangement = Arrangement.spacedBy(8.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Icon(Icons.search, size = IconSize.md, foreground = quiet)
      Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
        if (palette.query.isEmpty()) {
          Text(placeholder, font = fontOfSize(16.0), leading = leadingOf(24.0), foreground = quiet, lines = 1)
        }
        BasicTextField(
          value = palette.query,
          onValueChange = onChange,
          singleLine = true,
          textStyle = style,
          cursorBrush = SolidColor(ink),
          keyboardOptions = KeyboardOptions(
            capitalization = KeyboardCapitalization.None,
            autoCorrectEnabled = false,
            imeAction = ImeAction.Search,
          ),
          keyboardActions = KeyboardActions(onSearch = { palette.firstReachable()?.let(palette.run) }),
          modifier = Modifier
            .fillMaxWidth()
            .focusRequester(focus)
            .semantics { contentDescription = placeholder },
        )
      }
    }
    Box(Modifier.fillMaxWidth().heightIn(min = 1.dp, max = 1.dp).background(Colors.border))
  }
}

/** `CommandGroup("Go to") { … }`: commands under a title, the title drawn while one of them is shown. */
@Composable @androidx.compose.ui.UiComposable
fun CommandGroup(title: String, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val palette = LocalCommandPalette.current
  val group = remember(title) { CommandGroupState(title) }
  Column(modifier.fillMaxWidth()) {
    ShownWhile({ palette == null || group.records.values.any { palette.matches(it) } }) {
      Text(
        title,
        font = fontOfSize(12.0),
        leading = leadingOf(16.0),
        weight = FontWeight.SemiBold,
        foreground = Colors.muted,
        modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 4.dp),
      )
    }
    CompositionLocalProvider(LocalCommandGroup provides group) { content() }
  }
}

/** `CommandItem("Settings")`: a command; it is drawn while the palette's query matches it. */
@Composable @androidx.compose.ui.UiComposable
fun CommandItem(
  label: String,
  icon: IconData? = null,
  subtitle: String? = null,
  keywords: List<String> = emptyList(),
  shortcut: String? = null,
  disabled: Boolean = false,
  onPress: (() -> Unit)? = null,
  id: String? = null,
  modifier: Modifier = Modifier,
) {
  val palette = LocalCommandPalette.current
  val group = LocalCommandGroup.current
  val token = remember { Any() }
  val record = CommandRecord(id ?: label, label, subtitle ?: "", keywords, shortcut ?: "", group?.title)
  // What this command is, written as it composes so the group's title and the empty line read it in this frame's measure.
  if (palette != null) {
    val entry = palette.entries[token]
    if (entry == null) palette.entries[token] = CommandEntry(record, disabled, onPress, palette.next++)
    else {
      entry.record = record
      entry.disabled = disabled
      entry.action = onPress
    }
  }
  group?.records?.set(token, record)
  DisposableEffect(token) {
    onDispose {
      palette?.entries?.remove(token)
      group?.records?.remove(token)
    }
  }
  if (palette != null && !palette.matches(record)) return
  val source = remember { MutableInteractionSource() }
  val pressed by source.collectIsPressedAsState()
  Row(
    modifier
      .fillMaxWidth()
      .heightIn(min = 44.dp)
      .background(if (pressed && !disabled) Colors.mutedFill else Colors.transparent, RoundedCornerShape(10.dp))
      .clickable(interactionSource = source, indication = null, enabled = !disabled, role = Role.Button) {
        val entry = palette?.entries?.get(token)
        if (palette != null && entry != null) palette.run(entry) else onPress?.invoke()
      }
      .semantics { if (disabled) disabled() }
      .alpha(if (disabled) 0.5f else 1f)
      .padding(horizontal = 12.dp, vertical = 8.dp),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (icon != null) Icon(icon, size = IconSize.md, foreground = Colors.muted)
    Column(Modifier.weight(1f)) {
      Text(label, font = fontOfSize(14.0), leading = leadingOf(20.0), weight = FontWeight.Medium, foreground = Colors.foreground)
      if (!subtitle.isNullOrEmpty()) {
        Text(subtitle, font = fontOfSize(13.0), leading = leadingOf(18.0), foreground = Colors.muted)
      }
    }
    if (!shortcut.isNullOrEmpty()) {
      Box(
        Modifier
          .border(1.dp, Colors.border, RoundedCornerShape(6.dp))
          .background(Colors.surface, RoundedCornerShape(6.dp))
          .padding(horizontal = 6.dp, vertical = 2.dp),
      ) {
        Text(shortcut, font = fontOfSize(12.0), leading = leadingOf(16.0), foreground = Colors.muted, lines = 1)
      }
    }
  }
}
