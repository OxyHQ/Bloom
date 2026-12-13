// BloomUI's `DatePicker` and `TimeField` for the kotlin-compose backend (ADR 0003), drawn as Bloom's React Native
// `DatePicker` draws it on a phone (src/date-picker): the trigger (`PickerShell`), the popover as
// the native bottom sheet every Bloom overlay resolves to on a phone (src/popover/Popover.tsx,
// src/dialog/SheetShell.tsx, src/bottom-sheet), one month panel (`Calendar`, `CalendarMonth`,
// `MonthNavButton`), and the footer: the editable `DD/MM/YYYY` chip (`DateChipInput`, dropping in
// through `SummaryPresence`) and Cancel / Apply. Date-only: a day is the device zone's local
// midnight, as `calendar-grid.ts` keeps it.
package so.oxy.bloom.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalLayoutDirection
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

/** `formatChipDate`: `DD/MM/YYYY`. */
private fun formatChipDate(day: LocalDate): String =
  "%02d/%02d/%d".format(java.util.Locale.ROOT, day.dayOfMonth, day.monthValue, day.year)

/** `parseChipDate`: `DD/MM/YYYY` back, or `null` when it is not a real day (Feb 30 is rejected). */
private fun parseChipDate(text: String): LocalDate? {
  val match = Regex("""^(\d{1,2})/(\d{1,2})/(\d{4})$""").find(text.trim()) ?: return null
  val (d, m, y) = match.destructured
  return runCatching { LocalDate.of(y.toInt(), m.toInt(), d.toInt()) }.getOrNull()
}

// ---- palette (src/date-picker/palette.ts, on the theme's roles: src/theme/build-theme.ts) ------

