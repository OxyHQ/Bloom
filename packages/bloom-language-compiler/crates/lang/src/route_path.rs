//! A `Routable` case's path (§9): its `@path("@{username}/{tab}")` template, or the default,
//! its name in kebab-case and then each associated value (`case post(id:)` is `post/{id}`).
//!
//! - Segments are `/`-separated, written without a leading or trailing `/`, none empty.
//! - A segment is literal text with at most one `{label}`, which a literal prefix or suffix may
//!   surround (`@{username}` is `/@nate`).
//! - Every associated value's label appears exactly once, in the order of the case's values.
//! - An Optional last value's `{label}` is alone in the last segment: the path leaves that
//!   segment off when the value is `none`.
//!
//! The checker reads a template through [`parse`] and [`check_labels`]; `bloom build` writes
//! the router tables and expo-router's route files from [`Segment`]s.

/// One `/`-separated part of a path: literal text, or a value with a literal prefix and suffix.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Segment {
    pub prefix: String,
    /// The associated value it holds: `username` in `@{username}`.
    pub label: Option<String>,
    pub suffix: String,
}

impl Segment {
    fn literal(text: &str) -> Segment {
        Segment { prefix: text.to_string(), label: None, suffix: String::new() }
    }

    /// The segment as a template writes it: `@{username}`, `connections`.
    pub fn text(&self) -> String {
        match &self.label {
            Some(label) => format!("{}{{{label}}}{}", self.prefix, self.suffix),
            None => self.prefix.clone(),
        }
    }
}

/// A case's path segment of its name: kebab-case, a run of capitals one word (`trendGraph` is
/// `trend-graph`, `openURL` is `open-url`, `URLPreview` is `url-preview`), as every router table
/// spells it (the Kotlin host's RouteTable too).
pub fn kebab(name: &str) -> String {
    let chars: Vec<char> = name.chars().collect();
    let mut out = String::new();
    for (i, &c) in chars.iter().enumerate() {
        if c.is_ascii_uppercase() && i > 0 {
            let prev = chars[i - 1];
            let next_lower = chars.get(i + 1).is_some_and(|n| n.is_ascii_lowercase());
            if prev.is_ascii_lowercase() || prev.is_ascii_digit() || (prev.is_ascii_uppercase() && next_lower)
            {
                out.push('-');
            }
        }
        out.push(c.to_ascii_lowercase());
    }
    out
}

/// A case's path without `@path`: its kebab name, then a segment for each value.
pub fn default_template<'a>(name: &str, labels: impl IntoIterator<Item = &'a str>) -> Vec<Segment> {
    let mut out = vec![Segment::literal(&kebab(name))];
    out.extend(labels.into_iter().map(|label| Segment {
        prefix: String::new(),
        label: Some(label.to_string()),
        suffix: String::new(),
    }));
    out
}

/// A template written wrong: what is wrong with it, and the template that fixes it when one does.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TemplateError {
    pub message: String,
    pub fix: Option<String>,
}

fn error(message: impl Into<String>, fix: Option<String>) -> TemplateError {
    TemplateError { message: message.into(), fix }
}

/// The segments of an `@path` template.
pub fn parse(text: &str) -> Result<Vec<Segment>, TemplateError> {
    if text.is_empty() {
        return Err(error("a path names at least one segment", None));
    }
    let trimmed = text.trim_matches('/');
    if trimmed != text {
        let fix = (!trimmed.is_empty()).then(|| trimmed.to_string());
        return Err(error("a path is written without a leading or trailing `/`", fix));
    }
    if let Some(c) = text.chars().find(|c| matches!(c, '?' | '#' | '\\') || c.is_whitespace()) {
        return Err(error(
            format!("a path holds no `{}`: it is the URL's path alone", c.escape_default()),
            None,
        ));
    }
    let mut out = Vec::new();
    for part in text.split('/') {
        if part.is_empty() {
            return Err(error("a path has no empty segment (`//`)", Some(text.replace("//", "/"))));
        }
        let open = part.find('{');
        let close = part.find('}');
        let segment = match (open, close) {
            (None, None) => Segment::literal(part),
            (Some(open), Some(close)) if open < close => {
                let label = &part[open + 1..close];
                let (prefix, suffix) = (&part[..open], &part[close + 1..]);
                if prefix.contains(['{', '}']) || suffix.contains(['{', '}']) {
                    return Err(error(
                        format!("`{part}` holds two values: a segment holds at most one `{{label}}`"),
                        None,
                    ));
                }
                if !is_label(label) {
                    return Err(error(format!("`{{{label}}}` is not a value's label"), None));
                }
                Segment {
                    prefix: prefix.to_string(),
                    label: Some(label.to_string()),
                    suffix: suffix.to_string(),
                }
            }
            _ => return Err(error(format!("`{part}` has an unclosed `{{` or a stray `}}`"), None)),
        };
        out.push(segment);
    }
    Ok(out)
}

