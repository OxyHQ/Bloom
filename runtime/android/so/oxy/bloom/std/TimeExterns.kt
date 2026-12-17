// `stdlib/Bloom/Time.bloom`'s externs for the kotlin-compose backend, under their Bloom names;
// the rest of Time.bloom (`extension Date`, `Duration`, `ContinuousClock`, `Calendar`) is Bloom,
// compiled through the backend. Formatting goes through `android.icu`, which is what Hermes'
// `Intl` uses on Android, so a date reads the same in a Compose island as in React Native.
package so.oxy.bloom.std

import androidx.compose.runtime.Immutable

/** Bloom's built-in `Date`: an instant, in milliseconds since 1970-01-01T00:00:00Z, ordered by time (`from <= now`). */
@Immutable
data class Date(val milliseconds: Double) : Comparable<Date> {
  override fun compareTo(other: Date): Int = milliseconds.compareTo(other.milliseconds)
}

internal fun dateNow(): Date = Date(System.currentTimeMillis().toDouble())

internal fun dateOfMs(ms: Double): Date = Date(ms)

internal fun msOfDate(date: Date): Double = date.milliseconds

internal fun nowMs(): Double = System.currentTimeMillis().toDouble()

/** A monotonic clock, in milliseconds. */
internal fun monotonicMs(): Double = System.nanoTime() / 1_000_000.0

