// The standard library's HTTP externs (stdlib/Bloom/HTTP.bloom's `extern module "./runtime"`)
// on the JVM and Android, as the TypeScript runtime's over `fetch` (runtime.ts `request`):
// one request over `HttpURLConnection` on the IO dispatcher, its status, headers (lower-cased
// names) and body as text; a timeout or a cancellation throws. A status outside 200–299 is not
// an error here: `HTTPClient.send` (written in Bloom) throws the `HTTPError`, as a
// `BloomError` around it. ADR 0004's logic prototype; nothing of React Native is involved.
package so.oxy.bloom.std

import java.net.HttpURLConnection
import java.net.URI
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The app host's answer to a request before the network, as an OkHttp interceptor or the React
 * Native bench's `fetch` gives one: a bench build's fixture, a test's server. `null` (the default,
 * and the interceptor's answer for a request it does not know): the network.
 */
object BloomHttp {
  @Volatile
  var intercept: ((method: String, url: String, body: String?) -> HTTPReply?)? = null
}

internal suspend fun request(
  method: String,
  url: String,
  headers: Map<String, String>,
  body: String?,
  signal: TaskSignal?,
  timeoutMs: Double,
  directOnly: Boolean = false,
): HTTPReply = withContext(Dispatchers.IO) {
  BloomHttp.intercept?.invoke(method, url, body)?.let { return@withContext it }
  val connection = URI(url).toURL().openConnection() as HttpURLConnection
  try {
    connection.requestMethod = method
    connection.instanceFollowRedirects = !directOnly
    if (directOnly) connection.useCaches = false
    if (timeoutMs > 0) {
      connection.connectTimeout = timeoutMs.toInt()
      connection.readTimeout = timeoutMs.toInt()
    }
    for ((name, value) in headers) connection.setRequestProperty(name, value)
    if (body != null) {
      connection.doOutput = true
      connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
    }
    val status = connection.responseCode
    val stream = if (status in 200..399) connection.inputStream else connection.errorStream
    val text = stream?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
    val out = LinkedHashMap<String, String>()
    for ((name, values) in connection.headerFields) {
      if (name != null) out[name.lowercase()] = values.joinToString(", ")
    }
    parseJSONAhead(text, out["content-type"])
    HTTPReply(status.toLong(), text, out)
  } finally {
    connection.disconnect()
  }
}

/**
 * `HTTPClient.download`: the request, its body (when the status is 200–299) streamed to a file in the cache while the connection is open,
 * then written where the person chooses ([BloomFiles.documentWriter]: Android's `ACTION_CREATE_DOCUMENT`, named [name], typed [mimeType] or
 * the response's own type). The bytes never become text. `text` is `"saved"` once written, empty when the person backs out; for any other
 * status it is the body, read whole, and nothing is saved. The cached copy is always deleted; with no writer (the JVM) it throws.
 */
internal suspend fun requestDownload(
  method: String,
  url: String,
  headers: Map<String, String>,
  body: String?,
  signal: TaskSignal?,
  timeoutMs: Double,
  name: String,
  mimeType: String,
): HTTPReply {
  val intercepted = BloomHttp.intercept?.invoke(method, url, body)
  if (intercepted != null && intercepted.status !in 200L..299L) return intercepted
  val folder = BloomFiles.cacheDir?.invoke()
  val cached = java.io.File.createTempFile("bloom-download", null, folder)
  try {
    val received = if (intercepted != null) {
      withContext(Dispatchers.IO) { cached.writeBytes(intercepted.text.toByteArray(Charsets.UTF_8)) }
      intercepted
    } else {
      withContext(Dispatchers.IO) {
        val connection = URI(url).toURL().openConnection() as HttpURLConnection
        val closing = coroutineContext.job.invokeOnCompletion { connection.disconnect() }
        try {
          connection.requestMethod = method
          connection.instanceFollowRedirects = true
          if (timeoutMs > 0) {
            connection.connectTimeout = timeoutMs.toInt()
            connection.readTimeout = timeoutMs.toInt()
          }
          for ((key, value) in headers) connection.setRequestProperty(key, value)
          if (body != null) {
            connection.doOutput = true
            connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
          }
          val status = connection.responseCode
          val out = LinkedHashMap<String, String>()
          for ((key, values) in connection.headerFields) {
            if (key != null) out[key.lowercase()] = values.joinToString(", ")
          }
          if (status !in 200..299) {
            val text = connection.errorStream?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
            return@withContext HTTPReply(status.toLong(), text, out)
          }
          connection.inputStream.use { input ->
            cached.outputStream().use { file ->
              val buffer = ByteArray(64 * 1024)
              while (true) {
                coroutineContext.ensureActive()
                if (signal?.aborted == true) throw CancellationException("cancelled")
                val read = input.read(buffer)
                if (read < 0) break
                file.write(buffer, 0, read)
              }
            }
          }
          HTTPReply(status.toLong(), "", out)
        } finally {
          closing.dispose()
          connection.disconnect()
        }
      }
    }
    if (received.status !in 200L..299L) return received
    val writer = BloomFiles.documentWriter ?: throw IllegalStateException("Bloom: nowhere to save a file here")
    val given = received.headers["content-type"]?.substringBefore(';')?.trim().orEmpty()
    val type = mimeType.ifEmpty { given.ifEmpty { "application/octet-stream" } }
    val target = writer(name, type) ?: return HTTPReply(received.status, "", received.headers)
    withContext(Dispatchers.IO) {
      target.use { out -> cached.inputStream().use { it.copyTo(out, 64 * 1024) } }
    }
    return HTTPReply(received.status, "saved", received.headers)
  } finally {
    cached.delete()
  }
}

