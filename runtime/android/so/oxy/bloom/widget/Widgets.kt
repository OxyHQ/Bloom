// Home-screen widgets on Android (docs/home-screen-widgets.mdx): what every widget of a Bloom app shares, under the
// classes `bloom build android` writes for each one (`<Name>Widget`, `<Name>WidgetReceiver`, and per data function a
// `BloomWidgetGroup` with its two workers).
//
// The shape is the one Mention's own widgets measured their way to (its `modules/mention-widgets`):
//
// - A widget draws only what the store holds. Composing happens while the launcher waits, so the network belongs to the
//   refresh worker alone, and a failed read keeps the last good entry: stale content is what a widget shows offline,
//   a blank one is a broken widget.
// - Nothing is scheduled until a widget is placed, and nothing outlives the last one removed. Widgets that share a data
//   function share one entry, one schedule and one rotation, so removing one of them never stops the others.
// - A rotation (`rotate:`) is a chain of one-time jobs, each appending the next: it steps only while the screen is on (no
//   widget is seen with it off), and with it off it parks, its next step WorkManager's least period away instead of `rotate:`,
//   so the device is not woken every few seconds for a widget nobody sees. It always re-arms, since a chain that ends stays
//   ended until a reboot.
// - The colours are the wallpaper's on Android 12+ (Glance's dynamic theme) and the app's preset below, a day/night
//   pair the launcher switches with the system's scheme.
@file:Suppress("unused")

package so.oxy.bloom.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.util.Log
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.produceState
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.glance.GlanceId
import androidx.glance.GlanceTheme
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.state.GlanceStateDefinition
import androidx.glance.unit.ColorProvider
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.ListenableWorker
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.WorkRequest
import androidx.work.WorkerParameters
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.withContext
import so.oxy.bloom.ui.BloomPresets

private const val TAG = "BloomWidgets"

/** What a widget's process needs before Bloom code runs in it: the app's context and its string catalogs. */
object BloomWidgets {
  @Volatile var context: Context? = null
    private set

  @Volatile private var catalogs = false

  fun prepare(context: Context) {
    val app = context.applicationContext
    this.context = app
    if (!catalogs) {
      synchronized(this) {
        if (!catalogs) {
          // A widget's process may have run no activity: `String(localized:)` reads the same catalogs the app does.
          so.oxy.bloom.std.registerBundledCatalogs(app.assets)
          catalogs = true
        }
      }
    }
  }
}

/** An intent that opens `url` in this app and nowhere else: its route, never a browser or a chooser. */
fun openInApp(context: Context, url: String): Intent =
  Intent(Intent.ACTION_VIEW, Uri.parse(url))
    .setPackage(context.packageName)
    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

// ── The store: each data function's last entry, when it was read, and its rotation's tick ───────────────────────

object BloomWidgetStore {
  private const val FILE = "bloom_widgets"
  private val entries = ConcurrentHashMap<String, MutableStateFlow<String?>>()
  private val ticks = ConcurrentHashMap<String, MutableStateFlow<Long>>()

  private fun prefs(context: Context) = context.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

  /** The entry's JSON as the data function last returned it; null before the first read. */
  fun entry(context: Context, key: String): StateFlow<String?> =
    entries.getOrPut(key) { MutableStateFlow(prefs(context).getString("entry:$key", null)) }

  fun tick(context: Context, key: String): StateFlow<Long> =
    ticks.getOrPut(key) { MutableStateFlow(prefs(context).getLong("tick:$key", 0L)) }

  fun readAt(context: Context, key: String): Long = prefs(context).getLong("readAt:$key", 0L)

  fun save(context: Context, key: String, json: String, at: Long) {
    prefs(context).edit().putString("entry:$key", json).putLong("readAt:$key", at).apply()
    (entry(context, key) as MutableStateFlow).value = json
  }

  fun advance(context: Context, key: String) {
    val next = tick(context, key).value + 1
    prefs(context).edit().putLong("tick:$key", next).apply()
    (tick(context, key) as MutableStateFlow).value = next
  }
}

// ── A data function's widgets, schedule and rotation ────────────────────────────────────────────────────────────

