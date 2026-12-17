// `stdlib/Bloom/DeviceCalendar.bloom`'s externs for the kotlin-compose backend: the events of every calendar on the device through the
// app's `ContentResolver` (`CalendarContract.Instances`, so a repeating event is each time it happens in the range). The permission is
// asked by `DeviceCalendar.bloom` (`Permissions.request(.calendar)`) before `calendarEvents`, which only checks it. The answer is the
// module's strings: `ok` then six strings an event (title, start and end in ms since 1970, `1` all day, location, calendar's name), in
// the order they start; or `denied` alone.
package so.oxy.bloom.std

import android.Manifest
import android.content.ContentUris
import android.content.pm.PackageManager
import android.provider.CalendarContract
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal fun calendarAvailable(): Boolean = true

internal suspend fun calendarEvents(fromMs: Double, toMs: Double, limit: Long): List<String> = withContext(Dispatchers.IO) {
  val context = BloomPlatform.context
  if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CALENDAR) != PackageManager.PERMISSION_GRANTED) {
    return@withContext listOf("denied")
  }
  val range = CalendarContract.Instances.CONTENT_URI.buildUpon()
  ContentUris.appendId(range, fromMs.toLong())
  ContentUris.appendId(range, toMs.toLong())
  val out = mutableListOf("ok")
  var count = 0L
  context.contentResolver.query(
    range.build(),
    arrayOf(
      CalendarContract.Instances.TITLE,
      CalendarContract.Instances.BEGIN,
      CalendarContract.Instances.END,
      CalendarContract.Instances.ALL_DAY,
      CalendarContract.Instances.EVENT_LOCATION,
      CalendarContract.Instances.CALENDAR_DISPLAY_NAME,
    ),
    null,
    null,
    "${CalendarContract.Instances.BEGIN} ASC",
  )?.use { rows ->
    while (rows.moveToNext() && count < limit) {
      out.add(rows.getString(0) ?: "")
      out.add(rows.getLong(1).toString())
      out.add(rows.getLong(2).toString())
      out.add(if (rows.getInt(3) != 0) "1" else "0")
      out.add(rows.getString(4) ?: "")
      out.add(rows.getString(5) ?: "")
      count++
    }
  }
  out
}
