//! Positions in a text as editors, `tsc` and source maps count them: 0-based
//! lines and UTF-16 columns, to and from byte offsets.

/// A shortcut as the host system writes it (`dom/dev/keys.ts` does the same in the page):
/// `⌥⇧I` and `⌥-click` on a Mac, `Alt+Shift+I` and `Alt+click` elsewhere; `Mod` is ⌘ or Ctrl.
pub fn keys(combo: &str) -> String {
    keys_for(combo, cfg!(target_os = "macos"))
}

pub fn keys_for(combo: &str, mac: bool) -> String {
    let mut parts: Vec<&str> = combo.split('+').collect();
    let action = match parts.last() {
        Some(last) if last.len() > 1 && last.chars().all(|c| c.is_ascii_lowercase()) => parts.pop(),
        _ => None,
    };
    if mac {
        let held: String = parts
            .iter()
            .map(|p| match *p {
                "Alt" | "Option" => "⌥",
                "Shift" => "⇧",
                "Ctrl" | "Control" => "⌃",
                "Mod" | "Cmd" | "Meta" => "⌘",
                "Enter" => "↩",
                other => other,
            })
            .collect();
        return match action {
            Some(a) => format!("{held}-{a}"),
            None => held,
        };
    }
    let mut held: Vec<&str> = parts
        .iter()
        .map(|p| match *p {
            "Option" => "Alt",
            "Control" | "Mod" | "Cmd" => "Ctrl",
            "Meta" => "Win",
            other => other,
        })
        .collect();
    held.extend(action);
    held.join("+")
}

/// The 0-based line and UTF-16 column of a byte offset.
pub fn position(text: &str, offset: u32) -> (u32, u32) {
    let offset = (offset as usize).min(text.len());
    let before = &text[..offset];
    let line = before.matches('\n').count() as u32;
    let start = before.rfind('\n').map_or(0, |i| i + 1);
    let column: usize = text[start..offset].chars().map(char::len_utf16).sum();
    (line, column as u32)
}

/// The byte offset of a 0-based line and UTF-16 column (clamped to its line).
pub fn offset(text: &str, line: u32, column: u32) -> u32 {
    let start = if line == 0 {
        0
    } else {
        text.match_indices('\n').nth(line as usize - 1).map_or(text.len(), |(i, _)| i + 1)
    };
    let mut units = 0;
    for (index, c) in text[start..].char_indices() {
        if units >= column as usize || c == '\n' {
            return (start + index) as u32;
        }
        units += c.len_utf16();
    }
    text.len() as u32
}

/// Whether `text` holds `word` as a whole identifier (a quick test before a file is analysed).
pub fn has_word(text: &str, word: &str) -> bool {
    let is_word = |c: char| c.is_alphanumeric() || c == '_' || c == '$';
    text.match_indices(word).any(|(i, _)| {
        text[..i].chars().next_back().is_none_or(|c| !is_word(c))
            && text[i + word.len()..].chars().next().is_none_or(|c| !is_word(c))
    })
}

/// The identifier (letters, digits, `_`, `$`) around `offset`: the one that
/// starts at, contains or ends at it (empty between two non-word characters).
pub fn word_at(text: &str, offset: u32) -> (u32, u32) {
    let offset = (offset as usize).min(text.len());
    let is_word = |c: char| c.is_alphanumeric() || c == '_' || c == '$';
    let start = text[..offset]
        .char_indices()
        .rev()
        .take_while(|&(_, c)| is_word(c))
        .last()
        .map_or(offset, |(i, _)| i);
    let end =
        text[offset..].char_indices().find(|&(_, c)| !is_word(c)).map_or(text.len(), |(i, _)| offset + i);
    (start as u32, end as u32)
}

/// The call `offset` is inside (`f(a, |b)`): the offset of its callee's last name (`f`, `x.f`'s
/// `f`) and which of its arguments the cursor is at (the commas before it, at the call's depth).
pub fn open_call(text: &str, offset: usize) -> Option<(usize, usize)> {
    let bytes = text.as_bytes();
    let mut depth = 0i32;
    let mut commas = 0usize;
    let mut at = offset.min(bytes.len());
    while at > 0 {
        at -= 1;
        match bytes[at] {
            b')' | b']' | b'}' => depth += 1,
            b'(' | b'[' | b'{' if depth > 0 => depth -= 1,
            b'(' => {
                // Its callee: the name right before it.
                let mut end = at;
                while end > 0 && bytes[end - 1] == b' ' {
                    end -= 1;
                }
                let start =
                    text[..end].rfind(|c: char| !(c.is_alphanumeric() || c == '_')).map_or(0, |i| i + 1);
                return (start < end).then_some((start, commas));
            }
            b'[' | b'{' => return None,
            b',' if depth == 0 => commas += 1,
            _ => {}
        }
    }
    None
}

