//! JSON with comments (`//`, `/* */`) and trailing commas: what `bloom.json` and editors' JSONC
//! accept. Every value keeps its span in the source, so a manifest's mistakes point at the key or
//! value they are about. Small and dependency-free: the workspace takes no new crates.

use crate::ast::Span;

#[derive(Debug, Clone, PartialEq)]
pub enum Kind {
    Null,
    Bool(bool),
    Number(f64),
    Str(String),
    Array(Vec<Json>),
    /// The members in source order: each key, its span and its value.
    Object(Vec<(String, Span, Json)>),
}

#[derive(Debug, Clone, PartialEq)]
pub struct Json {
    pub kind: Kind,
    pub span: Span,
}

impl Json {
    /// The member `key` of an object.
    pub fn get(&self, key: &str) -> Option<&Json> {
        match &self.kind {
            Kind::Object(members) => members.iter().find(|(k, _, _)| k == key).map(|(_, _, v)| v),
            _ => None,
        }
    }

    pub fn as_str(&self) -> Option<&str> {
        match &self.kind {
            Kind::Str(s) => Some(s),
            _ => None,
        }
    }

    /// What the value is, for a message: "a string", "an object"…
    pub fn describe(&self) -> &'static str {
        match self.kind {
            Kind::Null => "null",
            Kind::Bool(_) => "a boolean",
            Kind::Number(_) => "a number",
            Kind::Str(_) => "a string",
            Kind::Array(_) => "an array",
            Kind::Object(_) => "an object",
        }
    }
}

/// A syntax error: where and what.
#[derive(Debug, Clone, PartialEq)]
pub struct SyntaxError {
    pub span: Span,
    pub message: String,
}

/// Parses `source` as one JSONC value.
pub fn parse(source: &str) -> Result<Json, SyntaxError> {
    let mut p = Parser { src: source.as_bytes(), text: source, at: 0 };
    p.skip()?;
    let value = p.value()?;
    p.skip()?;
    if p.at < p.src.len() {
        return Err(p.error(p.at, p.at + 1, "unexpected text after the value"));
    }
    Ok(value)
}

fn utf8_len(first: u8) -> usize {
    match first {
        0x00..=0x7F => 1,
        0xC0..=0xDF => 2,
        0xE0..=0xEF => 3,
        _ => 4,
    }
}

struct Parser<'s> {
    src: &'s [u8],
    text: &'s str,
    at: usize,
}

