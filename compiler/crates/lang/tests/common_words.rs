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

const WEB_WORDS: &str = include_str!("../../../../runtime/web/src/bloom-words.ts");
const KOTLIN_WORDS: &str =
    include_str!("../../../../runtime/android/so/oxy/bloom/std/LocalizationExterns.kt");

/// The runtimes' own controls (the bottom toolbar's Close, Send, Expand, its search's name) say Bloom's words through the catalogs: each
/// word a runtime names is one of `strings.json`'s, with its English as the fallback, the same words on the web and Android (SwiftUI
/// reads them through `String.common`, whose enum the test above holds to the list).
#[test]
fn the_runtimes_words_are_blooms() {
    let json = bloom_lang::jsonc::parse(STRINGS).expect("strings.json is JSON");
    let bloom_lang::jsonc::Kind::Object(locales) = &json.kind else { panic!("an object of locales") };
    let bloom_lang::jsonc::Kind::Object(english) = &locales[0].2.kind else { panic!("English's words") };
    let english_of = |word: &str| -> String {
        english
            .iter()
            .find(|(k, _, _)| k == word)
            .and_then(|(_, _, v)| match &v.kind {
                bloom_lang::jsonc::Kind::Str(text) => Some(text.clone()),
                _ => None,
            })
            .unwrap_or_else(|| panic!("`{word}` is not one of Bloom's words"))
    };
    // `close: ['bloom.close', 'Close'],` on the web; `val close: String get() = word("bloom.close", "Close")` on Android.
    let web: Vec<(String, String)> = WEB_WORDS
        .lines()
        .filter_map(|l| {
            let rest = l.trim().split_once(": ['bloom.")?.1;
            let (key, rest) = rest.split_once("', '")?;
            Some((key.to_string(), rest.split_once("']")?.0.to_string()))
        })
        .collect();
    let kotlin: Vec<(String, String)> = KOTLIN_WORDS
        .lines()
        .filter_map(|l| {
            let rest = l.trim().split_once("word(\"bloom.")?.1;
            let (key, rest) = rest.split_once("\", \"")?;
            Some((key.to_string(), rest.split_once("\")")?.0.to_string()))
        })
        .collect();
    assert!(!web.is_empty(), "the web runtime's words");
    assert_eq!(web, kotlin, "the web and Android runtimes say the same words");
    for (word, said) in &web {
        assert_eq!(*said, english_of(word), "`{word}`'s English");
    }
}
