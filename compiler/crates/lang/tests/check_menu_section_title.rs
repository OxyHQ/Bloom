//! A menu `Section`'s arguments are its rows: a string there is refused, naming `.title(…)`, its heading. The web drew such a
//! string as a row and Android passed it as the section's selection, which kotlinc refused (Homiio's sort menu).

use bloom_lang::{Options, compile};

fn problems(body: &str) -> Vec<String> {
    let source = format!(
        "public struct Sort: View {{\n  let title: String\n  var body: some View {{\n    {body}\n  }}\n}}\n"
    );
    let out = compile(&source, "sort.bloom", &Options::default());
    out.diagnostics.iter().map(|d| d.rendered.clone()).collect()
}

#[test]
fn a_string_in_a_menu_section_is_refused_for_its_title() {
    for body in [
        "Menu(Button(\"Sort\")) { Section(\"Sort by\") { Item(\"Newest\") } }",
        "Menu(Button(\"Sort\")) { Section(title) { Item(\"Newest\") } }",
    ] {
        let found = problems(body);
        assert!(
            found
                .iter()
                .any(|p| p.contains("a menu `Section`'s heading is not one of its rows")
                    && p.contains(".title(")),
            "{body}: {found:#?}"
        );
    }
}

#[test]
fn a_section_titled_by_its_modifier_is_fine() {
    let found = problems("Menu(Button(\"Sort\")) { Section { Item(\"Newest\") }.title(title) }");
    assert!(!found.iter().any(|p| p.contains("`Section`")), "{found:#?}");
}