/// A function declaration's header (`func f(_ x: Int, label: String) -> Bool`, up to its body)
/// and its parameters as written.
pub fn signature_of(source: &str) -> Option<(String, Vec<String>)> {
    let open = source.find('(')?;
    let close = matching(source, open)?;
    let header_end = source[close..].find('{').map_or(source.len(), |i| close + i);
    let header = source[..header_end].trim();
    // From its name on: `public static func f(…)` is shown `f(…) -> R`.
    let name_start = source[..open].rfind(|c: char| !(c.is_alphanumeric() || c == '_')).map_or(0, |i| i + 1);
    let label = header[name_start.min(header.len())..].to_string();
    Some((label, split_top(&source[open + 1..close])))
}

/// A function type's parameter types (`(Int, String) -> Bool`).
pub fn type_params(ty: &str) -> Vec<String> {
    let ty = ty.trim_start_matches("async ");
    let Some(close) = ty.find('(').and_then(|open| matching(ty, open).map(|c| (open, c))) else {
        return Vec::new();
    };
    split_top(&ty[close.0 + 1..close.1])
}

fn matching(text: &str, open: usize) -> Option<usize> {
    let mut depth = 0i32;
    let mut previous = ' ';
    for (i, c) in text[open..].char_indices() {
        let arrow = c == '>' && previous == '-';
        previous = c;
        match c {
            '>' if arrow => {}
            '(' | '[' | '{' | '<' => depth += 1,
            ')' | ']' | '}' | '>' => {
                depth -= 1;
                if depth == 0 {
                    return Some(open + i);
                }
            }
            _ => {}
        }
    }
    None
}

/// `text` split at its top-level commas, each part trimmed (none for an empty list).
fn split_top(text: &str) -> Vec<String> {
    let mut parts = Vec::new();
    let mut depth = 0i32;
    let mut start = 0;
    let mut previous = ' ';
    for (i, c) in text.char_indices() {
        // `->`'s `>` closes nothing.
        let arrow = c == '>' && previous == '-';
        previous = c;
        match c {
            '>' if arrow => {}
            '(' | '[' | '{' | '<' => depth += 1,
            ')' | ']' | '}' | '>' => depth -= 1,
            ',' if depth == 0 => {
                parts.push(text[start..i].trim().to_string());
                start = i + 1;
            }
            _ => {}
        }
    }
    let last = text[start..].trim();
    if !last.is_empty() {
        parts.push(last.to_string());
    }
    parts
}

/// The string literals of `text` that start in `from..to`, each as its quotes' offsets; one
/// with an interpolation (`\\(`, `${`) is no literal and left out, and so are comments.
pub fn string_literals(text: &str, from: usize, to: usize) -> Vec<(usize, usize)> {
    let mut out = Vec::new();
    let bytes = text.as_bytes();
    let mut i = 0;
    while i < bytes.len() && i < to {
        match bytes[i] {
            b'/' if bytes.get(i + 1) == Some(&b'/') => {
                i = text[i..].find('\n').map_or(bytes.len(), |n| i + n);
            }
            b'"' => {
                let open = i;
                let mut j = i + 1;
                let mut interpolated = false;
                while j < bytes.len() && bytes[j] != b'"' && bytes[j] != b'\n' {
                    if bytes[j] == b'\\' {
                        interpolated |= bytes.get(j + 1) == Some(&b'(');
                        j += 1;
                    } else if bytes[j] == b'$' && bytes.get(j + 1) == Some(&b'{') {
                        interpolated = true;
                    }
                    j += 1;
                }
                if j < bytes.len() && bytes[j] == b'"' && !interpolated && open >= from {
                    out.push((open, j));
                }
                i = j + 1;
            }
            _ => i += 1,
        }
    }
    out
}

/// The `///` doc comment written above the line that holds `at`, its markers and one space
/// taken off each line (an attribute line between, `@MainActor`, is passed over).
pub fn doc_comment(text: &str, at: u32) -> Option<String> {
    let at = (at as usize).min(text.len());
    let line_start = text[..at].rfind('\n').map_or(0, |i| i + 1);
    let mut lines: Vec<&str> = Vec::new();
    for line in text[..line_start].lines().rev() {
        let trimmed = line.trim();
        if let Some(doc) = trimmed.strip_prefix("///") {
            lines.push(doc.strip_prefix(' ').unwrap_or(doc));
        } else if trimmed.starts_with('@') && lines.is_empty() {
            continue;
        } else {
            break;
        }
    }
    if lines.is_empty() {
        return None;
    }
    lines.reverse();
    Some(lines.join("\n"))
}

/// The keywords a declaration's header starts with (after its modifiers): what hover shows of
/// the declaration as written, up to its body.
const DECLARATION_KEYWORDS: &[&str] = &[
    "func",
    "init",
    "struct",
    "enum",
    "class",
    "actor",
    "protocol",
    "typealias",
    "case",
    "view",
    "fn",
    "extension",
    "subscript",
    "macro",
];

