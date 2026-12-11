//! Bloom's own words (`runtime/assets/strings.json`) are one list: every language has every word, and the standard library's
//! `CommonString` (`Localization.bloom`) and the Swift runtime's mirror name exactly those words, in that order.

const STRINGS: &str = include_str!("../../../../runtime/assets/strings.json");
const STDLIB: &str = include_str!("../../../../stdlib/Bloom/Localization.bloom");
const SWIFT: &str = include_str!("../../../../runtime/ios/Sources/Bloom/Localization.swift");

fn cases(source: &str, header: &str) -> Vec<String> {
    let start = source.find(header).unwrap_or_else(|| panic!("no `{header}`"));
    source[start..]
        .lines()
        .skip(1)
        .map(str::trim)
        .take_while(|l| l.starts_with("case "))
        .map(|l| l.trim_start_matches("case ").to_string())
        .collect()
}

#[test]
fn every_language_has_every_word_and_the_enums_name_them() {
    let json = bloom_lang::jsonc::parse(STRINGS).expect("strings.json is JSON");
    let bloom_lang::jsonc::Kind::Object(locales) = &json.kind else { panic!("an object of locales") };
    let words = |at: usize| -> Vec<String> {
        let bloom_lang::jsonc::Kind::Object(words) = &locales[at].2.kind else {
            panic!("an object of words")
        };
        words.iter().map(|(k, _, _)| k.clone()).collect()
    };
    assert_eq!(locales[0].0, "en", "English first: the words' reference");
    let english = words(0);
    for (at, (locale, _, _)) in locales.iter().enumerate() {
        assert_eq!(words(at), english, "{locale} has every word, in English's order");
    }
    assert_eq!(cases(STDLIB, "public enum CommonString {"), english, "Localization.bloom's CommonString");
    assert_eq!(cases(SWIFT, "public enum CommonString: String"), english, "the Swift runtime's CommonString");
}
