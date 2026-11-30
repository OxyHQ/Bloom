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

/// [`bloom_lang::compile`], its messages spelled `Float`. A file that tests `#if os(…)` with no
/// platform given is compiled for each platform (the web's output kept) and has every
/// platform's diagnostics, as a check of it would: a build names its platform (B0112).
pub fn compile(source: &str, filename: &str, options: &bloom_lang::Options) -> bloom_lang::Output {
    use bloom_lang::Platform;
    // A file that tests `#if os(…)` with no platform given is checked for each platform, and one
    // that tests `#if DEBUG` with no build given both ways (a release build drops the branch a
    // development build reads, and its imports): every variant's diagnostics, once each.
    let platforms: Vec<Option<Platform>> = if options.platform.is_none() && source.contains("#if os(") {
        vec![Some(Platform::Web), Some(Platform::Ios), Some(Platform::Android)]
    } else {
        vec![options.platform]
    };
    let tests_debug = options.debug.is_none()
        && source.lines().any(|l| {
            let l = l.trim_start();
            (l.starts_with("#if ") || l.starts_with("#elseif ")) && l.contains("DEBUG")
        });
    let debugs: Vec<Option<bool>> =
        if tests_debug { vec![Some(true), Some(false)] } else { vec![options.debug] };
    let mut variants = platforms
        .iter()
        .flat_map(|&platform| debugs.iter().map(move |&debug| (platform, debug)))
        .map(|(platform, debug)| {
            bloom_lang::compile(source, filename, &bloom_lang::Options { platform, debug, ..options.clone() })
        });
    let mut output = variants.next().expect("one variant");
    for other in variants {
        for d in other.diagnostics {
            if !output
                .diagnostics
                .iter()
                .any(|w| w.code == d.code && w.span == d.span && w.message == d.message)
            {
                output.diagnostics.push(d);
            }
        }
    }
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
