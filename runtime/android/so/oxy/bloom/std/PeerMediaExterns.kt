// PeerMedia.bloom. One connection, no signalling transport or account information.
// Native WebRTC operations are serialised off the main thread. The UI registry and
// every callback into the program belong to the main thread.
package so.oxy.bloom.std

import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.compose.ui.viewinterop.AndroidView
import io.livekit.android.renderer.TextureViewRenderer
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import livekit.org.webrtc.*
import org.json.JSONArray
import so.oxy.bloom.ui.PeerFeeds

private val rtcExecutor = Executors.newSingleThreadExecutor { task ->
  Thread(task, "Bloom RTC").apply { isDaemon = true }
}
private val rtcDispatcher = rtcExecutor.asCoroutineDispatcher()
private val rtcMain = Handler(Looper.getMainLooper())
private val rtcReady by lazy {
  PeerConnectionFactory.initialize(
    PeerConnectionFactory.InitializationOptions.builder(BloomPlatform.context).createInitializationOptions()
  )
}

private val serverURL = kotlin.text.Regex("""(?:stun|turn)s?:[^\s]+""", RegexOption.IGNORE_CASE)
internal fun peerIceServers(json: String, relayOnly: Boolean): List<PeerConnection.IceServer> {
  val entries = JSONArray(json)
  require(entries.length() <= 8) { "invalid_servers" }
  var turn = false
  val result = List(entries.length()) { index ->
    val server = entries.getJSONObject(index)
    val raw = server.getJSONArray("urls")
    require(raw.length() in 1..8) { "invalid_servers" }
    val urls = List(raw.length()) { at ->
      val value = raw.get(at) as? String ?: error("invalid_servers")
      require(serverURL.matches(value)) { "invalid_servers" }
      if (value.startsWith("turn", ignoreCase = true)) turn = true
      value
    }
    PeerConnection.IceServer.builder(urls)
      .setUsername(server.optString("username", ""))
      .setPassword(server.optString("credential", ""))
      .createIceServer()
  }
  require(!relayOnly || turn) { "relay_unavailable" }
  return result
}

/** Never change the system volume. Leave the user's headset in place on entry. */
@Suppress("DEPRECATION")
internal class PeerAudioRoute {
  private val audio = BloomPlatform.context.getSystemService(AudioManager::class.java)
  private var previousMode: Int? = null
  private var previousSpeaker = false
  private var selected = false

  fun start(speaker: Boolean) {
    val manager = audio ?: return
    if (previousMode != null) return
    previousMode = manager.mode
    previousSpeaker = manager.isSpeakerphoneOn
    manager.mode = AudioManager.MODE_IN_COMMUNICATION
    val hasHeadset = manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any {
      it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET || it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
        it.type == AudioDeviceInfo.TYPE_USB_HEADSET || it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
        it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
        (Build.VERSION.SDK_INT >= 31 && it.type == AudioDeviceInfo.TYPE_BLE_HEADSET)
    }
    if (!hasHeadset && speaker) this.speaker(true)
  }

  fun speaker(enabled: Boolean): Boolean {
    val manager = audio ?: return false
    if (previousMode == null) return false
    if (Build.VERSION.SDK_INT >= 31) {
      val type = if (enabled) AudioDeviceInfo.TYPE_BUILTIN_SPEAKER else AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
      val target = manager.availableCommunicationDevices.firstOrNull { it.type == type } ?: return false
      if (!manager.setCommunicationDevice(target)) return false
    } else {
      manager.isSpeakerphoneOn = enabled
      if (manager.isSpeakerphoneOn != enabled) return false
    }
    selected = true
    return true
  }

  fun close() {
    val manager = audio ?: return
    val mode = previousMode ?: return
    previousMode = null
    if (selected) {
      if (Build.VERSION.SDK_INT >= 31) {
        manager.clearCommunicationDevice()
      } else {
        manager.isSpeakerphoneOn = previousSpeaker
      }
    }
    if (manager.mode == AudioManager.MODE_IN_COMMUNICATION) manager.mode = mode
    selected = false
  }
}

/** A view disappearing doesn't own the camera. A session ending detaches all
 * renderers *before* freeing any native track, including a view still in composition. */
