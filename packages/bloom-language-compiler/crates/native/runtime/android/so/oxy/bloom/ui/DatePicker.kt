// BloomUI's `DatePicker` for the kotlin-compose backend (ADR 0003), drawn as Bloom's React Native
// `DatePicker` draws it on a phone (src/date-picker): the trigger (`PickerShell`), the popover as
// the native bottom sheet every Bloom overlay resolves to on a phone (src/popover/Popover.tsx,
// src/dialog/SheetShell.tsx, src/bottom-sheet), one month panel (`Calendar`, `CalendarMonth`,
// `MonthNavButton`), and the footer: the editable `DD/MM/YYYY` chip (`DateChipInput`, dropping in
// through `SummaryPresence`) and Cancel / Apply. Date-only: a day is the device zone's local
// midnight, as `calendar-grid.ts` keeps it.
package so.oxy.bloom.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import so.oxy.bloom.std.Binding
import so.oxy.bloom.std.Date
import so.oxy.bloom.std.formatDateFields
import so.oxy.bloom.std.preferredLocale

// ---- strings (src/date-picker/messages.ts, src/locale/translations/*.ts) -----------------------

/** `.labels({ … })`: wording of the caller's own for the footer buttons and the month chevrons. */
class DatePickerLabels(
  val cancel: String? = null,
  val apply: String? = null,
  val previousMonth: String? = null,
  val nextMonth: String? = null,
)

/** The fixed strings `DatePicker` draws or announces (`DatePickerMessages`), in one language. */
private class DatePickerMessages(
  val cancel: String,
  val apply: String,
  val previousMonth: String,
  val nextMonth: String,
  val datePlaceholder: String,
  val dateLabel: String,
)

/** `DATE_PICKER_MESSAGES` in each Bloom language, by its language subtag; English otherwise. */
private val DATE_PICKER_MESSAGES = mapOf(
  "en" to DatePickerMessages("Cancel", "Apply", "Previous month", "Next month", "Select date", "Date"),
  "ar" to DatePickerMessages("إلغاء", "تطبيق", "الشهر السابق", "الشهر التالي", "اختر تاريخًا", "التاريخ"),
  "bn" to DatePickerMessages("বাতিল", "প্রয়োগ করুন", "আগের মাস", "পরের মাস", "তারিখ বেছে নিন", "তারিখ"),
  "ca" to DatePickerMessages("Cancel·la", "Aplica", "Mes anterior", "Mes següent", "Selecciona una data", "Data"),
  "de" to DatePickerMessages("Abbrechen", "Übernehmen", "Vorheriger Monat", "Nächster Monat", "Datum auswählen", "Datum"),
  "es" to DatePickerMessages("Cancelar", "Aplicar", "Mes anterior", "Mes siguiente", "Seleccionar fecha", "Fecha"),
  "fr" to DatePickerMessages("Annuler", "Appliquer", "Mois précédent", "Mois suivant", "Sélectionner une date", "Date"),
  "hi" to DatePickerMessages("रद्द करें", "लागू करें", "पिछला महीना", "अगला महीना", "तारीख़ चुनें", "तारीख़"),
  "id" to DatePickerMessages("Batal", "Terapkan", "Bulan sebelumnya", "Bulan berikutnya", "Pilih tanggal", "Tanggal"),
  "it" to DatePickerMessages("Annulla", "Applica", "Mese precedente", "Mese successivo", "Seleziona una data", "Data"),
  "ja" to DatePickerMessages("キャンセル", "適用", "前の月", "次の月", "日付を選択", "日付"),
  "pt" to DatePickerMessages("Cancelar", "Aplicar", "Mês anterior", "Próximo mês", "Selecionar data", "Data"),
  "ru" to DatePickerMessages("Отмена", "Применить", "Предыдущий месяц", "Следующий месяц", "Выберите дату", "Дата"),
  "tr" to DatePickerMessages("İptal", "Uygula", "Önceki ay", "Sonraki ay", "Tarih seçin", "Tarih"),
  "zh" to DatePickerMessages("取消", "应用", "上个月", "下个月", "选择日期", "日期"),
)

private fun datePickerMessages(locale: String): DatePickerMessages =
  DATE_PICKER_MESSAGES[locale.substringBefore('-').substringBefore('_').lowercase()] ?: DATE_PICKER_MESSAGES.getValue("en")

// ---- the calendar's date maths (src/date-picker/calendar-grid.ts) -------------------------------

/** The device zone's calendar day of an instant (`startOfDay`). */
private fun dayOf(date: Date): LocalDate =
  Instant.ofEpochMilli(date.milliseconds.toLong()).atZone(ZoneId.systemDefault()).toLocalDate()

