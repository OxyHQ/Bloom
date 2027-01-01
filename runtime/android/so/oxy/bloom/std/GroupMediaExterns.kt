// An encrypted LiveKit room. One short-lived key provider per membership epoch,
// no automatic publications or subscriptions, and PeerVideo sinks owned by the call.
package so.oxy.bloom.std

import com.twilio.audioswitch.AudioDevice
import io.livekit.android.ConnectOptions
import io.livekit.android.LiveKit
import io.livekit.android.RoomOptions
import io.livekit.android.audio.AudioSwitchHandler
import io.livekit.android.e2ee.BaseKeyProvider
import io.livekit.android.e2ee.E2EEOptions
import io.livekit.android.e2ee.E2EEState
import io.livekit.android.e2ee.KeyProviderKeySize
import io.livekit.android.events.RoomEvent
import io.livekit.android.events.collect
import io.livekit.android.room.Room
import io.livekit.android.room.participant.Participant
import io.livekit.android.room.participant.RemoteParticipant
import io.livekit.android.room.participant.VideoTrackPublishDefaults
import io.livekit.android.room.track.LocalAudioTrack
import io.livekit.android.room.track.LocalVideoTrack
import io.livekit.android.room.track.RemoteAudioTrack
import io.livekit.android.room.track.RemoteTrackPublication
import io.livekit.android.room.track.Track
import io.livekit.android.room.track.TrackPublication
import io.livekit.android.room.track.VideoTrack
import java.net.URI
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import livekit.LivekitModels.Encryption.Type.GCM
import livekit.org.webrtc.FrameCryptorKeyDerivationAlgorithm
import livekit.org.webrtc.PeerConnection

private val senderKey = kotlin.text.Regex("[0-9a-f]{64}")

