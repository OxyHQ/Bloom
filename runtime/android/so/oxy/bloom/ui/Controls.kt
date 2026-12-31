// BloomUI's menus, the multi-line text field and the error boundary for the kotlin-compose backend
// (ADR 0003), drawn with Compose Foundation (no Material), under Bloom's names.
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.foundation.border
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.unit.sp
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.focusRequester
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.height
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import so.oxy.bloom.std.Binding

/**
 * A menu section's `.selection(Binding(get:, set:))`: the chosen value, `null` when no row is (as
 * SwiftUI's optional selection), and what choosing a row's tag does.
 */
class MenuSelection<T>(val get: () -> T?, val set: (T) -> Unit)

/**
 * `.menuStyle(…)`: `platform` (the default) is the platform's menu, `dropdown` Bloom's own. On
 * this runtime both are a glass panel anchored to the control ([AnchoredMenu]); `sheet` is the detached bottom sheet,
 * asked for by name (a long list, or an app that wants it).
 */
enum class MenuStyle { platform, dropdown, sheet, prominent }

private val LocalProminentMenu = staticCompositionLocalOf { false }

/** The selection of the section being drawn, which its items check themselves against. */
private val LocalMenuSelection = staticCompositionLocalOf<MenuSelection<Any?>?> { null }

/** Closes the menu a row is drawn in (a row closes it once chosen); `null` outside a menu. */
internal val LocalMenuDismiss = staticCompositionLocalOf<(() -> Unit)?> { null }

/** Whether a view is drawn among a menu's rows (a `Divider` is then the menu's separator). */
val LocalInMenu = staticCompositionLocalOf { false }

/**
 * What pressing a trigger opens (a `Menu`'s rows), for the control its label is. A `Button` there
 * presses as itself and then opens it, as React's `TriggerSlot` composes the child's `onPress` with
 * the trigger's: the button's own press would otherwise take the tap, and the menu never open.
 */
internal val LocalTriggerPress = staticCompositionLocalOf<(() -> Unit)?> { null }

/**
 * A menu's geometry on a phone (Bloom's `resolveMenuDensity` at `md`, touch): 44dp rows, 8dp in,
 * a 20dp glyph 8dp from the label, 2dp between rows, a 10dp corner; a check or a choice in a 36dp
 * gutter with its 16dp tick 8dp from the edge.
 */
internal object MenuGeometry {
  val rowHeight: androidx.compose.ui.unit.Dp
    @Composable get() = if (adaptiveTouch) ChromeMetrics.touchTarget else 44.dp
  val rowInset = 8.dp
  val rowBlock = 4.dp
  val rowGap = 2.dp
  val itemGap = 8.dp
  val leading = 20.dp
  val gutter = 36.dp
  val indicatorInset = 8.dp
  val tick = 16.dp
  val corner = 10.dp
  /** The separator reaches past the panel's 8dp padding, 2dp above and below. */
  val separatorReach = 8.dp
  val separatorMargin = 2.dp
}

/**
 * `Menu(trigger) { … }`: the trigger opens its rows; `.label(…)` names it (the trigger's
 * accessibility name). On a phone the rows are Bloom's menu sheet (React
 * Native's `DropdownMenu` through `SheetShell`): a detached sheet over the blurred app, which a row
 * closes once chosen. `presented` opens it from the app and hears it close, SwiftUI's
 * `isPresented`. A section is set apart from the rows beside it, as Bloom's menu sets it apart.
 * The trigger keeps to the start of its stack's cross axis (the top of a row, the leading side of a
 * column), whatever the stack's `.align`, as React Native's trigger does (`TriggerSlot`'s wrapper is
 * `alignSelf: 'flex-start'`); the menu's own `.alignSelf(…)` overrides it.
 */
