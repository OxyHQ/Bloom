//! A glyph is written by the names the set gives it (`runtime/icons/glyphs.txt`): `.moreVertical` is another name for `.more2`'s
//! vertical dots, and `.phone` is the handset. The DOM imports these glyphs from Bloom's set, so each must exist there.

use bloom_lang::bloomui::{icon_component, icon_exists};

#[test]
fn the_vertical_dots_and_the_handset_resolve_to_glyphs_of_the_set() {
    assert_eq!(icon_component("moreVertical"), "GlyphMoreVert");
    assert_eq!(icon_component("more2"), "GlyphMoreVert");
    assert_eq!(icon_component("phone"), "GlyphCall");
    assert_eq!(icon_component("phoneFill"), "GlyphCallFill");
    for component in ["GlyphMoreVert", "GlyphCall", "GlyphCallFill"] {
        assert!(icon_exists(component), "{component} is not in Bloom's icon set");
    }
}

/// Every name of the set's table is a glyph of the set, and an outline's old `Line` spelling is the outline.
#[test]
fn every_name_is_a_glyph_and_line_is_the_outline() {
    for (name, glyph) in bloom_lang::icons::NAMES {
        assert!(icon_exists(glyph), "{name} names {glyph}, which is not in the set");
        assert_eq!(icon_component(name), *glyph);
    }
    assert_eq!(icon_component("heartLine"), icon_component("heart"));
    // A name of its own wins over the `Line` spelling: Mention's reply is the bubble, Gemies' `replyLine` the arrow.
    assert_eq!(icon_component("reply"), "GlyphMetaThreadsReply");
    assert_eq!(icon_component("replyLine"), "GlyphReply");
    assert!(!icon_exists(&icon_component("noSuchGlyph")));
}

/// Meta's family is the primary look where it has the glyph, and Material fills a form it lacks: the heart is Meta's in both forms,
/// the comment bubble Meta's outline with Material's filled bubble, a chevron Meta's one drawing for both forms; each glyph's filled
/// form is the set's own pairing (`FILLS`), what a selected tab and an action that is on draw. Like and Activity are one heart.
#[test]
fn metas_family_draws_first_and_material_fills_the_gaps() {
    use bloom_lang::bloomui::filled_glyph;
    assert_eq!(icon_component("heart"), "GlyphMetaHeartpano");
    assert_eq!(filled_glyph("GlyphMetaHeartpano").as_deref(), Some("GlyphMetaHeartpanoFill"));
    assert_eq!(icon_component("comment"), "GlyphMetaCommentprism");
    assert_eq!(filled_glyph("GlyphMetaCommentprism").as_deref(), Some("GlyphChatBubbleFill"));
    assert_eq!(icon_component("like"), icon_component("notification3"));
    assert_eq!(icon_component("likeFill"), icon_component("notification3Fill"));
    assert_eq!(icon_component("arrowRightS"), icon_component("arrowRightSFill"));
    assert_eq!(
        filled_glyph(&icon_component("arrowRightS")),
        None,
        "one drawing is both forms, so there is nothing to fill"
    );
    for (outline, filled) in bloom_lang::icons::FILLS {
        assert!(icon_exists(outline) && icon_exists(filled), "{outline} -> {filled}");
    }
}

/// Instagram's logos stay out of the set, at Meta's request: no glyph is the camera mark or the wordmark, and the family's notice
/// keeps the permission and the provenance with the files.
#[test]
fn instagrams_logos_are_not_in_the_set() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/icons/oxy-meta");
    for entry in std::fs::read_dir(&root).expect("runtime/icons/oxy-meta") {
        let name = entry.unwrap().file_name().to_string_lossy().to_lowercase();
        assert!(
            !name.contains("instagram") && !name.contains("launcher") && !name.contains("banner"),
            "{name}"
        );
    }
    for (name, glyph) in bloom_lang::icons::NAMES {
        assert!(!glyph.to_lowercase().contains("instagram"), "{name} draws {glyph}");
    }
    let notice = std::fs::read_to_string(root.join("NOTICE")).expect("oxy-meta/NOTICE");
    assert!(
        notice.contains("Meta's express permission")
            && notice.contains("Instagram's logos are excluded at Meta's request")
    );
}

/// A post's actions and send each draw a glyph of their own: share is never the paper plane that sends (to someone, a message),
/// repost never share, reply never another action's. The paper plane once drew share as well as send.
#[test]
fn the_post_actions_and_send_draw_distinct_glyphs() {
    let actions = ["like", "reply", "repost", "share", "bookmark", "sendPlane"];
    for (i, a) in actions.iter().enumerate() {
        for b in &actions[i + 1..] {
            assert_ne!(icon_component(a), icon_component(b), ".{a} and .{b} draw the same glyph");
        }
    }
    // Send is the sidebar's Chat: one paper plane, one source (`chat3` is another name for `sendPlane`).
    assert_eq!(icon_component("sendPlane"), icon_component("chat3"));
    assert_eq!(icon_component("sendPlaneFill"), icon_component("chat3Fill"));
    for share in ["share", "share2", "shareForward"] {
        for send in ["sendPlane", "chat3"] {
            assert_ne!(icon_component(share), icon_component(send), ".{share} draws .{send}'s paper plane");
        }
    }
}

/// A connector's brand marks: WhatsApp's and Telegram's logos are glyphs of the set (Remix's, under Apache-2.0), outline and filled,
/// so an account row names its service in the theme's ink on every platform; the family's notice lists them with their provenance.
#[test]
fn the_connector_logos_are_glyphs_of_the_set() {
    use bloom_lang::bloomui::filled_glyph;
    assert_eq!(icon_component("whatsapp"), "GlyphRemixWhatsapp");
    assert_eq!(icon_component("whatsappFill"), "GlyphRemixWhatsappFill");
    assert_eq!(icon_component("telegram"), "GlyphRemixTelegram");
    assert_eq!(icon_component("telegramFill"), "GlyphRemixTelegramFill");
    assert_eq!(filled_glyph("GlyphRemixWhatsapp").as_deref(), Some("GlyphRemixWhatsappFill"));
    assert_eq!(filled_glyph("GlyphRemixTelegram").as_deref(), Some("GlyphRemixTelegramFill"));
    let notice = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/icons/remix/NOTICE"),
    )
    .expect("remix/NOTICE");
    assert!(
        notice.contains("whatsapp-line and whatsapp-fill")
            && notice.contains("telegram-line and telegram-fill")
    );
}