private class GroupSession(
  val state: (String) -> Unit,
  val video: (String, String) -> Unit,
) {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
  private val authorized = mutableSetOf<String>()
  private val feeds = mutableMapOf<String, Pair<VideoTrack, PeerSink>>()
  private val unpublished = mutableSetOf<Track>()
  private var provider: BaseKeyProvider? = null
  private var room: Room? = null
  private var microphone: LocalAudioTrack? = null
  private var camera: LocalVideoTrack? = null
  private var identity: String? = null
  private var muted = false
  private var silent = false
  private var changing = false
  private var joined = false
  private var closed = false

  /** Events and synchronous controls share the room's main-thread owner. */
  fun control(action: GroupSession.() -> Unit) {
    scope.launch {
      if (closed) return@launch
      try {
        this@GroupSession.action()
      } catch (_: Throwable) {
        finish("failed")
      }
    }
  }

  private fun keys(): BaseKeyProvider {
    check(!closed)
    provider?.let { return it }
    LiveKit.init(BloomPlatform.context.applicationContext)
    return BaseKeyProvider(
      enableSharedKey = false,
      uncryptedMagicBytes = "",
      ratchetWindowSize = 0,
      failureTolerance = -1,
      discardFrameWhenCryptorNotReady = true,
      keyDerivationAlgorithm = FrameCryptorKeyDerivationAlgorithm.PBKDF2,
      keySize = KeyProviderKeySize.BITS_128,
    ).also { provider = it }
  }

  private fun install(sender: String, key: String) {
    require(sender.isNotBlank() && sender != "local" && senderKey.matches(key))
    // BaseKeyProvider.setKey discards the SDK's acceptance result. Use the same
    // per-participant slot zero, but never proceed if the provider refuses it.
    val bytes = key.toByteArray(Charsets.UTF_8)
    try {
      check(keys().rtcKeyProvider.setKey(sender, 0, bytes))
    } finally {
      bytes.fill(0)
    }
  }

  private fun show(live: Room, sender: String, track: VideoTrack) {
    if (closed || feeds[sender]?.first === track) return
    hide(sender)
    if (closed || (sender != "local" && sender !in authorized)) return
    val feed = PeerSink(
      mirror = sender == "local",
      initialize = { live.initVideoRenderer(it) },
      attach = { track.addRenderer(it) },
      // The room can dispose a remote track before emitting TrackUnsubscribed.
      detach = { runCatching { track.removeRenderer(it) } },
    )
    feeds[sender] = track to feed
    video(sender, feed.id)
  }

  private fun hide(sender: String, track: Track? = null) {
    val feed = feeds[sender] ?: return
    if (track != null && feed.first !== track) return
    feeds.remove(sender)
    feed.second.close()
    video(sender, "")
  }

  fun finish(status: String) {
    if (closed) return
    closed = true
    joined = false
    scope.cancel()
    authorized.clear()
    feeds.keys.toList().forEach { hide(it) }
    // LiveKit disposes published tracks on disconnect. Locally captured
    // tracks still waiting for a publication remain our responsibility.
    room?.localParticipant?.trackPublications?.values?.forEach { pub ->
      pub.track?.let { unpublished.remove(it) }
    }
    for (track in unpublished) {
      runCatching { track.stop() }
      runCatching { track.dispose() }
    }
    unpublished.clear()
    runCatching { room?.disconnect() }
    runCatching { room?.release() }
    runCatching { provider?.rtcKeyProvider?.dispose() }
    camera = null
    microphone = null
    room = null
    provider = null
    state(status)
  }

  suspend fun guarded(code: String, operation: suspend () -> Unit) {
    check(!closed) { "call_closed" }
    try {
      operation()
    } catch (cancelled: CancellationException) {
      finish("closed")
      throw cancelled
    } catch (_: Throwable) {
      // Do not surface SDK exceptions, URLs, credentials or sender material.
      finish("failed")
      error(code)
    }
  }

  private fun encrypted(live: Room): Boolean =
    !closed && live.e2eeManager?.enabled == true && live.localParticipant.identity?.value == identity

  private fun participant(sender: String) = room?.remoteParticipants?.get(Participant.Identity(sender))

  private fun subscribe(person: RemoteParticipant, pub: RemoteTrackPublication, track: Track? = pub.track) {
    val live = room ?: return
    if (track != null && pub.track != null && track !== pub.track) {
      track.enabled = false
      return
    }
    val sender = person.identity?.value ?: ""
    val eligible = joined && encrypted(live) && sender in authorized &&
      participant(sender) === person && person.trackPublications[pub.sid] === pub &&
      pub.encryptionType == GCM && when (pub.source) {
        Track.Source.MICROPHONE -> track == null || track is RemoteAudioTrack
        Track.Source.CAMERA -> track == null || track is VideoTrack
        else -> false
      }
    if (!eligible) {
      track?.enabled = false
      if (track is VideoTrack) hide(sender, track)
      pub.setSubscribed(false)
      return
    }
    if (!pub.isDesired) pub.setSubscribed(true)
    if (track == null) return
    track.enabled = !pub.muted
    when (track) {
      is VideoTrack -> if (pub.muted) hide(sender, track) else show(live, sender, track)
      is RemoteAudioTrack -> track.setVolume(if (silent) 0.0 else 1.0)
    }
  }

  private fun refresh(person: RemoteParticipant) {
    person.trackPublications.values.forEach { if (it is RemoteTrackPublication) subscribe(person, it) }
  }

  fun allow(sender: String, key: String) {
    require(identity != sender)
    if (sender in authorized) deny(sender)
    install(sender, key)
    authorized.add(sender)
    if (joined) participant(sender)?.let { refresh(it) }
  }

  fun deny(sender: String) {
    if (!authorized.remove(sender)) return
    hide(sender)
    participant(sender)?.let { refresh(it) }
  }

  private fun connected(live: Room) {
    check(encrypted(live))
    joined = true
    live.setSpeakerMute(silent)
    live.remoteParticipants.values.forEach { refresh(it) }
    if (!closed) state("connected")
  }

  private fun published(live: Room, participant: Participant, publication: TrackPublication) {
    if (participant === live.localParticipant) check(publication.encryptionType == GCM)
    else if (participant is RemoteParticipant && publication is RemoteTrackPublication) {
      subscribe(participant, publication)
    }
  }

  private fun listen(live: Room) {
    scope.launch {
      try {
        live.events.collect { event ->
          if (!closed) when (event) {
            is RoomEvent.Disconnected, is RoomEvent.FailedToConnect -> finish("failed")
            is RoomEvent.Reconnecting -> {
              joined = false
              live.remoteParticipants.values.forEach { refresh(it) }
              state("disconnected")
            }
            is RoomEvent.Reconnected -> connected(live)
            is RoomEvent.TrackE2EEStateEvent -> when (event.state) {
              E2EEState.NEW, E2EEState.OK -> Unit
              else -> finish("failed")
            }
            is RoomEvent.ParticipantDisconnected -> event.participant.identity?.value?.let { id ->
              if (participant(id) == null || participant(id) === event.participant) deny(id)
            }
            is RoomEvent.TrackPublished -> published(live, event.participant, event.publication)
            is RoomEvent.TrackUnmuted -> published(live, event.participant, event.publication)
            is RoomEvent.TrackMuted -> published(live, event.participant, event.publication)
            is RoomEvent.TrackSubscribed ->
              subscribe(event.participant, event.publication as RemoteTrackPublication, event.track)
            is RoomEvent.TrackUnsubscribed ->
              event.participant.identity?.value?.let { hide(it, event.track) }
            else -> Unit
          }
        }
      } catch (_: Throwable) {
        if (!closed) finish("failed")
      }
    }
  }

  private fun startCamera(live: Room): LocalVideoTrack {
    val track = live.localParticipant.createVideoTrack()
    unpublished.add(track)
    camera = track
    track.startCapture()
    show(live, "local", track)
    return track
  }

  suspend fun capture(withVideo: Boolean) {
    check(!changing && room == null)
    changing = true
    check(permissionRequest("microphone") == "granted" && !closed)
    if (withVideo) check(permissionRequest("camera") == "granted" && !closed)
    val options = RoomOptions(
      adaptiveStream = false, dynacast = false,
      e2eeOptions = E2EEOptions(keyProvider = keys(), encryptionType = GCM),
      videoTrackPublishDefaults = VideoTrackPublishDefaults(simulcast = false),
    )
    val live = LiveKit.create(BloomPlatform.context.applicationContext, options)
    room = live
    microphone = live.localParticipant.createAudioTrack().also {
      unpublished.add(it)
      it.enabled = !muted
    }
    if (withVideo) startCamera(live)
    changing = false
  }

  private suspend fun publishVideo(live: Room, track: LocalVideoTrack) {
    check(encrypted(live) && live.localParticipant.publishVideoTrack(track))
    unpublished.remove(track)
    check(encrypted(live) && live.localParticipant.getTrackPublication(Track.Source.CAMERA)?.encryptionType == GCM)
  }

  suspend fun connect(url: String, token: String, sender: String, key: String, servers: String, relayOnly: Boolean) {
    val live = checkNotNull(room)
    val audio = checkNotNull(microphone)
    check(!changing && identity == null && sender !in authorized)
    require(URI(url).scheme == "wss" && token.isNotBlank())
    identity = sender
    install(sender, key)
    val rtc = PeerConnection.RTCConfiguration(peerIceServers(servers, relayOnly)).apply {
      sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
      iceTransportsType = if (relayOnly) PeerConnection.IceTransportsType.RELAY else PeerConnection.IceTransportsType.ALL
    }
    listen(live)
    state("connecting")
    check(!closed)
    live.connect(url, token, ConnectOptions(autoSubscribe = false, rtcConfig = rtc, audio = false, video = false))
    check(encrypted(live) && live.localParticipant.publishAudioTrack(audio))
    unpublished.remove(audio)
    val publication = live.localParticipant.getTrackPublication(Track.Source.MICROPHONE)
    check(encrypted(live) && publication != null && publication.encryptionType == GCM)
    publication.muted = muted
    camera?.let { publishVideo(live, it) }
    connected(live)
  }

  fun setMuted(value: Boolean) {
    muted = value
    microphone?.enabled = !value
    room?.localParticipant?.getTrackPublication(Track.Source.MICROPHONE)?.muted = value
  }

  suspend fun setCamera(enabled: Boolean) {
    val live = checkNotNull(room) { "camera_unavailable" }
    check(joined && !changing) { "camera_unavailable" }
    if (enabled == (camera != null)) return
    changing = true
    try {
      // Declining permission while adding video leaves the voice call intact.
      if (enabled) check(permissionRequest("camera") == "granted" && joined) { "camera_unavailable" }
      guarded("camera_unavailable") {
        if (enabled) {
          publishVideo(live, startCamera(live))
        } else {
          val track = checkNotNull(camera)
          hide("local")
          live.localParticipant.unpublishTrack(track)
          track.dispose()
          camera = null
        }
      }
    } finally {
      changing = false
    }
  }

  fun setOutputMuted(value: Boolean) {
    silent = value
    val live = room ?: return
    if (joined) {
      live.setSpeakerMute(value)
      live.remoteParticipants.values.forEach { refresh(it) }
    }
  }

  fun speaker(enabled: Boolean): Boolean {
    if (!joined) return false
    val handler = room?.audioHandler as? AudioSwitchHandler ?: return false
    val target = handler.availableAudioDevices.firstOrNull {
      if (enabled) it is AudioDevice.Speakerphone else it is AudioDevice.Earpiece
    } ?: return false
    handler.selectDevice(target)
    return true
  }
}

