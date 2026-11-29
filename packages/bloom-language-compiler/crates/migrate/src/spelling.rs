//! bloomc's checks as the codemod's repairs read them. bloomc spells TS's `number` `Double` in its
//! types and diagnostics (main's ruling d), where it spelled it `Float`; `Float` is still the same
//! type. The repairs (`expected `Int`, found `Float``, a receiver typed `Float?`) read either
//! spelling as `Float`.

/// `text` with the type name `Double` (a whole word) read as `Float`.
pub fn as_float(text: &str) -> String {
    let word = |c: char| c.is_alphanumeric() || c == '_';
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find("Double") {
        let before = rest[..at].chars().next_back().or_else(|| out.chars().next_back());
        let after = rest[at + "Double".len()..].chars().next();
        out.push_str(&rest[..at]);
        if before.is_some_and(word) || after.is_some_and(word) {
            out.push_str("Double");
        } else {
            out.push_str("Float");
        }
        rest = &rest[at + "Double".len()..];
    }
    out.push_str(rest);
    out
}

fn read(diagnostics: &mut [bloom_lang::Diagnostic]) {
    for d in diagnostics {
        if d.message.contains("Double") {
            d.message = as_float(&d.message);
        }
    }
}

/// [`bloom_lang::check`], its types and messages spelled `Float`.
pub fn check(source: &str, filename: &str, options: &bloom_lang::Options) -> bloom_lang::Checked {
    let mut checked = bloom_lang::check(source, filename, options);
    for (_, ty) in &mut checked.types {
        if ty.contains("Double") {
            *ty = as_float(ty);
        }
    }
    read(&mut checked.diagnostics);
    read(&mut checked.warnings);
    checked
}

/// [`bloom_lang::compile`], its messages spelled `Float`.
pub fn compile(source: &str, filename: &str, options: &bloom_lang::Options) -> bloom_lang::Output {
    let mut output = bloom_lang::compile(source, filename, options);
    read(&mut output.diagnostics);
    read(&mut output.warnings);
    output
}

#[cfg(test)]
mod tests {
    use super::as_float;

    #[test]
    fn reads_the_type_name_only() {
        assert_eq!(as_float("expected `Int`, found `Double`"), "expected `Int`, found `Float`");
        assert_eq!(
            as_float("`>` does not apply to `Double?`; [Double]"),
            "`>` does not apply to `Float?`; [Float]"
        );
        assert_eq!(as_float("`isDouble` and `Doubles`"), "`isDouble` and `Doubles`");
    }
}
