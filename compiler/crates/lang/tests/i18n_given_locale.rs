//! `String(localized:locale:)` in a view's body: the `locale:` the call gives is the one its string is shown in. The view's own locale
//! was added beside it, and the call failed as "this parameter is given twice" (B0207; Gemies' chat, its own language setting).

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("i18n-given-locale").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(name: &str, source: &str, platform: bloom_lang::Platform) -> bloom_lang::Output {
    let root = package(
        name,
        &[
            ("bloom.json", "{ \"name\": \"Chat\", \"dependencies\": { \"Bloom\": \"24.5.0\" } }\n"),
            ("lib/Chat/Lines.bloom", source),
            ("Resources/Localizable/en.json", "{ \"chat.newMessages\": \"New messages\" }\n"),
            ("Resources/Localizable/es.json", "{ \"chat.newMessages\": \"Mensajes nuevos\" }\n"),
        ],
    );
    let path = root.join("lib/Chat/Lines.bloom");
    compile(
        &std::fs::read_to_string(&path).unwrap(),
        &path.to_string_lossy(),
        &Options { platform: Some(platform), ..Options::default() },
    )
}

const SOURCE: &str = "public struct Lines: View {\n  let language: String\n  public var body: some View {\n    let label = String(localized: \"chat.newMessages\", locale: language)\n    VStack {\n      Text(label)\n      Text(String(localized: \"chat.newMessages\", locale: language))\n      Text(String(localized: \"chat.newMessages\"))\n    }\n  }\n}\n";

#[test]
fn a_locale_given_in_a_body_is_the_one_shown() {
    for platform in [bloom_lang::Platform::Web, bloom_lang::Platform::Android, bloom_lang::Platform::Ios] {
        let out = build(&format!("{platform:?}"), SOURCE, platform);
        assert!(
            out.diagnostics.iter().all(|d| d.severity != bloom_lang::Severity::Error),
            "{platform:?}: {:#?}",
            out.diagnostics
        );
    }
}

#[test]
fn a_body_string_without_a_locale_still_takes_the_views() {
    let out = build("dom", SOURCE, bloom_lang::Platform::Web);
    // The two calls that give one pass the caller's, once; the one that does not takes the view's.
    assert_eq!(
        out.code.matches("locale: props.language").count() + out.code.matches(", props.language)").count(),
        2,
        "{}",
        out.code
    );
    assert!(out.code.contains("bloom$locale"), "{}", out.code);
}
