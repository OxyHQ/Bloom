//! A row's names declare a line limit, and room is a stack's spacing, not a box: the warnings that keep a long name from wrapping a
//! row or pushing its neighbours out of a card, and a gap from being drawn by hand.

use bloom_lang::{Options, compile};

fn problems(body: &str) -> Vec<String> {
    let source = format!(
        "public struct Profile {{\n  let displayName: String\n  let nickname: String?\n  let username: String\n}}\n\
         public struct Row: View {{\n  let profile: Profile\n  let name: String\n  let count: Int\n  var body: some View {{\n    {body}\n  }}\n}}\n"
    );
    let out = compile(&source, "row.bloom", &Options::default());
    out.diagnostics.iter().chain(out.warnings.iter()).map(|d| d.rendered.clone()).collect()
}

fn warns_identity(body: &str) -> bool {
    problems(body).iter().any(|p| p.contains("in a row with no line limit"))
}

#[test]
fn a_name_in_a_row_declares_a_line_limit() {
    for body in [
        "HStack { Text(name) }",
        "HStack { Icon(\"user\"); VStack { Text(profile.displayName); Text(\"@\\(profile.username)\") } }",
        "HStack { Text(profile.nickname ?? \"\") }",
    ] {
        assert!(warns_identity(body), "{body}: {:#?}", problems(body));
    }
    for body in [
        "HStack { Text(name).lines(1) }",
        "HStack { VStack { Text(profile.displayName).lineLimit(1); Text(\"@\\(profile.username)\").lines(1) } }",
        // Not a name, or not in a row.
        "HStack { Text(\"\\(count)\") }",
        "VStack { Text(name) }",
        // A heading may take the lines its words need.
        "HStack { Text(name).role(.header) }",
    ] {
        assert!(!warns_identity(body), "{body}: {:#?}", problems(body));
    }
}

#[test]
fn an_empty_box_given_a_size_is_a_gap_made_by_hand() {
    for body in [
        "VStack { Text(\"a\"); VStack {}.frame(height: .md); Text(\"b\") }",
        "HStack { Spacer().frame(width: .sm) }",
    ] {
        let found = problems(body);
        assert!(found.iter().any(|p| p.contains("a gap made by hand")), "{body}: {found:#?}");
    }
    // A painted empty box is a drawing (a divider, a dot), a flexible Spacer takes no size.
    for body in [
        "VStack {}.frame(height: .xs).background(.border)",
        "HStack { Text(\"a\"); Spacer(); Text(\"b\") }",
        "VStack(spacing: .lg) { Text(\"a\"); Text(\"b\") }",
        "ZStack {}.frame(width: .full, height: .full).drag { d in }",
    ] {
        assert!(!problems(body).iter().any(|p| p.contains("a gap made by hand")), "{body}");
    }
}