@Composable @androidx.compose.ui.UiComposable
fun Menu(
  trigger: @Composable () -> Unit,
  menuStyle: MenuStyle = MenuStyle.platform,
  presented: Binding<Boolean>? = null,
  label: String? = null,
  // `.menuWidth(361)`: the glass panel's own width in dp, in place of its content's.
  menuWidth: Number? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  // The engine's glass menu where the device draws it (API 33, animators on): the panel grows out of the trigger. Else the
  // anchored panel below; `.menuStyle(.sheet)` is the sheet by name.
  // On a TV it is always the anchored panel, which the D-pad moves through (`docs/tv.mdx` §2).
  if (menuStyle != MenuStyle.sheet && supportsGlassMenu() && !LocalTv.current) {
    GlassMenu(
      trigger, presented, label, modifier,
      menuWidth = menuWidth?.toFloat(), prominent = menuStyle == MenuStyle.prominent, content = content,
    )
    return
  }
  var own by remember { mutableStateOf(false) }
  val open = presented?.get() ?: own
  val setOpen: (Boolean) -> Unit = { next -> if (presented != null) presented.set(next) else own = next }
  // Innermost, so a parent-data modifier the caller passes (`.alignSelf`) is applied after it and wins. On a TV the control is the
  // trigger's Button itself (it opens the menu, `LocalTriggerPress`): the one focus stop, wearing the Button's focus look, where a
  // pressable box around it would be a second, unmarked stop the D-pad lands on first.
  val anchor = modifier.menuTriggerAlignment()
  Box(
    (
      if (LocalTv.current) anchor else anchor.clickable(
        interactionSource = remember { MutableInteractionSource() },
        indication = null,
        role = Role.Button,
      ) { setOpen(true) }
    ).semantics { if (label != null) contentDescription = label },
  ) {
    CompositionLocalProvider(LocalTriggerPress provides { setOpen(true) }) { trigger() }
    // Anchored to the control: a glass panel grown out of it, as the web's menu is, closed by Back, a press outside
    // or a row. The popup is placed against this box, the control's.
    if (menuStyle != MenuStyle.sheet) AnchoredMenu(open, setOpen, label, prominent = menuStyle == MenuStyle.prominent) {
      CompositionLocalProvider(
        LocalMenuDismiss provides { setOpen(false) }, LocalInMenu provides true,
        LocalProminentMenu provides (menuStyle == MenuStyle.prominent),
      ) {
        MenuRows(content)
      }
    }
  }
  if (menuStyle == MenuStyle.sheet) {
    BloomSheet(maxWidth = SheetGeometry.pickerWidth, open = open, onOpenChange = setOpen, gap = MenuGeometry.rowGap) {
      CompositionLocalProvider(LocalMenuDismiss provides { setOpen(false) }, LocalInMenu provides true) {
        MenuRows(content)
      }
    }
  }
}

/**
 * `ContextMenu(view, Item(…), Item(…))`: a long press on `view` opens the rows (Bloom `ContextMenu`): the engine's glass menu
 * growing out of the press where the device draws it (API 33, animators on), else the anchored panel under the view. A press
 * that is not held is the view's own. The view keeps its place in its stack (the menu is its box, not a trigger at the start).
 */
@Composable @androidx.compose.ui.UiComposable
fun ContextMenu(
  trigger: @Composable () -> Unit,
  vararg rows: @Composable () -> Unit,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val grouped: @Composable () -> Unit = { for (row in rows) row(); content?.invoke() }
  if (supportsGlassMenu()) {
    GlassMenu(trigger, null, null, modifier, longPress = true, content = grouped)
    return
  }
  var open by remember { mutableStateOf(false) }
  Box(modifier.onHeld { open = true }) {
    trigger()
    AnchoredMenu(open, { open = it }, null) {
      CompositionLocalProvider(LocalMenuDismiss provides { open = false }, LocalInMenu provides true) {
        MenuRows(grouped)
      }
    }
  }
}

/** What a child of a menu's rows is, to Bloom's `setApart`: a section, a divider, or a row. */
internal enum class MenuChild { section, divider }

/**
 * The rows of a menu or a section, 2dp apart. A section is set apart from the rows beside it by a
 * separator (Bloom's `setApart`: not at either end, nor beside a `Divider`), drawn here as the
 * menu draws its separators ([MenuSeparator]).
 */
@Composable @androidx.compose.ui.UiComposable
private fun MenuRows(content: @Composable () -> Unit) {
  val border = Colors.border
  val marks = remember { ArrayList<Float>() }
  Layout(
    content = content,
    modifier = Modifier.drawBehind {
      val reach = MenuGeometry.separatorReach.toPx()
      for (y in marks) drawRect(border, topLeft = Offset(-reach, y), size = Size(size.width + reach * 2, 1f))
    },
  ) { measurables, constraints ->
    val gap = MenuGeometry.rowGap.roundToPx()
    val margin = MenuGeometry.separatorMargin.roundToPx()
    val loose = constraints.copy(minHeight = 0)
    val kinds = measurables.map { it.layoutId as? MenuChild }
    val placeables = measurables.map { it.measure(loose) }
    val ys = IntArray(placeables.size)
    marks.clear()
    var y = 0
    for (i in placeables.indices) {
      if (i > 0) {
        y += gap
        val apart = kinds[i] != MenuChild.divider && kinds[i - 1] != MenuChild.divider &&
          (kinds[i] == MenuChild.section || kinds[i - 1] == MenuChild.section)
        if (apart) {
          y += margin
          marks.add(y.toFloat())
          y += 1 + margin + gap
        }
      }
      ys[i] = y
      y += placeables[i].height
    }
    layout(constraints.fillWidth(placeables.maxOfOrNull { it.width } ?: 0), y) {
      for (i in placeables.indices) placeables[i].place(0, ys[i])
    }
  }
}

