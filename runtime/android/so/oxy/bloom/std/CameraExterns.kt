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
import androidx.camera.core.MirrorMode
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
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
import androidx.lifecycle.Observer
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext

/** What the runtime keeps of one camera: the use cases bound now, and the recording running. */
internal class CameraRig {
  @Volatile var capture: ImageCapture? = null
  @Volatile var camera: Camera? = null
  // The provider is process-wide. A departing surface may only detach the
  // use cases it bound, even when the next surface already owns the camera.
  var owner: Any? = null
  var detach: (() -> Unit)? = null
  /** The video use case, when the device binds it beside the photo one. */
  @Volatile var video: VideoCapture<Recorder>? = null
  @Volatile var recording: Recording? = null
  @Volatile var recordFile: File? = null
  /** The recording's length in nanoseconds once finalized, -1 when it failed. */
  @Volatile var recordDone: CompletableDeferred<Long>? = null
  /** The camera faces the person: its photos are mirrored as its preview is (Instagram's and the system camera's way). */
  @Volatile var front: Boolean = false
}

/** A story's frame is 9:16: the preview and the photo are taken at 16:9 (portrait), so a photo fills the frame as it was framed. */
private fun storyFraming(): ResolutionSelector =
  ResolutionSelector.Builder().setAspectRatioStrategy(AspectRatioStrategy.RATIO_16_9_FALLBACK_AUTO_STRATEGY).build()

internal fun cameraSession(): Any = CameraRig()

internal fun cameraRelease(session: Any?) {
  val s = session as? CameraRig ?: return
  s.owner = null
  s.recording?.stop()
  s.recording = null
  s.video = null
  s.capture = null
  s.camera = null
  s.detach?.invoke()
  s.detach = null
}

@Composable @androidx.compose.ui.UiComposable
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
  DisposableEffect(s, owner, facing) {
    cameraRelease(s)
    val token = Any()
    s.owner = token
    onState("starting")
    val future = ProcessCameraProvider.getInstance(context)
    future.addListener(
      {
        if (s.owner !== token) return@addListener
        val selector =
          if (facing == "front") CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
        val provider = runCatching { future.get().takeIf { it.hasCamera(selector) } }.getOrNull()
        if (provider == null) {
          onState("unavailable")
          return@addListener
        }
        val preview = Preview.Builder().setResolutionSelector(storyFraming()).build().also { it.surfaceProvider = view.surfaceProvider }
        val rotation = view.display?.rotation ?: Surface.ROTATION_0
        val capture = ImageCapture.Builder()
          .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
          .setResolutionSelector(storyFraming())
          .setTargetRotation(rotation)
          .build()
        // The video use case beside the photo one, where the device binds the three; else the preview and photos alone.
        val recorder = Recorder.Builder()
          .setQualitySelector(QualitySelector.from(Quality.HD, FallbackStrategy.lowerQualityOrHigherThan(Quality.SD)))
          .build()
        // The front camera's video is mirrored as its preview is (Instagram's and the system camera's way), as its photos are.
        val video = VideoCapture.Builder(recorder).setMirrorMode(MirrorMode.MIRROR_MODE_ON_FRONT_ONLY).build()
        try {
          try {
            s.camera = provider.bindToLifecycle(owner, selector, preview, capture, video)
            s.video = video
          } catch (_: Exception) {
            provider.unbind(preview, capture, video)
            s.camera = provider.bindToLifecycle(owner, selector, preview, capture)
            s.video = null
          }
          // A successful bind can precede the first frame by several hundred
          // milliseconds. Only enable the shutter while this preview streams.
          val frames = view.previewStreamState
          val observer = Observer<PreviewView.StreamState> { state ->
            if (s.owner === token) onState(if (state == PreviewView.StreamState.STREAMING) "ready" else "starting")
          }
          s.detach = {
            frames.removeObserver(observer)
            provider.unbind(preview, capture, video)
          }
          s.capture = capture
          s.front = facing == "front"
          frames.observe(owner, observer)
        } catch (_: Exception) {
          provider.unbind(preview, capture, video)
          onState("unavailable")
        }
      },
      ContextCompat.getMainExecutor(context),
    )
    onDispose { if (s.owner === token) cameraRelease(s) }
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
      ImageCapture.OutputFileOptions.Builder(file)
        .setMetadata(ImageCapture.Metadata().apply { isReversedHorizontal = s.front })
        .build(),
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

/** Starts a recording into the cache (with the microphone when [audio] and RECORD_AUDIO is granted); false when it cannot. */
@android.annotation.SuppressLint("MissingPermission")
internal suspend fun cameraStartRecording(session: Any?, audio: Boolean): Boolean {
  val s = session as CameraRig
  val video = s.video ?: return false
  if (s.recording != null) return false
  val context = BloomPlatform.context
  val stamp = SimpleDateFormat("yyyyMMdd_HHmmss_SSS", Locale.US).format(Date())
  val directory = File(context.cacheDir, "bloom-camera").apply { mkdirs() }
  val file = File(directory, "VID_$stamp.mp4")
  val done = CompletableDeferred<Long>()
  val hears = audio &&
    ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
  return withContext(Dispatchers.Main) {
    try {
      var pending = video.output.prepareRecording(context, FileOutputOptions.Builder(file).build())
      if (hears) pending = pending.withAudioEnabled()
      s.recordFile = file
      s.recordDone = done
      s.recording = pending.start(ContextCompat.getMainExecutor(context)) { event ->
        if (event is VideoRecordEvent.Finalize) {
          val written = file.exists() && file.length() > 0
          done.complete(if (written) event.recordingStats.recordedDurationNanos else -1L)
        }
      }
      true
    } catch (_: Exception) {
      s.recording = null
      false
    }
  }
}

/** Stops the recording: its URL, name, size, MIME type and length in seconds; empty when nothing was written. */
internal suspend fun cameraStopRecording(session: Any?): List<String> {
  val s = session as CameraRig
  val recording = s.recording ?: return emptyList()
  val done = s.recordDone ?: return emptyList()
  val file = s.recordFile ?: return emptyList()
  withContext(Dispatchers.Main) { recording.stop() }
  s.recording = null
  val nanos = done.await()
  if (nanos < 0) return emptyList()
  return listOf(Uri.fromFile(file).toString(), file.name, file.length().toString(), "video/mp4", (nanos / 1e9).toString())
}

/** [from] scaled to 256 across at most, upright as its EXIF says, written to [to] as a JPEG. */
private fun thumbnail(from: File, to: File) {
  val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  BitmapFactory.decodeFile(from.path, bounds)
  var sample = 1
  while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 256) sample *= 2
  val decoded = BitmapFactory.decodeFile(from.path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return
  val exif = ExifInterface(from.path)
  val turn = exif.rotationDegrees.toFloat()
  val scale = 256f / maxOf(decoded.width, decoded.height)
  val matrix = Matrix().apply {
    // A front camera's photo is stored mirrored (its EXIF says so): its thumbnail is mirrored the same way.
    if (exif.isFlipped) postScale(-1f, 1f)
    postRotate(turn)
    if (scale < 1f) postScale(scale, scale)
  }
  val bitmap = android.graphics.Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
  to.outputStream().use { bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 80, it) }
}