/// A declaration's header as written: from its line's first word (after its attributes) to
/// its body's `{` or `=`, or the line's end, its brackets closed and its spaces collapsed:
/// `public func greeting(name: String) -> String`. `None` for a `let`/`var` (its type says more)
/// or anything that is no declaration.
pub fn declaration_header(text: &str, name_at: u32) -> Option<String> {
    let name_at = (name_at as usize).min(text.len());
    let start = text[..name_at].rfind('\n').map_or(0, |i| i + 1);
    let head = &text[start..name_at];
    let words: Vec<&str> = head.split_whitespace().filter(|w| !w.starts_with('@')).collect();
    if !words.iter().any(|w| DECLARATION_KEYWORDS.contains(w)) {
        return None;
    }
    let mut depth = 0i32;
    let mut end = text.len();
    let mut previous = ' ';
    for (i, c) in text[start..].char_indices() {
        let arrow = c == '>' && previous == '-';
        previous = c;
        match c {
            '>' if arrow => {}
            '(' | '[' | '<' => depth += 1,
            ')' | ']' | '>' => depth -= 1,
            '{' | '\n' if depth <= 0 => {
                end = start + i;
                break;
            }
            '=' if depth <= 0 && start + i > name_at => {
                end = start + i;
                break;
            }
            _ => {}
        }
    }
    let header =
        text[start..end].split_whitespace().filter(|w| !w.starts_with('@')).collect::<Vec<_>>().join(" ");
    let header = header.replace("( ", "(").replace(" )", ")").replace(" ,", ",");
    (!header.is_empty()).then_some(header)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_shortcut_is_written_as_its_system_writes_it() {
        assert_eq!(keys_for("Alt+Shift+I", true), "⌥⇧I");
        assert_eq!(keys_for("Alt+click", true), "⌥-click");
        assert_eq!(keys_for("Mod+K", true), "⌘K");
        assert_eq!(keys_for("Alt+Shift+I", false), "Alt+Shift+I");
        assert_eq!(keys_for("Alt+click", false), "Alt+click");
        assert_eq!(keys_for("Mod+K", false), "Ctrl+K");
    }

    #[test]
    fn positions_count_utf16_units() {
        let text = "a\n😀b";
        assert_eq!(position(text, 6), (1, 2));
        assert_eq!(offset(text, 1, 2), 6);
        assert_eq!(offset(text, 0, 9), 1);
    }

    #[test]
    fn a_word_is_found_from_inside_it() {
        assert_eq!(word_at("let draft = x", 6), (4, 9));
        assert_eq!(word_at("a.b", 1), (0, 1));
        assert_eq!(word_at("a. b", 2), (2, 2));
    }

    #[test]
    fn finds_the_call_a_cursor_is_in() {
        let text = "let x = total(1, f(2), 3)";
        assert_eq!(open_call(text, 17), Some((8, 1)));
        assert_eq!(open_call(text, 20), Some((17, 0)));
        assert_eq!(open_call(text, 24), Some((8, 2)));
        assert_eq!(open_call("let x = 1", 5), None);
    }

    #[test]
    fn reads_a_doc_comment_and_a_header() {
        let text = "/// A card.\n/// With a title.\n@MainActor\npublic struct Card: View {\n  let title: String\n}\n\n/// Hello.\npublic func greet(\n  name: String,\n  times: Int = 1\n) -> String {\n";
        let card = text.find("Card").unwrap() as u32;
        assert_eq!(doc_comment(text, card).as_deref(), Some("A card.\nWith a title."));
        assert_eq!(declaration_header(text, card).as_deref(), Some("public struct Card: View"));
        let greet = text.find("greet").unwrap() as u32;
        assert_eq!(doc_comment(text, greet).as_deref(), Some("Hello."));
        assert_eq!(
            declaration_header(text, greet).as_deref(),
            Some("public func greet(name: String, times: Int = 1) -> String")
        );
        let title = text.find("title:").unwrap() as u32;
        assert_eq!(doc_comment(text, title), None);
        assert_eq!(declaration_header(text, title), None);
        assert_eq!(declaration_header("  case p(id: String)\n", 7).as_deref(), Some("case p(id: String)"));
    }

    #[test]
    fn reads_a_declarations_header_and_parameters() {
        let (label, params) =
            signature_of("public func total(_ a: Int, of b: [Int: String]) -> Int { a }").unwrap();
        assert_eq!(label, "total(_ a: Int, of b: [Int: String]) -> Int");
        assert_eq!(params, ["_ a: Int", "of b: [Int: String]"]);
        assert_eq!(type_params("(Int, (String) -> Bool) -> Int"), ["Int", "(String) -> Bool"]);
    }
}
