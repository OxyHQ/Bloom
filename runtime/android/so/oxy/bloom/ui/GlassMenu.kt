package so.oxy.bloom.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCompositionContext
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.input.pointer.PointerEventPass
import kotlinx.coroutines.withTimeoutOrNull
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.isSpecified
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import so.oxy.bloom.glassmenu.render.GlassTokens
import so.oxy.bloom.glassmenu.GlassMenuEvents
import so.oxy.bloom.glassmenu.GlassMorphSource
import so.oxy.bloom.glassmenu.GlassMenuAnchorFrame
import so.oxy.bloom.glassmenu.records.GlassMenuConfigRecord
import so.oxy.bloom.glassmenu.records.GlassMenuItem
import so.oxy.bloom.glassmenu.records.GlassMenuLook
import so.oxy.bloom.glassmenu.content.GlassHostHooks
import so.oxy.bloom.glassmenu.records.GlassTriggerConfigRecord
import so.oxy.bloom.std.Binding

/** The pressed segment is still the interactive anchor. The joined group's own coordinates and
 * alpha supply the visual transition, even when another view declares the menu inside it. */
internal class MenuSurface : GlassMorphSource {
  private var coordinates: LayoutCoordinates? = null
  override var opacity by mutableFloatStateOf(1f)

  fun attach(modifier: Modifier) = modifier
    .onGloballyPositioned { coordinates = it }
    .graphicsLayer { alpha = opacity }

  override fun boundsOnScreen(out: android.graphics.RectF): Boolean {
    val layout = coordinates?.takeIf { it.isAttached } ?: return false
    val start = layout.localToScreen(Offset.Zero)
    val end = layout.localToScreen(Offset(layout.size.width.toFloat(), layout.size.height.toFloat()))
    if (!start.isSpecified || !end.isSpecified) return false
    out.set(start.x, start.y, end.x, end.y)
    return !out.isEmpty
  }
}

internal val LocalMenuSurface = staticCompositionLocalOf<MenuSurface?> { null }

/**
 * The glass menu of Bloom's engine (`GlassMenuOverlay`: the panel that grows out of its trigger with the lens's refraction and
 * jelly, the checked row, the submenus, Back) as the host's `Menu`. The trigger is Compose, held in a view the engine anchors
 * to ([GlassMenuAnchorFrame]); the rows are the menu's own `Item`s, read as data: the menu's content is composed once with a
 * [MenuCollector] in scope, and an `Item`, a `Section` or a divider draws nothing but registers its row.
 */

/** One row of a menu as its `Item` (or `Section`, or divider) wrote it, with the action it runs. */
internal class MenuRow(
  val title: String,
  val icon: IconData? = null,
  val subtitle: String? = null,
  val destructive: Boolean = false,
  val disabled: Boolean = false,
  val keepOpen: Boolean = false,
  val checked: Boolean? = null,
  val heading: Boolean = false,
  val separator: Boolean = false,
  /** The rows a submenu opens; null for a row that is not one. */
  val children: List<MenuRow>? = null,
  /** A person's or a workspace's picture in the glyph's place (`.avatar(…)`), and its silhouette. */
  val avatar: DestinationAvatar? = null,
  val avatarShape: AvatarShape? = null,
  /** A view of the app in the glyph's place (`.leadingView(…)`): drawn as the row's picture is, over it. */
  val leading: (@Composable () -> Unit)? = null,
  val press: () -> Unit = {},
) {
  /** The child of the anchor's icon host the engine draws in the glyph's place, when the row has a picture ([assignFaces]). */
  var iconSlot: Int? = null
    private set

  /** Numbers each row with a picture, in order through the tree, adding its picture to [faces]: its slot in the icon host. */
  fun assignFaces(faces: MutableList<MenuRow>) {
    iconSlot = if (leading != null || avatar != null) faces.add(this).let { faces.size - 1 } else null
    children?.forEach { it.assignFaces(faces) }
  }

  /**
   * What the engine draws of the row, named by its [path] in the menu (`"2"`, `"2.0"`): its press is not part of it, so a menu
   * that is composed again with the same rows is the same menu.
   */
  fun toEngine(path: String): GlassMenuItem = GlassMenuItem(
    id = path, title = title, subtitle = subtitle, iconPath = icon?.paths?.joinToString(" "), iconSlot = iconSlot, checked = checked,
    destructive = destructive, disabled = disabled, keepOpen = keepOpen, separator = separator, heading = heading,
    items = children?.mapIndexed { index, child -> child.toEngine("$path.$index") },
  )

  /** What each row of the tree runs, by the path the engine reports it under. */
  fun collectPresses(path: String, into: MutableMap<String, () -> Unit>) {
    into[path] = press
    children?.forEachIndexed { index, child -> child.collectPresses("$path.$index", into) }
  }

  /** The row's look as one string, for telling a changed menu from the same one composed again. */
  fun look(): String = "$title|$subtitle|${icon?.paths}|$avatar|${avatarShape?.name}|${leading?.let { System.identityHashCode(it) }}|$checked|$destructive|$disabled|$keepOpen|$separator|$heading|${children?.joinToString(";", "[", "]") { it.look() }}"
}