/** The instant of a day's local midnight: what the picker hands its binding. */
private fun dateOf(day: LocalDate): Date = Date(day.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli().toDouble())

/** `isDateDisabled`: before `min`, after `max`, or rejected by `unavailable`. */
private fun isDisabledDay(day: LocalDate, min: LocalDate?, max: LocalDate?, unavailable: ((Date) -> Boolean)?): Boolean {
  if (min != null && day < min) return true
  if (max != null && day > max) return true
  return unavailable?.invoke(dateOf(day)) ?: false
}

/** `buildMonthGrid`: week rows of seven, as many as the month needs (4 to 6); `null` outside it. */
private fun monthGrid(month: LocalDate, weekStart: Int): List<List<LocalDate?>> {
  val first = month.withDayOfMonth(1)
  // `getDay()`: 0 Sunday … 6 Saturday.
  val leading = (first.dayOfWeek.value % 7 - weekStart + 7) % 7
  val total = leading + first.lengthOfMonth()
  val rows = (total + 6) / 7
  val start = first.minusDays(leading.toLong())
  return List(rows) { row ->
    List(7) { column ->
      val day = start.plusDays((row * 7 + column).toLong())
      if (day.month == first.month && day.year == first.year) day else null
    }
  }
}

/** `addMonths`, the day clamped into the target month (Jan 31 + 1 → Feb 28). */
private fun addMonths(day: LocalDate, months: Long): LocalDate = day.plusMonths(months)

/** The locale tag `formatGregorian` formats in: the Gregorian calendar, whatever the locale's own. */
private fun gregorian(locale: String): String =
  if (locale.isEmpty() || locale.contains("-u-")) locale else "$locale-u-ca-gregory"

private fun formatDay(day: LocalDate, locale: String, fields: Map<String, String>): String =
  formatDateFields(dateOf(day).milliseconds, gregorian(locale), fields, "")

/** `chipOrder`: the chip's field order, from the locale's short numeric date in Latin digits. */
private fun chipOrderFor(locale: String): ChipOrder =
  chipOrderOf(
    runCatching {
      val tag = if (locale.isEmpty() || locale.contains("-u-")) locale else "$locale-u-ca-gregory-nu-latn"
      formatDateFields(dateOf(CHIP_PROBE).milliseconds, tag, mapOf("day" to "numeric", "month" to "numeric", "year" to "numeric"), "")
    }.getOrNull(),
  )

/** `formatTriggerDate`: `Sep 16, 2026`. */
private fun formatTriggerDate(day: LocalDate, locale: String): String =
  runCatching { formatDay(day, locale, mapOf("month" to "short", "day" to "numeric", "year" to "numeric")) }
    .getOrElse { formatChipDate(day) }

/** `formatMonthTitle`: `September 2026`. */
private fun formatMonthTitle(month: LocalDate, locale: String): String =
  runCatching { formatDay(month, locale, mapOf("month" to "long", "year" to "numeric")) }
    .getOrElse { "${month.monthValue}/${month.year}" }

/** `formatAccessibleDate`: `Wednesday, September 16, 2026`, a day's name. */
private fun formatAccessibleDate(day: LocalDate, locale: String): String =
  runCatching {
    formatDay(day, locale, mapOf("weekday" to "long", "month" to "long", "day" to "numeric", "year" to "numeric"))
  }.getOrElse { formatChipDate(day) }

/** `weekdayLabels`: each column's two-letter `short` weekday, and its full name. */
private fun weekdayLabels(weekStart: Int, locale: String): List<Pair<String, String>> {
  // 2023-01-01 was a Sunday.
  val sunday = LocalDate.of(2023, 1, 1)
  return List(7) { column ->
    val day = sunday.plusDays(((weekStart + column) % 7).toLong())
    val long = runCatching { formatDay(day, locale, mapOf("weekday" to "long")) }.getOrElse { day.dayOfWeek.name }
    val short = runCatching { formatDay(day, locale, mapOf("weekday" to "short")) }.getOrElse { long }
    short.take(2) to long
  }
}

// ---- palette (src/date-picker/palette.ts, on the theme's roles: src/theme/build-theme.ts) ------

private class CalendarPalette(
  /** `backgroundSecondary`: the popup (the sheet). */
  val popup: Color,
  /** `card`: the month panel and the chip. */
  val panel: Color,
  val text: Color,
  /** `textSecondary`: the weekday row and the chevrons. */
  val secondaryText: Color,
  /** `textTertiary`: a day that cannot be chosen, a disabled chevron. */
  val disabledText: Color,
  /** `backgroundTertiary`: the chevron's press. */
  val hover: Color,
  /** `primarySubtle`: the chosen day's pill. */
  val selected: Color,
  val chipBorder: Color,
  val chipBorderFocused: Color,
)