/** A menu's separator: one pixel of the border, reaching past the panel's 8dp padding, 2dp above and below. */
@Composable @androidx.compose.ui.UiComposable
fun MenuSeparator(modifier: Modifier = Modifier) {
  val collector = LocalMenuCollector.current
  if (collector != null) {
    LocalMenuPass.current
    collector.divider()
    return
  }
  val border = Colors.border
  Box(
    modifier
      .fillMaxWidth()
      .padding(vertical = MenuGeometry.separatorMargin)
      .height(with(LocalDensity.current) { 1f.toDp() })
      .drawBehind {
        val reach = MenuGeometry.separatorReach.toPx()
        drawRect(border, topLeft = Offset(-reach, 0f), size = Size(size.width + reach * 2, size.height))
      },
  )
}

/**
 * `Section { Item(…) … }.selection(…)`: a group of a menu's rows (choosing one of their tags), under
 * its title (Bloom's `DropdownMenuLabel`: a caption in the quiet ink), set apart from the rows
 * beside it.
 */
@Suppress("UNCHECKED_CAST")
@Composable @androidx.compose.ui.UiComposable
fun Section(selection: MenuSelection<*>? = null, title: String? = null, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val collector = LocalMenuCollector.current
  if (collector != null) {
    LocalMenuPass.current
    collector.beginSection(title)
    CompositionLocalProvider(LocalMenuSelection provides (selection as MenuSelection<Any?>?)) { content() }
    collector.endSection()
    return
  }
  Column(modifier.layoutId(MenuChild.section), verticalArrangement = Arrangement.spacedBy(MenuGeometry.rowGap)) {
    if (title != null) {
      Text(
        title,
        font = Font.caption1Medium,
        foreground = Colors.muted,
        modifier = Modifier.padding(horizontal = MenuGeometry.rowInset, vertical = MenuGeometry.rowBlock),
      )
    }
    CompositionLocalProvider(LocalMenuSelection provides (selection as MenuSelection<Any?>?)) { MenuRows(content) }
  }
}

/**
 * `Submenu("Share") { Item(…) … }`: a row that opens its own rows (the lens menu's submenu, in place of the menu on a phone, one
 * level deep). Where the menu is not the lens, its rows are the heading's section: a panel that is not the lens has no second level.
 */
@Composable @androidx.compose.ui.UiComposable
fun Submenu(
  title: String,
  icon: IconData? = null,
  iconSize: IconSize? = null,
  iconForeground: Color? = null,
  disabled: Boolean = false,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val collector = LocalMenuCollector.current
  if (collector != null) {
    LocalMenuPass.current
    val outer = collector.beginSubmenu()
    content()
    collector.endSubmenu(outer, title, icon, disabled)
    return
  }
  Section(title = title, modifier = modifier) { if (!disabled) content() }
}

/**
 * `Item("Anyone").tag("anyone")`: a menu's row: its glyph (`.icon`, 20dp in the menu's quiet ink,
 * or the negative one of a `.destructive()` row), or a person's or a workspace's picture in its place
 * (`.avatar(DestinationAvatar(…), .squircle)`: Bloom's [Avatar], 20dp, round unless a silhouette is
 * given; the skeleton disc while it loads), its title over its `.subtitle(…)` (the caption in the
 * quiet ink), and a tick when it is `.checked(…)` or its section's selection. Choosing it runs
 * `onPress` and closes the menu (not with `.keepOpen()`). The lens menu draws the same row from it.
 */
