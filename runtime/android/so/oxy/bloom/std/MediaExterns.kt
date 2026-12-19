// `stdlib/Bloom/Media.bloom`'s externs for the kotlin-compose backend: `PhotoPicker.pick` on the system's photo picker
// (`ActivityResultContracts.PickVisualMedia`, which needs no permission), through the activity the build writes
// (`BloomResults`). Four strings per photo, in order: its URL (`content:`, readable while the app lives), its display name, its size
// in bytes (empty when the provider does not say) and its MIME type.
package so.oxy.bloom.std

import android.provider.OpenableColumns

/** `PhotoPicker.pick(limit:filter:)`: up to [limit] items (0: as many as the picker lets the person choose), photos, videos or both. */
internal suspend fun mediaPick(limit: Long, images: Boolean, videos: Boolean): List<String> {
  val context = BloomPlatform.context
  val out = mutableListOf<String>()
  val kind = when {
    images && !videos -> androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.ImageOnly
    videos && !images -> androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.VideoOnly
    else -> androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.ImageAndVideo
  }
  for (uri in BloomResults.pickPhotos(limit.toInt(), kind)) {
    var name = uri.lastPathSegment ?: "photo"
    var size = ""
    context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
      if (cursor.moveToFirst()) {
        cursor.getString(0)?.let { name = it }
        if (!cursor.isNull(1)) size = cursor.getLong(1).toString()
      }
    }
    out += listOf(uri.toString(), name, size, context.contentResolver.getType(uri) ?: "")
  }
  return out
}

/**
 * `PhotoPicker.pick(source: .camera)` and `.videoCamera`: the system's camera app (`TakePicture`, `CaptureVideo`) saves into a file of the
 * app's cache, shared with it through the build's file provider (`<applicationId>.bloom-files`, `bloom_files.xml`), and the file is given as
 * the four strings of a pick (its `file:` URL, name, size and MIME type); none when the person backs out. An app that declares the CAMERA
 * permission must hold it for another app's camera to start, so it is asked first, and nothing is taken when it is refused.
 */
internal suspend fun mediaCapture(video: Boolean): List<String> {
  val context = BloomPlatform.context
  val camera = android.Manifest.permission.CAMERA
  val declared = runCatching {
    context.packageManager.getPackageInfo(context.packageName, android.content.pm.PackageManager.GET_PERMISSIONS)
      .requestedPermissions?.contains(camera) == true
  }.getOrDefault(false)
  if (declared && context.checkSelfPermission(camera) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
    if (BloomResults.askPermissions(arrayOf(camera))[camera] != true) return emptyList()
  }
  val dir = java.io.File(context.cacheDir, "bloom-capture").apply { mkdirs() }
  val file = java.io.File(dir, "capture-${System.currentTimeMillis()}.${if (video) "mp4" else "jpg"}")
  val into = androidx.core.content.FileProvider.getUriForFile(context, "${context.packageName}.bloom-files", file)
  if (!BloomResults.capture(into, video) || file.length() == 0L) {
    file.delete()
    return emptyList()
  }
  return listOf(android.net.Uri.fromFile(file).toString(), file.name, file.length().toString(), if (video) "video/mp4" else "image/jpeg")
}

/**
 * `VideoProbe.metadata(of:)`: the video at [url] (`content:` or `file:`) read by `MediaMetadataRetriever`, as `[width, height, duration]`
 * with the frame upright (a rotation of 90 or 270 swaps the sides) and the length in seconds; empty when it cannot be read within [timeoutMs].
 */
internal suspend fun videoMetadata(url: String, timeoutMs: Double): List<Double> = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
  val read: suspend () -> List<Double> = {
    val retriever = android.media.MediaMetadataRetriever()
    try {
      if (url.startsWith("file:")) {
        retriever.setDataSource(java.io.File(java.net.URI(url)).path)
      } else {
        retriever.setDataSource(BloomPlatform.context, android.net.Uri.parse(url))
      }
      val width = retriever.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toDoubleOrNull() ?: 0.0
      val height = retriever.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toDoubleOrNull() ?: 0.0
      val rotation = retriever.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      val millis = retriever.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull() ?: 0.0
      val turned = rotation == 90 || rotation == 270
      if (width <= 0.0 || height <= 0.0) emptyList() else listOf(if (turned) height else width, if (turned) width else height, millis / 1000.0)
    } catch (error: Exception) {
      emptyList()
    } finally {
      runCatching { retriever.release() }
    }
  }
  if (timeoutMs > 0) kotlinx.coroutines.withTimeoutOrNull(timeoutMs.toLong()) { read() } ?: emptyList() else read()
}

