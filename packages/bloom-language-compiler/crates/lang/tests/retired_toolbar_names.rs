//! The toolbar rename retired `.header`, `.footer`, `.headerPlacement`, `.initialHeaderHeight`,
//! `.initialFooterHeight`, `Header`, `ChatHeader`, `AiChatHeader`, `AiChatMobileHeader` and `PageFooter`.
//! A use is B0952 (`@available(*, unavailable, renamed:)` in effect) with the new name as its fix-it
//! and a help line naming `bloomc migrate --from 0.x`, not "has no modifier" or "cannot find"; the
//! call is then checked as the new name, so its arguments raise no second error.

use bloom_lang::{Diagnostic, Options, check};

fn errors(source: &str) -> Vec<Diagnostic> {
    check(source, "Bar.bloom", &Options::default()).diagnostics
}

/// The source with every diagnostic's fix-it applied (last first).
fn fixed(source: &str, diagnostics: &[Diagnostic]) -> String {
    let mut fixes: Vec<_> = diagnostics.iter().filter_map(|d| d.fix.clone()).collect();
    fixes.sort_by_key(|(span, _)| std::cmp::Reverse(span.start));
    let mut text = source.to_string();
    for (span, replacement) in fixes {
        text.replace_range(span.start as usize..span.end as usize, &replacement);
    }
    text
}

const OLD: &str = "public struct Bar: View {
  var body: some View {
    ZStack { Text(\"x\") }
      .headerPlacement(.overlay)
      .initialHeaderHeight(\"64\")
      .initialFooterHeight(\"96\")
      .header(Header(Text(\"Title\")).onBack { })
      .footer { Text(\"f\") }
  }
}
";

#[test]
fn every_retired_name_is_b0952_with_its_replacement_as_the_fix() {
    let diagnostics = errors(OLD);
    let codes: Vec<&str> = diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, ["B0952"; 6], "{diagnostics:#?}");
    for d in &diagnostics {
        let help = d.help.as_deref().unwrap_or_default();
        assert!(help.contains("bloomc migrate --from 0.x"), "{d:#?}");
        assert!(d.fix.is_some(), "{d:#?}");
    }
    let new = fixed(OLD, &diagnostics);
    assert!(new.contains(".topToolbarPlacement(.overlay)"), "{new}");
    assert!(new.contains(".initialTopToolbarHeight(\"64\")"), "{new}");
    assert!(new.contains(".initialBottomToolbarHeight(\"96\")"), "{new}");
    assert!(new.contains(".topToolbar(TopToolbar(Text(\"Title\")).onBack { })"), "{new}");
    assert!(new.contains(".bottomToolbar { Text(\"f\") }"), "{new}");
    assert!(errors(&new).is_empty(), "{:#?}", errors(&new));
}

#[test]
fn the_retired_nodes_name_their_replacements() {
    for (old, new) in [
        ("ChatHeader(\"Ana\")", "ChatTopToolbar(\"Ana\")"),
        ("AiChatHeader(\"Ana\")", "AiChatTopToolbar(\"Ana\")"),
        ("PageFooter(Text(\"a\"))", "BottomToolbar(Text(\"a\"))"),
    ] {
        let source =
            format!("public struct Bar: View {{\n  var body: some View {{ VStack {{ {old} }} }}\n}}\n");
        let diagnostics = errors(&source);
        assert!(diagnostics.iter().any(|d| d.code == "B0952"), "{old}: {diagnostics:#?}");
        assert!(fixed(&source, &diagnostics).contains(new), "{old}");
    }
}

#[test]
fn a_view_of_the_apps_own_named_header_is_not_retired() {
    let source = "public struct Header: View {
  var body: some View { Text(\"mine\") }
}

public struct Bar: View {
  var body: some View { Header() }
}
";
    assert!(errors(source).is_empty(), "{:#?}", errors(source));
}