@Composable
private fun calendarPalette(): CalendarPalette {
  val p = BloomTheme.palette
  return CalendarPalette(
    popup = p.surface,
    panel = p.card,
    text = p.foreground,
    secondaryText = p.mutedForeground,
    disabledText = p.faintForeground,
    hover = p.popover,
    selected = p.primarySubtle,
    chipBorder = p.border,
    chipBorderFocused = p.primary,
  )
}

// ---- geometry (CalendarMonth.tsx, PickerShell.tsx, DatePicker.tsx, DateChipInput.tsx) ----------

/** `MONTH_PANEL_WIDTH`: 15 + 7 × 32 + 6 × 12 + 15. */
private val MONTH_PANEL_WIDTH = 326.dp
private val PANEL_PADDING = 15.dp
private val PANEL_RADIUS = 16.dp
/** Header to grid. */
private val HEADER_GAP = 20.dp
private val DAY_SIZE = 32.dp
private val DAY_RADIUS = 8.dp
private val CELL_GAP = 12.dp
private val WEEKDAY_ROW_HEIGHT = 24.dp
/** `MONTH_NAV_SIZE`: the chevron's box and its pill, with 8 of reach around it. */
private val MONTH_NAV_SIZE = 16.dp
private val MONTH_NAV_REACH = 8.dp
/** `TRIGGER_HEIGHT`: 8 inset + a 20 row + the 1 px border, top and bottom. */
private val TRIGGER_HEIGHT = 38.dp

// ---- DatePicker -----------------------------------------------------------------------------------

/** What a [DatePicker] counts across opens: every open starts again from the committed day. */
private class OpenSession {
  var wasOpen = false
  var count = 0
}

/**
 * `DatePicker($day)`: Bloom's `DatePicker`, a trigger that opens one month and a footer — the
 * editable `DD/MM/YYYY` chip for the pending day, then Cancel / Apply. The choice is pending until
 * Apply: pressing a day only moves it, Cancel (or dismissing the sheet) drops it, and every open
 * starts again from the bound day. `.bounds(min, max)` and `.unavailable { … }` decide which days
 * can be chosen; `.presented($open)` is the popup's open state, both ways.
 */
@Composable
fun DatePicker(
  selection: Binding<Date?>,
  minDate: Date? = null,
  maxDate: Date? = null,
  unavailable: ((Date) -> Boolean)? = null,
  weekStart: Long = 0L,
  locale: String? = null,
  placeholder: String? = null,
  disabled: Boolean = false,
  presented: Binding<Boolean>? = null,
  labels: DatePickerLabels? = null,
  modifier: Modifier = Modifier,
) {
  val palette = calendarPalette()
  val tag = locale ?: preferredLocale()
  val messages = datePickerMessages(tag)
  val label = messages.dateLabel
  val committed = selection.get()?.let(::dayOf)
  var ownOpen by remember { mutableStateOf(false) }
  val open = presented?.get() ?: ownOpen
  val setOpen: (Boolean) -> Unit = { next -> if (presented != null) presented.set(next) else ownOpen = next }

  // Every open — from the trigger or the binding — starts again from the committed day, and
  // re-keys the calendar so it shows that day's month.
  val session = remember { OpenSession() }
  if (open != session.wasOpen) {
    session.wasOpen = open
    if (open) session.count += 1
  }
  var pending by remember(session.count) { mutableStateOf(committed) }

  val triggerText = committed?.let { formatTriggerDate(it, tag) } ?: (placeholder ?: messages.datePlaceholder)
  PickerTrigger(
    text = triggerText,
    name = "$label, $triggerText",
    disabled = disabled,
    onPress = { setOpen(true) },
    modifier = modifier,
  )

  PickerSheet(open = open && !disabled, palette = palette, onDismiss = { setOpen(false) }) {
    androidx.compose.runtime.key(session.count) {
      // The popover's body (`p 8 / 8 / 12 / 8`): the month, then the footer as wide as it. Centred
      // in the sheet, and on a window narrower than it, past the sheet's sides evenly, as React
      // Native's centred column is.
      Column(
        Modifier
          .wrapContentWidth(unbounded = true)
          .width(MONTH_PANEL_WIDTH + 16.dp)
          .padding(start = 8.dp, top = 8.dp, end = 8.dp, bottom = 12.dp),
      ) {
        CalendarMonthPanel(
          initial = pending ?: LocalDate.now(),
          selected = pending,
          onPick = { pending = it },
          min = minDate?.let(::dayOf),
          max = maxDate?.let(::dayOf),
          unavailable = unavailable,
          weekStart = weekStart.toInt().coerceIn(0, 6),
          locale = tag,
          previousLabel = labels?.previousMonth ?: messages.previousMonth,
          nextLabel = labels?.nextMonth ?: messages.nextMonth,
          palette = palette,
        )
        Row(
          Modifier.fillMaxWidth().padding(start = 16.dp, top = 12.dp, end = 16.dp),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Box {
            SummaryPresence(show = pending != null, value = pending) { day ->
              DateChipInput(day = day, name = label, locale = tag, onCommit = { pending = it }, palette = palette)
            }
          }
          Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            FooterButton(labels?.cancel ?: messages.cancel, accent = false, enabled = true) {
              pending = committed
              setOpen(false)
            }
            FooterButton(labels?.apply ?: messages.apply, accent = true, enabled = pending != null) {
              selection.set(pending?.let(::dateOf))
              setOpen(false)
            }
          }
        }
      }
    }
  }
}