/** The widgets that draw one data function's entry (`bloom.json`'s `data:`), and how often it is read and stepped. */
abstract class BloomWidgetGroup(
  val key: String,
  val refreshMinutes: Long,
  val rotateSeconds: Long,
) {
  abstract val receivers: List<Class<out GlanceAppWidgetReceiver>>
  abstract fun widgets(): List<GlanceAppWidget>
  abstract val refreshWorker: Class<out ListenableWorker>
  abstract val advanceWorker: Class<out ListenableWorker>

  /** Runs the data function and encodes what it returned. Throws what it throws. */
  abstract suspend fun load(): String

  private val periodic get() = "bloom-widget-$key-periodic"
  private val immediate get() = "bloom-widget-$key-now"
  private val rotation get() = "bloom-widget-$key-rotate"

  /** Whether any widget of this group is on a home screen: asked of the system synchronously, as a receiver needs. */
  fun anyPlaced(context: Context): Boolean {
    val manager = AppWidgetManager.getInstance(context) ?: return false
    return receivers.any { manager.getAppWidgetIds(ComponentName(context, it)).isNotEmpty() }
  }

  /** Every placed widget drawn again from the store. */
  suspend fun redraw(context: Context) {
    for (widget in widgets()) widget.updateAll(context)
  }

  private val network = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

  /** The periodic read, or the one already scheduled (`KEEP`: a repeat from every `onUpdate` never restarts its period). */
  fun ensureScheduled(context: Context) {
    val minutes = refreshMinutes.coerceAtLeast(15)
    val request = PeriodicWorkRequest.Builder(refreshWorker, minutes, TimeUnit.MINUTES, minutes / 3, TimeUnit.MINUTES)
      .setConstraints(network)
      .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, WorkRequest.MIN_BACKOFF_MILLIS, TimeUnit.MILLISECONDS)
      .build()
    WorkManager.getInstance(context).enqueueUniquePeriodicWork(periodic, ExistingPeriodicWorkPolicy.KEEP, request)
  }

  /** A read now: a widget was just placed, or has nothing to draw (`REPLACE` folds a burst into one). */
  fun refreshNow(context: Context) {
    val request = OneTimeWorkRequest.Builder(refreshWorker)
      .setConstraints(network)
      .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, WorkRequest.MIN_BACKOFF_MILLIS, TimeUnit.MILLISECONDS)
      .build()
    WorkManager.getInstance(context).enqueueUniqueWork(immediate, ExistingWorkPolicy.REPLACE, request)
  }

  /**
   * The rotation's next step, `delaySeconds` from now (`rotate:`). `KEEP` from every caller but the step itself, so a burst of
   * updates never forks the chain or keeps resetting its delay. The step appends its successor (`APPEND_OR_REPLACE`): it is still
   * running, so `KEEP` would drop the next and `REPLACE` cancelled the step itself, every `rotate:` seconds, forever. No network,
   * since a step reads the entry already stored.
   */
  fun ensureRotation(context: Context, next: Boolean = false, delaySeconds: Long = rotateSeconds) {
    if (rotateSeconds <= 0) return
    val request = OneTimeWorkRequest.Builder(advanceWorker).setInitialDelay(delaySeconds, TimeUnit.SECONDS).build()
    WorkManager.getInstance(context)
      .enqueueUniqueWork(rotation, if (next) ExistingWorkPolicy.APPEND_OR_REPLACE else ExistingWorkPolicy.KEEP, request)
  }

  /** The last widget is gone: nothing of it keeps running. */
  fun cancel(context: Context) {
    val work = WorkManager.getInstance(context)
    work.cancelUniqueWork(periodic)
    work.cancelUniqueWork(immediate)
    work.cancelUniqueWork(rotation)
  }
}

/** Reads a group's data function into the store and draws its widgets. */
abstract class BloomWidgetRefreshWorker(context: Context, parameters: WorkerParameters) :
  CoroutineWorker(context, parameters) {
  abstract val group: BloomWidgetGroup

  override suspend fun doWork(): Result {
    val context = applicationContext
    // A run queued before the last widget was removed reads nothing.
    if (!group.anyPlaced(context)) return Result.success()
    BloomWidgets.prepare(context)
    val held = BloomWidgetStore.entry(context, group.key).value
    val outcome = try {
      // The app's Bloom code runs where it runs in the app (its `@MainActor` session, its requests).
      val json = withContext(Dispatchers.Main) { group.load() }
      BloomWidgetStore.save(context, group.key, json, System.currentTimeMillis())
      Log.i(TAG, "${group.key}: read")
      Result.success()
    } catch (cancelled: CancellationException) {
      throw cancelled
    } catch (failure: Throwable) {
      // The last good entry stays. Only a widget with nothing to draw tries again before the next period.
      Log.w(TAG, "${group.key}: not read; keeping the last entry", failure)
      if (held == null && runAttemptCount < 2) Result.retry() else Result.success()
    }
    group.redraw(context)
    // The rotation's second way back: a chain that ended (a dropped job, an update) starts again at the next read.
    group.ensureRotation(context)
    return outcome
  }
}

