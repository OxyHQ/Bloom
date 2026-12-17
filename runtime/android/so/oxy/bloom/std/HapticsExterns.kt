// `stdlib/Bloom/Haptics.bloom`'s effects for the kotlin-compose backend: the system's predefined vibrations (Android 10+), a
// short one-shot pulse before; nothing on a device without a vibrator or without the app's VIBRATE permission.
package so.oxy.bloom.std

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

private val vibrator: Vibrator? by lazy {
  val context = BloomPlatform.context
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
    (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
  } else {
    @Suppress("DEPRECATION")
    context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
  }
}

/** Plays `effect` ("selection", "light", "medium" or "heavy"). */
internal fun hapticPlay(effect: String) {
  val context = BloomPlatform.context
  if (context.checkSelfPermission(Manifest.permission.VIBRATE) != PackageManager.PERMISSION_GRANTED) return
  val motor = vibrator ?: return
  if (!motor.hasVibrator()) return
  try {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val id = when (effect) {
        "selection" -> VibrationEffect.EFFECT_TICK
        "heavy" -> VibrationEffect.EFFECT_HEAVY_CLICK
        "medium" -> VibrationEffect.EFFECT_CLICK
        else -> VibrationEffect.EFFECT_TICK
      }
      motor.vibrate(VibrationEffect.createPredefined(id))
    } else {
      val ms = when (effect) {
        "selection" -> 6L
        "medium" -> 18L
        "heavy" -> 28L
        else -> 10L
      }
      motor.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
    }
  } catch (_: Exception) {
    // A haptic is never worth an error.
  }
}

/** Android vibrates for the program (`Haptics.isAvailable`). */
internal fun hapticsHardware(): Boolean = true