/** A body-medium line in Bloom's sans face (`TYPE_SCALE['body-medium']`). */
@Composable
private fun bodyMedium(color: Color) = rampStyle(Font.bodyMedium, color)

/**
 * `PickerShell`'s trigger: Bloom's neutral outline `Button` at `md`, held at 38 — on a surface that
 * is the card's full pill (the material), a 20 calendar glyph, 2 between, the label 4 in from it,
 * 8 at either end. Disabled, it takes the hover fill and the tertiary text, not a dimming.
 */
@Composable
private fun PickerTrigger(text: String, name: String, disabled: Boolean, onPress: () -> Unit, modifier: Modifier) {
  val p = BloomTheme.palette
  val shape = RoundedCornerShape(50)
  val press = remember { MutableInteractionSource() }
  val pressed by press.collectIsPressedAsState()
  val fill = when {
    disabled -> p.surface
    pressed -> p.popover
    else -> p.card
  }
  val fg = if (disabled) p.faintForeground else p.foreground
  Row(
    modifier
      .height(TRIGGER_HEIGHT)
      .bloomMaterial(shape, fill)
      .clip(shape)
      .clickable(enabled = !disabled, interactionSource = press, indication = null, onClick = onPress)
      .semantics {
        contentDescription = name
        role = Role.Button
        if (disabled) this.disabled()
      }
      .padding(horizontal = 8.dp),
    horizontalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterHorizontally),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Icon(Icons.calendar, IconSize.md, fg)
    BasicText(
      text,
      Modifier.padding(horizontal = 4.dp),
      style = bodyMedium(fg),
      maxLines = 1,
      overflow = TextOverflow.Ellipsis,
    )
  }
}

/**
 * Cancel and Apply: Bloom's `Button`s at `md` (36 tall, 12 either side of the label, a full pill on
 * the material). Cancel is the neutral subtle button (the card, the text colour); Apply the solid
 * accent one, which, disabled, takes the neutral hover fill and the tertiary text.
 */
@Composable
private fun FooterButton(label: String, accent: Boolean, enabled: Boolean, onPress: () -> Unit) {
  val p = BloomTheme.palette
  val shape = RoundedCornerShape(50)
  val press = remember { MutableInteractionSource() }
  val pressed by press.collectIsPressedAsState()
  val (fill, fg) = when {
    !enabled -> p.surface to p.faintForeground
    accent -> (if (pressed) mixColors(p.primary, Color.Black, 0.08f) else p.primary) to p.primaryForeground
    else -> (if (pressed) p.popover else p.card) to p.foreground
  }
  Box(
    Modifier
      .height(36.dp)
      .bloomMaterial(shape, fill)
      .clip(shape)
      .clickable(enabled = enabled, interactionSource = press, indication = null, onClick = onPress)
      .semantics {
        role = Role.Button
        if (!enabled) this.disabled()
      }
      .padding(horizontal = 12.dp),
    contentAlignment = Alignment.Center,
  ) {
    BasicText(label, style = bodyMedium(fg), maxLines = 1)
  }
}

// ---- the sheet (src/dialog/SheetShell.tsx, src/bottom-sheet/BottomSheetBase.tsx) ---------------

