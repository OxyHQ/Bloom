// `stdlib/Bloom/ColorPresets.bloom`'s externs for the kotlin-compose backend: the theme's own lists (`BloomPresets`, written with the palettes by
// `scripts/native-theme-kotlin.ts`) and the token a persisted name stands for.
package so.oxy.bloom.std

import so.oxy.bloom.ui.BloomPresets
import so.oxy.bloom.ui.ColorPreset

internal fun colorPresetNames(): List<String> = BloomPresets.names

internal fun handleColorPresetNames(): List<String> = BloomPresets.handleNames

internal fun premiumColorPresetNames(): List<String> = BloomPresets.premiumNames

internal fun colorPresetNamed(name: String): ColorPreset? = ColorPreset.entries.firstOrNull { it.token == name }
