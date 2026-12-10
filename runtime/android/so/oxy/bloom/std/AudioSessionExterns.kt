// `stdlib/Bloom/AudioSession.bloom`'s externs for the kotlin-compose backend: the runtime's session ([so.oxy.bloom.ui.BloomAudio]), which
// every `Video` reads, so the standard library's `AudioSession.shared` and the players share one choice.
package so.oxy.bloom.std

import so.oxy.bloom.ui.BloomAudio

internal fun audioSessionMuted(): Boolean = BloomAudio.muted

internal fun audioSessionLocked(): Boolean = BloomAudio.locked

internal fun audioSessionSetMuted(muted: Boolean) = BloomAudio.setMuted(muted)

internal fun audioSessionToggle() = BloomAudio.toggle()

internal fun observeAudioSession(onChange: () -> Unit) {
  BloomAudio.observe(onChange)
}