@Composable @androidx.compose.ui.UiComposable
fun Item(
  title: String,
  tag: Any? = null,
  icon: IconData? = null,
  iconSize: IconSize? = null,
  iconForeground: Color? = null,
  subtitle: String? = null,
  destructive: Boolean = false,
  disabled: Boolean = false,
  checked: Boolean? = null,
  keepOpen: Boolean = false,
  onPress: (() -> Unit)? = null,
  avatar: DestinationAvatar? = null,
  avatarShape: AvatarShape? = null,
  /** `.leadingView(AgentAvatar(…))`: a view of the app in the glyph's place, centred in its 20dp box (over `.avatar` and `.icon`). */
  leadingView: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  val selection = LocalMenuSelection.current
  val dismiss = LocalMenuDismiss.current
  val choice = selection != null && tag != null
  val collector = LocalMenuCollector.current
  if (collector != null) {
    LocalMenuPass.current
    // The glass menu reads its rows: this one is data, not drawn.
    collector.add(
      MenuRow(
        title, icon, subtitle, destructive, disabled, keepOpen,
        checked = if (choice) selection!!.get() == tag else checked,
        avatar = avatar,
        avatarShape = avatarShape,
        leading = leadingView,
        press = { if (choice) selection!!.set(tag!!); onPress?.invoke() },
      ),
    )
    return
  }
  val chosen = if (choice) selection!!.get() == tag else checked == true
  val gutter = choice || checked != null
  val source = remember { MutableInteractionSource() }
  val pressed by source.collectIsPressedAsState()
  val ink = when {
    disabled -> Colors.textTertiary
    destructive -> Colors.errorText
    else -> Colors.foreground
  }
  val prominent = LocalProminentMenu.current
  val highlight = !disabled && (pressed || chosen)
  Box(
    modifier
      // The D-pad's focus on the row (a TV's menu): the focus look every press wears, in the row's corner.
      .bloomFocusLook(MenuGeometry.corner)
      .fillMaxWidth()
      .heightIn(min = if (prominent) ProminentMenuLook.rowHeight.dp else MenuGeometry.rowHeight)
      .clip(RoundedCornerShape(MenuGeometry.corner))
      .background(if (highlight) Colors.surface else Color.Transparent)
      .clickable(interactionSource = source, indication = null, enabled = !disabled, role = Role.Button) {
        if (choice) selection!!.set(tag!!)
        onPress?.invoke()
        if (!keepOpen) dismiss?.invoke()
      },
    contentAlignment = Alignment.CenterStart,
  ) {
    if (gutter && chosen) {
      Box(Modifier.padding(start = MenuGeometry.indicatorInset).size(MenuGeometry.leading), contentAlignment = Alignment.Center) {
        Icon(Icons.check, foreground = Colors.muted, modifier = Modifier.size(MenuGeometry.tick))
      }
    }
    Row(
      Modifier
        .fillMaxWidth()
        .padding(
          start = if (gutter) MenuGeometry.gutter else MenuGeometry.rowInset,
          end = MenuGeometry.rowInset,
          top = MenuGeometry.rowBlock,
          bottom = MenuGeometry.rowBlock,
        ),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(if (prominent) 12.dp else MenuGeometry.itemGap),
    ) {
      if (leadingView != null) {
        Box(Modifier.size(MenuGeometry.leading), contentAlignment = Alignment.Center) { leadingView() }
      } else if (avatar != null) {
        Box(Modifier.size(MenuGeometry.leading), contentAlignment = Alignment.Center) { MenuAvatar(avatar, avatarShape) }
      } else if (icon != null) {
        val tile = if (prominent) {
          Modifier.size(ProminentMenuLook.iconWell.dp).background(ink.copy(alpha = .08f), RoundedCornerShape(50))
        } else Modifier.size(MenuGeometry.leading)
        Box(tile, contentAlignment = Alignment.Center) {
          Icon(
            icon,
            size = iconSize ?: IconSize.md,
            foreground = iconForeground ?: if (prominent || destructive) ink else Colors.muted,
          )
        }
      }
      if (subtitle.isNullOrEmpty()) {
        Text(title, font = if (prominent) Font.headline else Font.body, foreground = ink, lines = if (prominent || adaptiveTouch) 2 else 1, modifier = Modifier.weight(1f))
      } else {
        Column(Modifier.weight(1f)) {
          Text(title, font = if (prominent) Font.headline else Font.body, foreground = ink, lines = if (prominent || adaptiveTouch) 2 else 1)
          Text(subtitle, font = Font.caption1Regular, foreground = if (disabled) Colors.textTertiary else Colors.muted, lines = 1)
        }
      }
    }
  }
}

/** A menu row's picture (`Item(…).avatar(…)`), its glyph's 20dp: the skeleton disc while it loads, else Bloom's [Avatar] in its silhouette. */
@Composable @androidx.compose.ui.UiComposable
internal fun MenuAvatar(avatar: DestinationAvatar, shape: AvatarShape?) {
  if (avatar.loading) Skeleton("circle", modifier = Modifier.size(MenuGeometry.leading))
  else Avatar(avatar.url, MenuGeometry.leading, name = avatar.name, shape = shape ?: AvatarShape.circle)
}