internal fun groupAvailable(): Boolean = true

internal fun groupOpen(onState: (String) -> Unit, onVideo: (String, String) -> Unit): Any =
  GroupSession(onState, onVideo)

internal suspend fun groupCapture(session: Any?, video: Boolean) = withContext(Dispatchers.Main.immediate) {
  val group = session as GroupSession
  group.guarded("capture_unavailable") { group.capture(video) }
}

internal suspend fun groupConnect(
  session: Any?, url: String, token: String, identity: String, key: String, servers: String, relayOnly: Boolean,
) = withContext(Dispatchers.Main.immediate) {
  val group = session as GroupSession
  group.guarded("group_connection_failed") { group.connect(url, token, identity, key, servers, relayOnly) }
}

internal suspend fun groupAllow(session: Any?, identity: String, key: String) = withContext(Dispatchers.Main.immediate) {
  val group = session as GroupSession
  group.guarded("group_key_unavailable") { group.allow(identity, key) }
}

internal fun groupDeny(session: Any?, identity: String) {
  (session as? GroupSession)?.control { deny(identity) }
}
internal fun groupMuted(session: Any?, muted: Boolean) {
  (session as? GroupSession)?.control { setMuted(muted) }
}
internal suspend fun groupCamera(session: Any?, enabled: Boolean) = withContext(Dispatchers.Main.immediate) {
  (session as GroupSession).setCamera(enabled)
}
internal fun groupOutputMuted(session: Any?, muted: Boolean) {
  (session as? GroupSession)?.control { setOutputMuted(muted) }
}
internal fun groupSpeaker(session: Any?, enabled: Boolean): Boolean =
  runCatching { (session as? GroupSession)?.speaker(enabled) == true }.getOrDefault(false)
internal fun groupClose(session: Any?) {
  (session as? GroupSession)?.control { finish("closed") }
}
