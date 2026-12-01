// Bloom's tag input on the Kotlin runtime: `TagField` (src/tag-field/TagField.tsx), drawn as React
// Native draws it on Android, its decisions (what a typed string becomes, whether it is added, what
// is offered) ported from src/tag-field/shared.ts and its geometry from src/tag-field/constants.ts.
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import so.oxy.bloom.std.Binding

/** One offer in a tag field's list (`TagSuggestion`): the value it commits, what it reads, a quiet hint. */
data class TagSuggestion(val value: String, val label: String? = null, val meta: String? = null)

// ---- the decisions (src/tag-field/shared.ts) --------------------------------------------------------

/** `toSuggestion`: a bare string is shorthand for `{ value }`. */
private fun toSuggestion(entry: Any?): TagSuggestion? = when (entry) {
  is TagSuggestion -> entry
  is String -> TagSuggestion(entry)
  else -> null
}

/** `isDuplicate`: whether `candidate` is already a tag, case-insensitively. */
private fun isDuplicate(value: List<String>, candidate: String): Boolean {
  val k = candidate.lowercase()
  return value.any { it.lowercase() == k }
}

/** Why a commit changed nothing; `full` is the one a caller is told of. */
private enum class TagRejection { empty, duplicate, full, unknown }

/** `commitTag`: the next list, or why there is none (a duplicate is refused in silence). */
private fun commitTag(
  value: List<String>,
  raw: String,
  normalize: (String) -> String,
  max: Long?,
  allowCreate: Boolean,
  known: List<String>,
): Pair<List<String>?, TagRejection?> {
  val tag = normalize(raw)
  if (tag.isEmpty()) return null to TagRejection.empty
  if (isDuplicate(value, tag)) return null to TagRejection.duplicate
  if (!allowCreate && known.none { it.lowercase() == tag.lowercase() }) return null to TagRejection.unknown
  if (max != null && value.size >= max) return null to TagRejection.full
  return (value + tag) to null
}

/** `filterSuggestions`: the uncommitted offers whose value or label holds the typed text, `limit` of them. */
private fun filterSuggestions(
  suggestions: List<TagSuggestion>,
  query: String,
  committed: List<String>,
  limit: Long,
): List<TagSuggestion> {
  val q = query.trim().lowercase()
  val out = ArrayList<TagSuggestion>()
  for (s in suggestions) {
    if (isDuplicate(committed, s.value)) continue
    if (q.isNotEmpty() && !"${s.value} ${s.label ?: ""}".lowercase().contains(q)) continue
    out.add(s)
    if (out.size >= limit) break
  }
  return out
}

// ---- the geometry (src/tag-field/constants.ts) ------------------------------------------------------

/** `TAG_FIELD_SHELL_INSET`: above and below a line of chips; an empty field is the text field's rung. */
private val SHELL_INSET = 4.dp

/** `TAG_FIELD_GAP`: between two chips, and between the last chip and the caret (and between lines). */
private val TAG_GAP = 6.dp

/** `TAG_FIELD_INPUT_MIN_WIDTH`: below it the caret wraps to a line of its own. */
private val INPUT_MIN_WIDTH = 120.dp

/** `TEXT_FIELD_INPUT_INSET` (`pl-1`): the caret starts where a text field's does. */
private val INPUT_INSET = 4.dp

/** `TAG_CHIP_RUNG`: the chip that fills the shell's inner height. */
private fun chipRung(size: ControlSize): ChipSize = when (size) {
  ControlSize.xs -> ChipSize.sm
  ControlSize.sm -> ChipSize.md
  ControlSize.md -> ChipSize.lg
  ControlSize.lg -> ChipSize.xl
}

/** `DEFAULT_SIDE_OFFSET`: the list's distance from the field. */
private val LIST_OFFSET = 4.dp
private val LIST_RADIUS = 16.dp
private val LIST_PADDING = 8.dp
private val LIST_GAP = 4.dp
private val OPTION_RADIUS = 10.dp
private val OPTION_PADDING = 8.dp
private val OPTION_GAP = 8.dp
private val OPTION_MIN_HEIGHT = 36.dp

/** `resolveMenuPalette`'s panel (not on a desktop platform): surface level 1, its hairline and text. */
private class TagMenuPalette(val surface: Color, val border: Color, val text: Color, val textSecondary: Color)

@Composable
@ReadOnlyComposable
private fun tagMenuPalette(): TagMenuPalette {
  val dark = LocalDark.current
  val p = BloomTheme.palette
  // Level 1: `card` in light, a step off the page in dark.
  val surface = if (dark) surfaceFillOn(p.background) else p.card
  return TagMenuPalette(
    surface = surface,
    border = hairlineOn(surface, p.foreground, dark),
    text = p.foreground,
    textSecondary = quietText(surface, p.foreground, 7.0),
  )
}

