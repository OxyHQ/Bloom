// `stdlib/Bloom/AppIntegrity.bloom` for the kotlin-compose backend: Google Play Integrity's standard request
// (`com.google.android.play:integrity`, linked only into an app whose code names AppIntegrity). The token provider is prepared once per
// Google Cloud project and kept for the process; when Google says it is no longer valid (INTEGRITY_TOKEN_PROVIDER_INVALID, -19) it is
// prepared again and the request tried once more. The token is opaque here: the server that asked decrypts and verifies it with Google.
// The answers are `AppIntegrity.bloom`'s: `["0", token]`, `["2", Google's error code]`, `["3", reason]`.
package so.oxy.bloom.std

import com.google.android.gms.tasks.Task
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.StandardIntegrityException
import com.google.android.play.core.integrity.StandardIntegrityManager
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

private object PlayIntegrity {
  /** Google's code for a provider that must be prepared again. */
  const val PROVIDER_INVALID = -19

  val lock = Mutex()
  var project: Long? = null
  var provider: StandardIntegrityManager.StandardIntegrityTokenProvider? = null

  val manager: StandardIntegrityManager by lazy { IntegrityManagerFactory.createStandard(BloomPlatform.context) }

  suspend fun <T> Task<T>.awaited(): T =
    suspendCancellableCoroutine { continuation ->
      addOnSuccessListener { continuation.resume(it) }
      addOnFailureListener { continuation.resumeWithException(it) }
      addOnCanceledListener { continuation.cancel() }
    }

  suspend fun provider(project: Long, fresh: Boolean): StandardIntegrityManager.StandardIntegrityTokenProvider =
    lock.withLock {
      val held = provider
      if (!fresh && held != null && this.project == project) return@withLock held
      val prepared =
        manager
          .prepareIntegrityToken(
            StandardIntegrityManager.PrepareIntegrityTokenRequest.builder().setCloudProjectNumber(project).build(),
          ).awaited()
      this.project = project
      provider = prepared
      prepared
    }

  suspend fun token(project: Long, requestHash: String, fresh: Boolean): String =
    provider(project, fresh)
      .request(StandardIntegrityManager.StandardIntegrityTokenRequest.builder().setRequestHash(requestHash).build())
      .awaited()
      .token()
}

internal fun appIntegrityMethod(): String = "play-integrity"

internal suspend fun appIntegrityPlayToken(cloudProjectNumber: String, requestHash: String): List<String> {
  val project = cloudProjectNumber.toLongOrNull() ?: return listOf("2", "-16")
  return try {
    listOf("0", PlayIntegrity.token(project, requestHash, fresh = false))
  } catch (first: StandardIntegrityException) {
    if (first.errorCode != PlayIntegrity.PROVIDER_INVALID) return listOf("2", first.errorCode.toString())
    try {
      listOf("0", PlayIntegrity.token(project, requestHash, fresh = true))
    } catch (again: StandardIntegrityException) {
      listOf("2", again.errorCode.toString())
    } catch (other: Exception) {
      if (other is CancellationException) throw other
      listOf("3", other.javaClass.simpleName)
    }
  } catch (other: Exception) {
    if (other is CancellationException) throw other
    listOf("3", other.javaClass.simpleName)
  }
}
