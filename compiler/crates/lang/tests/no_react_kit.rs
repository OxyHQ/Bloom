//! The React kit (`@oxy.so/bloom`, its `/theme`, `/surfaces`, `/color-presets`…) is gone from Bloom: nothing the compiler embeds
//! and writes into a package (the standard library, the DOM runtime, the language's text helpers) imports it. An app's CI installs
//! nothing, so such an import resolves only on a machine with a stale `node_modules`, and fails everywhere else (Mention's
//! `bloom test` stopped at `colors.ts` importing `@oxy.so/bloom/color-presets`).

use bloom_lang::{dom_runtime, stdlib};

/// An import or re-export of the kit's root or one of its entries, in either quote.
const KIT: &[&str] = &["'@oxy.so/bloom/", "\"@oxy.so/bloom/", "'@oxy.so/bloom'", "\"@oxy.so/bloom\""];

#[test]
fn nothing_the_compiler_embeds_imports_the_react_kit() {
    let embedded = stdlib::SOURCES
        .iter()
        .chain(stdlib::NATIVE_SOURCES)
        .chain(stdlib::LANGUAGE_TEXT)
        .map(|(name, text)| (format!("stdlib {name}"), *text))
        .chain(dom_runtime::SOURCES.iter().map(|(name, text)| (format!("runtime {name}"), *text)));
    let mut read = 0;
    for (name, text) in embedded {
        read += 1;
        for (line, code) in text.lines().enumerate() {
            for kit in KIT {
                assert!(!code.contains(kit), "{name}:{}: names the React kit ({kit}): {code}", line + 1);
            }
        }
    }
    assert!(read > 100, "{read} files read");
}