/** The editor stays multiline even when its visible viewport is a single line. Compose owns
 * wrapping, selection, composition and vertical scrolling once the visible line limit is reached. */
@Composable @androidx.compose.ui.UiComposable
fun TextEditor(
  text: Binding<String>,
  label: String = "",
  placeholder: String? = null,
  rows: Long? = null,
  autoResize: Long? = null,
  disabled: Boolean = false,
  modifier: Modifier = Modifier,
  useDefaultBackground: Boolean = true,
  // `.invalid(on)`: tinted as an invalid field is (the field's error fill and placeholder), as the DOM draws its one field shell.
  invalid: Boolean = false,
  // `.autoFocus()`: focused when it appears.
  autoFocus: Boolean = false,
  // `.maxLength(n)`: no more than `n` characters are taken.
  maxLength: Long? = null,
  // `.caret($at)`: the caret's UTF-16 offset, both ways.
  caret: Binding<Long>? = null,
  // `.onKeyCommand { key in … }`: a hardware ArrowUp, ArrowDown, Enter, Tab, Escape or Backspace before the editor; `true` takes it.
  onKeyCommand: ((String) -> Boolean)? = null,
  // `.floatingLabel()`: the text field's shell, the label in it floating up as a caption while it has focus or text, as `TextField`'s.
  floatingLabel: Boolean = false,
  // `.focused($on)`: whether it has the focus, both ways, as `TextField`'s.
  focused: Binding<Boolean>? = null,
  // `.font(.lg)`, `.weight(.semibold)`: the text's type (a community post's title), the body's by default.
  font: androidx.compose.ui.text.TextStyle = Font.body,
  weight: androidx.compose.ui.text.font.FontWeight? = null,
  // `.description("…")`: the hint under the editor (the DOM's field description, `caption-1-medium` 4 + 1 below it, in the hint colour).
  description: String? = null,
  // `.foregroundStyle(…)`, `.textAlign(…)`, `.textShadow(…)`: the words typed are drawn as a text with them is (a story's text
  // tool types into the words it makes); the caret takes the words' ink. `.font(.mono)` and a display step keep their face.
  foreground: Color? = null,
  textAlign: TextAlignment? = null,
  textShadow: TextShadowSpec? = null,
  // `.frame(width: .fit)`: as wide as its longest line (its caret's width while empty), up to its parent's width.
  fit: Boolean = false,
  // `.autocapitalize(.characters)`, `.autocorrect(false)`: the keyboard's capitals and corrections (the platform's own by default).
  autocapitalize: Autocapitalize? = null,
  autocorrect: Boolean? = null,
  // `.showCount()`: the count of characters under the field at its trailing end, `count/maxLength` or the count alone, as the DOM's
  // (`.bl-tf-count`: 12 on 16, medium, tabular, the faint text, the error text while invalid; 4 + 1 below the field).
  showCount: Boolean = false,
  // `.keyboard(.emailAddress)`: the keyboard it asks for, as a text field's (the platform's text keyboard by default).
  keyboard: Keyboard? = null,
  // `.focusWhenPresented()`: focused when it appears, in a sheet once the sheet has finished opening ([LocalSheetSettled]).
  focusWhenPresented: Boolean = false,
  // `.size(.sm)`: the field's rung, which sets the room beside its text as the DOM's `.bl-tf-<size>` does (`editorInset`).
  size: ControlSize = ControlSize.md,
) {
  if (!description.isNullOrEmpty() || showCount) {
    androidx.compose.foundation.layout.Column(modifier) {
      TextEditor(
        text, label, placeholder, rows, autoResize, disabled, Modifier, useDefaultBackground, invalid, autoFocus, maxLength, caret,
        onKeyCommand, floatingLabel, focused, font, weight, foreground = foreground, textAlign = textAlign, textShadow = textShadow,
        fit = fit, autocapitalize = autocapitalize, autocorrect = autocorrect, keyboard = keyboard, focusWhenPresented = focusWhenPresented, size = size,
      )
      if (showCount) {
        val count = text.get().length
        val wrong = invalid || LocalFieldControl.current?.invalid == true
        Text(
          if (maxLength == null) "$count" else "$count/$maxLength", font = fontOfSize(12.0), leading = leadingOf(16.0),
          weight = Weight.medium, monospacedDigit = true, foreground = if (wrong) Colors.errorText else Colors.textTertiary,
          modifier = Modifier.align(androidx.compose.ui.Alignment.End).padding(top = 5.dp).clearAndSetSemantics { },
        )
      }
      if (!description.isNullOrEmpty()) {
        Text(
          description, font = fontOfSize(12.0), leading = leadingOf(16.0), weight = Weight.medium,
          foreground = fieldPalette().hint, modifier = Modifier.padding(top = 5.dp),
        )
      }
    }
    return
  }
  val minRows = (rows ?: 1L).coerceIn(1L, Int.MAX_VALUE.toLong()).toInt()
  val maxRows = (autoResize ?: rows ?: Int.MAX_VALUE.toLong())
    .coerceIn(minRows.toLong(), Int.MAX_VALUE.toLong()).toInt()
  val enabled = !disabled && LocalFieldControl.current?.disabled != true
  val density = androidx.compose.ui.platform.LocalDensity.current.density
  val style = textStyleOf(font, TextUnit.Unspecified).let {
    it.copy(color = if (enabled) foreground ?: currentForeground else Colors.textTertiary, fontFamily = BloomFonts.of(it))
  }
    .let { if (weight != null) it.copy(fontWeight = weight) else it }
    .let { if (textAlign != null) it.copy(textAlign = textAlign.compose) else it }
    .let { if (textShadow != null) it.copy(shadow = textShadow.shadow(density)) else it }
  val value = text.get()
  val name = label.ifEmpty { placeholder.orEmpty() }
  val isInvalid = invalid || LocalFieldControl.current?.invalid == true
  val palette = fieldPalette()
  val requester = remember { androidx.compose.ui.focus.FocusRequester() }
  AutoFocusOnce(autoFocus || focusWhenPresented, requester, waitForSheet = focusWhenPresented)
  var hasFocus by remember { mutableStateOf(false) }
  val focusManager = androidx.compose.ui.platform.LocalFocusManager.current
  val wanted = focused?.get()
  LaunchedEffect(wanted) {
    if (wanted == true && !hasFocus) runCatching { requester.requestFocus() }
    if (wanted == false && hasFocus) focusManager.clearFocus()
  }
  val floats = floatingLabel && useDefaultBackground
  // Preserve the minimum of existing unconfigured editors; explicit row counts use the font's
  // actual line height at the current scale instead of assuming a dp height or counting newlines.
  val minimum = if (rows == null && autoResize == null && !floats) Modifier.heightIn(min = 88.dp) else Modifier
  // A floating label's editor is the text field's shell (its fill, resting outline and focus ring) with the field's 14 on 16.8.
  val fieldShape = RoundedCornerShape(FIELD_RADIUS)
  val shell = if (!floats) Modifier else Modifier
    .bloomMaterial(fieldShape, if (isInvalid) palette.backgroundInvalid else palette.background)
    .then(if (isInvalid) Modifier else Modifier.border(1.dp, palette.restBorder, fieldShape))
    .border(2.dp, if (!isInvalid && enabled && hasFocus) palette.ringFocus else Colors.transparent, fieldShape)
  // A background of its own (`.background(…)`, `useDefaultBackground = false`) draws no field chrome, and outside a composer's pill
  // (`LocalPlaceholderRest`) no field insets either: the bare text of a composer's body, as the DOM draws it (`data-bl-painted`).
  val bare = !useDefaultBackground && !isInvalid && LocalPlaceholderRest.current == null
  // The text and its caret (Compose's `TextFieldValue`), the binding's text kept: an outside change of the text keeps the selection
  // in place in the text around it (`keptSelection`) unless `.caret` says where.
  var state by remember { mutableStateOf(androidx.compose.ui.text.input.TextFieldValue(value, androidx.compose.ui.text.TextRange(value.length))) }
  val shown = withCaret(keptSelection(state, value), caret)
  androidx.compose.runtime.SideEffect { if (state != shown) state = shown }
  BasicTextField(
    value = shown,
    onValueChange = { next ->
      val limit = maxLength?.toInt()
      val capped = if (limit != null && next.text.length > limit) {
        next.copy(
          text = next.text.take(limit),
          selection = androidx.compose.ui.text.TextRange(minOf(next.selection.start, limit), minOf(next.selection.end, limit)),
        )
      } else next
      state = capped
      if (capped.text != value) text.set(capped.text)
      if (caret != null && caret.get() != capped.selection.end.toLong()) caret.set(capped.selection.end.toLong())
    },
    enabled = enabled,
    minLines = minRows,
    maxLines = maxRows,
    cursorBrush = androidx.compose.ui.graphics.SolidColor(if (foreground != null) style.color else palette.ringFocus),
    keyboardOptions = if (autocapitalize == null && autocorrect == null && keyboard == null) androidx.compose.foundation.text.KeyboardOptions.Default else
      androidx.compose.foundation.text.KeyboardOptions(
        capitalization = autocapitalize?.compose() ?: androidx.compose.ui.text.input.KeyboardCapitalization.Unspecified,
        autoCorrectEnabled = autocorrect,
        keyboardType = keyboard?.compose() ?: androidx.compose.ui.text.input.KeyboardType.Unspecified,
      ),
    textStyle = if (floats) style.copy(fontSize = 14.sp, lineHeight = FLOAT_FIELD_LINE) else wholePx(style),
    modifier = modifier.then(if (fit) Modifier.width(androidx.compose.foundation.layout.IntrinsicSize.Max) else Modifier.fillMaxWidth()).then(minimum)
      .then(if (bare || floats) Modifier else Modifier.clip(RoundedCornerShape(Corner.md)))
      .then(
        when {
          floats -> shell
          isInvalid -> Modifier.background(palette.backgroundInvalid)
          useDefaultBackground -> Modifier.background(Colors.mutedFill)
          else -> Modifier
        },
      )
      .focusRequester(requester)
      .onFocusChanged {
        hasFocus = it.isFocused
        if (focused != null && focused.get() != it.isFocused) focused.set(it.isFocused)
      }
      .keyCommands(onKeyCommand)
      .semantics { if (name.isNotEmpty()) contentDescription = name },
    decorationBox = { input ->
      if (floats) {
        // The text 12 in (the shell's 8 and the text's 4), 24 under the caption's room and 6 above the foot; the label 6 in.
        Box(Modifier.fillMaxWidth()) {
          FloatingFieldLabel(name, floated = hasFocus || value.isNotEmpty(), invalid = isInvalid, disabled = !enabled, palette = palette, start = 6.dp)
          Box(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = FLOAT_FIELD_TOP, bottom = FLOAT_FIELD_BOTTOM)) { input() }
        }
        return@BasicTextField
      }
      Box(if (bare) (if (fit) Modifier else Modifier.fillMaxWidth()) else Modifier.fillMaxWidth().padding(horizontal = editorInset(size), vertical = Space.sm)) {
        if (value.isEmpty() && !placeholder.isNullOrEmpty()) {
          // A composer at rest (`LocalPlaceholderRest`, 1 folded to 0 focused) draws its placeholder centred in the field.
          val rest = LocalPlaceholderRest.current
          // Centred while the composer is folded and at the start as it opens (`rest`).
          val centred = if (rest == null) Modifier else Modifier.layout { measurable, constraints ->
            val placeable = measurable.measure(constraints.copy(minWidth = 0))
            val width = constraints.maxWidth.takeIf { it != androidx.compose.ui.unit.Constraints.Infinity } ?: placeable.width
            layout(width, placeable.height) { placeable.placeRelative(((width - placeable.width) * 0.5f * rest().coerceIn(0f, 1f)).toInt(), 0) }
          }
          BasicText(
            placeholder, modifier = Modifier.clearAndSetSemantics {}.then(centred),
            style = wholePx(style.copy(color = if (isInvalid) palette.placeholderInvalid else Colors.textTertiary)), maxLines = minRows,
          )
        }
        input()
      }
    },
  )
}

