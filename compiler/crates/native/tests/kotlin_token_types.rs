//! Every token type is a Kotlin type: `runtime/android/so/oxy/bloom/ui/TokenTypes.kt` declares one for each token set
//! the runtime has no class for, as `bloom_native::kotlin::token_types_source` writes it (`BLESS=1` rewrites the file). A value
//! of a token type (`let sizing: SheetSizing`, `@State var size: ControlSize`) then compiles on Android as it does on the web and
//! SwiftUI (`Tokens.SheetSizing`), where it once named a class nothing declared.

#[test]
fn every_token_set_has_a_kotlin_type() {
    let source = bloom_native::kotlin::token_types_source();
    for (set, _) in bloom_language_compiler::spec::TOKEN_SETS {
        let ty = bloom_native::kotlin::token_value_type(set);
        // A standard library module's type (`Motion` is `Animation`, the Animation module's), compiled with the program that uses it.
        let stdlib = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../stdlib/Bloom");
        let in_stdlib = std::fs::read_dir(&stdlib).unwrap().any(|e| {
            std::fs::read_to_string(e.unwrap().path())
                .unwrap_or_default()
                .contains(&format!("public struct {ty}:"))
        });
        let declared = ty.contains('.')
            || in_stdlib
            || matches!(ty.as_str(), "Any" | "Double")
            || ty
                .strip_prefix(&format!("{}.", bloom_native::kotlin::TOKENS_PACKAGE))
                .is_some_and(|c| source.contains(&format!("value class {c}(")))
            || bloom_native::android::runtime_declares_type(&ty);
        assert!(declared, "the token set `{set}` is `{ty}` in Kotlin, which nothing declares");
    }
}

/// A generated class never shares its name with a standard library type: both packages are wildcard imports of every emitted
/// file, and the name would be ambiguous there.
#[test]
fn no_token_type_is_a_standard_library_type() {
    let stdlib = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../stdlib/Bloom");
    let mut public = std::collections::BTreeSet::new();
    for entry in std::fs::read_dir(&stdlib).unwrap() {
        let text = std::fs::read_to_string(entry.unwrap().path()).unwrap_or_default();
        for line in text.lines() {
            let words: Vec<&str> =
                line.split(|c: char| !c.is_alphanumeric() && c != '_').filter(|w| !w.is_empty()).collect();
            if let [first, kind, name, ..] = words.as_slice()
                && *first == "public"
                && matches!(*kind, "struct" | "enum" | "class" | "typealias" | "protocol" | "actor")
            {
                public.insert(name.to_string());
            }
        }
    }
    let source = bloom_native::kotlin::token_types_source();
    for name in &public {
        assert!(
            !source.contains(&format!("value class {name}(")),
            "TokenTypes.kt declares `{name}`, a standard library type"
        );
    }
    // No token type is named as one either (the `duration` scale is `DurationToken`): a value of it is reachable by its name.
    for (set, _) in bloom_language_compiler::spec::TOKEN_SETS {
        let ty = bloom_lang::backend::token_type_name(set);
        assert!(!public.contains(&ty), "the token set `{set}` is named `{ty}`, a standard library type");
    }
}

/// The runtime's node signatures as the emitter reads them (`runtime_params`): a default value's function type, generics and
/// strings do not cut a parameter list short.
#[test]
fn the_runtime_signatures_are_read_whole() {
    let button = bloom_native::android::runtime_params_of("Button").expect("the runtime's Button");
    for param in ["size", "style", "modifier", "foreground"] {
        assert!(button.contains(param), "Button's `{param}` is missing from {button:?}");
    }
}

/// A generic node's signature is read too (`fun <T> Option(`): a parameter it does not take is reported, never written.
#[test]
fn a_generic_runtime_signature_is_read() {
    let option = bloom_native::android::runtime_params_of("Option").expect("the runtime's Option");
    assert!(option.contains("value") || option.contains("label"), "{option:?}");
    // Read to its last parameter (an option's ink), and nothing it does not take.
    assert!(option.contains("foreground"), "{option:?}");
    assert!(!option.contains("padded"), "{option:?}");
}