internal class PeerSink(
  private val mirror: Boolean,
  private val initialize: (TextureViewRenderer) -> Unit,
  private val attach: (TextureViewRenderer) -> Unit,
  private val detach: (TextureViewRenderer) -> Unit,
) {
  constructor(track: VideoTrack, egl: EglBase.Context, mirror: Boolean) : this(
    mirror, { it.init(egl, null) }, { track.addSink(it) }, { track.removeSink(it) },
  )

  private val renderers = mutableSetOf<TextureViewRenderer>()
  private var disposed = false
  val id = PeerFeeds.register { modifier ->
    if (!disposed) AndroidView(
      modifier = modifier,
      factory = { context ->
        TextureViewRenderer(context).also { view ->
          initialize(view)
          view.setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FILL)
          view.setMirror(mirror)
          renderers.add(view)
          attach(view)
        }
      },
      onRelease = { release(it) },
    )
  }

  private fun release(view: TextureViewRenderer) {
    if (renderers.remove(view)) {
      try {
        detach(view)
      } finally {
        view.release()
      }
    }
  }

  fun close() {
    disposed = true
    PeerFeeds.remove(id)
    renderers.toList().forEach(::release)
  }
}

private val fingerprintLine = kotlin.text.Regex(
  """^a=fingerprint:sha-(?:256|384|512) [A-F0-9:]+\r?$""",
  setOf(RegexOption.MULTILINE, RegexOption.IGNORE_CASE)
)
private fun checkedSdp(sdp: String): String {
  require(sdp.length in 1..64000 && fingerprintLine.containsMatchIn(sdp)) { "invalid_description" }
  return sdp
}

// setLocalDescription implicitly makes the appropriate offer or answer.
private class DescriptionSet : SdpObserver {
  val done = CompletableDeferred<Unit>()
  override fun onSetSuccess() { done.complete(Unit) }
  override fun onSetFailure(error: String?) { done.completeExceptionally(IllegalStateException("invalid_description")) }
  override fun onCreateSuccess(value: SessionDescription?) = Unit
  override fun onCreateFailure(error: String?) = onSetFailure(error)
}

// Android may report COMPLETE with only the loopback interface, before the
// network monitor attaches Wi-Fi. A non-trickle offer needs a real route.
// WebRTC sends both callbacks on the signalling thread. Close may run anywhere.
internal class PeerGathering {
  private val ready = CompletableDeferred<Unit>()
  private var hasRoute = false
  private var complete = false

  fun gatheringDone(done: Boolean) {
    complete = done
    if (complete && hasRoute) ready.complete(Unit)
  }

  fun candidate(sdp: String) {
    if (sdp.isBlank()) return
    hasRoute = true
    if (complete) ready.complete(Unit)
  }

  suspend fun await() {
    // At the deadline the caller may still use the candidates collected so far.
    withTimeoutOrNull(8500L) { ready.await() }
  }

  fun close() { ready.complete(Unit) }
}