/**
 * A request that outlives its screen (`HTTPClient.beacon`, the web's `fetch` `keepalive`): [request] on the task scope,
 * which the process keeps running after the app leaves the front. Its answer is not read and a failure is dropped.
 */
internal fun requestKeepalive(method: String, url: String, headers: Map<String, String>, body: String?) {
  bloomTasks.launch {
    try {
      request(method, url, headers, body, null, 30_000.0)
    } catch (_: Throwable) {
      // Dropped, as the web's keepalive drops it.
    }
  }
}

/**
 * `request`, the body handed to [onChunk] as it arrives (`HTTPClient.stream`, as the TypeScript
 * runtime's `requestStream` over `fetch`'s stream): text read a chunk at a time through a UTF-8 reader,
 * so a character is never split. A status outside 200–299 has its body read whole into `text` and no
 * chunk. The blocking read ends when the coroutine is cancelled (the connection is closed), and a
 * [signal] that was aborted stops it between chunks. The host's [BloomHttp.intercept] answers a test's
 * request whole, delivered as one chunk. The timeout is the connection's and the silence between chunks.
 */
internal suspend fun requestStream(
  method: String,
  url: String,
  headers: Map<String, String>,
  body: String?,
  signal: TaskSignal?,
  timeoutMs: Double,
  onChunk: (String) -> Unit,
): HTTPReply = withContext(Dispatchers.IO) {
  BloomHttp.intercept?.invoke(method, url, body)?.let { reply ->
    if (reply.status in 200..299 && reply.text.isNotEmpty()) onChunk(reply.text)
    return@withContext if (reply.status in 200..299) HTTPReply(reply.status, "", reply.headers) else reply
  }
  val connection = URI(url).toURL().openConnection() as HttpURLConnection
  // A closed connection ends a read that is blocked: cancelling the call must not wait for the server.
  val closing = coroutineContext.job.invokeOnCompletion { connection.disconnect() }
  try {
    connection.requestMethod = method
    connection.instanceFollowRedirects = true
    if (timeoutMs > 0) {
      connection.connectTimeout = timeoutMs.toInt()
      connection.readTimeout = timeoutMs.toInt()
    }
    for ((name, value) in headers) connection.setRequestProperty(name, value)
    if (body != null) {
      connection.doOutput = true
      connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
    }
    val status = connection.responseCode
    val out = LinkedHashMap<String, String>()
    for ((name, values) in connection.headerFields) {
      if (name != null) out[name.lowercase()] = values.joinToString(", ")
    }
    if (status !in 200..299) {
      val text = connection.errorStream?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
      return@withContext HTTPReply(status.toLong(), text, out)
    }
    connection.inputStream.reader(Charsets.UTF_8).use { reader ->
      val buffer = CharArray(4096)
      while (true) {
        coroutineContext.ensureActive()
        if (signal?.aborted == true) throw CancellationException("cancelled")
        val read = reader.read(buffer)
        if (read < 0) break
        if (read > 0) onChunk(String(buffer, 0, read))
      }
    }
    HTTPReply(status.toLong(), "", out)
  } finally {
    closing.dispose()
    connection.disconnect()
  }
}

/**
 * `request`, whatever its status (`HTTPClient.streamBytes`, as the TypeScript runtime's `requestBytes` over `fetch`'s stream): the
 * status and headers handed to [onHead] once, then the body to [onChunk] as bytes (numbers 0 to 255) as it arrives, the error body
 * of a status outside 200–299 too. The blocking read ends when the coroutine is cancelled (the connection is closed), and a [signal]
 * that was aborted stops it between chunks. The host's [BloomHttp.intercept] answers a test's request whole, as one chunk. The timeout
 * is the connection's and the silence between chunks.
 */