/** How long a rotation parked with the screen off waits for its next look: WorkManager's least period (15 minutes). */
private val PARKED_ROTATION_SECONDS = TimeUnit.MILLISECONDS.toSeconds(PeriodicWorkRequest.MIN_PERIODIC_INTERVAL_MILLIS)

/** One step of a group's rotation, then the next queued. */
abstract class BloomWidgetAdvanceWorker(context: Context, parameters: WorkerParameters) :
  CoroutineWorker(context, parameters) {
  abstract val group: BloomWidgetGroup

  override suspend fun doWork(): Result {
    val context = applicationContext
    if (!group.anyPlaced(context)) return Result.success()
    BloomWidgets.prepare(context)
    // No widget is seen with the screen off: it neither steps nor draws (Glance's session ends with no update), and it parks,
    // re-armed a period away rather than every `rotate:` seconds (a chain that stops stays stopped).
    val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
    if (power?.isInteractive != true) {
      group.ensureRotation(context, next = true, delaySeconds = PARKED_ROTATION_SECONDS)
      return Result.success()
    }
    BloomWidgetStore.advance(context, group.key)
    group.redraw(context)
    group.ensureRotation(context, next = true)
    return Result.success()
  }
}

/** The manifest's provider of one widget: where its group's schedule starts and stops. */
abstract class BloomWidgetReceiver : GlanceAppWidgetReceiver() {
  abstract val group: BloomWidgetGroup

  override fun onEnabled(context: Context) {
    super.onEnabled(context)
    group.ensureScheduled(context)
    group.ensureRotation(context)
    group.refreshNow(context)
  }

  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    super.onUpdate(context, appWidgetManager, appWidgetIds)
    // `onEnabled` fires once, ever: a lost schedule (cleared data, a restore) comes back here.
    group.ensureScheduled(context)
    group.ensureRotation(context)
    if (BloomWidgetStore.entry(context, group.key).value == null) group.refreshNow(context)
  }

  override fun onDisabled(context: Context) {
    super.onDisabled(context)
    // This provider's last widget; the group's others may still be placed.
    if (!group.anyPlaced(context)) group.cancel(context)
  }
}

/** One widget: its group's entry drawn by the app's view at the size the launcher gives it. */
abstract class BloomGlanceWidget : GlanceAppWidget() {
  abstract val group: BloomWidgetGroup

  /** The preset its colours come from where there are no wallpaper colours. */
  open val colorPreset: String = "blue"

  /** Whether it takes the wallpaper's colours on Android 12+. */
  open val dynamicColors: Boolean = true

  /** The exact size, not the largest declared one under it: a widget's layout is arithmetic on its height. */
  override val sizeMode: SizeMode = SizeMode.Exact

  /** No state per widget: every widget of a group draws the group's one entry. */
  override val stateDefinition: GlanceStateDefinition<*>? = null

  @Composable
  abstract fun Content(entry: String?, width: Double, height: Double, tick: Long, fontScale: Double)

  override suspend fun provideGlance(context: Context, id: GlanceId) {
    BloomWidgets.prepare(context)
    val entries = BloomWidgetStore.entry(context, group.key)
    val ticks = BloomWidgetStore.tick(context, group.key)
    provideContent {
      val entry by entries.collectAsState()
      val tick by ticks.collectAsState()
      val size = LocalSize.current
      val fontScale = LocalContext.current.resources.configuration.fontScale.toDouble()
      BloomWidgetTheme(colorPreset, dynamicColors) {
        // Drawn afresh for each entry, size and tick: a stack's gaps count its children as they are composed.
        key(entry, tick, size) {
          Content(entry, size.width.value.toDouble(), size.height.value.toDouble(), tick, fontScale)
        }
      }
    }
  }
}

// ── The colours ─────────────────────────────────────────────────────────────────────────────────────────────────