/** The rows of the menu being composed, in order: a section sets itself apart from its neighbours by a separator, as the sheet's does. */
internal class MenuCollector {
  var rows = ArrayList<MenuRow>()
    private set
  private var apart = false

  /** A submenu's start: its rows are collected on their own until [endSubmenu]. Returns the rows it interrupts. */
  fun beginSubmenu(): ArrayList<MenuRow> {
    val outer = rows
    rows = ArrayList()
    apart = false
    return outer
  }

  /** A submenu's end: its row, with the rows collected since [beginSubmenu], joins the rows it interrupted. */
  fun endSubmenu(outer: ArrayList<MenuRow>, title: String, icon: IconData?, disabled: Boolean) {
    val inner = rows.dropLastWhile { it.separator }
    rows = outer
    apart = false
    add(MenuRow(title, icon, disabled = disabled, children = inner))
  }

  fun reset() {
    rows.clear()
    apart = false
  }

  fun add(row: MenuRow) {
    if (apart && rows.isNotEmpty() && !rows.last().separator) rows.add(MenuRow("", separator = true))
    apart = false
    rows.add(row)
  }

  /** A section's start: a separator before it unless it opens the menu or follows a separator, and its heading. */
  fun beginSection(title: String?) {
    apart = true
    if (title != null) {
      if (rows.isNotEmpty() && !rows.last().separator) rows.add(MenuRow("", separator = true))
      apart = false
      rows.add(MenuRow(title, heading = true))
    }
  }

  /** A section's end: the next row is set apart. */
  fun endSection() {
    apart = true
  }

  /** A divider: a separator, unless one is there. */
  fun divider() {
    if (rows.isNotEmpty() && !rows.last().separator) rows.add(MenuRow("", separator = true))
    apart = false
  }
}

internal val LocalMenuCollector = staticCompositionLocalOf<MenuCollector?> { null }

/**
 * The number of the pass that is reading the menu's rows. A row is registered by its composition, and a composable whose
 * arguments are unchanged is skipped when the menu composes again: each row reads this, which is new on every pass, so
 * each is composed (and registers) again.
 */
internal val LocalMenuPass = androidx.compose.runtime.compositionLocalOf { 0 }

/**
 * A press held for the long-press time without moving: [action] runs, and from then on the press is the action's (what it still
 * does does not reach the view: its click, its own long press). Watched before the view's own handlers see it and consuming
 * nothing until it is held, so a view that is pressed too keeps its tap.
 */
internal fun Modifier.onHeld(action: (Offset) -> Unit): Modifier = pointerInput(Unit) {
  awaitEachGesture {
    val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
    val ended = withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
      var holding = true
      while (holding) {
        val event = awaitPointerEvent(PointerEventPass.Initial)
        val change = event.changes.firstOrNull { it.id == down.id }
        holding = change != null && change.pressed && !change.isConsumed &&
          (change.position - down.position).getDistance() <= viewConfiguration.touchSlop
      }
    }
    if (ended == null) {
      action(down.position)
      var anyDown = true
      while (anyDown) {
        val event = awaitPointerEvent(PointerEventPass.Initial)
        event.changes.forEach { it.consume() }
        anyDown = event.changes.any { it.pressed }
      }
    }
  }
}

/** The glass engine measures and draws its own rows. Match the same touch
 * target as Compose menu items while keeping both appearances shared. */
private fun menuLook(height: Float) =
  GlassMenuLook(titleSize = 16f, rowHeight = height, panelRadius = 24f, separatorBlock = 8f, headingHeight = 24f)

internal val ProminentMenuLook = GlassMenuLook(
  titleSize = 17f, rowHeight = 64f, panelRadius = 34f, separatorBlock = 8f, headingHeight = 24f, iconWell = 46f,
)
private val WebMenuLook = menuLook(46f)
private val TouchMenuLook = menuLook(ChromeMetrics.touchTarget.value)

/** The font family name the glass menu is told to draw in: Inter at 600, which [installMenuFonts] answers for. */
private const val WebMenuFont = "bloom:600"

/**
 * Answers the engine's request for [WebMenuFont]: the variable Inter the app packs (`App(fonts:)`), at the weight the name says.
 * With no such file the engine's own typeface is used.
 */