internal suspend fun requestBytes(
  method: String,
  url: String,
  headers: Map<String, String>,
  body: String?,
  signal: TaskSignal?,
  timeoutMs: Double,
  onHead: (Long, Map<String, String>) -> Unit,
  onChunk: (List<Long>) -> Unit,
): HTTPReply = withContext(Dispatchers.IO) {
  BloomHttp.intercept?.invoke(method, url, body)?.let { reply ->
    onHead(reply.status, reply.headers)
    val bytes = reply.text.toByteArray(Charsets.UTF_8)
    if (bytes.isNotEmpty()) onChunk(bytes.map { (it.toInt() and 0xFF).toLong() })
    return@withContext HTTPReply(reply.status, "", reply.headers)
  }
  val connection = URI(url).toURL().openConnection() as HttpURLConnection
  // A closed connection ends a read that is blocked: cancelling the call must not wait for the server.
  val closing = coroutineContext.job.invokeOnCompletion { connection.disconnect() }
  try {
    connection.requestMethod = method
    connection.instanceFollowRedirects = true
    if (timeoutMs > 0) {
      connection.connectTimeout = timeoutMs.toInt()
      connection.readTimeout = timeoutMs.toInt()
    }
    for ((name, value) in headers) connection.setRequestProperty(name, value)
    if (body != null) {
      connection.doOutput = true
      connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
    }
    val status = connection.responseCode
    val out = LinkedHashMap<String, String>()
    for ((name, values) in connection.headerFields) {
      if (name != null) out[name.lowercase()] = values.joinToString(", ")
    }
    onHead(status.toLong(), out)
    val stream = if (status in 200..399) connection.inputStream else connection.errorStream
    stream?.use { input ->
      val buffer = ByteArray(8192)
      while (true) {
        coroutineContext.ensureActive()
        if (signal?.aborted == true) throw CancellationException("cancelled")
        val read = input.read(buffer)
        if (read < 0) break
        if (read > 0) onChunk(List(read) { (buffer[it].toInt() and 0xFF).toLong() })
      }
    }
    HTTPReply(status.toLong(), "", out)
  } finally {
    closing.dispose()
    connection.disconnect()
  }
}

/**
 * `HTTPClient.reachable`: whether any server answers a GET of [url], whatever its status (its body unread). There is no CORS here, so
 * the answer itself says it; a refused connection, an unknown host or the timeout is `false`, a cancellation throws.
 */
internal suspend fun requestReachable(url: String, signal: TaskSignal?, timeoutMs: Double): Boolean = withContext(Dispatchers.IO) {
  if (signal?.aborted == true) throw CancellationException("cancelled")
  val connection = try {
    URI(url).toURL().openConnection() as HttpURLConnection
  } catch (_: Exception) {
    return@withContext false
  }
  val closing = coroutineContext.job.invokeOnCompletion { connection.disconnect() }
  try {
    connection.requestMethod = "GET"
    connection.instanceFollowRedirects = false
    connection.useCaches = false
    if (timeoutMs > 0) {
      connection.connectTimeout = timeoutMs.toInt()
      connection.readTimeout = timeoutMs.toInt()
    }
    connection.responseCode
    true
  } catch (error: CancellationException) {
    throw error
  } catch (_: java.io.IOException) {
    coroutineContext.ensureActive()
    if (signal?.aborted == true) throw CancellationException("cancelled")
    false
  } finally {
    closing.dispose()
    connection.disconnect()
  }
}

/** A file's bytes for an upload: a `file:` URL's, else the host's opener (`content:`). */
private fun openForUpload(url: String): java.io.InputStream? =
  if (url.startsWith("file:")) java.io.File(URI(url)).inputStream() else BloomFiles.contentOpener?.invoke(url)

private fun lengthForUpload(url: String): Long = if (url.startsWith("file:")) java.io.File(URI(url)).length() else -1L

/** A form field's or a file name's characters that would end its quotes or its line. */
private fun quoted(text: String): String = text.replace("\"", "%22").replace("\r", "").replace("\n", "")

/**
 * `HTTPClient.upload`: one `multipart/form-data` request, the text fields then the file streamed from [fileURL] (never held whole) with the share
 * sent reported to [onProgress]; a cancelled call closes the connection and an aborted [signal] stops it between writes. The status and body are
 * read as [request]'s are. It is [requestUploadFiles] with one file.
 */