/** A role's colour: Glance's dynamic theme on Android 12+, else the preset's light and dark. */
class WidgetPalette(private val preset: String, private val dynamic: Boolean) {
  private val light = BloomPresets.palette(preset, false) ?: BloomPresets.palette("blue", false)
  private val dark = BloomPresets.palette(preset, true) ?: BloomPresets.palette("blue", true)

  fun preset(field: String): ColorProvider {
    val day = light?.argbOf(field) ?: 0xFF000000
    val night = dark?.argbOf(field) ?: 0xFFFFFFFF
    return androidx.glance.color.ColorProvider(day = Color(day), night = Color(night))
  }

  val wallpaper: Boolean get() = dynamic && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
}

val LocalWidgetPalette = staticCompositionLocalOf { WidgetPalette("blue", true) }

@Composable
fun BloomWidgetTheme(preset: String, dynamic: Boolean, content: @Composable () -> Unit) {
  val palette = WidgetPalette(preset, dynamic)
  CompositionLocalProvider(LocalWidgetPalette provides palette) {
    if (palette.wallpaper) GlanceTheme(content = content) else content()
  }
}

/** A role: its Material role where the wallpaper colours the widget, else the preset's field of that name. */
@Composable
private fun role(field: String, material: (androidx.glance.color.ColorProviders) -> ColorProvider?): ColorProvider {
  val palette = LocalWidgetPalette.current
  if (palette.wallpaper) material(GlanceTheme.colors)?.let { return it }
  return palette.preset(field)
}

/** The theme's roles, as BloomUI's `Colors` names them (`.foreground(.muted)`, `.background(.primarySubtle)`). */
object Colors {
  val foreground: ColorProvider @Composable get() = role("foreground") { it.onSurface }
  val muted: ColorProvider @Composable get() = role("mutedForeground") { it.onSurfaceVariant }
  val textTertiary: ColorProvider @Composable get() = role("faintForeground") { it.outline }
  val primary: ColorProvider @Composable get() = role("primary") { it.primary }
  val primaryText: ColorProvider @Composable get() = role("primaryText") { it.onPrimaryContainer }
  val onPrimary: ColorProvider @Composable get() = role("primaryForeground") { it.onPrimary }
  val primarySubtle: ColorProvider @Composable get() = role("primarySubtle") { it.primaryContainer }
  val secondary: ColorProvider @Composable get() = role("secondary") { it.secondary }
  val onSecondary: ColorProvider @Composable get() = role("secondaryForeground") { it.onSecondary }
  val secondarySubtle: ColorProvider @Composable get() = role("secondarySubtle") { it.secondaryContainer }
  val secondaryText: ColorProvider @Composable get() = role("secondaryText") { it.onSecondaryContainer }
  val tertiary: ColorProvider @Composable get() = role("tertiary") { it.tertiary }
  val onTertiary: ColorProvider @Composable get() = role("tertiaryForeground") { it.onTertiary }
  val tertiarySubtle: ColorProvider @Composable get() = role("tertiarySubtle") { it.tertiaryContainer }
  val tertiaryText: ColorProvider @Composable get() = role("tertiaryText") { it.onTertiaryContainer }
  /** The widget's own fill: Material's `widgetBackground`. */
  val background: ColorProvider @Composable get() = role("background") { it.widgetBackground }
  val surface: ColorProvider @Composable get() = role("surface") { it.surface }
  val onSurface: ColorProvider @Composable get() = role("surfaceForeground") { it.onSurface }
  val popover: ColorProvider @Composable get() = role("popover") { it.surface }
  val card: ColorProvider @Composable get() = role("card") { it.surfaceVariant }
  val mutedFill: ColorProvider @Composable get() = role("muted") { it.surfaceVariant }
  val accent: ColorProvider @Composable get() = role("accent") { it.secondaryContainer }
  val border: ColorProvider @Composable get() = role("border") { it.outline }
  val input: ColorProvider @Composable get() = role("input") { it.outline }
  val error: ColorProvider @Composable get() = role("error") { it.error }
  val onError: ColorProvider @Composable get() = role("errorForeground") { it.onError }
  val errorSubtle: ColorProvider @Composable get() = role("errorSubtle") { it.errorContainer }
  val errorText: ColorProvider @Composable get() = role("errorText") { it.onErrorContainer }
  val destructive: ColorProvider @Composable get() = role("destructive") { it.error }
  val success: ColorProvider @Composable get() = role("success") { null }
  val successText: ColorProvider @Composable get() = role("successText") { null }
  val warning: ColorProvider @Composable get() = role("warning") { null }
  val warningText: ColorProvider @Composable get() = role("warningText") { null }
  val info: ColorProvider @Composable get() = role("info") { null }
  val infoText: ColorProvider @Composable get() = role("infoText") { null }
  val white: ColorProvider get() = androidx.glance.unit.ColorProvider(Color.White)
  val black: ColorProvider get() = androidx.glance.unit.ColorProvider(Color.Black)
  val transparent: ColorProvider get() = androidx.glance.unit.ColorProvider(Color.Transparent)
}

