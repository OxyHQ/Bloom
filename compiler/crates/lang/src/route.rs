//! A route's path, written by the app: `@route("/@:handle/details")` before a case of a `Routable` enum.
//!
//! Without it a case's path is its name in kebab-case then its values (`case post(id: String)` is `/post/42`). With it the path is the
//! pattern: segments between `/`, each a literal (`details`), a parameter (`:id`) or a literal prefix and a parameter (`@:handle`, so
//! `/@pepe` is `gemie(handle: "pepe")`). A parameter names one of the case's labels. The Optional values at the end of the pattern (whole
//! segments) may be left off a path, the last first: `/clips/:postId/:mediaIndex` over two Optionals is `/clips`, `/clips/42` and `/clips/42/1`.
//! A parameter is a whole segment or the end of one: `:` is a parameter only after the prefix.
//!
//! A label the path does not name is the address's query: `@route("/feeds/view")` over `case feedView(descriptor: String)` is
//! `/feeds/view?descriptor=trending` (the shape Mention's Deck feeds have). An Optional one may be left off; any other is required, so the
//! address that lacks it names no case. The DOM's navigator reads and writes the query; a Kotlin table has only a link's path (`kotlin.rs`).
//!
//! A query value's name in the address is its label, unless the pattern names it: `?name=:label` after the path, several joined by `&`
//! (`@route("/login?screen=:startsAt")` over `case login(startsAt: String?)` is `/login?screen=signup`). So any name an address uses is
//! readable, one that is a keyword of the language (`screen`, `type`, `default`) or no identifier at all (`redirect-uri`) included; a file
//! route's screen names it with `@query("screen")` on the property (`file_routes.rs`).
//!
//! A path names the case that matches it. Cases are tried by how fixed their first segment is: a literal one (`settings`, `c/:id`) before a
//! prefix and a parameter (`@:handle`) before a bare parameter (`:slug`), each group in declaration order, so a static route wins over a
//! dynamic one and `/@pepe` can never be taken for a static route (a kebab-case name has no `@`).
//!
//! A last segment `*name` is a catch-all: the rest of the path, one segment or more, as a `[String]` value (`/docs/*rest`, a file route's
//! `[...rest].bloom`). A pattern that ends in one is tried after the others of its rank, and one that starts with one (`/*path`) after every other.
//!
//! Every backend reads the pattern through this module (the checker validates it; the Kotlin, DOM and RN tables are written from [`Pattern`]).

/// One segment of a pattern: a literal prefix (all of it, when there is no parameter) and the parameter after it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Segment {
    pub prefix: String,
    pub param: Option<String>,
    /// `*name`: the rest of the path (the last segment only, with no prefix).
    pub rest: bool,
}

/// A parsed pattern.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Pattern {
    pub segments: Vec<Segment>,
    /// `?screen=:startsAt`: the query values whose name in the address is not their label, as (name, label), in the order written.
    pub query: Vec<(String, String)>,
}

/// How fixed a pattern's first segment is, the order cases are tried in (lower first): a catch-all first segment is last.
pub fn rank(pattern: &Pattern) -> u8 {
    match pattern.segments.first() {
        Some(Segment { param: None, .. }) | None => 0,
        Some(Segment { rest: true, .. }) => 3,
        Some(Segment { prefix, param: Some(_), .. }) if !prefix.is_empty() => 1,
        Some(_) => 2,
    }
}

/// Parses `/@:handle/details`: leading `/`, no empty segment, a `:name` only at the end of a segment; then, after `?`, the query
/// values named in the address (`?screen=:startsAt&type=:kind`).
pub fn parse(text: &str) -> Result<Pattern, String> {
    let (text, query) = match text.split_once('?') {
        Some((path, query)) => (path, Some(query)),
        None => (text, None),
    };
    let query = match query {
        Some(query) => parse_query(query)?,
        None => Vec::new(),
    };
    let Some(rest) = text.strip_prefix('/') else {
        return Err("a route starts with `/`".into());
    };
    if rest.is_empty() {
        return Err("`/` is the root, which no case but the stack's root has".into());
    }
    let mut segments = Vec::new();
    let count = rest.split('/').count();
    for (i, raw) in rest.split('/').enumerate() {
        if raw.is_empty() {
            return Err("a route has no empty segment (`//` or a trailing `/`)".into());
        }
        if let Some(name) = raw.strip_prefix('*') {
            if i + 1 != count {
                return Err(format!("`{raw}`: a catch-all is the last segment"));
            }
            if !is_name(name) {
                return Err(format!("`{raw}`: a catch-all is `*name`, a whole segment"));
            }
            segments.push(Segment { prefix: String::new(), param: Some(name.to_string()), rest: true });
            continue;
        }
        if raw.contains('*') {
            return Err(format!("`{raw}`: a catch-all is `*name`, a whole segment"));
        }
        let segment = match raw.find(':') {
            None => Segment { prefix: raw.to_string(), param: None, rest: false },
            Some(at) => {
                let name = &raw[at + 1..];
                if !is_name(name) {
                    return Err(format!("`{raw}`: a parameter is `:name` at the end of its segment"));
                }
                Segment { prefix: raw[..at].to_string(), param: Some(name.to_string()), rest: false }
            }
        };
        if segment.prefix.contains(['?', '#', '%', ' ']) {
            return Err(format!("`{raw}`: a segment holds no `?`, `#`, `%` or space"));
        }
        segments.push(segment);
    }
    Ok(Pattern { segments, query })
}