/**
 * The room beside an editor's text at each rung, the DOM's: the field's side padding (`TEXT_FIELD_GEOMETRY`: 4, 6, 8, 10; a field
 * stops at `lg`) and the text's own 4 inside it (`--bl-tf-inset`): 8, 10, 12 (`md`, the default) and 14.
 */
internal fun editorInset(size: ControlSize): androidx.compose.ui.unit.Dp = when (size) {
  ControlSize.xs -> 8.dp
  ControlSize.sm -> 10.dp
  ControlSize.md -> 12.dp
  ControlSize.lg, ControlSize.xl -> 14.dp
}

/**
 * How much a composer is at rest, 1 (folded) to 0 (focused and open): the field's placeholder is centred by that much. Provided
 * by the pill (`ComposerFocusLayout`); none elsewhere, where a placeholder is at the start.
 */
internal val LocalPlaceholderRest = staticCompositionLocalOf<(() -> Float)?> { null }

/** What an error boundary's fallback is given: the error, `retry()` that draws the content again, and the retries since it was drawn. */
class ErrorBoundaryContext(val error: Throwable, val retry: () -> Unit, val retryCount: Long = 0)

/** What an error boundary's `onError` is given beside the error: `componentStack` is empty, there is no component tree (as on the DOM). */
class ErrorBoundaryInfo(val componentStack: String = "")

