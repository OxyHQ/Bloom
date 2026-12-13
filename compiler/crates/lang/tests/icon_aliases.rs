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
    assert_eq!(icon_component("reply"), "GlyphChatBubble");
    assert_eq!(icon_component("replyLine"), "GlyphReply");
    assert!(!icon_exists(&icon_component("noSuchGlyph")));
}
