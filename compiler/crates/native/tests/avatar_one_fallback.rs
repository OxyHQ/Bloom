//! An `Avatar` with no picture draws one fallback on every platform: the initials disc of its initials or its name, else Bloom's
//! person glyph (`GlyphPerson`, Android's `Icons.user`) at 0.6 of the muted disc. Android drew a blue 3D person picture of its own
//! (`DefaultAvatar.kt`), the web an empty disc and iOS an empty popover disc, so the same person had three faces. This holds the
//! Compose runtime to the rule, its group's members to the same path, and the three runtimes to one glyph share.

use std::path::Path;

fn runtime(file: &str) -> String {
    std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime").join(file))
        .unwrap()
}

/// The text of `signature` up to the next top-level declaration's doc comment.
fn function<'a>(text: &'a str, signature: &str) -> &'a str {
    let start = text.find(signature).unwrap_or_else(|| panic!("no `{signature}`"));
    let rest = &text[start..];
    let end = rest[signature.len()..].find("\n/**").map_or(rest.len(), |i| i + signature.len());
    &rest[..end]
}

#[test]
fn an_avatar_with_no_picture_and_no_name_draws_the_person_glyph_on_android() {
    let views = runtime("android/so/oxy/bloom/ui/Views.kt");
    // `Avatar` draws its disc through `AvatarDisc` (and a live one inside `AvatarLive`): the fallback is the disc's.
    let avatar = function(&views, "fun AvatarDisc(\n  source: String?,\n  size: Dp,");
    assert!(
        avatar.contains("Icon(Icons.user, size * AVATAR_GLYPH, Colors.muted)"),
        "Avatar does not draw the person glyph in the muted ink:\n{avatar}"
    );
    assert!(!avatar.contains("DefaultAvatar"), "Avatar still draws a picture of its own:\n{avatar}");
    // A blank name is no name: the glyph, not a `?` disc.
    assert!(avatar.contains("name?.takeIf { it.isNotBlank() }?.let(::avatarInitial)"), "{avatar}");
    assert!(views.contains("internal const val AVATAR_GLYPH = 0.6f"));
}

#[test]
fn the_default_avatar_picture_is_gone_from_the_runtime() {
    assert!(
        !Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui/DefaultAvatar.kt")
            .exists()
    );
    let embedded =
        std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("src/android.rs")).unwrap();
    assert!(!embedded.contains("DefaultAvatar"), "android.rs still embeds DefaultAvatar.kt");
}

#[test]
fn an_avatar_groups_members_are_bloom_avatars() {
    let group = runtime("android/so/oxy/bloom/ui/AvatarGroup.kt");
    // Every member that is no character is drawn by `Avatar(item.uri ?: "", …)`, so a member with neither a picture nor a letter
    // draws the same glyph as an avatar alone.
    assert_eq!(group.matches("Avatar(\n              item.uri ?: \"\",").count(), 2, "{group}");
    let web = runtime("web/src/avatar-group.ts");
    assert_eq!(web.matches("Avatar(item.uri ?? '', {").count(), 2);
}

#[test]
fn the_three_runtimes_draw_the_glyph_at_the_same_share_of_the_disc() {
    let css = runtime("web/src/nodes.css");
    assert!(css.contains(".bl-avatar-empty > .bl-icon {\n  --bl-icon: calc(var(--bl-avatar) * 0.6);"));
    let display = runtime("web/src/display.ts");
    assert!(display.contains("disc.replaceChildren(Icon(GlyphPerson));"));
    let swift = runtime("ios/Sources/BloomUI/Nodes/Image.swift");
    assert!(swift.contains("static let share: CGFloat = 0.6"));
    assert!(swift.contains("GlyphShape(.user)"));
    assert!(swift.contains("PersonGlyph(diameter: d)"));
}