private class CalendarPalette(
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

@Composable @androidx.compose.ui.UiComposable
private fun calendarPalette(): CalendarPalette {
  val p = BloomTheme.palette
  return CalendarPalette(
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
@Composable @androidx.compose.ui.UiComposable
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

  BloomSheet(maxWidth = SheetGeometry.pickerWidth, open = open && !disabled, onOpenChange = setOpen,
    bodyPadding = PaddingValues(start = 8.dp, top = 20.dp, end = 8.dp, bottom = 8.dp)) {
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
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
                DateChipInput(day = day, name = label, onCommit = { pending = it }, palette = palette)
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
}

/** A body-medium line in Bloom's sans face (`TYPE_SCALE['body-medium']`). */
@Composable @androidx.compose.ui.UiComposable
private fun bodyMedium(color: Color) = rampStyle(Font.bodyMedium, color)

/**
 * `PickerShell`'s trigger: Bloom's neutral outline `Button` at `md`, held at 38 — on a surface that
 * is the card's full pill (the material), a 20 calendar glyph, 2 between, the label 4 in from it,
 * 8 at either end. Disabled, it takes the hover fill and the tertiary text, not a dimming.
 */
@Composable @androidx.compose.ui.UiComposable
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
@Composable @androidx.compose.ui.UiComposable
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


// ---- the month panel (src/date-picker/Calendar.tsx, CalendarMonth.tsx) --------------------------

/**
 * One month: a 326-wide card panel (16 round, 15 inset, the material), the header — the 16 px
 * chevrons either side of the centred 14/20 title — then, 20 below, the weekday row (24 tall, the
 * two-letter short weekday in the secondary text) and the day grid: 32 × 32 days, 8 round, 12
 * apart both ways, days outside the month left empty. The chosen day is the primary's subtle pill;
 * a day outside the bounds or unavailable takes the tertiary text and no press. A chevron disables
 * when the month beyond lies wholly outside the bounds.
 */
@Composable @androidx.compose.ui.UiComposable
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
  // The month stands on the sheet's glass (the web's date picker is one overlay glass, `glass(panel, true, 'overlay')`): no card of its own.
  Column(
    Modifier
      .width(MONTH_PANEL_WIDTH)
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
@Composable @androidx.compose.ui.UiComposable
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
@Composable @androidx.compose.ui.UiComposable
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
@Composable @androidx.compose.ui.UiComposable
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
@Composable @androidx.compose.ui.UiComposable
private fun DateChipInput(day: LocalDate, name: String, onCommit: (LocalDate) -> Unit, palette: CalendarPalette) {
  val formatted = formatChipDate(day)
  var text by remember(formatted) { mutableStateOf(formatted) }
  var focused by remember { mutableStateOf(false) }
  val focusManager = LocalFocusManager.current
  val commit = {
    val parsed = parseChipDate(text)
    if (parsed != null) onCommit(parsed) else text = formatted
  }
  val shape = RoundedCornerShape(10.dp)
  // `DD/MM/YYYY` reads left to right in a right-to-left layout too.
  androidx.compose.runtime.CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
    BasicTextField(
      value = text,
      onValueChange = { text = it },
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
          focused = it.isFocused
        }
        .semantics { contentDescription = name },
      decorationBox = { inner ->
        Box(Modifier.fillMaxSize().padding(8.dp), contentAlignment = Alignment.CenterStart) { inner() }
      },
    )
  }
}

// ---- TimeField (src/date-picker/TimeField.tsx, time.ts) -----------------------------------------

/** `"14:30"` → 870; `null` for anything that is not a 24h `HH:mm`. */
internal fun timeMinutes(value: String): Int? {
  val match = Regex("""^([01]?\d|2[0-3]):([0-5]\d)$""").find(value.trim()) ?: return null
  return match.groupValues[1].toInt() * 60 + match.groupValues[2].toInt()
}

/** 870 → `"14:30"`, wrapping within the day. */
internal fun timeOfMinutes(minutes: Int): String {
  val wrapped = ((minutes % 1440) + 1440) % 1440
  return "%02d:%02d".format(java.util.Locale.ROOT, wrapped / 60, wrapped % 60)
}

/** `"14:30"` → `"14:30"` (24h) or `"2:30 PM"` (12h). */
internal fun formatTimeOfDay(value: String, hourFormat: String): String {
  val minutes = timeMinutes(value) ?: return value
  if (hourFormat != "12h") return timeOfMinutes(minutes)
  val h = minutes / 60
  val hour12 = if (h % 12 == 0) 12 else h % 12
  return "%d:%02d %s".format(java.util.Locale.ROOT, hour12, minutes % 60, if (h < 12) "AM" else "PM")
}

/** What somebody typed → `"HH:mm"`, or `null` (`9`, `930`, `9.30`, `9:3`, `0930`, `9 30`, `9pm`, `9:30 p.m.`, `21:30`). */
internal fun parseTimeOfDay(text: String): String? {
  val raw = text.trim().lowercase()
  if (raw.isEmpty()) return null
  val period = Regex("""(^|[^a-z])(a\.?m\.?|p\.?m\.?)\s*$""").find(raw)
  val meridiem = period?.let { if (it.groupValues[2].startsWith("a")) "am" else "pm" }
  val digits = (if (period != null) raw.substring(0, period.range.first + period.groupValues[1].length) else raw).trim()
  var hour: Int
  val minute: Int
  val separated = Regex("""^(\d{1,2})\s*[:.\s]\s*(\d{1,2})$""").find(digits)
  when {
    separated != null -> {
      hour = separated.groupValues[1].toInt()
      minute = separated.groupValues[2].padEnd(2, '0').toInt()
    }
    Regex("""^\d{3,4}$""").matches(digits) -> {
      hour = digits.dropLast(2).toInt()
      minute = digits.takeLast(2).toInt()
    }
    Regex("""^\d{1,2}$""").matches(digits) -> {
      hour = digits.toInt()
      minute = 0
    }
    else -> return null
  }
  if (minute > 59) return null
  if (meridiem != null) {
    if (hour < 1 || hour > 12) return null
    hour = if (meridiem == "pm") hour % 12 + 12 else hour % 12
  } else if (hour > 23) {
    return null
  }
  return timeOfMinutes(hour * 60 + minute)
}

/** The nearest multiple of `step` minutes from midnight, inside `min`..`max`, never past the day's end (`snapTime`). */
internal fun snapTimeOfDay(value: String, step: Int, min: String?, max: String?, round: Int = 0): String? {
  val minutes = timeMinutes(value) ?: return null
  val size = maxOf(1, step)
  val scaled = minutes.toDouble() / size
  var snapped = when {
    round > 0 -> kotlin.math.ceil(scaled)
    round < 0 -> kotlin.math.floor(scaled)
    else -> kotlin.math.round(scaled)
  }.toInt() * size
  val low = min?.let(::timeMinutes)
  val high = max?.let(::timeMinutes)
  if (low != null && high != null && low > high) return null
  if (low != null && snapped < low) snapped = low
  if (high != null && snapped > high) snapped = high
  if (snapped > 1439) snapped = high ?: 1439
  if (snapped < 0) snapped = low ?: 0
  return timeOfMinutes(snapped)
}

/** One arrow press: `direction * step` minutes, or the first time inside the bounds when there is none; clamped (`stepTime`). */
internal fun stepTimeOfDay(value: String?, direction: Int, step: Int, min: String?, max: String?): String? {
  val size = maxOf(1, step)
  val low = min?.let(::timeMinutes)
  val high = max?.let(::timeMinutes)
  if (low != null && high != null && low > high) return null
  val current = value?.let(::timeMinutes)
    ?: return snapTimeOfDay(timeOfMinutes(if (direction > 0) low ?: 0 else high ?: 1439), size, min, max, direction)
  var next = current + direction * size
  if (low != null && next < low) next = low
  if (high != null && next > high) next = high
  return timeOfMinutes(next.coerceIn(0, 1439))
}

/** `.hourFormat("12h")`: how a time is drawn (the spec's `hourFormat`); the value stays 24h. */
@Suppress("EnumEntryName")
enum class HourFormat { _12h, _24h }

/**
 * `TimeField($time)`: Bloom's `TimeField`, a typed hour and minute in `DateChipInput`'s chip — 104 × 38 (`sm` 96 × 32), 10 round,
 * the panel fill, the border taking the primary while it has focus. It keeps its own draft while typing and commits on leaving the
 * field or on the return key (a draft that is not a time goes back to the value); a hardware arrow moves it by `step`, clamped to
 * `min` and `max`. The value is always the 24h `"HH:mm"` (`null` while empty); `hourFormat = "12h"` draws it as `2:30 PM`.
 */
@Composable @androidx.compose.ui.UiComposable
fun TimeField(
  selection: Binding<String?>,
  min: String? = null,
  max: String? = null,
  step: Long = 1L,
  hourFormat: HourFormat = HourFormat._24h,
  size: ControlSize? = null,
  placeholder: String? = null,
  disabled: Boolean = false,
  modifier: Modifier = Modifier,
) {
  val palette = calendarPalette()
  val format = if (hourFormat == HourFormat._12h) "12h" else "24h"
  val small = size == ControlSize.xs || size == ControlSize.sm
  val value = selection.get()?.let(::timeMinutes)?.let(::timeOfMinutes)
  val shown = value?.let { formatTimeOfDay(it, format) } ?: ""
  var text by remember(shown) { mutableStateOf(shown) }
  var focused by remember { mutableStateOf(false) }
  val focusManager = LocalFocusManager.current
  val stepMinutes = step.toInt()
  val write: (String?) -> Unit = { next ->
    text = next?.let { formatTimeOfDay(it, format) } ?: ""
    if (next != value) selection.set(next)
  }
  val commit = {
    if (text.isBlank()) {
      write(null)
    } else {
      val next = parseTimeOfDay(text)?.let { snapTimeOfDay(it, stepMinutes, min, max) }
      if (next == null) text = shown else write(next)
    }
  }
  val shape = RoundedCornerShape(10.dp)
  val color = if (disabled) palette.disabledText else palette.text
  androidx.compose.runtime.CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
    BasicTextField(
      value = text,
      onValueChange = { text = it },
      enabled = !disabled,
      singleLine = true,
      textStyle = inputStyle(if (small) Font.body2Medium else Font.bodyMedium, color),
      cursorBrush = SolidColor(palette.chipBorderFocused),
      keyboardOptions = KeyboardOptions(
        keyboardType = if (format == "12h") KeyboardType.Text else KeyboardType.Number,
        imeAction = ImeAction.Done,
      ),
      keyboardActions = KeyboardActions(onDone = {
        commit()
        focusManager.clearFocus()
      }),
      modifier = modifier
        .size(width = if (small) 96.dp else 104.dp, height = if (small) 32.dp else 38.dp)
        .bloomMaterial(shape, palette.panel)
        .border(1.dp, if (focused) palette.chipBorderFocused else palette.chipBorder, shape)
        .alpha(if (disabled) 0.5f else 1f)
        .onFocusChanged {
          if (focused && !it.isFocused) commit()
          focused = it.isFocused
        }
        .onPreviewKeyEvent { event ->
          if (event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
          val direction = when (event.key) {
            Key.DirectionUp -> 1
            Key.DirectionDown -> -1
            else -> 0
          }
          if (direction == 0) {
            if (event.key == Key.Escape) {
              text = shown
              true
            } else false
          } else {
            stepTimeOfDay(value, direction, stepMinutes, min, max)?.let(write)
            true
          }
        },
      decorationBox = { inner ->
        Box(Modifier.fillMaxSize().padding(horizontal = 8.dp), contentAlignment = Alignment.CenterStart) {
          if (text.isEmpty()) {
            BasicText(
              placeholder ?: if (format == "12h") "--:-- --" else "--:--",
              style = inputStyle(if (small) Font.body2Medium else Font.bodyMedium, palette.secondaryText),
              maxLines = 1,
            )
          }
          inner()
        }
      },
    )
  }
}
