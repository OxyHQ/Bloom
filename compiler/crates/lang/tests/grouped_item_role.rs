//! `GroupedSectionItem(…).role(.link)`: a row that opens a page names its role, as Bloom's
//! `GroupedSectionItem` takes `accessibilityRole` (a pressed row is a `button` otherwise).

use bloom_lang::{Options, compile};

fn compiled(chain: &str) -> bloom_lang::Output {
    let source = format!(
        "view Row(open: () -> Void) {{\n  body {{\n    GroupedSection {{\n      GroupedSectionItem(\"Terms\"){chain}\n    }}\n  }}\n}}\n"
    );
    compile(&source, "Row.bloom", &Options::default())
}

#[test]
fn a_grouped_row_still_refuses_a_modifier_it_lacks() {
    let out = compiled(".shadow(.md)");
    assert!(out.diagnostics.iter().any(|d| d.code == "B0501"), "{:?}", out.diagnostics);
}