/** Milliseconds since 1970 for an ISO 8601 date-time or date, as `Date.parse` reads them. */
internal fun parseISO(s: String): Double? =
  runCatching { java.time.OffsetDateTime.parse(s).toInstant().toEpochMilli().toDouble() }
    .recoverCatching { java.time.Instant.parse(s).toEpochMilli().toDouble() }
    .recoverCatching {
      // No offset: a date-time is local time, a bare date UTC (ECMAScript's rule).
      java.time.LocalDateTime.parse(s).atZone(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli().toDouble()
    }
    .recoverCatching { java.time.LocalDate.parse(s).atStartOfDay(java.time.ZoneOffset.UTC).toInstant().toEpochMilli().toDouble() }
    .getOrNull()

private val isoFormat =
  java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(java.time.ZoneOffset.UTC)

/** `toISOString`: UTC, with milliseconds. */
internal fun isoString(ms: Double): String = isoFormat.format(java.time.Instant.ofEpochMilli(ms.toLong()))

private fun uLocale(locale: String): android.icu.util.ULocale =
  android.icu.util.ULocale.forLanguageTag(formattingLocale(locale))

private fun zone(timeZone: String): android.icu.util.TimeZone =
  if (timeZone.isEmpty()) android.icu.util.TimeZone.getDefault() else android.icu.util.TimeZone.getTimeZone(timeZone)

private fun icuStyle(style: String): Int =
  when (style) {
    "full" -> android.icu.text.DateFormat.FULL
    "long" -> android.icu.text.DateFormat.LONG
    "medium" -> android.icu.text.DateFormat.MEDIUM
    "short" -> android.icu.text.DateFormat.SHORT
    else -> android.icu.text.DateFormat.NONE
  }

/** `Intl.DateTimeFormat` with `dateStyle` / `timeStyle` (`"numeric"`: the full-year numeric date). */
internal fun formatDate(ms: Double, locale: String, date: String, time: String, timeZone: String): String {
  val l = uLocale(locale)
  val format =
    if (date == "numeric") {
      var skeleton = "yMd"
      if (time != "omitted") {
        skeleton += "jmm"
        if (time != "short") skeleton += "ss"
        if (time == "long") skeleton += "z"
      }
      android.icu.text.DateFormat.getInstanceForSkeleton(skeleton, l)
    } else {
      android.icu.text.DateFormat.getDateTimeInstance(icuStyle(date), icuStyle(time), l)
    }
  format.timeZone = zone(timeZone)
  return format.format(java.util.Date(ms.toLong()))
}

/**
 * `Intl.DateTimeFormat` with fields (`year: "numeric"`, `month: "short"`, …), as an ICU skeleton, as
 * runtime.ts's `formatDateFields` reads them: `locale` (`DateFormat.locale(_:)`) over the `locale`
 * argument when it names one, `hourCycle` (`h11`/`h12`/`h23`/`h24`) as the hour's letter
 * (`K`/`h`/`H`/`k`, else the locale's `j`), and `amPM: "omitted"` as the pattern with no day period
 * nor the space that set it apart.
 */
internal fun formatDateFields(ms: Double, locale: String, options: Map<String, String>, timeZone: String): String {
  val skeleton = StringBuilder()
  fun digits(field: Char, style: String?) {
    when (style) {
      null -> {}
      "2-digit" -> skeleton.append(field).append(field)
      else -> skeleton.append(field)
    }
  }
  fun names(field: Char, style: String?) {
    when (style) {
      null -> {}
      "numeric" -> skeleton.append(field)
      "2-digit" -> skeleton.append(field).append(field)
      "short" -> skeleton.append(field.toString().repeat(3))
      "long" -> skeleton.append(field.toString().repeat(4))
      "narrow" -> skeleton.append(field.toString().repeat(5))
    }
  }
  val hour =
    when (options["hourCycle"]) {
      "h11" -> 'K'
      "h12" -> 'h'
      "h23" -> 'H'
      "h24" -> 'k'
      else -> 'j'
    }
  names('E', options["weekday"]?.let { if (it == "numeric" || it == "2-digit") "short" else it })
  digits('y', options["year"])
  names('M', options["month"])
  digits('d', options["day"])
  digits(hour, options["hour"])
  digits('m', options["minute"])
  digits('s', options["second"])
  // Intl with no field options writes the numeric date; a zone's name alone does not change that.
  if (skeleton.isEmpty()) skeleton.append("yMd")
  skeleton.append(zoneSkeleton(options["timeZoneName"]))
  val l = uLocale(options["locale"]?.takeIf { it.isNotEmpty() } ?: locale)
  // A two-digit hour keeps its width ("06:30 PM", as Intl writes it); ICU's best pattern narrows it.
  val match = if (options["hour"] == "2-digit") android.icu.text.DateTimePatternGenerator.MATCH_HOUR_FIELD_LENGTH else 0
  var pattern = android.icu.text.DateTimePatternGenerator.getInstance(l).getBestPattern(skeleton.toString(), match)
  // ICU picks the locale's own hour letter for `h`/`K`; Intl's `hourCycle` overrides it, as V8 does.
  if (hour != 'j') pattern = withHourLetter(pattern, hour)
  if (options["amPM"] == "omitted" || hour == 'H' || hour == 'k') pattern = withoutDayPeriod(pattern)
  val format = android.icu.text.SimpleDateFormat(pattern, l)
  format.timeZone = zone(timeZone)
  return format.format(java.util.Date(ms.toLong()))
}

/**
 * The skeleton letters of Intl's `timeZoneName` (`DateFormat.timeZone(_:)`): the specific name (`z`, `zzzz`: "CEST"), the
 * generic one (`v`, `vvvv`: "CET") or the GMT offset (`O`, `OOOO`: "GMT+2"), as V8 asks ICU for them; none for no name.
 */
internal fun zoneSkeleton(name: String?): String =
  when (name) {
    "short" -> "z"
    "long" -> "zzzz"
    "shortGeneric" -> "v"
    "longGeneric" -> "vvvv"
    "shortOffset" -> "O"
    "longOffset" -> "OOOO"
    else -> ""
  }

/** An ICU pattern with every hour field (`h`, `H`, `k`, `K`) written with `letter`; quoted text kept. */
internal fun withHourLetter(pattern: String, letter: Char): String {
  var quoted = false
  return pattern.map { c ->
    if (c == '\'') quoted = !quoted
    if (!quoted && (c == 'h' || c == 'H' || c == 'k' || c == 'K')) letter else c
  }.joinToString("")
}

/**
 * An ICU pattern without its day period (`a`, `b`, `B`) and the whitespace that set it apart
 * ("h:mm a" is "h:mm", "a h:mm" is "h:mm"); quoted text is kept as it is.
 */
internal fun withoutDayPeriod(pattern: String): String {
  val out = StringBuilder()
  var quoted = false
  var i = 0
  while (i < pattern.length) {
    val c = pattern[i]
    if (c == '\'') {
      quoted = !quoted
      out.append(c)
    } else if (!quoted && (c == 'a' || c == 'b' || c == 'B')) {
      // The period and the spaces after it; the spaces before it go below.
      while (i + 1 < pattern.length && pattern[i + 1] == c) i++
      while (i + 1 < pattern.length && pattern[i + 1].isWhitespace()) i++
      while (out.isNotEmpty() && out.last().isWhitespace()) out.setLength(out.length - 1)
    } else {
      out.append(c)
    }
    i++
  }
  return out.toString().trim()
}

/** `Intl.RelativeTimeFormat` (`numeric: "auto"`): "in 3 minutes", "yesterday". */
internal fun formatRelative(value: Double, unit: String, locale: String, style: String): String =
  relativeFormat(value, unit, locale, style, numeric = false)

/** `Intl.RelativeTimeFormat` (`numeric: "always"`): "1 day ago", never "yesterday". */
internal fun formatRelativeNumeric(value: Double, unit: String, locale: String, style: String): String =
  relativeFormat(value, unit, locale, style, numeric = true)

private fun relativeFormat(value: Double, unit: String, locale: String, style: String, numeric: Boolean): String {
  val icuStyle =
    when (style) {
      "short" -> android.icu.text.RelativeDateTimeFormatter.Style.SHORT
      "narrow" -> android.icu.text.RelativeDateTimeFormatter.Style.NARROW
      else -> android.icu.text.RelativeDateTimeFormatter.Style.LONG
    }
  val f =
    android.icu.text.RelativeDateTimeFormatter.getInstance(
      uLocale(locale),
      null,
      icuStyle,
      android.icu.text.DisplayContext.CAPITALIZATION_NONE,
    )
  val u =
    when (unit) {
      "second" -> android.icu.text.RelativeDateTimeFormatter.RelativeDateTimeUnit.SECOND
      "minute" -> android.icu.text.RelativeDateTimeFormatter.RelativeDateTimeUnit.MINUTE
      "hour" -> android.icu.text.RelativeDateTimeFormatter.RelativeDateTimeUnit.HOUR
      "day" -> android.icu.text.RelativeDateTimeFormatter.RelativeDateTimeUnit.DAY
      "week" -> android.icu.text.RelativeDateTimeFormatter.RelativeDateTimeUnit.WEEK
      "month" -> android.icu.text.RelativeDateTimeFormatter.RelativeDateTimeUnit.MONTH
      else -> android.icu.text.RelativeDateTimeFormatter.RelativeDateTimeUnit.YEAR
    }
  // API 28+ (every device Bloom's Compose islands run on supports it; minSdk 26 reads numerically).
  if (android.os.Build.VERSION.SDK_INT >= 28) return if (numeric) f.formatNumeric(value, u) else f.format(value, u)
  return "${value.toLong()} $unit"
}

/** The calendar fields of `ms`, in the device's time zone (UTC with `utc`); weekday 1 is Sunday. */
internal fun dateParts(ms: Double, utc: Boolean): DateComponents {
  val zone = if (utc) java.time.ZoneOffset.UTC else java.time.ZoneId.systemDefault()
  val t = java.time.Instant.ofEpochMilli(ms.toLong()).atZone(zone)
  return DateComponents(
    t.year.toLong(),
    t.monthValue.toLong(),
    t.dayOfMonth.toLong(),
    t.hour.toLong(),
    t.minute.toLong(),
    t.second.toLong(),
    (t.dayOfWeek.value % 7 + 1).toLong(),
  )
}

internal fun sameCalendarDay(a: Date, b: Date, utc: Boolean): Boolean {
  val zone = if (utc) java.time.ZoneOffset.UTC else java.time.ZoneId.systemDefault()
  return java.time.Instant.ofEpochMilli(a.milliseconds.toLong()).atZone(zone).toLocalDate() ==
    java.time.Instant.ofEpochMilli(b.milliseconds.toLong()).atZone(zone).toLocalDate()
}

internal fun dateFromParts(year: Long, month: Long, day: Long, hour: Long, minute: Long, second: Long, utc: Boolean): Double {
  val zone = if (utc) java.time.ZoneOffset.UTC else java.time.ZoneId.systemDefault()
  // JavaScript's `Date` rolls over out-of-range fields (month 13 is next January).
  val t =
    java.time.LocalDateTime.of(year.toInt(), 1, 1, 0, 0, 0)
      .plusMonths(month - 1)
      .plusDays(day - 1)
      .plusHours(hour)
      .plusMinutes(minute)
      .plusSeconds(second)
  return t.atZone(zone).toInstant().toEpochMilli().toDouble()
}

internal fun currentTimeZone(): String = java.util.TimeZone.getDefault().id
