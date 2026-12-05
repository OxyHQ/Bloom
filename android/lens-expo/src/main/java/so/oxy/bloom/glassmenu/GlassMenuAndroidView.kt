package so.oxy.bloom.glassmenu

import android.content.Context
import android.graphics.Canvas
import android.graphics.Typeface
import android.view.MotionEvent
import android.view.View
import com.facebook.react.R
import com.facebook.react.common.assets.ReactFontManager
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import so.oxy.bloom.glassmenu.backdrop.GlassBackdrop
import so.oxy.bloom.glassmenu.content.GlassHostHooks
import so.oxy.bloom.glassmenu.records.GlassMemberRecord
import so.oxy.bloom.glassmenu.records.GlassMenuConfigRecord
import so.oxy.bloom.glassmenu.records.GlassMenuItemRecord
import so.oxy.bloom.glassmenu.records.GlassTriggerConfigRecord
import so.oxy.bloom.glassmenu.records.toEngine

/**
 * The glass menu's trigger for React Native: an Expo view that holds the React children and hands the menu to the engine's
 * [GlassMenuAnchorCore] (which a native host drives from its own view). This class is the bridge only: React's props
 * and events, React's font and `nativeID`, and the view's own overrides forwarded to the core.
 */
open class GlassMenuAndroidView(context: Context, appContext: AppContext) : ExpoView(context, appContext), GlassBackdrop.OffPage {
  private val onItemSelect by EventDispatcher<Map<String, Any?>>()
  private val onMenuOpenChange by EventDispatcher<Map<String, Any?>>()
  private val onMenuClosed by EventDispatcher<Map<String, Any?>>()

  // A decorative surface shares the resting material. It never joins a window overlay or takes touches.
  protected open val paintOnly: Boolean get() = false

  internal val core = GlassMenuAnchorCore(
    this,
    object : GlassMenuEvents {
      override fun onItemSelect(id: String, index: Int, title: String) {
        this@GlassMenuAndroidView.onItemSelect(mapOf("id" to id, "index" to index, "title" to title))
      }

      override fun onMenuOpenChange(open: Boolean) {
        this@GlassMenuAndroidView.onMenuOpenChange(mapOf("open" to open))
      }

      override fun onMenuClosed() {
        this@GlassMenuAndroidView.onMenuClosed(mapOf())
      }
    },
  ) { paintOnly }

  init {
    setWillNotDraw(false)
  }

  override val offPage get() = core.offPage

  internal var triggerConfig: GlassTriggerConfigRecord by core::triggerConfig
  internal var config: GlassMenuConfigRecord by core::config
  internal var items: List<GlassMenuItemRecord> = emptyList()
    set(value) {
      field = value
      core.items = value.map { it.toEngine() }
    }
  internal var openWithItems: Boolean by core::openWithItems
  internal var glass: Boolean by core::glass
  internal var morph: Boolean by core::morph
  internal var cornerRadius: Float? by core::cornerRadius
  internal var physicalCorners: List<Float>? by core::physicalCorners
  internal var colorScheme: String by core::colorScheme
  internal var restBackdrop: Int? by core::restBackdrop
  internal var backdropTargetId: Int? by core::backdropTargetId
  internal var openOnTap: Boolean by core::openOnTap
  internal var members: List<GlassMemberRecord>? = null
    set(value) {
      field = value
      core.members = value?.map { it.toEngine() }
    }
  internal var blend: Float by core::blend
  internal var menuWidth: Float? by core::menuWidth
  internal var fontFamily: String? by core::fontFamily
  var anchorClearanceAbove: Float? by core::anchorClearanceAbove
  var anchorClearanceBelow: Float? by core::anchorClearanceBelow
  internal var alignment: String by core::alignment

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    core.onAttachedToWindow()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    core.onSizeChanged()
  }

  override fun onDetachedFromWindow() {
    core.onDetachedFromWindow()
    super.onDetachedFromWindow()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    core.onDraw(canvas)
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean =
    core.dispatchTouchEvent(event) { super.dispatchTouchEvent(it) }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) = Unit

  override fun onDescendantInvalidated(child: View, target: View) {
    if (!core.takeDescendantInvalidation(target)) super.onDescendantInvalidated(child, target)
  }

  override fun drawChild(canvas: Canvas, child: View, drawingTime: Long): Boolean {
    if (core.hidesChild(child)) return false
    return super.drawChild(canvas, child, drawingTime)
  }

  override fun dispatchDraw(canvas: Canvas) = core.dispatchDraw(canvas) { super.dispatchDraw(it) }

  fun open(x: Double?, y: Double?, width: Double?, height: Double?) = core.open(x, y, width, height)

  fun close() = core.close()

  internal companion object {
    const val FieldStep = GlassMenuAnchorCore.FieldStep
    const val LightRadius = GlassMenuAnchorCore.LightRadius
    const val LightLift = GlassMenuAnchorCore.LightLift
    const val LightPool = GlassMenuAnchorCore.LightPool
    const val LightRimLift = GlassMenuAnchorCore.LightRimLift

    init {
      // What the engine asks of its host, answered with React Native's: a named font, and the `nativeID` a view carries.
      GlassHostHooks.typeface = { context, family ->
        ReactFontManager.getInstance().getTypeface(family, Typeface.NORMAL, context.assets)
      }
      GlassHostHooks.groupKey = { view -> view.getTag(R.id.view_tag_native_id) as? String }
    }
  }
}