internal suspend fun requestUpload(
  method: String,
  url: String,
  headers: Map<String, String>,
  fields: Map<String, String>,
  fileField: String,
  fileURL: String,
  fileName: String,
  mimeType: String,
  signal: TaskSignal?,
  timeoutMs: Double,
  onProgress: (Double) -> Unit,
): HTTPReply = requestUploadFiles(
  method, url, headers, fields, listOf(fileField), listOf(fileURL), listOf(fileName), listOf(mimeType), signal, timeoutMs, onProgress,
)

/**
 * `HTTPClient.uploadFiles`: one `multipart/form-data` request, the text fields then each file streamed from [fileURLs] (never held whole), in
 * order, as the part [fileFields] names with its name and type, the share of the files' bytes sent reported to [onProgress]; a cancelled call
 * closes the connection and an aborted [signal] stops it between writes. Every file is opened before anything is sent, so a missing one fails
 * the request whole. The status and body are read as [request]'s are.
 */
internal suspend fun requestUploadFiles(
  method: String,
  url: String,
  headers: Map<String, String>,
  fields: Map<String, String>,
  fileFields: List<String>,
  fileURLs: List<String>,
  fileNames: List<String>,
  mimeTypes: List<String>,
  signal: TaskSignal?,
  timeoutMs: Double,
  onProgress: (Double) -> Unit,
): HTTPReply = withContext(Dispatchers.IO) {
  BloomHttp.intercept?.invoke(method, url, null)?.let { return@withContext it }
  val inputs = mutableListOf<java.io.InputStream>()
  try {
    for (fileURL in fileURLs) inputs.add(openForUpload(fileURL) ?: throw java.io.FileNotFoundException(fileURL))
  } catch (error: Throwable) {
    inputs.forEach { runCatching { it.close() } }
    throw error
  }
  val lengths = fileURLs.map { lengthForUpload(it) }
  val total = if (lengths.all { it >= 0 }) lengths.sum() else -1L
  val boundary = "----bloom" + java.util.UUID.randomUUID().toString().replace("-", "")
  val connection = URI(url).toURL().openConnection() as HttpURLConnection
  val closing = coroutineContext.job.invokeOnCompletion { connection.disconnect() }
  try {
    connection.requestMethod = method
    connection.instanceFollowRedirects = true
    if (timeoutMs > 0) {
      connection.connectTimeout = timeoutMs.toInt()
      connection.readTimeout = timeoutMs.toInt()
    }
    for ((name, value) in headers) if (!name.equals("content-type", ignoreCase = true)) connection.setRequestProperty(name, value)
    connection.setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
    connection.doOutput = true
    connection.setChunkedStreamingMode(16 * 1024)
    connection.outputStream.use { out ->
      for ((name, value) in fields) {
        out.write("--$boundary\r\nContent-Disposition: form-data; name=\"${quoted(name)}\"\r\n\r\n".toByteArray(Charsets.UTF_8))
        out.write(value.toByteArray(Charsets.UTF_8))
        out.write("\r\n".toByteArray(Charsets.UTF_8))
      }
      onProgress(0.0)
      val buffer = ByteArray(16 * 1024)
      var sent = 0L
      inputs.forEachIndexed { index, input ->
        val field = fileFields.getOrElse(index) { "file" }
        val name = fileNames.getOrElse(index) { "file" }
        val type = mimeTypes.getOrElse(index) { "application/octet-stream" }
        out.write(
          ("--$boundary\r\nContent-Disposition: form-data; name=\"${quoted(field)}\"; filename=\"${quoted(name)}\"\r\n" +
            "Content-Type: $type\r\n\r\n").toByteArray(Charsets.UTF_8),
        )
        input.use {
          while (true) {
            coroutineContext.ensureActive()
            if (signal?.aborted == true) throw CancellationException("cancelled")
            val read = it.read(buffer)
            if (read < 0) break
            out.write(buffer, 0, read)
            sent += read
            if (total > 0) onProgress((sent.toDouble() / total).coerceAtMost(1.0))
          }
        }
        out.write("\r\n".toByteArray(Charsets.UTF_8))
      }
      out.write("--$boundary--\r\n".toByteArray(Charsets.UTF_8))
    }
    onProgress(1.0)
    val status = connection.responseCode
    val stream = if (status in 200..399) connection.inputStream else connection.errorStream
    val text = stream?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
    val out = LinkedHashMap<String, String>()
    for ((name, values) in connection.headerFields) {
      if (name != null) out[name.lowercase()] = values.joinToString(", ")
    }
    HTTPReply(status.toLong(), text, out)
  } finally {
    inputs.forEach { runCatching { it.close() } }
    closing.dispose()
    connection.disconnect()
  }
}

