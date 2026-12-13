//! One Button (ADR 0015): a press on a view that paints itself is a button made by hand, a Button given a shape or room of its own is
//! repainted, and a look chosen by `.when(.dark)` is one view per scheme, each a warning naming the Button configuration (or the token) to
//! use instead; a Button given a base of its own (a fill, an edge, a material) is an error naming its tint.

use bloom_lang::{Options, compile};

fn problems(body: &str) -> Vec<String> {
    let source = format!("public struct Row: View {{\n  var body: some View {{\n    {body}\n  }}\n}}\n");
    let out = compile(&source, "row.bloom", &Options::default());
    out.diagnostics.iter().chain(out.warnings.iter()).map(|d| d.rendered.clone()).collect()
}

#[test]
fn a_press_on_a_view_that_paints_itself_is_a_button_made_by_hand() {
    for body in [
        "VStack { Icon(\"more\") }.padding(.sm).background(.surface).onPress { }",
        "HStack { Text(\"Follow\") }.corner(.full).onPress { }",
        "VStack { Icon(\"more\") }.role(.button).onPress { }",
    ] {
        let found = problems(body);
        assert!(
            found.iter().any(|p| p.contains("a button made by hand") && p.contains("Button(")),
            "{body}: {found:#?}"
        );
    }
    // A row that opens what it shows, unpainted, is content, not a button.
    assert!(!problems("VStack { Text(\"a\") }.onPress { }").iter().any(|p| p.contains("made by hand")));
}

#[test]
fn a_pressed_media_tile_is_a_card_not_a_button_made_by_hand() {
    // A poster pressed whole, painted with a corner, names BloomUI's MediaCard; the card itself (a plain Card in a corner) is no warning.
    let found = problems("ZStack { Text(\"poster\") }.corner(.sm).onPress { }");
    assert!(found.iter().any(|p| p.contains("made by hand") && p.contains("MediaCard(")), "{found:#?}");
    let card = problems("Card { Text(\"poster\") }.style(.plain).corner(.sm).label(\"A video\").onPress { }");
    assert!(!card.iter().any(|p| p.contains("made by hand")), "{card:#?}");
}

#[test]
fn a_button_with_a_shape_or_room_of_its_own_is_repainted() {
    for (body, word) in [("Button(\"Go\").corner(.lg)", ".shape("), ("Button(\"Go\").padding(.sm)", ".size(")]
    {
        let found = problems(body);
        assert!(
            found.iter().any(|p| p.contains("a repainted Button") && p.contains(word)),
            "{body}: {found:#?}"
        );
    }
    assert!(
        !problems("Button(\"Go\").style(.subtle).size(.compact).shape(.squircle)")
            .iter()
            .any(|p| p.contains("repainted"))
    );
}

#[test]
fn a_button_with_a_base_of_its_own_is_rejected_for_its_tint() {
    // Every Button stands on one base, the toolbar's glass (the owner's rule, 2026-12-13): a fill, an edge or a material of its own is an
    // error that names `.tint(…)`.
    for body in [
        "Button(\"Go\").background(.surface)",
        "Button(\"Go\").border(.border)",
        "Button(\"Go\").ring(.primary)",
        "Button(\"Go\").glass()",
        "FAB(Icon(\"add\")).background(.primary)",
    ] {
        let source = format!("public struct Row: View {{\n  var body: some View {{\n    {body}\n  }}\n}}\n");
        let out = compile(&source, "row.bloom", &Options::default());
        assert!(
            out.diagnostics
                .iter()
                .any(|d| d.rendered.contains("a Button with a base of its own")
                    && d.rendered.contains(".tint(")),
            "{body}: {:#?}",
            out.diagnostics.iter().chain(out.warnings.iter()).map(|d| d.rendered.clone()).collect::<Vec<_>>()
        );
    }
    // Its tint, its prominent style and a brand's own pair are its look, not a base of its own.
    for body in [
        "Button(\"Edit profile\").tint(.neutral)",
        "Button(\"Follow\").style(.solid).tint(.accent)",
        "Button(\"Continue\").colors(.foreground, .background)",
    ] {
        assert!(!problems(body).iter().any(|p| p.contains("base of its own")), "{body}");
    }
}