/** `EDGE_GAP` / `DETACHED_SHEET_SIDE_GAP`: a detached sheet's distance from the window's edges. */
private val SHEET_EDGE_GAP = 16.dp
private val SHEET_MAX_WIDTH = 500.dp
/** `SURFACE_SHAPES.panel`: radius 20, all four corners (the sheet is detached). */
private val SHEET_RADIUS = 20.dp
/** The panel padding a touch popover's body takes (`useMenuDensity`), below the handle's 20. */
private val SHEET_BODY_PADDING = 8.dp
private val SHEET_HANDLE_CLEARANCE = 20.dp
/** `shouldClosePan`, in dp. */
private const val FAST_SWIPE_VELOCITY = 900f
private const val RETURN_VELOCITY = -300f
private const val MIN_CLOSE_DISTANCE = 140f
private const val CLOSE_DISTANCE_FRACTION = 0.25f

/**
 * The popover on a phone: Bloom's detached bottom sheet. 16 off the window's sides and its bottom
 * (past the navigation bar, or 16 above the keyboard), at most 500 wide, 20 round, on the popup's
 * fill; the dimmed backdrop (its tint wash and Bloom's 0.7 dim; the backdrop's frost is the
 * material's own, not drawn here) closes it on a press, as the back gesture and a pull down past a
 * quarter of the screen (or a flick) do. It rises on Bloom's sheet spring (mass 0.8, stiffness
 * 300, damping 25) and leaves on the softer one (stiffness 250), shrinking toward 0.95 as it goes.
 */
@Composable
private fun PickerSheet(open: Boolean, palette: CalendarPalette, onDismiss: () -> Unit, content: @Composable () -> Unit) {
  var shown by remember { mutableStateOf(false) }
  if (open && !shown) shown = true
  if (!shown) return
  val dismiss by rememberUpdatedState(onDismiss)
  Dialog(
    onDismissRequest = { dismiss() },
    properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
  ) {
    // The sheet draws its own backdrop: no platform dim under it.
    val window = (LocalView.current.parent as? DialogWindowProvider)?.window
    LaunchedEffect(window) { window?.setDimAmount(0f) }
    val density = LocalDensity.current
    BoxWithConstraints(Modifier.fillMaxSize()) {
      val screen = with(density) { maxHeight.toPx() }
      // The sheet's translation below its rest, in px: the screen's height when away.
      val offset = remember { Animatable(screen) }
      var sheetHeight by remember { mutableStateOf(0f) }
      // The finger's pull on top of [offset], in px: written as each move arrives (a launched
      // `snapTo` per move would land after the release and cancel the leave or the return).
      var pull by remember { mutableFloatStateOf(0f) }
      LaunchedEffect(open) {
        if (open) {
          offset.animateTo(0f, spring(dampingRatio = PRESENT_DAMPING, stiffness = PRESENT_STIFFNESS))
        } else {
          offset.animateTo(screen, spring(dampingRatio = LEAVE_DAMPING, stiffness = LEAVE_STIFFNESS))
          shown = false
        }
      }
      val travel = if (sheetHeight > 0f) sheetHeight else screen
      val progress = (1f - (offset.value + pull).coerceAtLeast(0f) / travel).coerceIn(0f, 1f)
      // The backdrop: the frost's tint wash, then the dim.
      Box(
        Modifier
          .fillMaxSize()
          .alpha(progress)
          .background(Color(0x9E191919))
          .background(Color.Black.copy(alpha = 0.7f))
          .clickable(interactionSource = null, indication = null) { dismiss() },
      )
      val sides = maxOf(SHEET_EDGE_GAP, (maxWidth - SHEET_MAX_WIDTH) / 2)
      val ime = WindowInsets.ime.getBottom(density)
      val nav = WindowInsets.navigationBars.getBottom(density)
      val top = WindowInsets.statusBars.getTop(density)
      val bottom = with(density) {
        if (ime > 0) ime.toDp() + SHEET_EDGE_GAP else maxOf(nav.toDp() + SHEET_EDGE_GAP, SHEET_EDGE_GAP)
      }
      val topGap = with(density) { maxOf(top.toDp() + SHEET_EDGE_GAP, SHEET_EDGE_GAP) }
      val shape = RoundedCornerShape(SHEET_RADIUS)
      val drag = rememberDraggableState { delta ->
        // Above its rest it follows the finger at 0.3 (a detached sheet's give).
        pull += if (offset.value + pull + delta < 0f) delta * 0.3f else delta
      }
      Box(
        Modifier
          .align(Alignment.BottomCenter)
          .padding(start = sides, end = sides, bottom = bottom, top = topGap)
          .widthIn(max = SHEET_MAX_WIDTH)
          .fillMaxWidth()
          .onSizeChanged { sheetHeight = it.height.toFloat() }
          .graphicsLayer {
            val at = offset.value + pull
            translationY = at
            val s = 1f - 0.05f * (at.coerceAtLeast(0f) / screen).coerceIn(0f, 1f)
            scaleX = s
            scaleY = s
          }
          .bloomMaterial(shape, palette.popup)
          .clip(shape)
          .draggable(
            drag,
            Orientation.Vertical,
            onDragStopped = { velocity ->
              val v = velocity / density.density
              // The pull becomes the sheet's place, in the same frame, before it leaves or returns.
              offset.snapTo(offset.value + pull)
              pull = 0f
              val distance = offset.value / density.density
              val closeDistance = maxOf(MIN_CLOSE_DISTANCE, screen / density.density * CLOSE_DISTANCE_FRACTION)
              if (v > FAST_SWIPE_VELOCITY || (distance > closeDistance && v > RETURN_VELOCITY)) {
                dismiss()
              } else {
                offset.animateTo(0f, spring(dampingRatio = PRESENT_DAMPING, stiffness = PRESENT_STIFFNESS), velocity)
              }
            },
          ),
      ) {
        // No scroll of its own: the pull that closes the sheet takes every vertical drag on it.
        Column(
          Modifier
            .fillMaxWidth()
            .padding(
              start = SHEET_BODY_PADDING,
              top = SHEET_HANDLE_CLEARANCE,
              end = SHEET_BODY_PADDING,
              bottom = SHEET_BODY_PADDING,
            ),
          horizontalAlignment = Alignment.CenterHorizontally,
        ) {
          content()
        }
        SheetHandle(onPress = { dismiss() })
      }
    }
  }
}