/**
 * A role at an opacity (`.background("black/55")`, a scrim over a picture): the colour the launcher would draw, in the
 * light and the dark scheme, with that alpha.
 */
fun ColorProvider.copy(alpha: Float): ColorProvider {
  if (this is androidx.glance.unit.FixedColorProvider) return androidx.glance.unit.ColorProvider(color.copy(alpha = alpha))
  val context = BloomWidgets.context ?: return this
  fun inScheme(night: Boolean): Color {
    val configuration = android.content.res.Configuration(context.resources.configuration)
    configuration.uiMode = (configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK.inv()) or
      (if (night) android.content.res.Configuration.UI_MODE_NIGHT_YES else android.content.res.Configuration.UI_MODE_NIGHT_NO)
    return getColor(context.createConfigurationContext(configuration)).copy(alpha = alpha)
  }
  return androidx.glance.color.ColorProvider(day = inScheme(false), night = inScheme(true))
}

// ── The pictures ────────────────────────────────────────────────────────────────────────────────────────────────

/** The longest side a widget's picture is decoded at: a widget's whole update travels in one bounded parcel. */
private const val MAX_PICTURE = 512

private object WidgetPictures {
  private val decoded = object : android.util.LruCache<String, Bitmap>(8 * 1024 * 1024) {
    override fun sizeOf(key: String, value: Bitmap) = value.byteCount
  }

  fun dir(context: Context) = File(context.cacheDir, "bloom-widget-images").apply { mkdirs() }

  fun file(context: Context, url: String): File {
    val digest = MessageDigest.getInstance("SHA-1").digest(url.toByteArray())
    return File(dir(context), digest.joinToString("") { "%02x".format(it) })
  }

  /** What is on hand now: a resource of the app, or a picture already in the cache. */
  fun cached(context: Context, source: String): Bitmap? {
    decoded.get(source)?.let { return it }
    val bitmap = if (source.startsWith("https://") || source.startsWith("http://")) {
      file(context, source).takeIf { it.isFile }?.let { decode(it.readBytes()) }
    } else {
      resource(context, source)
    } ?: return null
    decoded.put(source, bitmap)
    return bitmap
  }

  private fun resource(context: Context, name: String): Bitmap? {
    for (ext in listOf("png", "webp", "jpg", "jpeg")) {
      val bytes = runCatching { context.assets.open("resources/$name.$ext").use { it.readBytes() } }.getOrNull()
      if (bytes != null) return decode(bytes)
    }
    return null
  }

  private fun decode(bytes: ByteArray): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_PICTURE) sample *= 2
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
  }

  /** Reads `url` into the cache; true once it is there. A picture that does not come costs its frame, never the widget. */
  suspend fun download(context: Context, url: String): Boolean = withContext(Dispatchers.IO) {
    val target = file(context, url)
    if (target.isFile) return@withContext true
    runCatching {
      val connection = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = 10_000
        readTimeout = 15_000
      }
      try {
        if (connection.responseCode != HttpURLConnection.HTTP_OK) return@runCatching false
        val partial = File(target.path + ".part")
        connection.inputStream.use { input -> partial.outputStream().use { input.copyTo(it) } }
        partial.renameTo(target)
      } finally {
        connection.disconnect()
      }
    }.getOrDefault(false)
  }
}

/** The picture `source` names: at once when it is on hand, else once it has been read into the cache. */
@Composable
internal fun rememberWidgetBitmap(context: Context, source: String): Bitmap? {
  if (source.isEmpty()) return null
  val now = WidgetPictures.cached(context, source)
  if (now != null || !(source.startsWith("https://") || source.startsWith("http://"))) return now
  val later by produceState<Bitmap?>(initialValue = null, source) {
    if (WidgetPictures.download(context, source)) value = WidgetPictures.cached(context, source)
  }
  return later
}