#[test]
fn a_look_chosen_by_the_scheme_is_warned() {
    let found = problems("Text(\"a\").when(.dark) { v in v.hidden() }");
    assert!(found.iter().any(|p| p.contains("chosen by the scheme")), "{found:#?}");
}

#[test]
fn a_press_on_a_bare_icon_or_an_accented_text_is_a_button_made_by_hand() {
    let icon = problems("Icon(\"close\").onPress { }");
    assert!(icon.iter().any(|p| p.contains("an icon button made by hand")), "{icon:#?}");
    for body in
        ["Text(\"See more\").foreground(.primary).onPress { }", "Text(\"Terms\").underline().onPress { }"]
    {
        let found = problems(body);
        assert!(found.iter().any(|p| p.contains("a text button made by hand")), "{body}: {found:#?}");
    }
    // A text in the reading ink that opens what it names, a text that is a real link, and a rich text's runs are content.
    for body in [
        "Text(\"Ada\").weight(.bold).onPress { }",
        "Text(\"Terms\").link(\"https://oxy.so/terms\")",
        "Text(\"Terms\").foreground(.primary).link(\"/terms\").onPress { }",
        "Text(..[\"a\", \"b\"].map { r in Text(r).foreground(.primary).onPress { } })",
        "Text(Text(\"Read the \"), Text(\"Terms\").underline().onPress { })",
        "Text(\"Ada\").foreground(.primary).role(.link).onPress { }",
    ] {
        assert!(!problems(body).iter().any(|p| p.contains("made by hand")), "{body}");
    }
}

#[test]
fn a_pressable_whose_face_paints_a_glyph_or_a_label_is_rejected() {
    // A Card or a stack that presses and whose face is a painted disc or pill around a lone glyph or label is a Button made by hand around
    // a base of its own: an error naming the Button and its tint.
    for body in [
        "Card { ZStack { Icon(\"close\") }.frame(width: \"44\", height: \"44\").background(.black.opacity(0.4)).corner(.full) }.style(.plain).label(\"Close\").onPress { }",
        "Card { Text(\"Everyone\").padding(.horizontal, .md).background(.white.opacity(0.2)).corner(.full) }.style(.plain).onPress { }",
        "Card { ZStack { Icon(\"gallery\") }.border(.white, .thick).corner(.sm) }.style(.plain).label(\"Gallery\").onPress { }",
        "ZStack { Icon(\"more\") }.background(.surface).corner(.full).onPress { }",
    ] {
        let source = format!("public struct Row: View {{\n  var body: some View {{\n    {body}\n  }}\n}}\n");
        let out = compile(&source, "row.bloom", &Options::default());
        assert!(
            out.diagnostics
                .iter()
                .any(|d| d.rendered.contains("a pressable whose face paints a base of its own")
                    && d.rendered.contains(".tint(")),
            "{body}: {:#?}",
            out.diagnostics.iter().chain(out.warnings.iter()).map(|d| d.rendered.clone()).collect::<Vec<_>>()
        );
    }
    // A card that opens what it shows (a poster, a row of content), and a pressable that paints nothing, are content.
    for body in [
        "Card { Image(\"https://x/p.jpg\").contentFit(.cover) }.style(.plain).corner(.sm).label(\"A video\").onPress { }",
        "Card { VStack { Text(\"Title\"); Text(\"Line\") }.background(.surface) }.onPress { }",
        "Card { Text(\"Photo\").padding(.horizontal, .md) }.style(.plain).onPress { }",
        "HStack { Text(\"Account\") }.frame(width: .full).corner(.smPlus).background(.popover).role(.button).onPress { }",
        "Card { ZStack { Icon(\"imageAdd\") }.background(.mutedFill).corner(.xs).clipped() }.style(.plain).label(\"Cover\").onPress { }",
    ] {
        assert!(!problems(body).iter().any(|p| p.contains("face paints a base")), "{body}");
    }
}