/**
 * `ErrorBoundary { … }.resetKey(k).onError { e, info in … }.fallback { context in … }`, as the DOM's `error-boundary.ts` draws it: the
 * content in a column, or in its place, after a failure, the fallback.
 *
 * - **What it catches.** A throw of the content's effects (`.onAppear`, `effect { }`, `.onChange`: `LocalBoundaryFailure`, which the
 *   runtime's `BloomEffect` and `OnChange` read), as the DOM's boundary takes an effect's. Compose cannot catch a throw while it
 *   composes (a `try` around a composable call does not compile, and the recomposer gives up on the composition): that one ends the
 *   app as before, as a SwiftUI view's would. A `.task`'s throw is the task's, logged (on the DOM it is the task's too).
 * - **The fallback** is `.fallback { context in … }` (`context.error`, `context.retry()`, `context.retryCount`) or a view; with none, a
 *   column centred in the boundary's room, 20 in and 12 apart: the title (22/28 bold), the message (17/22, the muted foreground, 16
 *   in) and a solid retry button 12 below it (`.title`, `.message`, `.retryLabel` change the words), announced as an alert. It is
 *   drawn under the boundary around it: its own failure is that one's.
 * - **Retry remounts**: what the content had (its state, its effects) is thrown away and it is drawn anew. **`.onError`** is told once
 *   per failure, after the fallback is drawn. **`.resetKey(k)`**: a new `k` draws the boundary anew, a failed one's content again with
 *   its count started over.
 */