/** The sheet spring (mass 0.8, stiffness 300, damping 25) as Compose's unit-mass spring. */
private const val PRESENT_STIFFNESS = 300f / 0.8f
private const val PRESENT_DAMPING = 0.8069f
/** The leaving spring (mass 0.8, stiffness 250, damping 25). */
private const val LEAVE_STIFFNESS = 250f / 0.8f
private const val LEAVE_DAMPING = 0.8839f

/** `SheetHandle`: a 35 × 5 pill, 3 round, 8 from the top of a 20 band, the text colour at half. */
@Composable
private fun SheetHandle(onPress: () -> Unit) {
  Box(Modifier.fillMaxWidth().height(SHEET_HANDLE_CLEARANCE), contentAlignment = Alignment.TopCenter) {
    Box(
      Modifier
        .padding(top = 8.dp)
        .size(width = 35.dp, height = 5.dp)
        .wrapContentSize(unbounded = true)
        .size(width = 115.dp, height = 25.dp)
        .clickable(interactionSource = null, indication = null, onClick = onPress)
        .semantics { contentDescription = "Dismiss" },
      contentAlignment = Alignment.Center,
    ) {
      Box(
        Modifier
          .size(width = 35.dp, height = 5.dp)
          .alpha(0.5f)
          .background(BloomTheme.palette.foreground, RoundedCornerShape(3.dp)),
      )
    }
  }
}

// ---- the month panel (src/date-picker/Calendar.tsx, CalendarMonth.tsx) --------------------------

/**
 * One month: a 326-wide card panel (16 round, 15 inset, the material), the header — the 16 px
 * chevrons either side of the centred 14/20 title — then, 20 below, the weekday row (24 tall, the
 * two-letter short weekday in the secondary text) and the day grid: 32 × 32 days, 8 round, 12
 * apart both ways, days outside the month left empty. The chosen day is the primary's subtle pill;
 * a day outside the bounds or unavailable takes the tertiary text and no press. A chevron disables
 * when the month beyond lies wholly outside the bounds.
 */
