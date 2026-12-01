// An avatar's disc with no picture, with no Compose (Avatar.tsx's `fallbackColor` and
// `fallbackTextColor`), so the JVM holds it to its cases (tests/jvm/AvatarFallbackConformance.kt).

package so.oxy.bloom.ui

/**
 * The fill an app gives an avatar's initials disc (`Avatar(url, { name:, placeholderColor: })`, an
 * account's seed colour), as ARGB: a CSS colour's text ([parseCssColor]). It wins over the tint
 * the name picks. `null` (none, an empty string, as React's `placeholderColor || tint`, or a text
 * that is not a colour) leaves the tint's fill and letter.
 */
internal fun avatarPlaceholderArgb(placeholderColor: String?): Long? =
  placeholderColor?.takeIf { it.isNotEmpty() }?.let(::parseCssColor)

/** The letter on the app's own fill: white, as Bloom cannot know that colour's contrast. */
internal const val AVATAR_PLACEHOLDER_LETTER: Long = 0xFFFFFFFFL