@Composable @androidx.compose.ui.UiComposable
fun ErrorBoundary(
  resetKey: Any? = null,
  title: String? = null,
  message: String? = null,
  retryLabel: String? = null,
  onError: ((Throwable, ErrorBoundaryInfo) -> Unit)? = null,
  fallback: (@Composable (ErrorBoundaryContext) -> Unit)? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  androidx.compose.runtime.key(resetKey) {
    var failure by remember { mutableStateOf<Throwable?>(null) }
    var retries by remember { mutableStateOf(0L) }
    // Each retry draws the content under a new key: nothing it had is kept.
    var drawing by remember { mutableStateOf(0) }
    // The first failure is the one shown; the content's other effects failing with it are the same failure.
    val fail: (Throwable) -> Unit = remember { { error -> if (failure == null) failure = error } }
    val shown = failure
    Column(modifier) {
      if (shown == null) {
        androidx.compose.runtime.key(drawing) {
          CompositionLocalProvider(LocalBoundaryFailure provides fail) { content() }
        }
      } else {
        val context = ErrorBoundaryContext(shown, retry = {
          if (failure != null) {
            retries += 1
            drawing += 1
            failure = null
          }
        }, retryCount = retries)
        if (fallback != null) fallback(context)
        // The DOM's words, in English until the boundary's words are in Bloom's catalog there too.
        else ErrorFallback(context, title ?: "Something went wrong", message ?: "An unexpected error occurred", retryLabel ?: "Try Again")
        val report = androidx.compose.runtime.rememberUpdatedState(onError)
        LaunchedEffect(shown) { report.value?.invoke(shown, ErrorBoundaryInfo()) }
      }
    }
  }
}

/** The default fallback: the title, the message and a retry button, centred, announced as an alert. */
@Composable @androidx.compose.ui.UiComposable
private fun ErrorFallback(context: ErrorBoundaryContext, title: String, message: String, retryLabel: String) {
  Column(
    Modifier.fillMaxWidth().padding(20.dp).semantics { liveRegion = LiveRegionMode.Assertive },
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.spacedBy(24.dp, Alignment.CenterVertically),
  ) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
      Text(
        title,
        font = Font.title2Bold.copy(fontSize = 22.sp, lineHeight = 28.sp),
        foreground = Colors.foreground,
        textAlign = TextAlignment.center,
        modifier = Modifier.semantics { heading() },
      )
      Text(
        message,
        font = Font.body.copy(fontSize = 17.sp, lineHeight = 22.sp),
        foreground = Colors.muted,
        textAlign = TextAlignment.center,
        modifier = Modifier.padding(horizontal = 16.dp),
      )
    }
    Button(retryLabel, onPress = context.retry, style = ButtonStyle.solid)
  }
}
