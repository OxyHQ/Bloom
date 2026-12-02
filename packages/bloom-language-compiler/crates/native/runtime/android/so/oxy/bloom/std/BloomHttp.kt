// The app's one HTTP client on the JVM and Android (OkHttp): the standard library's HTTP externs
// (HttpExterns.kt, the data layer) and the host's anonymous calls (sign-in's `AuthTransport`, the
// device token's minter) share its connection pool and dispatcher. The anonymous mode is the same
// client with nothing of the reader's: no interceptors (bearer, retry, cache, logging), no cookies,
// no cache, no retry, no redirects, and a whole-call deadline. It carries bytes and answers every
// status as it came: what an answer means is the caller's (OxyCore's `Auth.bloom`), and nothing
// here may tell one identifier from another (oxy ADR 0030 D2). Bodies are never logged.
package so.oxy.bloom.std

import java.io.IOException
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resumeWithException
import kotlin.math.ceil
import kotlin.math.max
import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.CacheControl
import okhttp3.Call
import okhttp3.Callback
import okhttp3.CookieJar
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

/** An anonymous call's answer: any status but a redirect, its JSON-or-not body as text. */
class AnonymousReply(
  val status: Int,
  /** The response's `Content-Type`, or null. */
  val contentType: String?,
  /** The body as UTF-8 text ("" when empty). */
  val body: String,
  /** `Retry-After` in whole seconds (delta-seconds, or a future HTTP-date), or null. */
  val retryAfterSeconds: Double?,
) {
  /** Whether [body] is JSON to parse: an `application/json` answer with a non-blank body. */
  val isJson: Boolean
    get() = contentType?.lowercase()?.contains("application/json") == true && body.isNotBlank()
}

/** A request's tag: an anonymous call, which an interceptor a host adds must pass through untouched. */
object Anonymous

object BloomHttp {
  /** The anonymous mode's whole-call deadline: core's web client takes 5 s; a phone's network, 15 s. */
  const val ANONYMOUS_TIMEOUT_MS = 15_000L

  private val JSON = "application/json".toMediaType()

  /** The methods OkHttp sends only with a body. */
  private val NEEDS_BODY = setOf("POST", "PUT", "PATCH", "PROPPATCH", "REPORT")

  /**
   * The app host's answer to a request before the network, as an OkHttp interceptor or the React
   * Native bench's `fetch` gives one: a bench build's fixture, a test's server. `null` (the default,
   * and the interceptor's answer for a request it does not know): the network. The data layer's
   * requests ask it; the anonymous mode never does. Its answer is the standard library's
   * `HTTPReply` (typed `Any?` here: this file ships without `--std HTTP`, which writes that type).
   */
  @Volatile
  var intercept: ((method: String, url: String, body: String?) -> Any?)? = null

  /**
   * The app's one client. A host may replace it (its own interceptors, pinning) before the first
   * request; the anonymous mode is always derived from it.
   */
  @Volatile
  var shared: OkHttpClient = OkHttpClient()
    set(value) {
      field = value
      anonymousCache = null
    }

  @Volatile
  private var anonymousCache: Pair<OkHttpClient, OkHttpClient>? = null

  /** [shared]'s anonymous mode (same pool and dispatcher). */
  val anonymous: OkHttpClient
    get() {
      val base = shared
      anonymousCache?.let { (from, client) -> if (from === base) return client }
      return anonymousOf(base).also { anonymousCache = base to it }
    }

  /** [base] with nothing of the reader's: see the file's header. */
  fun anonymousOf(base: OkHttpClient, timeoutMs: Long = ANONYMOUS_TIMEOUT_MS): OkHttpClient =
    base.newBuilder().apply {
      interceptors().clear()
      networkInterceptors().clear()
      cookieJar(CookieJar.NO_COOKIES)
      cache(null)
      retryOnConnectionFailure(false)
      followRedirects(false)
      followSslRedirects(false)
      callTimeout(timeoutMs, TimeUnit.MILLISECONDS)
    }.build()

  /**
   * One anonymous request: `Accept: application/json`, `Content-Type: application/json` on any
   * method but GET, [json] as the body (none: an empty one where the method needs a body).
   * Null when the server can't be reached: a network or TLS failure, the deadline, a redirect, or
   * a body that broke off. A cancelled caller cancels the call, and its cancellation propagates.
   */
  suspend fun sendAnonymous(
    method: String,
    url: String,
    json: String?,
    client: OkHttpClient = anonymous,
  ): AnonymousReply? {
    val get = method.equals("GET", ignoreCase = true)
    val body = when {
      get -> null
      json != null -> json.toRequestBody(JSON)
      method.uppercase() in NEEDS_BODY -> ByteArray(0).toRequestBody(JSON)
      else -> null
    }
    val request = Request.Builder()
      .url(url)
      .method(method, body)
      .header("Accept", "application/json")
      .apply { if (!get) header("Content-Type", "application/json") }
      .cacheControl(CacheControl.FORCE_NETWORK)
      .tag(Anonymous::class.java, Anonymous)
      .build()
    return try {
      await(client.newCall(request)) { response ->
        if (response.code in 300..399) null
        else AnonymousReply(
          status = response.code,
          contentType = response.header("Content-Type"),
          body = response.body?.string() ?: "",
          retryAfterSeconds = retryAfterSeconds(response.header("Retry-After")),
        )
      }
    } catch (e: IOException) {
      null
    }
  }

  /**
   * [call] on OkHttp's dispatcher, its response read by [read] there (and closed). An
   * [IOException] (the call's or the body's) is thrown to the caller; a cancelled coroutine
   * cancels [call], and its cancellation propagates.
   */
  suspend fun <T> await(call: Call, read: (Response) -> T): T =
    suspendCancellableCoroutine { cont ->
      cont.invokeOnCancellation { call.cancel() }
      call.enqueue(object : Callback {
        override fun onFailure(call: Call, e: IOException) {
          if (cont.isActive) cont.resumeWithException(e)
        }

        override fun onResponse(call: Call, response: Response) {
          val out = try {
            Result.success(response.use { read(it) })
          } catch (e: IOException) {
            Result.failure(e)
          }
          if (cont.isActive) cont.resumeWith(out)
        }
      })
    }

  /**
   * A `Retry-After` header's wait in whole seconds, as core's `parseRetryAfterSeconds`
   * (utils/asyncUtils.ts): delta-seconds above 0, or an HTTP-date in the future as
   * `max(1, ceil(seconds))`; null when absent, blank, 0, past or malformed.
   */
  fun retryAfterSeconds(header: String?, nowMs: Long = System.currentTimeMillis()): Double? {
    val value = header?.trim().orEmpty()
    if (value.isEmpty()) return null
    if (value.all { it in '0'..'9' }) {
      val seconds = value.toDoubleOrNull() ?: return null
      return if (seconds > 0) seconds else null
    }
    val at = try {
      ZonedDateTime.parse(value, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant().toEpochMilli()
    } catch (e: Exception) {
      return null
    }
    if (at <= nowMs) return null
    return max(1.0, ceil((at - nowMs) / 1000.0))
  }
}