private fun installMenuFonts() {
  if (menuFontsInstalled) return
  menuFontsInstalled = true
  GlassHostHooks.typeface = { context, family ->
    val weight = family.removePrefix("bloom:").toIntOrNull()
    val assets = context.applicationContext.assets
    val path = listOf("fonts/InterVariable.ttf", "fonts/Inter.ttf").firstOrNull { runCatching { assets.open(it).close() }.isSuccess }
    if (weight == null || path == null) null
    else runCatching {
      android.graphics.Typeface.Builder(assets, path).setFontVariationSettings("'wght' $weight").build()
    }.getOrNull()
  }
}

@Volatile private var menuFontsInstalled = false

/**
 * The anchor's icon host ([GlassMenuAnchorCore.IconHostId]): the views the engine draws in its rows' glyph places, one child per slot
 * ([MenuRow.iconSlot]), each a row's picture 20dp across. The anchor never draws it in the page (`hidesChild`); its size is none, so the
 * trigger's frame keeps its own.
 */
private class LensIconHost(context: android.content.Context) : android.widget.FrameLayout(context) {
  init {
    installLensIconHost()
  }

  /** One child per face, in slot order, each composing its picture. */
  fun show(faces: List<MenuRow>, parent: androidx.compose.runtime.CompositionContext) {
    while (childCount > faces.size) removeViewAt(childCount - 1)
    val side = (MenuGeometry.leading.value * resources.displayMetrics.density).toInt()
    faces.forEachIndexed { slot, row ->
      val view = getChildAt(slot) as? ComposeView ?: ComposeView(context).also {
        it.setParentCompositionContext(parent)
        it.setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnDetachedFromWindow)
        addView(it, LayoutParams(side, side))
      }
      val leading = row.leading
      if (leading != null) {
        view.setContent { Box(Modifier.size(MenuGeometry.leading), contentAlignment = Alignment.Center) { leading() } }
        return@forEachIndexed
      }
      val avatar = row.avatar ?: return@forEachIndexed
      view.setContent { MenuAvatar(avatar, row.avatarShape) }
    }
  }
}

/** The anchor's icon host, when it has one. */
private fun lensIconHost(anchor: GlassMenuAnchorFrame): LensIconHost? =
  (0 until anchor.childCount).firstNotNullOfOrNull { anchor.getChildAt(it) as? LensIconHost }

/** Tells the engine which of an anchor's children is its icon host: the [LensIconHost] (the hook answers nothing for any other view). */
private fun installLensIconHost() {
  if (lensIconHostInstalled) return
  lensIconHostInstalled = true
  val before = GlassHostHooks.groupKey
  GlassHostHooks.groupKey = { view -> if (view is LensIconHost) so.oxy.bloom.glassmenu.GlassMenuAnchorCore.IconHostId else before(view) }
}

@Volatile private var lensIconHostInstalled = false

/** Whether the device draws the engine's glass menu (the lens needs API 33, and the springs need animators). */
internal fun supportsGlassMenu() = supportsGlassPresentation()