fn is_label(text: &str) -> bool {
    let mut chars = text.chars();
    chars.next().is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// Whether `segments` hold the case's values as a path must: each label once, in order, an
/// Optional last value alone in the last segment. `labels`: (label, whether Optional).
pub fn check_labels(segments: &[Segment], labels: &[(String, bool)]) -> Result<(), TemplateError> {
    let written: Vec<&str> = segments.iter().filter_map(|s| s.label.as_deref()).collect();
    for (label, _) in labels {
        match written.iter().filter(|w| **w == label.as_str()).count() {
            0 => {
                return Err(error(
                    format!("the path does not hold `{label}`: every value of the case is in its path"),
                    None,
                ));
            }
            1 => {}
            _ => return Err(error(format!("the path holds `{label}` twice"), None)),
        }
    }
    if let Some(stray) = written.iter().find(|w| !labels.iter().any(|(l, _)| l == *w)) {
        return Err(error(format!("the case has no value `{stray}`"), None));
    }
    let order: Vec<&str> = labels.iter().map(|(l, _)| l.as_str()).collect();
    if written != order {
        return Err(error(
            format!("the path holds the values in another order than the case: `{}`", order.join("`, `")),
            None,
        ));
    }
    if let Some((label, true)) = labels.last() {
        let last = segments.last().expect("a path has a segment");
        let alone = last.label.as_deref() == Some(label) && last.prefix.is_empty() && last.suffix.is_empty();
        if !alone {
            return Err(error(
                format!(
                    "`{label}` is Optional: its `{{{label}}}` is the whole last segment, which the path leaves off when it is `none`"
                ),
                None,
            ));
        }
    }
    Ok(())
}

/// The URLs a path's segments match, as a key: literal text kept, each value `{}`. Two cases
/// with one shape would match the same URLs.
pub fn shape(segments: &[Segment]) -> String {
    shape_with(segments, |_| None)
}

/// [`shape`], an enumerated value (a String-raw enum's, `raws` gives its raw values) written
/// `{=a|b}`: it matches only those words, so it is not a free value's shape.
pub fn shape_with<'a>(segments: &[Segment], raws: impl Fn(&str) -> Option<&'a [String]>) -> String {
    segments
        .iter()
        .map(|s| match &s.label {
            Some(label) => match raws(label) {
                Some(words) => {
                    let mut words = words.to_vec();
                    words.sort();
                    format!("{}{{={}}}{}", s.prefix, words.join("|"), s.suffix)
                }
                None => format!("{}{{}}{}", s.prefix, s.suffix),
            },
            None => s.prefix.clone(),
        })
        .collect::<Vec<_>>()
        .join("/")
}

/// A template's text from its segments: `@{username}/{tab}`.
pub fn text(segments: &[Segment]) -> String {
    segments.iter().map(Segment::text).collect::<Vec<_>>().join("/")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_run_of_capitals_is_one_word() {
        assert_eq!(kebab("trendGraph"), "trend-graph");
        assert_eq!(kebab("openURL"), "open-url");
        assert_eq!(kebab("URLPreview"), "url-preview");
        assert_eq!(kebab("getHTTPResponse"), "get-http-response");
        assert_eq!(kebab("p"), "p");
        assert_eq!(kebab("page2Detail"), "page2-detail");
    }

    #[test]
    fn a_template_reads_and_checks() {
        let segments = parse("@{username}/{tab}").unwrap();
        assert_eq!(
            segments[0],
            Segment { prefix: "@".into(), label: Some("username".into()), suffix: String::new() }
        );
        let labels = [("username".to_string(), false), ("tab".to_string(), true)];
        assert!(check_labels(&segments, &labels).is_ok());
        assert_eq!(text(&segments), "@{username}/{tab}");
        assert_eq!(shape(&segments), "@{}/{}");
        assert_eq!(parse("/@{username}").unwrap_err().fix.as_deref(), Some("@{username}"));
        assert!(parse("a//b").is_err());
        assert!(parse("{a}{b}").is_err());
        assert!(parse("{a").is_err());
        assert!(parse("a?b").is_err());
        let wrong = parse("@{username}/x{tab}").unwrap();
        assert!(check_labels(&wrong, &labels).unwrap_err().message.contains("Optional"));
        let swapped = parse("{tab}/@{username}").unwrap();
        assert!(check_labels(&swapped, &[("username".into(), false), ("tab".into(), false)]).is_err());
        assert!(check_labels(&parse("@{user}").unwrap(), &[("username".into(), false)]).is_err());
        assert_eq!(text(&default_template("liveRoom", ["id"])), "live-room/{id}");
    }
}