/**
 * `PhotoLibrary.save`: the file at [url] (`file:`, `content:`, or `http(s):`, downloaded) copied into the device's photos (`MediaStore`,
 * Pictures or Movies in an album named after the app, pending until written), which Android 10 and later allow without a permission;
 * false on an older Android or a failed read or copy.
 */
internal suspend fun mediaSave(url: String, name: String, mimeType: String): Boolean = saveToPhotos(name, mimeType) {
  val source = android.net.Uri.parse(url)
  when (source.scheme) {
    "file" -> java.io.File(source.path!!).inputStream()
    "http", "https" -> (java.net.URL(url).openConnection() as java.net.HttpURLConnection).run {
      connectTimeout = 15_000
      readTimeout = 30_000
      if (responseCode !in 200..299) throw java.io.IOException("HTTP $responseCode")
      inputStream
    }
    else -> BloomPlatform.context.contentResolver.openInputStream(source)
  }
}

/** `PhotoLibrary.save(bytes:name:mimeType:)`: the bytes the app holds written into the device's photos as [mediaSave] writes a file. */
internal suspend fun mediaSaveBytes(bytes: List<Long>, name: String, mimeType: String): Boolean = saveToPhotos(name, mimeType) {
  java.io.ByteArrayInputStream(ByteArray(bytes.size) { bytes[it].toByte() })
}

private suspend fun saveToPhotos(name: String, mimeType: String, open: () -> java.io.InputStream?): Boolean =
  kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
    if (android.os.Build.VERSION.SDK_INT < 29) return@withContext false
    val context = BloomPlatform.context
    val resolver = context.contentResolver
    val video = mimeType.startsWith("video/")
    val album = context.applicationInfo.loadLabel(context.packageManager).toString().ifBlank { "Bloom" }
    val values = android.content.ContentValues().apply {
      put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name)
      put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mimeType)
      put(
        android.provider.MediaStore.MediaColumns.RELATIVE_PATH,
        "${if (video) android.os.Environment.DIRECTORY_MOVIES else android.os.Environment.DIRECTORY_PICTURES}/$album",
      )
      put(android.provider.MediaStore.MediaColumns.IS_PENDING, 1)
    }
    val collection = if (video) android.provider.MediaStore.Video.Media.EXTERNAL_CONTENT_URI else android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI
    val target = resolver.insert(collection, values) ?: return@withContext false
    try {
      open()?.use { from -> resolver.openOutputStream(target)?.use { to -> from.copyTo(to) } } ?: throw java.io.IOException("unreadable")
      resolver.update(target, android.content.ContentValues().apply { put(android.provider.MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
      true
    } catch (error: Exception) {
      resolver.delete(target, null, null)
      false
    }
  }

/**
 * `PhotoLibrary.recent(limit:)`: the newest photos and videos of the device's library (`MediaStore`), newest first, four strings
 * each as `mediaPick`'s; none without the photos permission (`READ_MEDIA_IMAGES`, or the person's partial choice on Android 14).
 */
internal suspend fun mediaRecent(limit: Long): List<String> = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
  val context = BloomPlatform.context
  val out = mutableListOf<String>()
  val files = android.provider.MediaStore.Files.getContentUri("external")
  val columns = arrayOf(
    android.provider.MediaStore.Files.FileColumns._ID,
    android.provider.MediaStore.Files.FileColumns.DISPLAY_NAME,
    android.provider.MediaStore.Files.FileColumns.SIZE,
    android.provider.MediaStore.Files.FileColumns.MIME_TYPE,
    android.provider.MediaStore.Files.FileColumns.MEDIA_TYPE,
  )
  val image = android.provider.MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE
  val video = android.provider.MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO
  val selection = "${android.provider.MediaStore.Files.FileColumns.MEDIA_TYPE} IN ($image, $video)"
  val order = "${android.provider.MediaStore.Files.FileColumns.DATE_ADDED} DESC"
  runCatching {
    context.contentResolver.query(files, columns, selection, null, order)?.use { cursor ->
      var taken = 0
      while (cursor.moveToNext() && taken < limit) {
        val id = cursor.getLong(0)
        val base = if (cursor.getInt(4) == video) {
          android.provider.MediaStore.Video.Media.EXTERNAL_CONTENT_URI
        } else {
          android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        }
        out += android.content.ContentUris.withAppendedId(base, id).toString()
        out += cursor.getString(1) ?: "media"
        out += if (cursor.isNull(2)) "" else cursor.getLong(2).toString()
        out += cursor.getString(3) ?: ""
        taken += 1
      }
    }
  }
  out
}