/**
 * `Menu(trigger) { Item(…) … }` on the engine's glass menu. [presented] opens it from the app and hears it close.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun GlassMenu(
  trigger: @Composable () -> Unit,
  presented: Binding<Boolean>?,
  label: String?,
  modifier: Modifier,
  // A context menu: held down, not tapped, and it grows out of the press, in the place the view is (not at the start of a stack).
  longPress: Boolean = false,
  menuWidth: Float? = null,
  prominent: Boolean = false,
  content: @Composable () -> Unit,
) {
  val surface = LocalMenuSurface.current
  val dimensions = when {
    prominent -> ProminentMenuLook
    adaptiveTouch -> TouchMenuLook
    else -> WebMenuLook
  }
  val collector = remember { MenuCollector() }
  val passes = remember { intArrayOf(0) }
  var items by remember { mutableStateOf<List<GlassMenuItem>>(emptyList()) }
  var looks by remember { mutableStateOf<List<String>>(emptyList()) }
  val presses = remember { HashMap<String, () -> Unit>() }
  val dark = LocalDark.current
  val ink = Colors.foreground.toArgb()
  val muted = Colors.muted.toArgb()
  val danger = Colors.errorText.toArgb()
  val line = Colors.border.toArgb()
  val veil = Colors.background.toArgb()
  // The menu is Bloom's one glass (`GlassTokens`, spec.glass) at the overlay's veil and blur (a floating panel's: more opaque and more
  // blurred than its trigger's, so its rows read over busy content and the text behind them does not), as the web's menu is.
  val config = remember(ink, muted, danger, line, veil, dark) {
    GlassMenuConfigRecord(
      blur = GlassTokens.OverlayBlurDp,
      tintColor = android.graphics.Color.valueOf(veil), tintOpacity = if (dark) GlassTokens.OverlayVeilDark else GlassTokens.OverlayVeilLight,
      textColor = android.graphics.Color.valueOf(ink), mutedColor = android.graphics.Color.valueOf(muted),
      destructiveColor = android.graphics.Color.valueOf(danger), separatorColor = android.graphics.Color.valueOf(line),
    )
  }
  val latestPresented by rememberUpdatedState(presented)
  val parent = rememberCompositionContext()
  val currentTrigger by rememberUpdatedState(trigger)
  val events = remember {
    object : GlassMenuEvents {
      override fun onItemSelect(id: String, index: Int, title: String) {
        presses[id]?.invoke()
      }

      override fun onMenuOpenChange(open: Boolean) {
        if (latestPresented?.get?.invoke() != open) latestPresented?.set?.invoke(open)
      }

      override fun onMenuClosed() {
        if (latestPresented?.get?.invoke() == true) latestPresented?.set?.invoke(false)
      }
    }
  }
  var anchor by remember { mutableStateOf<GlassMenuAnchorFrame?>(null) }
  // The rows' pictures (`Item(…).avatar(…)`), in slot order: each is a view of the anchor's icon host, which the engine draws in its row.
  var faces by remember { mutableStateOf<List<MenuRow>>(emptyList()) }
  // A context menu needs an anchor at the press, not another native viewport
  // around the content. Keep the row in its list so only the list clips a swipe.
  val triggerBox = if (longPress) modifier.onHeld { point -> anchor?.core?.openFromPress(point.x, point.y) }
    else modifier.menuTriggerAlignment()
  Box(triggerBox) {
    // The rows: the menu's content composed with the collector in scope, drawing nothing (no size, no pixels).
    Box(Modifier.size(0.dp)) {
      CompositionLocalProvider(
        LocalMenuCollector provides collector, LocalMenuPass provides ++passes[0], LocalMenuDismiss provides {}, LocalInMenu provides true,
      ) {
        collector.reset()
        content()
        SideEffect {
          presses.clear()
          collector.rows.forEachIndexed { index, row -> row.collectPresses("$index", presses) }
          val found = ArrayList<MenuRow>()
          collector.rows.forEach { it.assignFaces(found) }
          val next = collector.rows.mapIndexed { index, row -> row.toEngine("$index") }
          val look = collector.rows.map { it.look() }
          if (look != looks) {
            looks = look
            items = next
            faces = found
          }
        }
      }
    }
    AndroidView(
      modifier = if (longPress) Modifier.matchParentSize() else Modifier,
      factory = { context ->
        GlassMenuAnchorFrame(context, events).also { view ->
          if (longPress) {
            view.isClickable = false
            view.importantForAccessibility = android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
          } else {
            view.addView(
              ComposeView(context).apply {
                setParentCompositionContext(parent)
                setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnDetachedFromWindow)
                setContent {
                  CompositionLocalProvider(LocalTriggerPress provides { anchor?.core?.open(null, null, null, null) }) {
                    currentTrigger()
                  }
                }
              },
            )
          }
          view.addView(LensIconHost(context), android.widget.FrameLayout.LayoutParams(0, 0))
          anchor = view
        }
      },
      update = { view ->
        lensIconHost(view)?.show(faces, parent)
        view.core.items = items
        // The trigger is the app's own Compose: the menu is one surface that goes from its rectangle to the menu's.
        view.core.surfaceMorph = true
        view.core.morphSource = surface
        view.core.openOnTap = !longPress
        view.core.look = dimensions
        view.core.fontFamily = WebMenuFont
        installMenuFonts()
        view.core.menuWidth = menuWidth
        if (longPress && view.core.triggerConfig.morphOrigin != "press") view.core.triggerConfig = GlassTriggerConfigRecord(morphOrigin = "press")
        view.core.config = config
        view.core.colorScheme = if (dark) "dark" else "light"
        // A tap replaces the surface at its corner. A context menu leaves its held content visible.
        view.core.anchorClearanceAbove = if (longPress) 8f else null
        view.core.anchorClearanceBelow = if (longPress) 8f else null
        view.contentDescription = label
      },
      onRelease = { if (anchor === it) anchor = null },
    )
    if (longPress) currentTrigger()
  }
  // The app opens it (`presented`).
  LaunchedEffect(presented?.get?.invoke(), anchor, items.size) {
    val view = anchor ?: return@LaunchedEffect
    if (presented?.get?.invoke() == true && items.isNotEmpty()) view.post { view.core.open(null, null, null, null) }
  }
  DisposableEffect(Unit) { onDispose { anchor?.core?.close() } }
}
