//! A case's values are given under its own labels: a label the case does not declare is B0207, where it used to pass
//! `bloom check` and leave the value under that label on the web and the case's own parameter unset in Kotlin (Orbit's
//! `.ok(out: out)` of `case ok(fields: …)`, OxyHQ/Peable#370).

use bloom_lang::{Options, compile};

const RESULT: &str = "public enum FormResult {\n  case ok(fields: [String: String])\n  case refused(field: String)\n  case empty(String)\n}\n\n";

fn diagnostics(body: &str) -> Vec<(String, String)> {
    let source = format!("{RESULT}{body}");
    let out = compile(&source, "form.bloom", &Options::default());
    out.diagnostics.iter().map(|d| (d.code.to_string(), d.rendered.clone())).collect()
}

#[test]
fn a_cases_own_labels_and_positions_pass() {
    let problems = diagnostics(
        "public func a(_ out: [String: String]) -> FormResult { .ok(fields: out) }\npublic func b() -> FormResult { .refused(field: \"name\") }\npublic func c() -> FormResult { .ok([:]) }\npublic func d() -> FormResult { FormResult.empty(\"x\") }\n",
    );
    assert!(problems.is_empty(), "{problems:#?}");
}

#[test]
fn a_label_the_case_does_not_declare_is_refused() {
    let problems = diagnostics("public func a(_ out: [String: String]) -> FormResult { .ok(out: out) }\n");
    assert!(
        problems.iter().any(|(code, text)| code == "B0207"
            && text.contains("`.ok` has no value labelled `out`")
            && text.contains("`.ok` takes `fields:`")),
        "{problems:#?}"
    );
    let problems = diagnostics("public func b() -> FormResult { FormResult.empty(value: \"x\") }\n");
    assert!(
        problems
            .iter()
            .any(|(code, text)| code == "B0207" && text.contains("takes its values without labels")),
        "{problems:#?}"
    );
}