/**
 * `TagField($tags, title)`: Bloom's tag input (src/tag-field). The committed tags are removable
 * chips (`subtle`, in `.tint()`, at the rung that fills the shell: `lg` at `md`), the caret follows
 * them on the last line (120 at least, else it wraps) and keeps its placeholder whenever it is
 * empty; the shell is the text field's (its height when empty, 12 round, the field's fill on the
 * surface in scope, the 2 px primary ring while focused, the error tint when invalid) and grows as
 * the chips wrap, 6 apart.
 *
 * A comma commits, wherever it comes from (a pasted "a, b, c" is three tags), and so does the
 * keyboard's return, which keeps the keyboard up; a backspace on an empty caret removes the last
 * tag (a hardware key, or a keyboard that sends one when there is nothing to delete). A duplicate
 * (case aside) is refused in silence; at `.max()` the caret takes no more text, `.onMaxReached`
 * runs on a refused commit and the field says "N maximum" under itself, once. With
 * `.tagSuggestions()`, while it has focus, the uncommitted offers that hold the typed text are
 * listed under it in the menu's panel (36-tall rows); a press commits one. `.allowsCreate(false)`
 * takes only offers. Inside a `Field` the field's label names it and its disabled and invalid
 * states join the node's own.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TagField(
  tags: Binding<List<String>>,
  title: String? = null,
  placeholder: String? = null,
  tagSuggestions: List<Any?>? = null,
  maxSuggestions: Long = 6,
  allowsCreate: Boolean = true,
  max: Long? = null,
  onMaxReached: (() -> Unit)? = null,
  normalize: (String) -> String = { it.trim() },
  query: Binding<String>? = null,
  tint: Tone = Tone.neutral,
  size: ControlSize = ControlSize.md,
  disabled: Boolean = false,
  invalid: Boolean = false,
  removeLabel: ((String) -> String)? = null,
  fullLabel: ((Long) -> String)? = null,
  suggestionsLabel: String? = null,
  modifier: Modifier = Modifier,
) {
  val field = LocalFieldControl.current
  val isInvalid = invalid || field?.invalid == true
  val isDisabled = disabled || field?.disabled == true
  val name = field?.label ?: title
  val palette = fieldPalette()
  val menu = tagMenuPalette()
  val requester = remember { FocusRequester() }
  var focused by remember { mutableStateOf(false) }
  var ownText by remember { mutableStateOf("") }
  val text = query?.get() ?: ownText
  val setText: (String) -> Unit = { next ->
    if (query == null) ownText = next
    query?.set(next)
  }

  val value = tags.get()
  val full = max != null && value.size >= max
  val vocabulary = remember(tagSuggestions) { tagSuggestions.orEmpty().mapNotNull(::toSuggestion) }
  val known = remember(vocabulary) { vocabulary.map { it.value } }
  val offered = if (tagSuggestions == null || full || isDisabled) {
    emptyList()
  } else {
    filterSuggestions(vocabulary, text, value, maxSuggestions)
  }
  val listOpen = focused && offered.isNotEmpty()

  fun add(raw: String): Boolean {
    val (next, rejected) = commitTag(tags.get(), raw, normalize, max, allowsCreate, known)
    if (rejected == TagRejection.full) onMaxReached?.invoke()
    if (next != null) tags.set(next)
    return next != null
  }
  fun remove(tag: String) = tags.set(tags.get().filter { it != tag })
  // A comma commits, in the change rather than a key event: a pasted "a, b, c" is three tags.
  fun change(next: String) {
    if (!next.contains(',')) {
      setText(next)
      return
    }
    val parts = next.split(',')
    var list = tags.get()
    for (part in parts.dropLast(1)) {
      val (committed, rejected) = commitTag(list, part, normalize, max, allowsCreate, known)
      if (rejected == TagRejection.full) onMaxReached?.invoke()
      if (committed != null) list = committed
    }
    if (list !== tags.get()) tags.set(list)
    setText(parts.last())
  }
  fun submit() {
    if (add(text)) setText("")
  }

  val shape = RoundedCornerShape(FIELD_RADIUS)
  val fill = if (isInvalid) palette.backgroundInvalid else palette.background
  val ring = if (!isInvalid && !isDisabled && focused) palette.ringFocus else Colors.transparent
  val placeholderColor = when {
    isInvalid -> palette.placeholderInvalid
    isDisabled -> palette.textDisabled
    focused -> palette.text
    else -> palette.placeholder
  }
  val textStyle = inputStyle(Font.bodyRegular, if (isDisabled) palette.textDisabled else palette.text)
  val h = fieldHeight(size)
  val hint = if (full && max != null) (fullLabel ?: { n -> "$n maximum" })(max) else null

  Column(modifier) {
    // The shell: the fill under the content, the ring over it (no room taken), the chips and the
    // caret on wrapping lines.
    FlowRow(
      Modifier
        .fillMaxWidth()
        .heightIn(min = h)
        .bloomMaterial(shape, fill)
        .border(2.dp, ring, shape)
        .padding(horizontal = fieldPadding(size), vertical = SHELL_INSET),
      horizontalArrangement = Arrangement.spacedBy(TAG_GAP),
      verticalArrangement = Arrangement.spacedBy(TAG_GAP),
      itemVerticalAlignment = Alignment.CenterVertically,
    ) {
      for (tag in value) {
        key(tag) {
          Chip(
            text = tag,
            style = ChipStyle.subtle,
            tint = tint,
            size = chipRung(size),
            disabled = isDisabled,
            closeLabel = (removeLabel ?: { t -> "Remove $t" })(tag),
            onClose = if (isDisabled) null else ({ remove(tag) }),
          )
        }
      }
      Box(
        Modifier.weight(1f).widthIn(min = INPUT_MIN_WIDTH).height(h - SHELL_INSET * 2).padding(start = INPUT_INSET),
        contentAlignment = Alignment.CenterStart,
      ) {
        if (text.isEmpty() && placeholder != null) {
          BasicText(placeholder, style = textStyle.copy(color = placeholderColor), maxLines = 1)
        }
        BasicTextField(
          value = text,
          onValueChange = ::change,
          enabled = !isDisabled,
          readOnly = full,
          singleLine = true,
          textStyle = textStyle,
          cursorBrush = SolidColor(palette.ringFocus),
          keyboardOptions = KeyboardOptions(
            capitalization = KeyboardCapitalization.Sentences,
            autoCorrectEnabled = false,
            imeAction = ImeAction.Done,
          ),
          // The return commits and keeps the keyboard (React Native's `blurOnSubmit={false}`).
          keyboardActions = KeyboardActions(onDone = { submit() }),
          modifier = Modifier
            .fillMaxWidth()
            .focusRequester(requester)
            .onFocusChanged { focused = it.isFocused }
            .onPreviewKeyEvent {
              if (it.type == KeyEventType.KeyDown && it.key == Key.Backspace && text.isEmpty()) {
                tags.get().lastOrNull()?.let(::remove)
                true
              } else {
                false
              }
            }
            .semantics {
              if (!name.isNullOrEmpty()) contentDescription = name
              if (isInvalid) error(name ?: "")
            },
        )
      }
    }

    // Being full is news, not an error: said once as it fills.
    if (hint != null) {
      BasicText(
        hint,
        Modifier.padding(top = 4.dp + 1.dp).semantics { liveRegion = LiveRegionMode.Polite },
        style = rampStyle(Font.caption1Medium, palette.hint),
      )
    }

    if (listOpen) {
      val panel = RoundedCornerShape(LIST_RADIUS)
      val shadow = if (LocalDark.current) 0.14f to 0.1f else 0.04f to 0.02f
      Column(
        Modifier
          .padding(top = LIST_OFFSET)
          .fillMaxWidth()
          // `MENU_SHADOW`: `0 1px 1px`, then `0 4px 4px`.
          .bloomDropShadow(
            panel,
            Shadow(radius = 1.dp, color = Color.Black.copy(alpha = shadow.first), offset = DpOffset(0.dp, 1.dp)),
            Shadow(radius = 4.dp, color = Color.Black.copy(alpha = shadow.second), offset = DpOffset(0.dp, 4.dp)),
          )
          .background(menu.surface, panel)
          // The 1 px border is inside the box, as React Native's: the inset starts after it.
          .border(1.dp, menu.border, panel)
          .padding(LIST_PADDING + 1.dp)
          .semantics { contentDescription = suggestionsLabel ?: "Suggestions" },
        verticalArrangement = Arrangement.spacedBy(LIST_GAP),
      ) {
        for (suggestion in offered) {
          key(suggestion.value) {
            Row(
              Modifier
                .fillMaxWidth()
                .heightIn(min = OPTION_MIN_HEIGHT)
                .clip(RoundedCornerShape(OPTION_RADIUS))
                .clickable(interactionSource = null, indication = null) {
                  if (add(suggestion.value)) setText("")
                  runCatching { requester.requestFocus() }
                }
                .padding(OPTION_PADDING),
              horizontalArrangement = Arrangement.spacedBy(OPTION_GAP),
              verticalAlignment = Alignment.CenterVertically,
            ) {
              // `space-between`: the label shrinks (one line, ellipsised), the meta keeps the end.
              BasicText(
                suggestion.label ?: suggestion.value,
                Modifier.weight(1f),
                style = rampStyle(Font.bodyMedium, menu.text),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
              )
              if (suggestion.meta != null) {
                BasicText(suggestion.meta, style = rampStyle(Font.caption1Medium, menu.textSecondary))
              }
            }
          }
        }
      }
    }
  }
}