/**
 * `HTTPClient.putFileRange`: bytes [start] until [end] of the file at [fileURL] PUT to [url] (an absolute presigned URL) with a fixed
 * length and nothing else, no header of the caller's and no redirect followed, streamed with the bytes sent reported to [onProgress]; a
 * cancelled call closes the connection and an aborted [signal] stops it between writes. The status is the caller's to read.
 */
internal suspend fun requestPutRange(
  url: String,
  fileURL: String,
  start: Long,
  end: Long,
  signal: TaskSignal?,
  timeoutMs: Double,
  onProgress: (Long) -> Unit,
): HTTPReply = withContext(Dispatchers.IO) {
  BloomHttp.intercept?.invoke("PUT", url, null)?.let { return@withContext it }
  val length = (end - start).coerceAtLeast(0L)
  val connection = URI(url).toURL().openConnection() as HttpURLConnection
  val closing = coroutineContext.job.invokeOnCompletion { connection.disconnect() }
  try {
    connection.requestMethod = "PUT"
    connection.instanceFollowRedirects = false
    connection.useCaches = false
    if (timeoutMs > 0) {
      connection.connectTimeout = timeoutMs.toInt()
      connection.readTimeout = timeoutMs.toInt()
    }
    connection.doOutput = true
    connection.setFixedLengthStreamingMode(length)
    val input = openForUpload(fileURL) ?: throw java.io.FileNotFoundException(fileURL)
    input.use {
      var skipped = 0L
      while (skipped < start) {
        val step = it.skip(start - skipped)
        if (step <= 0) {
          if (it.read() < 0) throw java.io.EOFException(fileURL)
          skipped += 1
        } else {
          skipped += step
        }
      }
      connection.outputStream.use { out ->
        val buffer = ByteArray(64 * 1024)
        var sent = 0L
        while (sent < length) {
          coroutineContext.ensureActive()
          if (signal?.aborted == true) throw CancellationException("cancelled")
          val read = it.read(buffer, 0, minOf(buffer.size.toLong(), length - sent).toInt())
          if (read < 0) throw java.io.EOFException(fileURL)
          out.write(buffer, 0, read)
          sent += read
          onProgress(sent)
        }
      }
    }
    val status = connection.responseCode
    val stream = if (status in 200..399) connection.inputStream else connection.errorStream
    val text = stream?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
    HTTPReply(status.toLong(), text, LinkedHashMap())
  } finally {
    closing.dispose()
    connection.disconnect()
  }
}

/** The `HTTPError` an error is (`as? HTTPError`, `catch let e as HTTPError`), or `null`. */
internal fun httpErrorFrom(error: Throwable): HTTPError? = (error as? BloomError)?.value as? HTTPError

private class RefreshFlight {
  var generation = 0L
  var running: CompletableDeferred<Boolean>? = null
}

private val refreshFlights = java.util.WeakHashMap<Any, RefreshFlight>()

/** How many refreshes of `owner` have succeeded: a request notes it before it is sent. */
internal fun flightGeneration(owner: Any): Long = synchronized(refreshFlights) { refreshFlights[owner]?.generation ?: 0L }

/**
 * `HTTPClient`'s refresh after a 401, one at a time per authorization: the first caller runs `work`, whoever comes while it runs
 * waits for that same answer, and a caller whose request was sent before the last successful refresh (`seen` is older) needs none.
 * A refresh that answers `false`, or whose caller is cancelled, is shared the same way (a cancelled one answers `false` to the others).
 */
internal suspend fun singleFlight(owner: Any, seen: Long, work: suspend () -> Boolean): Boolean {
  var mine: CompletableDeferred<Boolean>? = null
  var done = false
  val shared = synchronized(refreshFlights) {
    val flight = refreshFlights.getOrPut(owner) { RefreshFlight() }
    if (flight.generation > seen) {
      done = true
      null
    } else {
      flight.running ?: CompletableDeferred<Boolean>().also {
        flight.running = it
        mine = it
      }
    }
  }
  if (done) return true
  val leader = mine ?: return shared!!.await()
  var ok = false
  try {
    ok = work()
  } finally {
    synchronized(refreshFlights) {
      val flight = refreshFlights.getValue(owner)
      if (ok) flight.generation += 1
      flight.running = null
    }
    leader.complete(ok)
  }
  return ok
}

/** `error.httpStatus`: an `HTTPError`'s status, or `null`. */
internal fun errorStatus(error: Throwable): Long? = httpErrorFrom(error)?.status

/** `error.httpBody`: an `HTTPError`'s body, or `null`. */
internal fun errorBody(error: Throwable): String? = httpErrorFrom(error)?.body
