// Bloom (avatars): AvatarPaint.bloom on iOS: `AgentAvatar`'s own paint (`BloomAgentAvatarPresets.skin`, its account colours), so what
// an editor stores is what the avatar draws, as on the web and Android.
import Foundation

/// `hex` (`#rrggbb`) as an avatar's skin: its own RGB unless it is darker than L* 45, which it is lifted to. Anything that is not a
/// `#rrggbb` comes back as it is.
public func avatarSkinColor(_ hex: String) -> String {
  let t = hex.trimmingCharacters(in: .whitespacesAndNewlines)
  guard t.count == 7, let rgb = BloomAgentAvatarPresets.hex(t) else { return hex }
  return avatarPaintHex(BloomAgentAvatarPresets.skin(rgb))
}

/// The body paint an account colour draws, `#rrggbb`: a colour preset's key paints its seed, a hex itself, both lifted to the skin
/// floor; nil for a colour that names nothing.
public func avatarAccountPaint(_ color: String) -> String? {
  let key = color.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
  guard let seed = BloomAgentAvatarPresets.accountColors[key] ?? BloomAgentAvatarPresets.hex(key) else { return nil }
  return avatarPaintHex(BloomAgentAvatarPresets.skin(seed))
}

private func avatarPaintHex(_ rgb: UInt32) -> String { String(format: "#%06x", rgb & 0xFF_FFFF) }