@Composable
private fun CalendarMonthPanel(
  initial: LocalDate,
  selected: LocalDate?,
  onPick: (LocalDate) -> Unit,
  min: LocalDate?,
  max: LocalDate?,
  unavailable: ((Date) -> Boolean)?,
  weekStart: Int,
  locale: String,
  previousLabel: String,
  nextLabel: String,
  palette: CalendarPalette,
) {
  var month by remember { mutableStateOf(initial.withDayOfMonth(1)) }
  val previousDisabled = min != null && addMonths(month, -1).let { it.withDayOfMonth(it.lengthOfMonth()) } < min
  val nextDisabled = max != null && addMonths(month, 1) > max
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  val title = formatMonthTitle(month, locale)
  val weekdays = remember(weekStart, locale) { weekdayLabels(weekStart, locale) }
  val shape = RoundedCornerShape(PANEL_RADIUS)
  Column(
    Modifier
      .width(MONTH_PANEL_WIDTH)
      .bloomMaterial(shape, palette.panel)
      .padding(PANEL_PADDING),
    verticalArrangement = Arrangement.spacedBy(HEADER_GAP),
  ) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
      // The earlier month lies to the right in RTL, so its chevron points there (the row mirrors).
      MonthNavButton(left = !rtl, name = previousLabel, disabled = previousDisabled, palette = palette) {
        month = addMonths(month, -1)
      }
      BasicText(
        title,
        Modifier.weight(1f).semantics { heading() },
        style = bodyMedium(palette.text).copy(textAlign = TextAlign.Center),
        maxLines = 1,
      )
      MonthNavButton(left = rtl, name = nextLabel, disabled = nextDisabled, palette = palette) {
        month = addMonths(month, 1)
      }
    }
    Column(verticalArrangement = Arrangement.spacedBy(CELL_GAP)) {
      Row(horizontalArrangement = Arrangement.spacedBy(CELL_GAP)) {
        for ((short, long) in weekdays) {
          Box(
            Modifier.size(width = DAY_SIZE, height = WEEKDAY_ROW_HEIGHT).semantics { contentDescription = long },
            contentAlignment = Alignment.TopCenter,
          ) {
            BasicText(short, style = bodyMedium(palette.secondaryText).copy(textAlign = TextAlign.Center), maxLines = 1)
          }
        }
      }
      for (week in monthGrid(month, weekStart)) {
        Row(horizontalArrangement = Arrangement.spacedBy(CELL_GAP)) {
          for (day in week) {
            if (day == null) {
              Spacer(Modifier.size(DAY_SIZE))
            } else {
              DayCell(
                day = day,
                selected = day == selected,
                disabled = isDisabledDay(day, min, max, unavailable),
                name = formatAccessibleDate(day, locale),
                palette = palette,
                onPress = { onPick(day) },
              )
            }
          }
        }
      }
    }
  }
}

/** A day: 32 × 32, 8 round, its number in body-medium; the chosen day on the primary's subtle pill. */
@Composable
private fun DayCell(
  day: LocalDate,
  selected: Boolean,
  disabled: Boolean,
  name: String,
  palette: CalendarPalette,
  onPress: () -> Unit,
) {
  val shape = RoundedCornerShape(DAY_RADIUS)
  Box(
    Modifier
      .size(DAY_SIZE)
      .clip(shape)
      .background(if (selected) palette.selected else Color.Transparent)
      .clickable(enabled = !disabled, interactionSource = null, indication = null, onClick = onPress)
      .semantics {
        contentDescription = name
        role = Role.Button
        this.selected = selected
        if (disabled) this.disabled()
      },
    contentAlignment = Alignment.Center,
  ) {
    BasicText(
      day.dayOfMonth.toString(),
      style = bodyMedium(if (disabled) palette.disabledText else palette.text),
      maxLines = 1,
    )
  }
}

/** `MonthChevron`: a 2 px round-capped stroke in a 16 box (MonthNavButton.tsx's own path). */
private val CHEVRON_LEFT = PathParser().parsePathString(
  "M9 4L5.70711 7.29289C5.31658 7.68342 5.31658 8.31658 5.70711 8.70711L9 12",
).toPath()
private val CHEVRON_RIGHT = PathParser().parsePathString(
  "M7 4L10.2929 7.29289C10.6834 7.68342 10.6834 8.31658 10.2929 8.70711L7 12",
).toPath()

/**
 * `MonthNavButton`: a 16 px plain pill with 8 of reach around it, drawing the chevron in the
 * secondary text (the tertiary while disabled, without fading the control), the hover wash under
 * a press.
 */
@Composable
private fun MonthNavButton(left: Boolean, name: String, disabled: Boolean, palette: CalendarPalette, onPress: () -> Unit) {
  val press = remember { MutableInteractionSource() }
  val pressed by press.collectIsPressedAsState()
  val color = if (disabled) palette.disabledText else palette.secondaryText
  Box(
    Modifier
      .size(MONTH_NAV_SIZE)
      .wrapContentSize(unbounded = true)
      .size(MONTH_NAV_SIZE + MONTH_NAV_REACH * 2)
      .clickable(enabled = !disabled, interactionSource = press, indication = null, onClick = onPress)
      .semantics {
        contentDescription = name
        role = Role.Button
        if (disabled) this.disabled()
      },
    contentAlignment = Alignment.Center,
  ) {
    Box(
      Modifier
        .size(MONTH_NAV_SIZE)
        .background(if (pressed && !disabled) palette.hover else Color.Transparent, RoundedCornerShape(50)),
    ) {
      androidx.compose.foundation.Canvas(Modifier.size(MONTH_NAV_SIZE)) {
        val s = size.width / 16f
        scale(s, s, pivot = Offset.Zero) {
          drawPath(if (left) CHEVRON_LEFT else CHEVRON_RIGHT, color, style = Stroke(width = 2f, cap = StrokeCap.Round))
        }
      }
    }
  }
}