private class PeerRig(
  val state: (String) -> Unit,
  val video: (String, String) -> Unit,
) {
  val closed = AtomicBoolean()
  private val gathering = PeerGathering()
  val route = PeerAudioRoute()
  // The main thread owns sinks and the camera permission prompt.
  private val sinks = mutableMapOf<String, PeerSink>()
  var requested = false
  private var factory: PeerConnectionFactory? = null
  private var audioSource: AudioSource? = null
  private var audio: AudioTrack? = null
  private var remoteAudio: AudioTrack? = null
  private var egl: EglBase? = null
  private var videoSource: VideoSource? = null
  private var thread: SurfaceTextureHelper? = null
  private var camera: CameraVideoCapturer? = null
  private var local: VideoTrack? = null
  private var started = false
  private var front = true
  private var pc: PeerConnection? = null
  private var muted = false
  private var silent = false

  fun checkOpen() = check(!closed.get()) { "call_closed" }

  private fun main(action: () -> Unit) {
    rtcMain.post { if (!closed.get()) action() }
  }

  fun onWorker(action: () -> Unit) {
    rtcExecutor.execute { if (!closed.get()) action() }
  }

  private fun show(side: String, track: VideoTrack?) = main {
    val old = sinks.remove(side)
    old?.close()
    val context = egl?.eglBaseContext
    if (track != null && context != null) {
      val sink = PeerSink(track, context, side == "local" && front)
      sinks[side] = sink
      video(side, sink.id)
    } else if (old != null) video(side, "")
  }

  private fun event(value: String) = main { state(value) }

  private val events = object : CameraVideoCapturer.CameraEventsHandler {
    override fun onCameraError(reason: String?) = event("failed")
    override fun onCameraDisconnected() = event("failed")
    override fun onCameraFreezed(reason: String?) = event("failed")
    override fun onCameraOpening(name: String?) = Unit
    override fun onFirstFrameAvailable() = Unit
    override fun onCameraClosed() = Unit
  }

  fun capture(withVideo: Boolean) {
    checkOpen()
    rtcReady
    val build = PeerConnectionFactory.builder()
    if (withVideo) {
      val context = EglBase.create().also { egl = it }.eglBaseContext
      build.setVideoEncoderFactory(DefaultVideoEncoderFactory(context, true, true))
      build.setVideoDecoderFactory(DefaultVideoDecoderFactory(context))
    }
    val media = build.createPeerConnectionFactory().also { factory = it }
    val source = media.createAudioSource(MediaConstraints()).also { audioSource = it }
    audio = media.createAudioTrack("voice", source).also { it.setEnabled(!muted) }
    if (withVideo) {
      checkOpen()
      val context = BloomPlatform.context
      val enumerator: CameraEnumerator =
        if (Camera2Enumerator.isSupported(context)) Camera2Enumerator(context) else Camera1Enumerator(true)
      val list = enumerator.deviceNames
      val name = list.firstOrNull { enumerator.isFrontFacing(it) } ?: list.firstOrNull() ?: error("no_camera")
      front = enumerator.isFrontFacing(name)
      val device = enumerator.createCapturer(name, events) ?: error("no_camera")
      camera = device
      val capture = media.createVideoSource(false).also { videoSource = it }
      val surface = SurfaceTextureHelper.create("Bloom capture", checkNotNull(egl).eglBaseContext)
        ?: error("no_camera")
      thread = surface
      device.initialize(surface, context, capture.capturerObserver)
      local = media.createVideoTrack("video", capture)
      camera(true)
    }
    checkOpen()
  }

  fun mute(value: Boolean) {
    muted = value
    audio?.setEnabled(!value)
  }

  fun outputMute(value: Boolean) {
    silent = value
    remoteAudio?.setEnabled(!value)
  }

  fun camera(on: Boolean) {
    checkOpen()
    val device = camera ?: error("no_camera")
    if (on == started) return
    if (on) {
      device.startCapture(1280, 720, 24)
      started = true
      local?.setEnabled(true)
      show("local", local)
    } else {
      local?.setEnabled(false)
      device.stopCapture()
      started = false
      show("local", null)
    }
  }

  private val observer = object : PeerConnection.Observer {
    override fun onConnectionChange(value: PeerConnection.PeerConnectionState) {
      when (value) {
        PeerConnection.PeerConnectionState.NEW -> Unit
        PeerConnection.PeerConnectionState.CONNECTING -> event("connecting")
        PeerConnection.PeerConnectionState.CONNECTED -> event("connected")
        PeerConnection.PeerConnectionState.DISCONNECTED -> event("disconnected")
        PeerConnection.PeerConnectionState.FAILED -> event("failed")
        PeerConnection.PeerConnectionState.CLOSED -> event("closed")
      }
    }

    override fun onIceGatheringChange(value: PeerConnection.IceGatheringState) {
      gathering.gatheringDone(value == PeerConnection.IceGatheringState.COMPLETE)
    }

    // Only the two media sections of a direct call have sinks. Connection callbacks
    // run on WebRTC's signalling thread, which must never block on a UI operation.
    override fun onTrack(transceiver: RtpTransceiver) {
      when (val track = transceiver.receiver.track()) {
        is AudioTrack -> onWorker {
          remoteAudio = track
          track.setEnabled(!silent)
        }
        is VideoTrack -> show("remote", track)
      }
    }

    override fun onSignalingChange(value: PeerConnection.SignalingState) = Unit
    override fun onIceConnectionChange(value: PeerConnection.IceConnectionState) = Unit
    override fun onIceConnectionReceivingChange(value: Boolean) = Unit
    override fun onIceCandidate(candidate: IceCandidate) {
      gathering.candidate(candidate.sdp)
    }
    override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>) = Unit
    override fun onAddStream(stream: MediaStream) = Unit
    override fun onRemoveStream(stream: MediaStream) = Unit
    override fun onDataChannel(channel: DataChannel) = Unit
    override fun onRenegotiationNeeded() = Unit
  }

  fun connect(servers: String, relayOnly: Boolean) {
    checkOpen()
    check(pc == null && audio != null) { "invalid_media_state" }
    val rtc = PeerConnection.RTCConfiguration(peerIceServers(servers, relayOnly)).apply {
      sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
      iceTransportsType = if (relayOnly) PeerConnection.IceTransportsType.RELAY else PeerConnection.IceTransportsType.ALL
    }
    val connection = factory?.createPeerConnection(rtc, observer) ?: error("connection_failed")
    pc = connection
    connection.addTrack(checkNotNull(audio), listOf("call"))
    local?.let { connection.addTrack(it, listOf("call")) }
    checkOpen()
  }

  suspend fun accept(kind: SessionDescription.Type, body: String) {
    checkOpen()
    val connection = checkNotNull(pc) { "invalid_media_state" }
    val set = DescriptionSet()
    connection.setRemoteDescription(set, SessionDescription(kind, checkedSdp(body)))
    withTimeout(10000L) { set.done.await() }
    checkOpen()
  }

  suspend fun describe(kind: SessionDescription.Type): String {
    checkOpen()
    val connection = checkNotNull(pc) { "invalid_media_state" }
    val set = DescriptionSet()
    connection.setLocalDescription(set)
    withTimeout(10000L) { set.done.await() }
    checkOpen()
    gathering.await()
    checkOpen()
    val value = connection.localDescription ?: error("missing_description")
    require(value.type == kind) { "invalid_media_state" }
    val description = checkedSdp(value.description)
    require(description.lineSequence().any { it.startsWith("a=candidate:") }) { "no_candidates" }
    return description
  }

  fun close() {
    if (!closed.compareAndSet(false, true)) return
    gathering.close()
    val cleanup = Runnable {
      sinks.values.forEach { it.close() }
      sinks.clear()
      route.close()
      rtcExecutor.execute {
        pc?.dispose()
        pc = null
        remoteAudio = null
        if (started) runCatching { camera?.stopCapture() }
        camera?.dispose()
        thread?.dispose()
        local?.dispose()
        audio?.dispose()
        videoSource?.dispose()
        audioSource?.dispose()
        factory?.dispose()
        egl?.release()
      }
      state("closed")
    }
    if (Looper.myLooper() == Looper.getMainLooper()) cleanup.run() else rtcMain.post(cleanup)
  }
}

