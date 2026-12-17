// The JVM's stand-ins for what the standard library's JSON closure (Time.bloom, Localization.bloom)
// reaches through `android.icu` and Compose state on Android (TimeExterns.kt,
// LocalizationExterns.kt): `java.time`, no catalogs, English plurals. Only the codable program
// compiles it; its JSON formats no date and localizes nothing.
@file:Suppress("unused", "UNUSED_PARAMETER")

package so.oxy.bloom.std

/** Bloom's built-in `Date`: an instant, in milliseconds since 1970-01-01T00:00:00Z. */
data class Date(val milliseconds: Double)

internal fun dateNow(): Date = Date(System.currentTimeMillis().toDouble())

internal fun dateOfMs(ms: Double): Date = Date(ms)

internal fun msOfDate(date: Date): Double = date.milliseconds

internal fun nowMs(): Double = System.currentTimeMillis().toDouble()

internal fun monotonicMs(): Double = System.nanoTime() / 1_000_000.0

internal fun parseISO(s: String): Double? =
  runCatching { java.time.OffsetDateTime.parse(s).toInstant().toEpochMilli().toDouble() }
    .recoverCatching { java.time.Instant.parse(s).toEpochMilli().toDouble() }
    .getOrNull()

private val isoFormat =
  java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(java.time.ZoneOffset.UTC)

internal fun isoString(ms: Double): String = isoFormat.format(java.time.Instant.ofEpochMilli(ms.toLong()))

internal fun formatDate(ms: Double, locale: String, date: String, time: String, timeZone: String): String = isoString(ms)

internal fun formatDateFields(ms: Double, locale: String, options: Map<String, String>, timeZone: String): String = isoString(ms)

internal fun formatRelative(value: Double, unit: String, locale: String, style: String): String = "${value.toLong()} $unit"

internal fun formatRelativeNumeric(value: Double, unit: String, locale: String, style: String): String = "${value.toLong()} $unit"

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
  val t = java.time.LocalDateTime.of(year.toInt(), month.toInt(), day.toInt(), hour.toInt(), minute.toInt(), second.toInt())
  return t.atZone(zone).toInstant().toEpochMilli().toDouble()
}

internal fun currentTimeZone(): String = java.util.TimeZone.getDefault().id

private var preferred: String? = null

internal fun useLocaleIdentifier(): String = preferredLocale()

internal fun registerCatalog(locale: String, catalog: JSONValue) {}

internal fun setPreferredLocale(locale: String) {
  preferred = locale.ifEmpty { null }
}

internal fun preferredLocale(): String = preferred ?: "en"

/** LocalizationExterns.kt's: a locale tag, or the preferred one when it is empty (Externs.kt's compareStrings reads it). */
internal fun formattingLocale(tag: String): String = tag.ifEmpty { preferredLocale() }

internal fun localize(
  key: String,
  args: Map<String, String>,
  count: Double?,
  locale: String?,
  defaultValue: String? = null,
): String = defaultValue ?: key

internal fun pluralCategoryOf(n: Double, locale: String): String = if (n == 1.0) "one" else "other"

internal fun regionNameOf(code: String, locale: String): String? = null
internal fun currencyNameOf(code: String, locale: String): String? = null