impl Parser<'_> {
    fn error(&self, start: usize, end: usize, message: impl Into<String>) -> SyntaxError {
        SyntaxError {
            span: Span::new(start as u32, end.min(self.src.len()).max(start) as u32),
            message: message.into(),
        }
    }

    /// Whitespace and comments.
    fn skip(&mut self) -> Result<(), SyntaxError> {
        loop {
            while self.at < self.src.len() && self.src[self.at].is_ascii_whitespace() {
                self.at += 1;
            }
            if self.src[self.at..].starts_with(b"//") {
                while self.at < self.src.len() && self.src[self.at] != b'\n' {
                    self.at += 1;
                }
            } else if self.src[self.at..].starts_with(b"/*") {
                let start = self.at;
                match self.text[self.at + 2..].find("*/") {
                    Some(end) => self.at += 2 + end + 2,
                    None => return Err(self.error(start, start + 2, "a comment that never ends (`*/`)")),
                }
            } else {
                return Ok(());
            }
        }
    }

    fn value(&mut self) -> Result<Json, SyntaxError> {
        let start = self.at;
        let Some(&c) = self.src.get(self.at) else {
            return Err(self.error(start, start, "expected a value"));
        };
        let kind = match c {
            b'{' => return self.object(),
            b'[' => return self.array(),
            b'"' => Kind::Str(self.string()?),
            b't' if self.src[self.at..].starts_with(b"true") => {
                self.at += 4;
                Kind::Bool(true)
            }
            b'f' if self.src[self.at..].starts_with(b"false") => {
                self.at += 5;
                Kind::Bool(false)
            }
            b'n' if self.src[self.at..].starts_with(b"null") => {
                self.at += 4;
                Kind::Null
            }
            b'-' | b'0'..=b'9' => {
                while self.at < self.src.len()
                    && matches!(self.src[self.at], b'-' | b'+' | b'.' | b'e' | b'E' | b'0'..=b'9')
                {
                    self.at += 1;
                }
                let text = &self.text[start..self.at];
                Kind::Number(
                    text.parse()
                        .map_err(|_| self.error(start, self.at, format!("`{text}` is not a number")))?,
                )
            }
            _ => {
                let end = start + utf8_len(c);
                return Err(self.error(
                    start,
                    end,
                    format!("expected a value, found `{}`", &self.text[start..end.min(self.text.len())]),
                ));
            }
        };
        Ok(Json { kind, span: Span::new(start as u32, self.at as u32) })
    }

    fn string(&mut self) -> Result<String, SyntaxError> {
        let start = self.at;
        self.at += 1;
        let mut out = String::new();
        loop {
            let Some(&c) = self.src.get(self.at) else {
                return Err(self.error(start, self.at, "a string that never ends (`\"`)"));
            };
            match c {
                b'"' => {
                    self.at += 1;
                    return Ok(out);
                }
                b'\n' => return Err(self.error(start, self.at, "a string that never ends (`\"`)")),
                b'\\' => {
                    let escape = self.src.get(self.at + 1).copied().unwrap_or(b'"');
                    self.at += 2;
                    match escape {
                        b'n' => out.push('\n'),
                        b't' => out.push('\t'),
                        b'r' => out.push('\r'),
                        b'b' => out.push('\u{8}'),
                        b'f' => out.push('\u{c}'),
                        b'u' => {
                            let hex = self.text.get(self.at..self.at + 4).unwrap_or("");
                            let code = u32::from_str_radix(hex, 16).map_err(|_| {
                                self.error(self.at - 2, self.at + 4, "a `\\u` escape takes four hex digits")
                            })?;
                            self.at += 4;
                            out.push(char::from_u32(code).unwrap_or('\u{fffd}'));
                        }
                        other => out.push(other as char),
                    }
                }
                _ => {
                    let len = utf8_len(c);
                    out.push_str(&self.text[self.at..(self.at + len).min(self.text.len())]);
                    self.at += len;
                }
            }
        }
    }

    fn array(&mut self) -> Result<Json, SyntaxError> {
        let start = self.at;
        self.at += 1;
        let mut items = Vec::new();
        loop {
            self.skip()?;
            match self.src.get(self.at) {
                Some(b']') => {
                    self.at += 1;
                    return Ok(Json {
                        kind: Kind::Array(items),
                        span: Span::new(start as u32, self.at as u32),
                    });
                }
                None => return Err(self.error(start, start + 1, "an array that never ends (`]`)")),
                _ => {}
            }
            items.push(self.value()?);
            self.skip()?;
            match self.src.get(self.at) {
                Some(b',') => self.at += 1,
                Some(b']') => {}
                _ => return Err(self.error(self.at, self.at + 1, "expected `,` or `]`")),
            }
        }
    }

    fn object(&mut self) -> Result<Json, SyntaxError> {
        let start = self.at;
        self.at += 1;
        let mut members: Vec<(String, Span, Json)> = Vec::new();
        loop {
            self.skip()?;
            match self.src.get(self.at) {
                Some(b'}') => {
                    self.at += 1;
                    return Ok(Json {
                        kind: Kind::Object(members),
                        span: Span::new(start as u32, self.at as u32),
                    });
                }
                Some(b'"') => {}
                None => return Err(self.error(start, start + 1, "an object that never ends (`}`)")),
                _ => return Err(self.error(self.at, self.at + 1, "expected a key in quotes or `}`")),
            }
            let key_start = self.at;
            let key = self.string()?;
            let key_span = Span::new(key_start as u32, self.at as u32);
            if members.iter().any(|(k, _, _)| *k == key) {
                return Err(self.error(key_start, self.at, format!("`{key}` is written twice")));
            }
            self.skip()?;
            if self.src.get(self.at) != Some(&b':') {
                return Err(self.error(self.at, self.at + 1, format!("expected `:` after \"{key}\"")));
            }
            self.at += 1;
            self.skip()?;
            let value = self.value()?;
            members.push((key, key_span, value));
            self.skip()?;
            match self.src.get(self.at) {
                Some(b',') => self.at += 1,
                Some(b'}') => {}
                _ => return Err(self.error(self.at, self.at + 1, "expected `,` or `}`")),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn comments_and_trailing_commas() {
        let json = parse("// top\n{ \"a\": [1, 2,], /* b */ \"b\": { \"c\": \"x\", }, }").unwrap();
        assert_eq!(json.get("b").and_then(|b| b.get("c")).and_then(Json::as_str), Some("x"));
        assert!(matches!(&json.get("a").unwrap().kind, Kind::Array(items) if items.len() == 2));
    }

    #[test]
    fn errors_point_at_the_text() {
        let error = parse("{ \"a\": 1 \"b\": 2 }").unwrap_err();
        assert_eq!(error.message, "expected `,` or `}`");
        assert_eq!(error.span.start, 9);
        assert!(parse("{ \"a\": 1, \"a\": 2 }").unwrap_err().message.contains("twice"));
    }
}