// ---- the footer (src/date-picker/DateChipInput.tsx, SummaryPresence.tsx) -----------------------

/** `SummaryPresence`'s curve: `cubic-bezier(0.34, 1.2, 0.64, 1)`, a slight overshoot, over 250 ms. */
private val SUMMARY_EASE = CubicBezierEasing(0.34f, 1.2f, 0.64f, 1f)

/**
 * `SummaryPresence`: the chip drops in from 12 above while fading in, and leaves the same way
 * before it is removed, keeping the last day it showed. It starts away even when it opens present,
 * so a sheet opening on a chosen day drops its chip in.
 */
@Composable
private fun <T : Any> SummaryPresence(show: Boolean, value: T?, content: @Composable (T) -> Unit) {
  var mounted by remember { mutableStateOf(show) }
  var last by remember { mutableStateOf(value) }
  if (show && value != null) last = value
  if (show && !mounted) mounted = true
  val progress = remember { Animatable(0f) }
  LaunchedEffect(show) {
    progress.animateTo(if (show) 1f else 0f, tween(250, easing = SUMMARY_EASE))
    if (!show) mounted = false
  }
  val shown = last
  if (!mounted || shown == null) return
  val density = LocalDensity.current
  Box(
    Modifier.graphicsLayer {
      alpha = progress.value.coerceIn(0f, 1f)
      translationY = (1f - progress.value) * -12f * density.density
    },
  ) {
    content(shown)
  }
}

/**
 * `DateChipInput`: the pending day as an editable `DD/MM/YYYY` chip — 104 × 38 (8 inset around a
 * 14/20 line and the 1 px border), 10 round, on the card's material, the border taking the
 * primary while it has focus. Its draft is its own while typing; it commits on leaving the field
 * or on the return key, and goes back to the day when the draft is not a real date.
 */
@Composable
private fun DateChipInput(day: LocalDate, name: String, locale: String, onCommit: (LocalDate) -> Unit, palette: CalendarPalette) {
  val order = remember(locale) { chipOrderFor(locale) }
  val formatted = formatChipDate(day, order)
  // The draft, its caret at the end after a `/` is inserted (the number pad has none).
  var draft by remember(formatted) { mutableStateOf(TextFieldValue(formatted, TextRange(formatted.length))) }
  val text = draft.text
  var focused by remember { mutableStateOf(false) }
  // Focus selects the whole date (React Native's `selectTextOnFocus`), so the first digit typed
  // starts a new one: the tap that focuses the chip would put the caret mid-text, where digits go
  // in unmasked and the date cannot parse. The tap's own caret arrives after the focus, as a change
  // of the selection alone, and is replaced by the whole date.
  var selectAll by remember { mutableStateOf(false) }
  val focusManager = LocalFocusManager.current
  val commit = {
    val parsed = parseChipDate(text, order)
    if (parsed != null) onCommit(parsed) else draft = TextFieldValue(formatted, TextRange(formatted.length))
  }
  val shape = RoundedCornerShape(10.dp)
  // The chip's digits read left to right in a right-to-left layout too.
  androidx.compose.runtime.CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
    BasicTextField(
      value = draft,
      onValueChange = { next ->
        val caretOnly = selectAll && next.text == draft.text
        selectAll = false
        val masked = maskChipDraft(draft.text, next.text, order)
        draft = when {
          caretOnly -> next.copy(selection = TextRange(0, next.text.length))
          masked == next.text -> next
          else -> TextFieldValue(masked, TextRange(masked.length))
        }
      },
      singleLine = true,
      textStyle = inputStyle(Font.bodyMedium, palette.text),
      cursorBrush = SolidColor(palette.chipBorderFocused),
      keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
      keyboardActions = KeyboardActions(onDone = {
        commit()
        focusManager.clearFocus()
      }),
      modifier = Modifier
        .size(width = 104.dp, height = 38.dp)
        .bloomMaterial(shape, palette.panel)
        .border(1.dp, if (focused) palette.chipBorderFocused else palette.chipBorder, shape)
        .onFocusChanged {
          if (focused && !it.isFocused) commit()
          if (!focused && it.isFocused) {
            selectAll = true
            draft = draft.copy(selection = TextRange(0, draft.text.length))
          }
          focused = it.isFocused
        }
        .semantics { contentDescription = name },
      decorationBox = { inner ->
        Box(Modifier.fillMaxSize().padding(8.dp), contentAlignment = Alignment.CenterStart) { inner() }
      },
    )
  }
}