/// `screen=:startsAt&type=:kind`: each a name as the address writes it (any text but `=`, `&`, `#`, `%`, `?` and a space) and the label
/// that holds its value, each name and each label once.
fn parse_query(text: &str) -> Result<Vec<(String, String)>, String> {
    let mut query: Vec<(String, String)> = Vec::new();
    for pair in text.split('&') {
        let Some((name, label)) = pair.split_once("=:") else {
            return Err(format!("`{pair}`: a query value is `name=:label`"));
        };
        if name.is_empty() || name.contains(['=', '#', '%', '?', ' ', '/']) {
            return Err(format!(
                "`{pair}`: a query value's name is its text in the address, with no `=`, `#`, `%`, `?`, `/` or space"
            ));
        }
        if !is_name(label) {
            return Err(format!("`{pair}`: a query value is `name=:label`, its label a case's value"));
        }
        if query.iter().any(|(n, _)| n == name) {
            return Err(format!("`{name}` is in the query twice"));
        }
        if query.iter().any(|(_, l)| l == label) {
            return Err(format!("`:{label}` is in the query twice"));
        }
        query.push((name.to_string(), label.to_string()));
    }
    Ok(query)
}

fn is_name(name: &str) -> bool {
    name.chars().next().is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

impl Pattern {
    /// The catch-all's name, when the pattern ends in one.
    pub fn rest(&self) -> Option<&str> {
        self.segments.last().filter(|s| s.rest).and_then(|s| s.param.as_deref())
    }

    /// The pattern as written: `/p/:id`, `/@:handle`, `/docs/*rest`.
    pub fn text(&self) -> String {
        let parts: Vec<String> = self
            .segments
            .iter()
            .map(|s| match (&s.param, s.rest) {
                (Some(p), true) => format!("*{p}"),
                (Some(p), false) => format!("{}:{p}", s.prefix),
                (None, _) => s.prefix.clone(),
            })
            .collect();
        let query: Vec<String> = self.query.iter().map(|(name, label)| format!("{name}=:{label}")).collect();
        if query.is_empty() {
            format!("/{}", parts.join("/"))
        } else {
            format!("/{}?{}", parts.join("/"), query.join("&"))
        }
    }

    /// The name in the address of the query value `label` holds: the one the pattern gives it (`?screen=:startsAt`), else the label.
    pub fn query_name<'a>(&'a self, label: &'a str) -> &'a str {
        self.query.iter().find(|(_, l)| l == label).map_or(label, |(name, _)| name.as_str())
    }

    /// The parameters' names, in the order the path holds them.
    pub fn params(&self) -> Vec<&str> {
        self.segments.iter().filter_map(|s| s.param.as_deref()).collect()
    }

    /// Checks the pattern against a case's labels: each parameter is a label, once. A label the path does not name is the address's query, which
    /// is no error: an Optional value may be left off it, any other is required. `Err` is the message.
    pub fn check(&self, labels: &[(String, bool)]) -> Result<(), String> {
        let params = self.params();
        for (i, name) in params.iter().enumerate() {
            if !labels.iter().any(|(l, _)| l == name) {
                return Err(format!("`:{name}` is no associated value of this case"));
            }
            if params[..i].contains(name) {
                return Err(format!("`:{name}` is in the path twice"));
            }
        }
        for (name, label) in &self.query {
            if !labels.iter().any(|(l, _)| l == label) {
                return Err(format!("`{name}=:{label}`: `{label}` is no associated value of this case"));
            }
            if params.contains(&label.as_str()) {
                return Err(format!("`{name}=:{label}`: `{label}` is in the path, so it is not the query's"));
            }
        }
        // The Optional values at the end may be left off, the last first; one left off takes its whole segment with it: a literal prefix would be
        // left standing (`/@` for `/@:handle`).
        for segment in self.segments.iter().rev() {
            let Some(name) = &segment.param else { break };
            if segment.rest || !labels.iter().any(|(l, optional)| l == name && *optional) {
                break;
            }
            if !segment.prefix.is_empty() {
                return Err(format!(
                    "`:{name}` is Optional, so a prefix before it (`{}`) would be left standing when it is none",
                    segment.prefix
                ));
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_prefix_and_a_parameter_make_a_segment() {
        let p = parse("/@:handle/details").unwrap();
        assert_eq!(p.segments[0], Segment { prefix: "@".into(), param: Some("handle".into()), rest: false });
        assert_eq!(p.segments[1], Segment { prefix: "details".into(), param: None, rest: false });
        assert_eq!(rank(&p), 1);
        assert_eq!(rank(&parse("/c/:id").unwrap()), 0);
        assert_eq!(rank(&parse("/:slug").unwrap()), 2);
    }

    #[test]
    fn a_catch_all_is_the_last_whole_segment() {
        let p = parse("/docs/*rest").unwrap();
        assert_eq!(p.rest(), Some("rest"));
        assert_eq!(p.text(), "/docs/*rest");
        assert_eq!(rank(&p), 0);
        assert_eq!(rank(&parse("/*path").unwrap()), 3);
        assert!(parse("/*rest/more").is_err());
        assert!(parse("/a*b").is_err());
        assert!(parse("/@*h").is_err());
        assert!(p.check(&[("rest".into(), false)]).is_ok());
    }

    #[test]
    fn bad_patterns_say_why() {
        assert!(parse("c/:id").is_err());
        assert!(parse("/").is_err());
        assert!(parse("/a//b").is_err());
        assert!(parse("/@:").is_err());
        assert!(parse("/:a:b").is_err());
        assert!(parse("/a?b").is_err());
        assert!(parse("/a?b=c").is_err());
        assert!(parse("/a?=:b").is_err());
        assert!(parse("/a?x=:1b").is_err());
        assert!(parse("/a?x=:b&x=:c").is_err());
        assert!(parse("/a?x=:b&y=:b").is_err());
        assert!(parse("/a?x y=:b").is_err());
    }

    #[test]
    fn a_query_value_may_be_named_in_the_address() {
        let p = parse("/login?screen=:startsAt&redirect-uri=:redirect").unwrap();
        assert_eq!(p.segments, parse("/login").unwrap().segments);
        assert_eq!(
            p.query,
            vec![("screen".into(), "startsAt".into()), ("redirect-uri".into(), "redirect".into())]
        );
        assert_eq!(p.text(), "/login?screen=:startsAt&redirect-uri=:redirect");
        assert_eq!(p.query_name("startsAt"), "screen");
        assert_eq!(p.query_name("error"), "error");
        let labels = [("startsAt".into(), true), ("redirect".into(), true), ("error".into(), true)];
        assert!(p.check(&labels).is_ok());
        assert!(
            p.check(&[("redirect".into(), true)]).unwrap_err().contains("`startsAt` is no associated value")
        );
        let pathed = parse("/p/:id?key=:id").unwrap();
        assert!(pathed.check(&[("id".into(), false)]).unwrap_err().contains("is in the path"));
    }

    #[test]
    fn labels_and_parameters_match_but_an_optional_last() {
        let p = parse("/@:handle").unwrap();
        assert!(p.check(&[("handle".into(), false)]).is_ok());
        assert!(p.check(&[("handle".into(), false), ("tab".into(), true)]).is_ok());
        // A label the path does not name is the query's, required unless Optional.
        assert!(p.check(&[("handle".into(), false), ("tab".into(), false)]).is_ok());
        assert!(p.check(&[("other".into(), false)]).is_err());
        // An Optional value with a prefix would leave the prefix behind.
        assert!(p.check(&[("handle".into(), true)]).is_err());
        assert!(parse("/search/:q").unwrap().check(&[("q".into(), true)]).is_ok());
        // Several Optional values at the end are left off from the last one; each is a whole segment.
        let clips = parse("/clips/:postId/:mediaIndex").unwrap();
        assert!(clips.check(&[("postId".into(), true), ("mediaIndex".into(), true)]).is_ok());
        assert!(
            parse("/clips/p:postId/:mediaIndex")
                .unwrap()
                .check(&[("postId".into(), true), ("mediaIndex".into(), true)])
                .is_err()
        );
        assert!(parse("/feeds/view").unwrap().check(&[("descriptor".into(), false)]).is_ok());
    }
}
