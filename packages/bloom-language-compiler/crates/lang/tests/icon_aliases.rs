//! A glyph written under a name Remix does not use: `.moreVertical` is Remix's `more-2` (the vertical three dots), and `.phone` is
//! `phone-line`. The DOM imports these components from Bloom's icon set, so each must exist there.

use bloom_lang::bloomui::{icon_component, icon_exists};

#[test]
fn the_vertical_dots_and_the_handset_resolve_to_glyphs_of_the_set() {
    assert_eq!(icon_component("moreVertical"), "RiMore2Line");
    assert_eq!(icon_component("phone"), "RiPhoneLine");
    assert_eq!(icon_component("phoneFill"), "RiPhoneFill");
    for component in ["RiMore2Line", "RiPhoneLine", "RiPhoneFill"] {
        assert!(icon_exists(component), "{component} is not in Bloom's icon set");
    }
}
