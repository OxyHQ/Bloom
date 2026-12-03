//! `update({ goldReputationCheck })` where a TS function takes an object: JS's shorthand to the
//! eye, a closure to Bloom (`() => goldReputationCheck`). Where TS takes a value (an object type,
//! a generic's `T` such as a mutation's variables), it is B0201 with the record literal Bloom
//! takes there (`{ goldReputationCheck: goldReputationCheck }`), never a function passed silently.

use std::collections::BTreeMap;
use std::path::Path;

use bloom_lang::{Options, compile};

/// The fixtures' project, with `@/*` the frontend stubs (`stubs/frontend/settings-update.d.ts`).
fn options() -> Options {
    let mut paths = BTreeMap::new();
    paths.insert("@/*".to_string(), vec!["stubs/frontend/*".to_string()]);
    Options {
        root: Some(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures")),
        paths,
        dev: false,
        ..Default::default()
    }
}

/// `call` in a function with `goldReputationCheck: Bool`: its diagnostics (code, message, help)
/// and its TS.
fn checked(call: &str) -> (Vec<(String, String, String)>, String) {
    let source = format!(
        "import {{ update, updateOmit, patchAny, later, onChange }} from \"@/settings-update\"
public func save(goldReputationCheck: Bool) {{
  {call}
}}
"
    );
    let out = compile(&source, "emit/Save.bloom", &options());
    let diagnostics =
        out.diagnostics.iter().map(|d| (d.code.to_string(), d.message.clone(), d.rendered.clone())).collect();
    (diagnostics, out.code)
}

fn assert_shorthand_error(call: &str) {
    let (diagnostics, _) = checked(call);
    assert_eq!(diagnostics.len(), 1, "{call}: {diagnostics:#?}");
    let (code, message, rendered) = &diagnostics[0];
    assert_eq!(code, "B0201", "{call}");
    assert_eq!(message, "`{ goldReputationCheck }` is a closure, not an object", "{call}");
    assert!(
        rendered.contains("write `{ goldReputationCheck: goldReputationCheck }` for an object"),
        "{call}: {rendered}"
    );
}

#[test]
fn a_shorthand_closure_where_ts_takes_an_object_type_is_an_error() {
    // `update(patch: SettingsPatch)`: an interface Bloom reads.
    assert_shorthand_error("update({ goldReputationCheck })");
    // `updateOmit(patch: Omit<SettingsPatch, 'theme'>)`: a type Bloom does not read.
    assert_shorthand_error("updateOmit({ goldReputationCheck })");
}

/// A generic's `T` (`patchAny<T>(value: T)`, a mutation's `mutate(variables: TVariables)`) took
/// the closure as its `T`, with no error at all.
#[test]
fn a_shorthand_closure_where_ts_takes_a_generic_value_is_an_error() {
    assert_shorthand_error("patchAny({ goldReputationCheck })");
}

#[test]
fn the_record_literal_is_the_object() {
    let (diagnostics, code) = checked("update({ goldReputationCheck: goldReputationCheck })");
    assert!(diagnostics.is_empty(), "{diagnostics:#?}");
    assert!(code.contains("update({ goldReputationCheck: goldReputationCheck });"), "{code}");
    let (diagnostics, code) = checked("patchAny({ goldReputationCheck: goldReputationCheck })");
    assert!(diagnostics.is_empty(), "{diagnostics:#?}");
    assert!(code.contains("patchAny({ goldReputationCheck: goldReputationCheck });"), "{code}");
}

/// Where TS takes a function, a closure is one, whatever its body.
#[test]
fn a_closure_where_ts_takes_a_function_stays_one() {
    let (diagnostics, _) = checked("later({ goldReputationCheck })");
    assert!(diagnostics.is_empty(), "{diagnostics:#?}");
    let (diagnostics, _) = checked("onChange({ v in })");
    assert!(diagnostics.is_empty(), "{diagnostics:#?}");
    // A closure written as one (`{ () in x }`) where TS takes a value is the type mismatch it is.
    let (diagnostics, _) = checked("update({ () in goldReputationCheck })");
    assert!(diagnostics.iter().any(|d| d.0 == "B0201"), "{diagnostics:#?}");
}