private fun rig(peer: Any?) = peer as PeerRig

internal fun peerAvailable(): Boolean = true

internal fun peerOpen(state: (String) -> Unit, video: (String, String) -> Unit): Any =
  PeerRig(state, video)

internal suspend fun peerCapture(peer: Any?, video: Boolean) = withContext(Dispatchers.Main.immediate) {
  val rig = rig(peer)
  rig.checkOpen()
  check(!rig.requested) { "invalid_media_state" }
  rig.requested = true
  try {
    check(permissionRequest("microphone") == "granted") { "microphone_unavailable" }
    rig.checkOpen()
    if (video) {
      check(permissionRequest("camera") == "granted") { "camera_unavailable" }
      rig.checkOpen()
    }
    withContext(rtcDispatcher) { rig.capture(video) }
    rig.checkOpen()
    rig.route.start(video)
  } catch (failure: Throwable) {
    rig.close()
    throw failure
  }
}

internal suspend fun peerConnect(peer: Any?, servers: String, relayOnly: Boolean) =
  withContext(rtcDispatcher) { rig(peer).connect(servers, relayOnly) }

internal suspend fun peerOffer(peer: Any?): String = withContext(rtcDispatcher) {
  rig(peer).describe(SessionDescription.Type.OFFER)
}

internal suspend fun peerAnswer(peer: Any?, offer: String): String = withContext(rtcDispatcher) {
  val rig = rig(peer)
  rig.accept(SessionDescription.Type.OFFER, offer)
  rig.describe(SessionDescription.Type.ANSWER)
}

internal suspend fun peerAccept(peer: Any?, answer: String) = withContext(rtcDispatcher) {
  rig(peer).accept(SessionDescription.Type.ANSWER, answer)
}

internal fun peerMuted(peer: Any?, muted: Boolean) {
  val rig = rig(peer)
  rig.onWorker { rig.mute(muted) }
}

internal suspend fun peerCamera(peer: Any?, enabled: Boolean) =
  withContext(rtcDispatcher) { rig(peer).camera(enabled) }

internal fun peerOutputMuted(peer: Any?, muted: Boolean) {
  val rig = rig(peer)
  rig.onWorker { rig.outputMute(muted) }
}

internal fun peerSpeaker(peer: Any?, enabled: Boolean): Boolean {
  val rig = rig(peer)
  return !rig.closed.get() && rig.route.speaker(enabled)
}

internal fun peerClose(peer: Any?) { (peer as? PeerRig)?.close() }
