// `stdlib/Bloom/Camera.bloom`'s externs for the kotlin-compose backend: the live camera as CameraX's `PreviewView` in a Compose
// `AndroidView`, bound to the activity's lifecycle (so it stops when the view leaves the composition, which is when a sheet that
// holds it closes, and when the app goes to the background), with the use cases `capture` takes a photo through. The preview is the
// compatible implementation (a `TextureView`), the one a rounded `.corner` clips. The facing, flash, torch and zoom are values the
// program sets: a change rebinds (facing) or is handed to the bound camera (the rest). Without the CAMERA permission the surface
// is empty and says `needsPermission`; it draws again when a permission request ends (`BloomResults.permissionChanges`).
package so.oxy.bloom.std

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import android.view.Surface
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.exifinterface.media.ExifInterface
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext

/** What the runtime keeps of one camera: the use cases bound now. */
internal class CameraRig {
  @Volatile var capture: ImageCapture? = null
  @Volatile var camera: Camera? = null
  @Volatile var provider: ProcessCameraProvider? = null
}

internal fun cameraSession(): Any = CameraRig()

internal fun cameraRelease(session: Any?) {
  val s = session as? CameraRig ?: return
  s.capture = null
  s.camera = null
  s.provider?.unbindAll()
}

@Composable
internal fun cameraSurface(
  session: Any?,
  facing: String,
  flash: String,
  torch: Boolean,
  zoom: Double,
  onState: (String) -> Unit,
) {
  val s = session as CameraRig
  val context = LocalContext.current
  val owner = LocalLifecycleOwner.current
  // Read, so a permission request that ends draws the surface again.
  BloomResults.permissionChanges.intValue
  if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
    LaunchedEffect(Unit) { onState("needsPermission") }
    return
  }
  val view = remember {
    PreviewView(context).apply {
      implementationMode = PreviewView.ImplementationMode.COMPATIBLE
      scaleType = PreviewView.ScaleType.FILL_CENTER
    }
  }
  DisposableEffect(owner, facing) {
    onState("starting")
    val future = ProcessCameraProvider.getInstance(context)
    var live = true
    future.addListener(
      {
        if (!live) return@addListener
        val provider = future.get()
        val selector =
          if (facing == "front") CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
        if (!provider.hasCamera(selector)) {
          onState("unavailable")
          return@addListener
        }
        val preview = Preview.Builder().build().also { it.surfaceProvider = view.surfaceProvider }
        val rotation = view.display?.rotation ?: Surface.ROTATION_0
        val capture = ImageCapture.Builder()
          .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
          .setTargetRotation(rotation)
          .build()
        try {
          provider.unbindAll()
          s.camera = provider.bindToLifecycle(owner, selector, preview, capture)
          s.capture = capture
          s.provider = provider
          onState("ready")
        } catch (_: Exception) {
          onState("unavailable")
        }
      },
      ContextCompat.getMainExecutor(context),
    )
    onDispose {
      live = false
      s.capture = null
      s.camera = null
      s.provider?.unbindAll()
    }
  }
  LaunchedEffect(flash, s.capture) {
    s.capture?.flashMode = when (flash) {
      "on" -> ImageCapture.FLASH_MODE_ON
      "auto" -> ImageCapture.FLASH_MODE_AUTO
      else -> ImageCapture.FLASH_MODE_OFF
    }
  }
  LaunchedEffect(torch, s.camera) { s.camera?.cameraControl?.enableTorch(torch) }
  LaunchedEffect(zoom, s.camera) { s.camera?.cameraControl?.setZoomRatio(zoom.toFloat()) }
  AndroidView(factory = { view }, modifier = Modifier.fillMaxSize())
}

/** A photo taken now, as five strings (URL, name, size, MIME type, thumbnail URL); none when the camera is not running. */
internal suspend fun cameraCapture(session: Any?): List<String> {
  val s = session as CameraRig
  val capture = s.capture ?: return emptyList()
  val context = BloomPlatform.context
  val stamp = SimpleDateFormat("yyyyMMdd_HHmmss_SSS", Locale.US).format(Date())
  val directory = File(context.cacheDir, "bloom-camera").apply { mkdirs() }
  val file = File(directory, "IMG_$stamp.jpg")
  suspendCancellableCoroutine<Unit> { done ->
    capture.takePicture(
      ImageCapture.OutputFileOptions.Builder(file).build(),
      ContextCompat.getMainExecutor(context),
      object : ImageCapture.OnImageSavedCallback {
        override fun onImageSaved(output: ImageCapture.OutputFileResults) = done.resume(Unit)
        override fun onError(error: ImageCaptureException) = done.resumeWithException(error)
      },
    )
  }
  return withContext(Dispatchers.IO) {
    val thumbnail = File(directory, "IMG_${stamp}_thumb.jpg")
    thumbnail(file, thumbnail)
    listOf(Uri.fromFile(file).toString(), file.name, file.length().toString(), "image/jpeg", Uri.fromFile(thumbnail).toString())
  }
}

/** [from] scaled to 256 across at most, upright as its EXIF says, written to [to] as a JPEG. */
private fun thumbnail(from: File, to: File) {
  val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  BitmapFactory.decodeFile(from.path, bounds)
  var sample = 1
  while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 256) sample *= 2
  val decoded = BitmapFactory.decodeFile(from.path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return
  val turn = ExifInterface(from.path).rotationDegrees.toFloat()
  val scale = 256f / maxOf(decoded.width, decoded.height)
  val matrix = Matrix().apply {
    postRotate(turn)
    if (scale < 1f) postScale(scale, scale)
  }
  val bitmap = android.graphics.Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
  to.outputStream().use { bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 80, it) }
}
