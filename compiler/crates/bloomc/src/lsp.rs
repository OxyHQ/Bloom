//! `bloomc lsp`: a language server over stdio.
//!
//! Incremental sync. On open and on every change a document is analysed
//! (`bloom_lang::analyze`) and its diagnostics published; a save republishes
//! the open documents that import the saved file, and a watched TS file's
//! change is forgotten and republishes every open document. The server asks a client that can
//! register watchers for `**/Package.bloom`, `**/Module.bloom` and `**/bloom.json`: a manifest added,
//! changed or removed rebuilds the package's module graph (it is read again once its files'
//! stamps differ) and republishes every open document. Hover shows a
//! definition's or an expression's type; go-to-definition reaches Bloom
//! definitions in this and other `.bloom` files and a TS import's declaration;
//! references and rename are this file's, and an exported item's (or another
//! `.bloom` file's) reach every `.bloom` file of its package that names it;
//! completion is `complete`'s; formatting is
//! `bloomc fmt`. Positions are LSP's: 0-based lines and UTF-16 columns. A
//! document's TS imports resolve from the nearest directory above it with a
//! `tsconfig.json` (the workspace root otherwise).

use std::collections::HashMap;
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};

use bloom_lang::{Analysis, Definition, DefinitionKind, DefinitionOrigin, Diagnostic, Severity, Span};

use crate::complete;
use crate::json::{self, Value, object};
use crate::text;

/// Serves until `exit`; true when `shutdown` came first.
pub fn serve(mut input: impl BufRead, mut output: impl Write) -> Result<bool, String> {
    let mut server = Server {
        documents: HashMap::new(),
        root: None,
        shut_down: false,
        watch_manifests: false,
        dark: false,
        platform: None,
    };
    while let Some(message) = read_message(&mut input)? {
        // The client's response to a request of the server's (`client/registerCapability`).
        if message.get("method").is_null() && !message.get("id").is_null() {
            continue;
        }
        let method = message.get("method").as_str().unwrap_or("").to_string();
        if method == "exit" {
            return Ok(server.shut_down);
        }
        for reply in server.handle(&method, &message) {
            write_message(&mut output, &reply)?;
        }
    }
    Ok(server.shut_down)
}

fn read_message(input: &mut impl BufRead) -> Result<Option<Value>, String> {
    let mut length: Option<usize> = None;
    loop {
        let mut header = String::new();
        if input.read_line(&mut header).map_err(|e| e.to_string())? == 0 {
            return Ok(None);
        }
        let header = header.trim_end();
        if header.is_empty() {
            break;
        }
        if let Some(value) = header.strip_prefix("Content-Length:") {
            length = value.trim().parse().ok();
        }
    }
    let length = length.ok_or("a message without Content-Length")?;
    let mut body = vec![0; length];
    input.read_exact(&mut body).map_err(|e| e.to_string())?;
    let text = String::from_utf8(body).map_err(|e| e.to_string())?;
    json::parse(&text).map(Some)
}

fn write_message(output: &mut impl Write, message: &Value) -> Result<(), String> {
    let body = json::write(message);
    write!(output, "Content-Length: {}\r\n\r\n{body}", body.len()).map_err(|e| e.to_string())?;
    output.flush().map_err(|e| e.to_string())
}

/// An open document: its text and, once asked for, its analysis.
struct Document {
    text: String,
    analysis: Option<Analysis>,
}

struct Server {
    documents: HashMap<String, Document>,
    /// The workspace root `initialize` named.
    root: Option<PathBuf>,
    shut_down: bool,
    /// The scheme the editor's swatches show a colour role in (`initializationOptions.colorScheme`).
    dark: bool,
    /// The platform documents are checked for (`initializationOptions.platform`, `bloom/setPlatform`): its
    /// files (`X.web.bloom`) and its `#if os(…)` branches; none checks each platform's.
    platform: Option<bloom_lang::Platform>,
    /// The client registers file watchers the server asks for (`workspace.didChangeWatchedFiles.
    /// dynamicRegistration`): once initialized, the server asks for the manifests'.
    watch_manifests: bool,
}

/// The files that make a package's module graph: a change to one reads the package again.
const MANIFEST_GLOBS: [&str; 3] = ["**/Package.bloom", "**/Module.bloom", "**/bloom.json"];

fn response(id: &Value, result: Value) -> Value {
    object([("jsonrpc", "2.0".into()), ("id", id.clone()), ("result", result)])
}

/// A request's error: its JSON-RPC code and why.
fn error_response(id: &Value, code: i32, message: &str) -> Value {
    object([
        ("jsonrpc", "2.0".into()),
        ("id", id.clone()),
        ("error", object([("code", Value::Number(code as f64)), ("message", message.into())])),
    ])
}

impl Server {
    fn handle(&mut self, method: &str, message: &Value) -> Vec<Value> {
        let id = message.get("id");
        let params = message.get("params");
        let uri = params.get("textDocument").get("uri").as_str().unwrap_or("").to_string();
        let position = params.get("position");
        match method {
            "initialize" => {
                self.root = params.get("rootUri").as_str().map(|uri| PathBuf::from(path_of(uri)));
                self.watch_manifests = params
                    .get("capabilities")
                    .get("workspace")
                    .get("didChangeWatchedFiles")
                    .get("dynamicRegistration")
                    == &Value::Bool(true);
                self.dark = params.get("initializationOptions").get("colorScheme").as_str() == Some("dark");
                self.platform = platform_named(params.get("initializationOptions").get("platform").as_str());
                vec![response(id, capabilities())]
            }
            "initialized" if self.watch_manifests => vec![watch_manifests()],
            "shutdown" => {
                self.shut_down = true;
                vec![response(id, Value::Null)]
            }
            "textDocument/didOpen" => {
                let text = params.get("textDocument").get("text").as_str().unwrap_or("").to_string();
                self.documents.insert(uri.clone(), Document { text, analysis: None });
                vec![self.publish(&uri)]
            }
            "textDocument/didChange" => {
                if let Some(document) = self.documents.get_mut(&uri) {
                    for change in params.get("contentChanges").as_array() {
                        apply_change(&mut document.text, change);
                    }
                    document.analysis = None;
                }
                vec![self.publish(&uri)]
            }
            "textDocument/didSave" => {
                let saved = PathBuf::from(path_of(&uri));
                bloom_lang::invalidate(&saved);
                self.republish(|analysis| analysis.dependencies.contains(&saved))
            }
            "workspace/didChangeWatchedFiles" => {
                for change in params.get("changes").as_array() {
                    if let Some(changed) = change.get("uri").as_str() {
                        bloom_lang::invalidate(Path::new(&path_of(changed)));
                    }
                }
                self.republish(|_| true)
            }
            // The editor's platform changed: every open document is checked again for it.
            "bloom/setPlatform" => {
                self.platform = platform_named(params.get("platform").as_str());
                bloom_lang::clear_caches();
                for document in self.documents.values_mut() {
                    document.analysis = None;
                }
                let mut uris: Vec<String> = self.documents.keys().cloned().collect();
                uris.sort();
                uris.iter().map(|uri| self.publish(uri)).collect()
            }
            "textDocument/didClose" => {
                self.documents.remove(&uri);
                vec![publish(&uri, Vec::new())]
            }
            "textDocument/hover" => vec![response(id, self.hover(&uri, position))],
            "textDocument/definition" => vec![response(id, self.definition(&uri, position))],
            "textDocument/references" => {
                let declaration = params.get("context").get("includeDeclaration") != &Value::Bool(false);
                vec![response(id, self.references(&uri, position, declaration))]
            }
            "textDocument/completion" => vec![response(id, self.completion(&uri, position))],
            "textDocument/formatting" => vec![response(id, self.formatting(&uri))],
            "textDocument/signatureHelp" => vec![response(id, self.signature_help(&uri, position))],
            "textDocument/rename" => {
                let new_name = params.get("newName").as_str().unwrap_or("").to_string();
                match self.rename(&uri, position, &new_name) {
                    Ok(edit) => vec![response(id, edit)],
                    Err(message) => vec![error_response(id, -32602, &message)],
                }
            }
            "textDocument/codeAction" => vec![response(id, self.code_actions(&uri, params.get("range")))],
            "textDocument/documentColor" => vec![response(id, self.colours(&uri))],
            "textDocument/inlayHint" => vec![response(id, self.inlay_hints(&uri, params.get("range")))],
            // A swatch's colour is its role's: the picker offers the role as written.
            "textDocument/colorPresentation" => {
                let label = self
                    .documents
                    .get(&uri)
                    .map(|d| {
                        let at = |p: &Value| {
                            text::offset(
                                &d.text,
                                p.get("line").as_u32().unwrap_or(0),
                                p.get("character").as_u32().unwrap_or(0),
                            ) as usize
                        };
                        let r = params.get("range");
                        d.text.get(at(r.get("start"))..at(r.get("end"))).unwrap_or("").to_string()
                    })
                    .unwrap_or_default();
                vec![response(id, Value::Array(vec![object([("label", label.into())])]))]
            }
            // The app's routes (the VS Code extension's routes view): `{ uri }` names the package, or a file of it.
            "bloom/routes" => {
                let path = PathBuf::from(path_of(params.get("uri").as_str().unwrap_or("")));
                let root = if bloom_lang::package::is_package_dir(&path) {
                    Some(path)
                } else {
                    crate::workspace::package_root(&path)
                };
                vec![response(id, root.map_or(Value::Null, |root| crate::routes::json(&root, uri_of)))]
            }
            // Any other request is answered "not supported"; notifications are ignored.
            _ if !id.is_null() => vec![object([
                ("jsonrpc", "2.0".into()),
                ("id", id.clone()),
                (
                    "error",
                    object([
                        ("code", Value::Number(-32601.0)),
                        ("message", format!("{method} is not supported").into()),
                    ]),
                ),
            ])],
            _ => Vec::new(),
        }
    }

    /// What a document's analysis reads from its project.
    fn options(&self, uri: &str) -> bloom_lang::Options {
        let path = PathBuf::from(path_of(uri));
        let root = path
            .ancestors()
            .skip(1)
            .find(|dir| dir.join("tsconfig.json").is_file())
            .map(Path::to_path_buf)
            .or_else(|| self.root.clone());
        bloom_lang::Options { root, platform: self.platform, ..Default::default() }
    }

    /// The document's text and analysis, analysed now if it changed.
    fn analysed(&mut self, uri: &str) -> Option<(&str, &Analysis)> {
        let options = self.options(uri);
        let document = self.documents.get_mut(uri)?;
        if document.analysis.is_none() {
            document.analysis = Some(bloom_lang::analyze(&document.text, &path_of(uri), &options));
        }
        Some((&document.text, document.analysis.as_ref()?))
    }

    fn publish(&mut self, uri: &str) -> Value {
        let Some((text, analysis)) = self.analysed(uri) else { return publish(uri, Vec::new()) };
        let diagnostics =
            analysis.diagnostics.iter().chain(&analysis.warnings).map(|d| diagnostic(text, d)).collect();
        publish(uri, diagnostics)
    }

    /// Analyses again, and publishes, every open document whose last analysis `stale` picks.
    fn republish(&mut self, stale: impl Fn(&Analysis) -> bool) -> Vec<Value> {
        let mut uris: Vec<String> = self
            .documents
            .iter_mut()
            .filter(|(_, d)| d.analysis.as_ref().is_some_and(&stale))
            .map(|(uri, d)| {
                d.analysis = None;
                uri.clone()
            })
            .collect();
        uris.sort();
        uris.iter().map(|uri| self.publish(uri)).collect()
    }

    fn offset(&self, uri: &str, position: &Value) -> Option<u32> {
        let text = &self.documents.get(uri)?.text;
        Some(text::offset(text, position.get("line").as_u32()?, position.get("character").as_u32()?))
    }

    /// A definition's header as written (`public func greeting(name: String) -> String`, its
    /// type for a value) and its `///` doc comment, from the file that declares it; a modifier's
    /// parameters, a node's kind and a token's set with their docs; else the expression's type.
    fn hover(&mut self, uri: &str, position: &Value) -> Value {
        let Some(offset) = self.offset(uri, position) else { return Value::Null };
        let options = self.options(uri);
        let Some((text, analysis)) = self.analysed(uri) else { return Value::Null };
        let (start, end) = text::word_at(text, offset);
        let word_span = Span::new(start, end);
        let hover = |markdown: String| {
            object([
                ("contents", object([("kind", "markdown".into()), ("value", markdown.into())])),
                ("range", range(text, word_span)),
            ])
        };
        if let Some(d) = analysis.definition_at(offset).map(|def| &analysis.definitions[def]) {
            let typed = match &d.ty {
                Some(ty) if d.kind != DefinitionKind::Item || !ty.is_empty() => format!("{}: {ty}", d.name),
                _ => d.name.clone(),
            };
            // The declaration as written, where it is: this file, or another `.bloom` file (the
            // standard library's too).
            let site = match &d.origin {
                DefinitionOrigin::Local if d.span.end > 0 => Some((text.to_string(), d.span)),
                DefinitionOrigin::Bloom(path) => bloom_declaration(path, d, &options),
                _ => None,
            };
            // A type's, a function's or a case's header (a parameter on its function's line is not).
            let declared =
                matches!(d.kind, DefinitionKind::Item | DefinitionKind::Case | DefinitionKind::Import);
            let header = site
                .as_ref()
                .filter(|_| declared)
                .and_then(|(source, span)| text::declaration_header(source, span.start));
            let doc = site.as_ref().and_then(|(source, span)| text::doc_comment(source, span.start));
            let mut markdown = format!("```bloom\n{}\n```", header.unwrap_or(typed));
            if let Some(doc) = doc {
                markdown.push_str("\n\n---\n\n");
                markdown.push_str(&doc);
            }
            return hover(markdown);
        }
        if let Some(markdown) = spec_hover(text, start as usize, end as usize) {
            return hover(markdown);
        }
        match analysis.type_at(offset) {
            Some(ty) => hover(format!("```bloom\n{ty}\n```")),
            None => Value::Null,
        }
    }

    fn definition(&mut self, uri: &str, position: &Value) -> Value {
        let Some(offset) = self.offset(uri, position) else { return Value::Null };
        let options = self.options(uri);
        let Some((text, analysis)) = self.analysed(uri) else { return Value::Null };
        let Some(def) = analysis.definition_at(offset) else { return Value::Null };
        let d = &analysis.definitions[def];
        match &d.origin {
            DefinitionOrigin::Local => location(uri, text, d.span),
            DefinitionOrigin::Bloom(path) => in_bloom_file(path, d, &options).unwrap_or(Value::Null),
            DefinitionOrigin::Ts(Some(path), _) => in_ts_file(path, &d.name).unwrap_or(Value::Null),
            DefinitionOrigin::Ts(None, _) => Value::Null,
        }
    }

    fn references(&mut self, uri: &str, position: &Value, declaration: bool) -> Value {
        let Some(offset) = self.offset(uri, position) else { return Value::Null };
        // An exported item's, or another file's: every file of the project that names it.
        if let Some(files) = self.across_files(uri, offset) {
            let mut out = Vec::new();
            for (file_uri, text, spans, declared) in files {
                for span in spans {
                    if declaration || Some(span) != declared {
                        out.push(location(&file_uri, &text, span));
                    }
                }
            }
            return Value::Array(out);
        }
        let Some((text, analysis)) = self.analysed(uri) else { return Value::Null };
        let Some(def) = analysis.definition_at(offset) else { return Value::Array(Vec::new()) };
        let own = analysis.definitions[def].span;
        Value::Array(
            analysis
                .references_to(def)
                .into_iter()
                .filter(|span| declaration || *span != own)
                .map(|span| location(uri, text, span))
                .collect(),
        )
    }

    /// The signature of the call `position` is in (`f(a, |`): its declaration's header, labels and
    /// all, for a function of this file, else its type; the parameter the cursor is at.
    fn signature_help(&mut self, uri: &str, position: &Value) -> Value {
        let Some(offset) = self.offset(uri, position) else { return Value::Null };
        let Some((text, analysis)) = self.analysed(uri) else { return Value::Null };
        let Some((callee, active)) = text::open_call(text, offset as usize) else { return Value::Null };
        let Some(def) = analysis.definition_at(callee as u32) else { return Value::Null };
        let d = &analysis.definitions[def];
        let (label, params) = match d.origin {
            DefinitionOrigin::Local if d.full_span.end > d.full_span.start => {
                let source = &text[d.full_span.start as usize..d.full_span.end as usize];
                match text::signature_of(source) {
                    Some(found) => found,
                    None => return Value::Null,
                }
            }
            _ => match &d.ty {
                Some(ty) if ty.starts_with('(') || ty.starts_with("async (") => {
                    (format!("{}{}", d.name, ty.trim_start_matches("async ")), text::type_params(ty))
                }
                _ => return Value::Null,
            },
        };
        let parameters: Vec<Value> = params.into_iter().map(|p| object([("label", p.into())])).collect();
        object([
            (
                "signatures",
                Value::Array(vec![object([
                    ("label", label.into()),
                    ("parameters", Value::Array(parameters)),
                ])]),
            ),
            ("activeSignature", Value::Number(0.0)),
            ("activeParameter", Value::Number(active as f64)),
        ])
    }

    /// Renames the name at `position` and each reference to it: a local, a parameter or an item
    /// in this file, and an exported item (or one another `.bloom` file declares) in every file of
    /// the project that names it.
    fn rename(&mut self, uri: &str, position: &Value, new_name: &str) -> Result<Value, String> {
        let valid = new_name.starts_with(|c: char| c.is_alphabetic() || c == '_')
            && new_name.chars().all(|c| c.is_alphanumeric() || c == '_');
        if !valid {
            return Err(format!("`{new_name}` is not a name"));
        }
        let Some(offset) = self.offset(uri, position) else { return Err("no document".into()) };
        if let Some(files) = self.across_files(uri, offset) {
            let changes: Vec<(String, Value)> = files
                .into_iter()
                .filter(|(_, _, spans, _)| !spans.is_empty())
                .map(|(file_uri, text, spans, _)| {
                    let edits = spans
                        .into_iter()
                        .map(|span| object([("range", range(&text, span)), ("newText", new_name.into())]))
                        .collect();
                    (file_uri, Value::Array(edits))
                })
                .collect();
            if changes.is_empty() {
                return Err("nothing to rename here".into());
            }
            return Ok(object([("changes", Value::Object(changes.into_iter().collect()))]));
        }
        let Some((text, analysis)) = self.analysed(uri) else { return Err("no analysis".into()) };
        let Some(def) = analysis.definition_at(offset) else { return Err("nothing to rename here".into()) };
        let d = &analysis.definitions[def];
        // `import { load as fetch }`: the alias, in the clause and at each use.
        let alias = d.imported.as_ref().is_some_and(|(n, _)| *n != d.name);
        if !alias
            && (d.origin != DefinitionOrigin::Local || d.kind == DefinitionKind::Import || d.span.end == 0)
        {
            return Err(format!("`{}` is declared outside the project's `.bloom` files", d.name));
        }
        let mut spans = analysis.references_to(def);
        if alias && !spans.contains(&d.span) {
            spans.insert(0, d.span);
        }
        let edits: Vec<Value> = spans
            .into_iter()
            .map(|span| object([("range", range(text, span)), ("newText", new_name.into())]))
            .collect();
        Ok(object([("changes", object([(uri, Value::Array(edits))]))]))
    }

    /// The name at `offset` when other files may name it (an item this file exports or its
    /// directory module shares, one of such a type's fields or cases, or a name another `.bloom`
    /// file declares): each `.bloom` file of the project that names it, with its uri, its text,
    /// the spans that refer to it, and the declaration's span when it is there. `None` for a name
    /// only this file sees. The files not open are analysed in parallel.
    #[allow(clippy::type_complexity)]
    fn across_files(
        &mut self,
        uri: &str,
        offset: u32,
    ) -> Option<Vec<(String, String, Vec<Span>, Option<Span>)>> {
        let here = crate::files::normalize(Path::new(&path_of(uri)));
        let (text, analysis) = self.analysed(uri)?;
        let def = analysis.definition_at(offset)?;
        let d = &analysis.definitions[def];
        // An alias (`import { load as fetch }`) is this file's own name: renamed here, as TS does.
        if d.imported.as_ref().is_some_and(|(n, _)| *n != d.name) {
            return None;
        }
        // An import's declaring module's name (`load` for `import { load as fetch }`).
        let name = d.imported.as_ref().map_or_else(|| d.name.clone(), |(n, _)| n.clone());
        let (kind, owner) = (d.kind, d.owner.clone());
        let member = matches!(kind, DefinitionKind::Field | DefinitionKind::Case);
        // Its modifiers, from its line's start (a 0.x item's `pub` is outside its span).
        let exported = |full: Span, at: Span| {
            let start = text[..full.start.min(at.start) as usize].rfind('\n').map_or(0, |i| i + 1);
            text[start..at.start as usize]
                .split(|c: char| !c.is_alphanumeric())
                .any(|w| matches!(w, "public" | "pub" | "internal" | "package"))
        };
        let declaring = match &d.origin {
            DefinitionOrigin::Bloom(path) => crate::files::normalize(path),
            DefinitionOrigin::Local if (kind == DefinitionKind::Item || member) && d.span.end > 0 => {
                // A member is as visible as its type.
                let shared = if member {
                    analysis.definitions.iter().any(|t| {
                        t.kind == DefinitionKind::Item
                            && Some(&t.name) == owner.as_ref()
                            && t.origin == DefinitionOrigin::Local
                            && exported(t.full_span, t.span)
                    })
                } else {
                    exported(d.full_span, d.span)
                };
                // A file of a directory module: its siblings see its items unexported too.
                if !shared && !in_package(&here) {
                    return None;
                }
                here.clone()
            }
            _ => return None,
        };
        // Each file that holds the name: an open one's text and analysis, else its text to read.
        let mut open = Vec::new();
        let mut closed = Vec::new();
        for path in project_files(&declaring, self.root.as_deref()) {
            let file_uri = uri_of(&path);
            if let Some(document) = self.documents.get(&file_uri) {
                if text::has_word(&document.text, &name) {
                    open.push((path, file_uri));
                }
                continue;
            }
            let Ok(source) = std::fs::read_to_string(&path) else { continue };
            if text::has_word(&source, &name) {
                let options = self.options(&file_uri);
                closed.push((path, file_uri, source, options));
            }
        }
        let wanted = Wanted { name: &name, kind, owner: owner.as_deref(), declaring: &declaring };
        let mut out = Vec::new();
        for (path, file_uri) in open {
            if let Some((source, analysis)) = self.analysed(&file_uri) {
                let (spans, declared) = wanted.find(analysis, source, path == declaring);
                if !spans.is_empty() {
                    out.push((file_uri.clone(), source.to_string(), spans, declared));
                }
            }
        }
        let jobs = std::thread::available_parallelism().map_or(1, |n| n.get()).min(4);
        let found = crate::parallel::map(&closed, jobs, |(path, _, source, options)| {
            let analysis = bloom_lang::analyze(source, &path.to_string_lossy(), options);
            wanted.find(&analysis, source, *path == declaring)
        });
        for ((_, file_uri, source, _), (spans, declared)) in closed.into_iter().zip(found) {
            if !spans.is_empty() {
                out.push((file_uri, source, spans, declared));
            }
        }
        out.sort_by(|a, b| a.0.cmp(&b.0));
        Some(out)
    }

    fn completion(&mut self, uri: &str, position: &Value) -> Value {
        let Some(offset) = self.offset(uri, position) else { return Value::Null };
        let options = self.options(uri);
        let path = path_of(uri);
        let Some(document) = self.documents.get(uri) else { return Value::Null };
        let text = &document.text;
        let project = crate::workspace::DocumentProject::of(Path::new(&path));
        let items = complete::complete(
            text,
            offset,
            &|patched| bloom_lang::analyze(patched, &path, &options),
            &project,
        );
        Value::Array(items.into_iter().map(|item| completion_item(text, item)).collect())
    }

    /// The quick fixes of the diagnostics in `range` (each one's machine-applicable edit: a
    /// deprecated name's rename, `type` → `typealias`; and `actions`': the missing `import`, a
    /// margin as padding, a string key added to the catalogs) and the refactors of what is there (a
    /// string extracted to the base catalog).
    fn code_actions(&mut self, uri: &str, range_value: &Value) -> Value {
        let path = PathBuf::from(path_of(uri));
        let Some((text, analysis)) = self.analysed(uri) else { return Value::Null };
        let at = |position: &Value| {
            text::offset(
                text,
                position.get("line").as_u32().unwrap_or(0),
                position.get("character").as_u32().unwrap_or(0),
            )
        };
        let (start, end) = (at(range_value.get("start")), at(range_value.get("end")));
        let diagnostics: Vec<&Diagnostic> = analysis.diagnostics.iter().chain(&analysis.warnings).collect();
        let mut actions: Vec<Value> = diagnostics
            .iter()
            .filter(|d| d.span.start <= end && start <= d.span.end)
            .filter_map(|d| {
                let (span, replacement) = d.fix.as_ref()?;
                let edit = object([("range", range(text, *span)), ("newText", replacement.as_str().into())]);
                let changes = object([(uri, Value::Array(vec![edit]))]);
                Some(object([
                    ("title", format!("Replace with `{replacement}`").into()),
                    ("kind", "quickfix".into()),
                    ("diagnostics", Value::Array(vec![diagnostic(text, d)])),
                    ("isPreferred", true.into()),
                    ("edit", object([("changes", changes)])),
                ]))
            })
            .collect();
        for action in crate::actions::actions(text, &path, &diagnostics, start, end) {
            let mut fields = vec![
                ("title", Value::from(action.title)),
                ("kind", action.kind.into()),
                ("edit", workspace_edit(uri, text, action.edits)),
            ];
            if action.preferred {
                fields.push(("isPreferred", true.into()));
            }
            if let Some(index) = action.fixes {
                fields.push(("diagnostics", Value::Array(vec![diagnostic(text, diagnostics[index])])));
            }
            actions.push(Value::Object(fields.into_iter().map(|(k, v)| (k.to_string(), v)).collect()));
        }
        Value::Array(actions)
    }

    /// The colour roles written as tokens (`.foregroundStyle(.primary)`, `.background(.card)`): each
    /// one's colour in the editor's scheme, for its swatch.
    fn colours(&self, uri: &str) -> Value {
        let Some(document) = self.documents.get(uri) else { return Value::Null };
        let text = &document.text;
        let mut out = Vec::new();
        let bytes = text.as_bytes();
        for (dot, _) in text.match_indices('.') {
            let start = dot + 1;
            if out.len() >= 2000 || !bytes.get(start).is_some_and(|b| b.is_ascii_alphabetic()) {
                continue;
            }
            let Some((set, token)) = complete::token_at(text, start) else { continue };
            if !crate::tokens::is_colour_set(set) {
                continue;
            }
            let Some((light, dark)) = crate::tokens::colour(token) else { continue };
            let crate::tokens::Rgba(r, g, b, a) = if self.dark { dark } else { light };
            let end = start
                + text[start..]
                    .find(|c: char| !(c.is_alphanumeric() || c == '_'))
                    .unwrap_or(text.len() - start);
            out.push(object([
                ("range", range(text, Span::new(dot as u32, end as u32))),
                (
                    "color",
                    object([
                        ("red", Value::Number(r / 255.0)),
                        ("green", Value::Number(g / 255.0)),
                        ("blue", Value::Number(b / 255.0)),
                        ("alpha", Value::Number(a)),
                    ]),
                ),
            ]));
        }
        Value::Array(out)
    }

    /// Each string key of the package's catalogs written in `range` (`String(localized: "home.title")`,
    /// `Text("home.title")`): its text in the base locale after it, every locale's in its tooltip,
    /// the ones that miss it named.
    fn inlay_hints(&self, uri: &str, range_value: &Value) -> Value {
        let Some(document) = self.documents.get(uri) else { return Value::Null };
        let Some(root) = crate::workspace::package_root(Path::new(&path_of(uri))) else {
            return Value::Array(Vec::new());
        };
        let catalogs = crate::workspace::catalogs_cached(&root);
        let Some((base_locale, _, base)) = catalogs.first() else { return Value::Array(Vec::new()) };
        let text = &document.text;
        let at = |p: &Value| {
            text::offset(
                text,
                p.get("line").as_u32().unwrap_or(0),
                p.get("character").as_u32().unwrap_or(u32::MAX),
            ) as usize
        };
        let (from, to) = if range_value.is_null() {
            (0, text.len())
        } else {
            (at(range_value.get("start")), at(range_value.get("end")))
        };
        let mut out = Vec::new();
        for (open, close) in text::string_literals(text, from, to) {
            let key = &text[open + 1..close];
            let Some(value) = base.get(key) else { continue };
            let mut tooltip = format!("`{key}`\n\n");
            let mut missing = Vec::new();
            for (locale, _, keys) in catalogs.iter() {
                match keys.get(key) {
                    Some(text) => tooltip.push_str(&format!("- **{locale}**: {text}\n")),
                    None => missing.push(locale.as_str()),
                }
            }
            if !missing.is_empty() {
                tooltip.push_str(&format!(
                    "\nMissing in {} (they show the {base_locale} text).",
                    missing.join(", ")
                ));
            }
            let shown: String = value.chars().take(48).collect();
            let shown = if shown.len() < value.len() { format!("{shown}…") } else { shown };
            out.push(object([
                ("position", position(text, close as u32 + 1)),
                ("label", format!("= {shown}").into()),
                ("paddingLeft", true.into()),
                ("tooltip", object([("kind", "markdown".into()), ("value", tooltip.into())])),
            ]));
        }
        Value::Array(out)
    }

    fn formatting(&self, uri: &str) -> Value {
        let Some(document) = self.documents.get(uri) else { return Value::Null };
        let text = &document.text;
        match bloom_fmt::format(text, &path_of(uri)) {
            Ok(formatted) if &formatted != text => Value::Array(vec![object([
                ("range", range(text, Span::new(0, text.len() as u32))),
                ("newText", formatted.into()),
            ])]),
            // Formatted already, or it does not parse (its diagnostics say why).
            _ => Value::Array(Vec::new()),
        }
    }
}

/// `web`, `android`, `ios`: the platform; anything else none (each platform's).
fn platform_named(name: Option<&str>) -> Option<bloom_lang::Platform> {
    match name? {
        "web" => Some(bloom_lang::Platform::Web),
        "android" => Some(bloom_lang::Platform::Android),
        "ios" => Some(bloom_lang::Platform::Ios),
        _ => None,
    }
}

/// LSP's `WorkspaceEdit` of edits in the document (`uri`, `text`) and in other files (read from
/// disk, or made first: `documentChanges` with a `create`).
fn workspace_edit(uri: &str, text: &str, edits: Vec<crate::actions::Edit>) -> Value {
    let mut by_file: Vec<(String, Option<String>, bool, Vec<Value>)> = Vec::new();
    for edit in edits {
        let (file_uri, source) = match &edit.file {
            None => (uri.to_string(), Some(text.to_string())),
            Some(file) => (uri_of(file), std::fs::read_to_string(file).ok()),
        };
        let source_text = source.clone().unwrap_or_default();
        let change = object([("range", range(&source_text, edit.span)), ("newText", edit.text.into())]);
        match by_file.iter_mut().find(|(u, ..)| *u == file_uri) {
            Some((_, _, create, changes)) => {
                *create |= edit.create;
                changes.push(change);
            }
            None => by_file.push((file_uri, source, edit.create, vec![change])),
        }
    }
    if by_file.iter().any(|(_, _, create, _)| *create) {
        let mut document_changes = Vec::new();
        for (file_uri, _, create, changes) in by_file {
            if create {
                document_changes.push(object([("kind", "create".into()), ("uri", file_uri.as_str().into())]));
            }
            document_changes.push(object([
                ("textDocument", object([("uri", file_uri.into()), ("version", Value::Null)])),
                ("edits", Value::Array(changes)),
            ]));
        }
        return object([("documentChanges", Value::Array(document_changes))]);
    }
    let changes =
        by_file.into_iter().map(|(file_uri, _, _, changes)| (file_uri, Value::Array(changes))).collect();
    object([("changes", Value::Object(changes))])
}

/// LSP's `CompletionItem` of a completion.
fn completion_item(text: &str, item: complete::Item) -> Value {
    let mut fields = vec![("label", Value::from(item.label.clone())), ("kind", item.kind.into())];
    if let Some(detail) = item.detail {
        fields.push(("detail", detail.into()));
    }
    if let Some(documentation) = item.documentation {
        fields
            .push(("documentation", object([("kind", "markdown".into()), ("value", documentation.into())])));
    }
    if let Some(sort) = item.sort {
        fields.push(("sortText", sort.into()));
    }
    let snippet = item.snippet.is_some();
    let new_text = item.snippet.unwrap_or_else(|| item.label.clone());
    if snippet {
        // InsertTextFormat.Snippet.
        fields.push(("insertTextFormat", 2u32.into()));
    }
    match item.replace {
        Some(span) => {
            fields.push(("textEdit", object([("range", range(text, span)), ("newText", new_text.into())])))
        }
        None if snippet => fields.push(("insertText", new_text.into())),
        None => {}
    }
    if !item.edits.is_empty() {
        let edits = item
            .edits
            .into_iter()
            .map(|(span, new)| object([("range", range(text, span)), ("newText", new.into())]));
        fields.push(("additionalTextEdits", Value::Array(edits.collect())));
    }
    Value::Object(fields.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
}

fn capabilities() -> Value {
    object([
        (
            "capabilities",
            object([
                (
                    "textDocumentSync",
                    object([
                        ("openClose", true.into()),
                        // Incremental.
                        ("change", 2u32.into()),
                        ("save", object([("includeText", false.into())])),
                    ]),
                ),
                ("hoverProvider", true.into()),
                ("definitionProvider", true.into()),
                ("referencesProvider", true.into()),
                (
                    "completionProvider",
                    object([("triggerCharacters", Value::Array(vec![".".into(), "\"".into()]))]),
                ),
                ("documentFormattingProvider", true.into()),
                ("colorProvider", true.into()),
                ("inlayHintProvider", true.into()),
                ("renameProvider", true.into()),
                (
                    "signatureHelpProvider",
                    object([("triggerCharacters", Value::Array(vec!["(".into(), ",".into()]))]),
                ),
                (
                    "codeActionProvider",
                    object([(
                        "codeActionKinds",
                        Value::Array(vec!["quickfix".into(), "refactor.extract".into()]),
                    )]),
                ),
            ]),
        ),
        ("serverInfo", object([("name", "bloomc".into())])),
    ])
}

/// `client/registerCapability`: the client reports every `Package.bloom` and `Module.bloom` added,
/// changed or removed (`workspace/didChangeWatchedFiles`).
fn watch_manifests() -> Value {
    let watchers = MANIFEST_GLOBS.iter().map(|glob| object([("globPattern", (*glob).into())])).collect();
    object([
        ("jsonrpc", "2.0".into()),
        ("id", "bloom/watch-manifests".into()),
        ("method", "client/registerCapability".into()),
        (
            "params",
            object([(
                "registrations",
                Value::Array(vec![object([
                    ("id", "bloom/manifests".into()),
                    ("method", "workspace/didChangeWatchedFiles".into()),
                    ("registerOptions", object([("watchers", Value::Array(watchers))])),
                ])]),
            )]),
        ),
    ])
}

/// One `contentChanges` entry: a range and its new text, or the whole text.
fn apply_change(text: &mut String, change: &Value) {
    let Some(new_text) = change.get("text").as_str() else { return };
    let range = change.get("range");
    if range.is_null() {
        *text = new_text.to_string();
        return;
    }
    let at = |position: &Value| {
        text::offset(
            text,
            position.get("line").as_u32().unwrap_or(0),
            position.get("character").as_u32().unwrap_or(0),
        ) as usize
    };
    let (start, end) = (at(range.get("start")), at(range.get("end")));
    text.replace_range(start.min(end)..end.max(start), new_text);
}

/// Where a definition of another `.bloom` file is: its declaration there, by
/// name and kind (a case also by its enum).
fn in_bloom_file(path: &Path, wanted: &Definition, options: &bloom_lang::Options) -> Option<Value> {
    let (source, span) = bloom_declaration(path, wanted, options)?;
    Some(location(&uri_of(path), &source, span))
}

/// The text of another `.bloom` file and its declaration's name of a definition it declares.
fn bloom_declaration(
    path: &Path,
    wanted: &Definition,
    options: &bloom_lang::Options,
) -> Option<(String, Span)> {
    let source = std::fs::read_to_string(path).ok()?;
    let analysis = bloom_lang::analyze(&source, &path.to_string_lossy(), options);
    let kind = if wanted.kind == DefinitionKind::Import { DefinitionKind::Item } else { wanted.kind };
    let name = wanted.imported.as_ref().map_or(wanted.name.as_str(), |(n, _)| n.as_str());
    let found = analysis.definitions.iter().find(|d| {
        d.origin == DefinitionOrigin::Local
            && d.name == name
            && d.kind == kind
            && (kind != DefinitionKind::Case || d.ty == wanted.ty)
    })?;
    let span = found.span;
    Some((source, span))
}

/// What the language's reference says of the name at `start..end` when it is no definition: a
/// modifier (`.padding`: its parameters), a token in a modifier's argument (`.md`: its set and
/// the token it compiles to) or a node (`VStack`), each with its section of the docs.
fn spec_hover(text: &str, start: usize, end: usize) -> Option<String> {
    use bloom_language_compiler::Doc;
    use bloom_language_compiler::spec::{MODIFIERS, NODES};
    let word = &text[start..end];
    if word.is_empty() {
        return None;
    }
    if let Some((set, token)) = complete::token_at(text, start) {
        let shown = if token == word { format!("`.{word}`") } else { format!("`.{word}` (`\"{token}\"`)") };
        let mut out = format!("{shown}: a token of `{set}`");
        if let Some(value) = crate::tokens::value(set, token) {
            out.push_str(&format!(", {value}{}", crate::tokens::unit(set)));
        }
        if crate::tokens::is_colour_set(set)
            && let Some((light, dark)) = crate::tokens::colour(token)
        {
            out.push_str(&format!(
                ", `{}` light and `{}` dark (Bloom's own palette)",
                light.hex(),
                dark.hex()
            ));
        }
        if let Some(doc) = Doc::tokens(set) {
            out.push_str(&format!("\n\n[`{set}` in the tokens reference]({})", doc.url()));
        }
        return Some(out);
    }
    if text[..start].ends_with('.') {
        let name = match word {
            "foregroundStyle" => "foreground",
            "lineLimit" => "lines",
            other => other,
        };
        let (_, params) = MODIFIERS.iter().find(|(m, _)| *m == name)?;
        let doc = Doc::find_modifier(name)?;
        return Some(format!(
            "```bloom\n.{word}({})\n```\n\nA modifier. [`{name}` in the modifiers reference]({})",
            params.join(", "),
            doc.url()
        ));
    }
    let node = NODES.iter().find(|n| n.constructors.contains(&word))?;
    Some(format!(
        "```bloom\n{word}\n```\n\nA `{}` node: {} modifiers. [`{}` in the nodes reference]({})",
        node.kind,
        node.modifiers.len(),
        node.kind,
        Doc::Node(node.kind).url()
    ))
}

/// Where a TS file declares `name`: its `function`, `const`, `class`,
/// `interface`, `type`… (the top of the file when none is found).
fn in_ts_file(path: &Path, name: &str) -> Option<Value> {
    let source = std::fs::read_to_string(path).ok()?;
    let is_word = |c: char| c.is_alphanumeric() || c == '_' || c == '$';
    let declared = ["function", "const", "let", "var", "class", "interface", "type", "enum", "namespace"]
        .iter()
        .filter_map(|keyword| {
            let needle = format!("{keyword} {name}");
            source
                .match_indices(&needle)
                .map(|(i, _)| i)
                .find(|&i| {
                    let before = source[..i].chars().next_back().is_none_or(|c| !is_word(c));
                    let after = source[i + needle.len()..].chars().next().is_none_or(|c| !is_word(c));
                    before && after
                })
                .map(|i| i + keyword.len() + 1)
        })
        .min();
    let span = declared.map_or(Span::new(0, 0), |at| Span::new(at as u32, (at + name.len()) as u32));
    Some(location(&uri_of(path), &source, span))
}

/// A name other files may refer to, by what declares it (`across_files`).
struct Wanted<'a> {
    name: &'a str,
    kind: DefinitionKind,
    owner: Option<&'a str>,
    declaring: &'a Path,
}

impl Wanted<'_> {
    /// The spans of `analysis` (of `source`) that refer to it, and its declaration's when `own`
    /// (the declaring file).
    fn find(&self, analysis: &Analysis, source: &str, own: bool) -> (Vec<Span>, Option<Span>) {
        let member = matches!(self.kind, DefinitionKind::Field | DefinitionKind::Case);
        let mut spans = Vec::new();
        let mut declared = None;
        for (index, d) in analysis.definitions.iter().enumerate() {
            // The name its module declares it by (an alias's import names the declaration). An
            // item and its imports, or a member of its type: never a nested function (a local)
            // of the same name, nor another type's member.
            let declared_as = d.imported.as_ref().map_or(d.name.as_str(), |(n, _)| n.as_str());
            let same_kind = d.kind == self.kind
                || (!member && matches!(d.kind, DefinitionKind::Item | DefinitionKind::Import));
            if declared_as != self.name || !same_kind || d.owner.as_deref() != self.owner {
                continue;
            }
            let ours = match &d.origin {
                DefinitionOrigin::Bloom(origin) => crate::files::normalize(origin) == self.declaring,
                DefinitionOrigin::Local => own && d.kind != DefinitionKind::Import,
                DefinitionOrigin::Ts(..) => false,
            };
            if !ours {
                continue;
            }
            if own && d.origin == DefinitionOrigin::Local {
                declared = Some(d.span);
            }
            // The import clause's name (`import { Row }`, `import { load as fetch }`'s `load`).
            if let Some((_, at)) = &d.imported {
                spans.push(*at);
            }
            // A reference written as the name (an alias's uses keep the alias).
            spans.extend(
                analysis
                    .references_to(index)
                    .into_iter()
                    .filter(|s| source.get(s.start as usize..s.end as usize) == Some(self.name)),
            );
        }
        spans.sort_by_key(|s| s.start);
        spans.dedup();
        (spans, declared)
    }
}

/// Whether `path` is a file of a 2.0 package (a `Package.bloom` above it): a directory module's
/// files see one another's items.
fn in_package(path: &Path) -> bool {
    path.ancestors().skip(1).any(bloom_lang::package::is_package_dir)
}

/// The `.bloom` files that may name an item of `declaring`: its package's (the directory with
/// `Package.bloom`) or its workspace's, all the way down, else its own directory's alone; never
/// `node_modules`, a hidden directory (the standard library's `.bloom/`) or a build's output.
fn project_files(declaring: &Path, workspace: Option<&Path>) -> Vec<PathBuf> {
    let project = declaring
        .ancestors()
        .skip(1)
        .find(|dir| bloom_lang::package::is_package_dir(dir))
        .map(Path::to_path_buf)
        .or_else(|| workspace.filter(|w| declaring.starts_with(w)).map(Path::to_path_buf));
    let deep = project.is_some();
    let root = project.or_else(|| declaring.parent().map(Path::to_path_buf)).unwrap_or_default();
    let mut out = Vec::new();
    let mut stack = vec![root];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            let file_name = entry.file_name();
            let file_name = file_name.to_string_lossy();
            if file_name.starts_with('.') || matches!(&*file_name, "node_modules" | "build" | "dist") {
                continue;
            }
            match entry.file_type() {
                Ok(t) if t.is_dir() => {
                    if deep {
                        stack.push(path);
                    }
                }
                Ok(_) if file_name.ends_with(".bloom") && !bloom_lang::package::is_manifest(&file_name) => {
                    out.push(crate::files::normalize(&path))
                }
                _ => {}
            }
        }
    }
    out.sort();
    out
}

fn location(uri: &str, text: &str, span: Span) -> Value {
    object([("uri", uri.into()), ("range", range(text, span))])
}

fn publish(uri: &str, diagnostics: Vec<Value>) -> Value {
    object([
        ("jsonrpc", "2.0".into()),
        ("method", "textDocument/publishDiagnostics".into()),
        ("params", object([("uri", uri.into()), ("diagnostics", Value::Array(diagnostics))])),
    ])
}

fn diagnostic(text: &str, d: &Diagnostic) -> Value {
    let message = match &d.help {
        Some(help) => format!("{}\nhelp: {help}", d.message),
        None => d.message.clone(),
    };
    let severity: u32 = if d.severity == Severity::Error { 1 } else { 2 };
    object([
        ("range", range(text, d.span)),
        ("severity", severity.into()),
        ("code", d.code.into()),
        ("source", "bloomc".into()),
        ("message", message.into()),
    ])
}

/// The path a `file://` URI names (percent-decoded; `/C:/x` is `C:/x`); any other URI as is.
fn path_of(uri: &str) -> String {
    let Some(path) = uri.strip_prefix("file://") else { return uri.to_string() };
    let bytes = path.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%'
            && let Some(byte) = path.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok())
        {
            out.push(byte);
            i += 3;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    let path = String::from_utf8_lossy(&out).into_owned();
    match path.as_bytes() {
        [b'/', drive, b':', ..] if drive.is_ascii_alphabetic() => path[1..].to_string(),
        _ => path,
    }
}

/// The `file://` URI of a path, percent-encoding what a URI path cannot hold.
fn uri_of(path: &Path) -> String {
    let path = crate::files::normalize(path).to_string_lossy().replace('\\', "/");
    let mut out = String::from(if path.starts_with('/') { "file://" } else { "file:///" });
    for byte in path.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'/' | b'-' | b'_' | b'.' | b'~' | b':' => {
                out.push(byte as char)
            }
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

/// LSP's position of a byte offset.
fn position(text: &str, offset: u32) -> Value {
    let (line, character) = text::position(text, offset);
    object([("line", line.into()), ("character", character.into())])
}

fn range(text: &str, span: Span) -> Value {
    object([("start", position(text, span.start)), ("end", position(text, span.end))])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn frame(message: &str) -> String {
        format!("Content-Length: {}\r\n\r\n{message}", message.len())
    }

    /// The server's replies to `script`, a list of JSON-RPC messages, over its stdio protocol.
    fn replies(script: &[String]) -> Vec<Value> {
        let input: String = script.iter().map(|m| frame(m)).collect();
        let mut output = Vec::new();
        serve(input.as_bytes(), &mut output).unwrap();
        let mut reader = output.as_slice();
        let mut out = Vec::new();
        while let Some(message) = read_message(&mut reader).unwrap() {
            out.push(message);
        }
        out
    }

    fn quoted(text: &str) -> String {
        json::write(&Value::String(text.to_string()))
    }

    fn open(uri: &str, text: &str) -> String {
        format!(
            r#"{{"jsonrpc":"2.0","method":"textDocument/didOpen","params":{{"textDocument":{{"uri":"{uri}","languageId":"bloom","version":1,"text":{}}}}}}}"#,
            quoted(text)
        )
    }

    fn request(id: u32, method: &str, uri: &str, line: u32, character: u32) -> String {
        format!(
            r#"{{"jsonrpc":"2.0","id":{id},"method":"{method}","params":{{"textDocument":{{"uri":"{uri}"}},"position":{{"line":{line},"character":{character}}},"context":{{"includeDeclaration":true}}}}}}"#
        )
    }

    /// `text` with its `|` removed, and the cursor's line and column.
    fn cursor(text: &str) -> (String, u32, u32) {
        let at = text.find('|').expect("a cursor");
        let (line, column) = text::position(text, at as u32);
        (text.replacen('|', "", 1), line, column)
    }

    /// The reply to request `id`.
    fn result(out: &[Value], id: u32) -> Value {
        out.iter()
            .find(|m| m.get("id") == &Value::Number(f64::from(id)))
            .expect("a reply")
            .get("result")
            .clone()
    }

    fn labels(items: &Value) -> Vec<String> {
        items.as_array().iter().filter_map(|i| i.get("label").as_str().map(String::from)).collect()
    }

    /// A completion at the document's `|`.
    fn complete_at(text: &str) -> Value {
        let (text, line, column) = cursor(text);
        let uri = "file:///tmp/bloomc-lsp-complete.bloom";
        let out = replies(&[open(uri, &text), request(1, "textDocument/completion", uri, line, column)]);
        result(&out, 1)
    }

    const STARTED: &str = r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}"#;

    #[test]
    fn initializes_and_shuts_down() {
        let out = replies(&[
            STARTED.into(),
            r#"{"jsonrpc":"2.0","method":"initialized","params":{}}"#.into(),
            r#"{"jsonrpc":"2.0","id":2,"method":"textDocument/typeDefinition","params":{}}"#.into(),
            r#"{"jsonrpc":"2.0","id":3,"method":"shutdown"}"#.into(),
            r#"{"jsonrpc":"2.0","method":"exit"}"#.into(),
        ]);
        assert_eq!(out.len(), 3);
        let capabilities = out[0].get("result").get("capabilities");
        for provider in ["hoverProvider", "definitionProvider", "referencesProvider"] {
            assert_eq!(capabilities.get(provider), &Value::Bool(true), "{provider}");
        }
        assert_eq!(capabilities.get("textDocumentSync").get("change"), &Value::Number(2.0));
        assert_eq!(out[1].get("error").get("code"), &Value::Number(-32601.0));
        assert!(out[2].get("result").is_null());
    }

    #[test]
    fn asks_a_client_that_can_to_watch_the_manifests() {
        let initialize = r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"capabilities":{"workspace":{"didChangeWatchedFiles":{"dynamicRegistration":true}}}}}"#;
        let out = replies(&[
            initialize.into(),
            r#"{"jsonrpc":"2.0","method":"initialized","params":{}}"#.into(),
            // The client's answer to the registration: nothing to reply.
            r#"{"jsonrpc":"2.0","id":"bloom/watch-manifests","result":null}"#.into(),
            r#"{"jsonrpc":"2.0","id":3,"method":"shutdown"}"#.into(),
        ]);
        assert_eq!(out.len(), 3, "{out:?}");
        assert_eq!(out[1].get("method").as_str(), Some("client/registerCapability"));
        let registration = &out[1].get("params").get("registrations").as_array()[0];
        assert_eq!(registration.get("method").as_str(), Some("workspace/didChangeWatchedFiles"));
        let globs: Vec<&str> = registration
            .get("registerOptions")
            .get("watchers")
            .as_array()
            .iter()
            .filter_map(|w| w.get("globPattern").as_str())
            .collect();
        assert_eq!(globs, ["**/Package.bloom", "**/Module.bloom", "**/bloom.json"]);
        // A client that cannot register watchers is not asked.
        let out =
            replies(&[STARTED.into(), r#"{"jsonrpc":"2.0","method":"initialized","params":{}}"#.into()]);
        assert_eq!(out.len(), 1, "{out:?}");
    }

    /// A publication's errors: the 0.x forms these fixtures use warn (B0950), and are not errors.
    fn errors(publication: &Value) -> Vec<Value> {
        let diagnostics = publication.get("params").get("diagnostics").as_array();
        diagnostics.iter().filter(|d| d.get("severity") == &Value::Number(1.0)).cloned().collect()
    }

    const PANEL: &str = "enum Tone {\n  plain\n  loud\n}\n\nstruct Draft {\n  text: String = \"\"\n  tone: Tone = .plain\n}\n\npub view Panel(title: String) {\n  @state draft = Draft()\n\n  body {\n    Text(title)\n  }\n}\n";

    #[test]
    fn a_fix_it_is_a_quick_fix() {
        let uri = "file:///tmp/bloomc-lsp-fix.bloom";
        let text = "public type Count = Int\n";
        let out = replies(&[
            open(uri, text),
            format!(
                r#"{{"jsonrpc":"2.0","id":3,"method":"textDocument/codeAction","params":{{"textDocument":{{"uri":"{uri}"}},"range":{{"start":{{"line":0,"character":8}},"end":{{"line":0,"character":8}}}},"context":{{"diagnostics":[]}}}}}}"#
            ),
        ]);
        let actions = result(&out, 3);
        let [action] = actions.as_array() else { panic!("one action: {actions:?}") };
        assert_eq!(action.get("kind").as_str(), Some("quickfix"));
        let edits = action.get("edit").get("changes").get(uri).as_array();
        let [edit] = edits else { panic!("one edit: {action:?}") };
        assert_eq!(edit.get("newText").as_str(), Some("typealias"));
        assert_eq!(edit.get("range").get("start").get("character"), &Value::Number(7.0));
        assert_eq!(edit.get("range").get("end").get("character"), &Value::Number(11.0));
    }

    #[test]
    fn incremental_changes_edit_the_text_they_name() {
        let uri = "file:///tmp/bloomc-lsp-sync.bloom";
        let broken = "pub view Panel() {\n  body {\n    Text(\"a\"\n  }\n}\n";
        // Close the call: insert `)` at 2:12, then rename the view over 0:9-0:14.
        let changes = r#"[{"range":{"start":{"line":2,"character":12},"end":{"line":2,"character":12}},"text":")"},{"range":{"start":{"line":0,"character":9},"end":{"line":0,"character":14}},"text":"Card"}]"#;
        let out = replies(&[
            open(uri, broken),
            format!(
                r#"{{"jsonrpc":"2.0","method":"textDocument/didChange","params":{{"textDocument":{{"uri":"{uri}","version":2}},"contentChanges":{changes}}}}}"#
            ),
            r#"{"jsonrpc":"2.0","id":7,"method":"textDocument/formatting","params":{"textDocument":{"uri":"file:///tmp/bloomc-lsp-sync.bloom"},"options":{}}}"#.into(),
        ]);
        assert!(!out[0].get("params").get("diagnostics").as_array().is_empty(), "the open call is an error");
        assert_eq!(errors(&out[1]), Vec::<Value>::new(), "{:?}", out[1]);
        // Formatted already: the text is exactly the edited one.
        assert_eq!(result(&out, 7), Value::Array(Vec::new()));
        let mut text = broken.to_string();
        apply_change(&mut text, &json::parse(changes).unwrap().as_array()[0]);
        apply_change(&mut text, &json::parse(changes).unwrap().as_array()[1]);
        assert_eq!(text, "pub view Card() {\n  body {\n    Text(\"a\")\n  }\n}\n");
    }

    #[test]
    fn hover_shows_a_definitions_type() {
        let uri = "file:///tmp/bloomc-lsp-hover.bloom";
        let (text, line, column) = cursor(&PANEL.replace("Text(title)", "Text(ti|tle)"));
        let out = replies(&[open(uri, &text), request(1, "textDocument/hover", uri, line, column)]);
        let hover = result(&out, 1);
        assert_eq!(hover.get("contents").get("value").as_str(), Some("```bloom\ntitle: String\n```"));
        assert_eq!(hover.get("range").get("start").get("character"), &Value::Number(9.0));
    }

    #[test]
    fn definitions_and_references_in_the_file() {
        let uri = "file:///tmp/bloomc-lsp-definition.bloom";
        let (text, line, column) = cursor(&PANEL.replace("draft = Draft()", "draft = Dr|aft()"));
        let out = replies(&[
            open(uri, &text),
            request(1, "textDocument/definition", uri, line, column),
            request(2, "textDocument/references", uri, line, column),
        ]);
        let definition = result(&out, 1);
        assert_eq!(definition.get("uri").as_str(), Some(uri));
        // `struct Draft` is on line 5.
        assert_eq!(definition.get("range").get("start").get("line"), &Value::Number(5.0));
        assert_eq!(definition.get("range").get("start").get("character"), &Value::Number(7.0));
        let references = result(&out, 2);
        let lines: Vec<&Value> =
            references.as_array().iter().map(|l| l.get("range").get("start").get("line")).collect();
        assert_eq!(lines, [&Value::Number(5.0), &Value::Number(11.0)]);
    }

    fn rename(id: u32, uri: &str, line: u32, character: u32, name: &str) -> String {
        format!(
            r#"{{"jsonrpc":"2.0","id":{id},"method":"textDocument/rename","params":{{"textDocument":{{"uri":"{uri}"}},"position":{{"line":{line},"character":{character}}},"newName":"{name}"}}}}"#
        )
    }

    #[test]
    fn signature_help_shows_the_called_functions_parameters() {
        let uri = "file:///tmp/bloomc-lsp-signature.bloom";
        let source =
            "func total(_ a: Int, of b: Int) -> Int { a + b }\n\nfunc use() -> Int { total(1, |2) }\n";
        let (text, line, column) = cursor(source);
        let out = replies(&[open(uri, &text), request(1, "textDocument/signatureHelp", uri, line, column)]);
        let help = result(&out, 1);
        let signature = &help.get("signatures").as_array()[0];
        assert_eq!(signature.get("label").as_str(), Some("total(_ a: Int, of b: Int) -> Int"));
        let labels: Vec<&str> =
            signature.get("parameters").as_array().iter().filter_map(|p| p.get("label").as_str()).collect();
        assert_eq!(labels, ["_ a: Int", "of b: Int"]);
        assert_eq!(help.get("activeParameter"), &Value::Number(1.0));
    }

    #[test]
    fn renames_a_name_and_its_references_in_the_file() {
        let uri = "file:///tmp/bloomc-lsp-rename.bloom";
        let (text, line, column) = cursor(&PANEL.replace("draft = Draft()", "draft = Dr|aft()"));
        let out = replies(&[open(uri, &text), rename(1, uri, line, column, "Note")]);
        let edits = result(&out, 1).get("changes").get(uri).as_array().to_vec();
        // `struct Draft` (line 5) and its use (line 11), both `Note`.
        let lines: Vec<&Value> = edits.iter().map(|e| e.get("range").get("start").get("line")).collect();
        assert_eq!(lines, [&Value::Number(5.0), &Value::Number(11.0)]);
        assert!(edits.iter().all(|e| e.get("newText").as_str() == Some("Note")));
    }

    #[test]
    fn refuses_to_rename_into_no_name() {
        let uri = "file:///tmp/bloomc-lsp-rename-refused.bloom";
        let (text, draft_line, draft_column) = cursor(&PANEL.replace("draft = Draft()", "draft = Dr|aft()"));
        let out = replies(&[open(uri, &text), rename(1, uri, draft_line, draft_column, "two words")]);
        let reply = out.iter().find(|m| m.get("id") == &Value::Number(1.0)).expect("a reply");
        let message = reply.get("error").get("message").as_str().unwrap_or("").to_string();
        assert!(message.contains("is not a name"), "{message}");
    }

    #[test]
    fn a_cross_file_rename_edits_imports_and_keeps_aliases_and_nested_names() {
        let dir = std::env::temp_dir().join(format!("bloomc-lsp-imports-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let rows = "pub fn load() -> Int { 1 }\n\npub fn fetch() -> Int { 2 }\n";
        std::fs::write(dir.join("rows.bloom"), rows).unwrap();
        // A named import, an extensionless one, an alias, and a nested function named `load`.
        std::fs::write(
            dir.join("a.bloom"),
            "import { load } from \"./rows.bloom\"\n\npub fn a() -> Int { load() }\n",
        )
        .unwrap();
        std::fs::write(
            dir.join("b.bloom"),
            "import { load } from \"./rows\"\n\npub fn b() -> Int { load() }\n",
        )
        .unwrap();
        std::fs::write(
            dir.join("c.bloom"),
            "import { load as fetch } from \"./rows.bloom\"\n\npub fn c() -> Int { fetch() }\n",
        )
        .unwrap();
        std::fs::write(
            dir.join("d.bloom"),
            "pub fn d() -> Int {\n  func load() -> Int { 3 }\n  return load()\n}\n",
        )
        .unwrap();
        let rows_uri = uri_of(&dir.join("rows.bloom"));
        let (text, line, column) = cursor(&rows.replacen("fn load", "fn lo|ad", 1));
        let out = replies(&[open(&rows_uri, &text), rename(1, &rows_uri, line, column, "read")]);
        let changes = result(&out, 1).get("changes").clone();
        let edits = |file: &str| changes.get(&uri_of(&dir.join(file))).as_array().len();
        // rows: the declaration; a and b: the import and the call; c: the import's `load` alone
        // (`fetch` stays its alias); d: nothing (its `load` is its own).
        assert_eq!(
            (edits("rows.bloom"), edits("a.bloom"), edits("b.bloom"), edits("c.bloom"), edits("d.bloom")),
            (1, 2, 2, 1, 0),
            "{changes:?}"
        );
        // From the alias: the alias alone, in its clause and at its use (as TS renames one), never
        // the module's other `fetch` nor `load`.
        let c_uri = uri_of(&dir.join("c.bloom"));
        let source = std::fs::read_to_string(dir.join("c.bloom")).unwrap();
        let (text, line, column) = cursor(&source.replacen("{ fetch()", "{ fet|ch()", 1));
        let out = replies(&[open(&c_uri, &text), rename(1, &c_uri, line, column, "read")]);
        let changes = result(&out, 1).get("changes").clone();
        assert!(changes.get(&rows_uri).is_null(), "{changes:?}");
        assert_eq!(changes.get(&c_uri).as_array().len(), 2, "{changes:?}");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn renames_and_finds_an_exported_item_across_the_package() {
        let dir = std::env::temp_dir().join(format!("bloomc-lsp-package-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        for module in ["App", "Kit"] {
            std::fs::create_dir_all(dir.join("Sources").join(module)).unwrap();
        }
        std::fs::write(
            dir.join("Package.bloom"),
            "let package = Package(\n  name: \"Demo\",\n  targets: [\n    .app(\"App\", dependencies: [\"Kit\"]),\n    .module(\"Kit\"),\n  ]\n)\n",
        )
        .unwrap();
        let shapes = "public struct Square {\n  public let side: Double\n}\n\npublic func unit() -> Square { Square(side: 1) }\n";
        std::fs::write(dir.join("Sources/Kit/Shapes.bloom"), shapes).unwrap();
        // A file of the same module sees `Square` unimported; one of another module imports it.
        std::fs::write(
            dir.join("Sources/Kit/Sides.bloom"),
            "public func side(_ s: Square) -> Double { s.side }\n",
        )
        .unwrap();
        std::fs::write(
            dir.join("Sources/App/Use.bloom"),
            "import Kit\n\npublic func area() -> Double {\n  let s: Square = unit()\n  return s.side * side(s)\n}\n",
        )
        .unwrap();
        let shapes_uri = uri_of(&dir.join("Sources/Kit/Shapes.bloom"));
        let (text, line, column) = cursor(&shapes.replacen("struct Square", "struct Squ|are", 1));
        let out = replies(&[
            open(&shapes_uri, &text),
            request(1, "textDocument/references", &shapes_uri, line, column),
            rename(2, &shapes_uri, line, column, "Tile"),
        ]);
        let files = |value: &Value| -> Vec<String> {
            let mut uris: Vec<String> =
                value.as_array().iter().filter_map(|l| l.get("uri").as_str().map(str::to_string)).collect();
            uris.sort();
            uris.dedup();
            uris
        };
        let mut expected: Vec<String> =
            ["Sources/App/Use.bloom", "Sources/Kit/Shapes.bloom", "Sources/Kit/Sides.bloom"]
                .iter()
                .map(|p| uri_of(&dir.join(p)))
                .collect();
        expected.sort();
        assert_eq!(files(&result(&out, 1)), expected, "{:?}", result(&out, 1));
        let changes = result(&out, 2).get("changes").clone();
        for uri in &expected {
            let edits = changes.get(uri).as_array().to_vec();
            assert!(!edits.is_empty(), "{uri}: {changes:?}");
            assert!(edits.iter().all(|e| e.get("newText").as_str() == Some("Tile")));
        }
        // `struct Square`, `-> Square` and `Square(side: 1)` in its own file.
        assert_eq!(changes.get(&shapes_uri).as_array().len(), 3, "{changes:?}");
        // A function, renamed from a call in another module: its declaration too.
        let use_uri = uri_of(&dir.join("Sources/App/Use.bloom"));
        let source = std::fs::read_to_string(dir.join("Sources/App/Use.bloom")).unwrap();
        let (text, line, column) = cursor(&source.replacen("= unit()", "= un|it()", 1));
        let out = replies(&[open(&use_uri, &text), rename(1, &use_uri, line, column, "single")]);
        let changes = result(&out, 1).get("changes").clone();
        assert_eq!(changes.get(&use_uri).as_array().len(), 1, "{changes:?}");
        let declared = changes.get(&shapes_uri).as_array().to_vec();
        assert_eq!(declared.len(), 1, "{changes:?}");
        assert_eq!(
            declared[0].get("range").get("start"),
            &json::parse(r#"{"line":4,"character":12}"#).unwrap()
        );
        // A field of an exported type: its declaration and its reads in every file.
        let (text, line, column) = cursor(&shapes.replacen("let side", "let si|de", 1));
        let out = replies(&[open(&shapes_uri, &text), rename(1, &shapes_uri, line, column, "edge")]);
        let changes = result(&out, 1).get("changes").clone();
        let count = |path: &str| changes.get(&uri_of(&dir.join(path))).as_array().len();
        // Shapes: `let side` and `Square(side: 1)`; Sides: `s.side`; Use: `s.side`.
        assert_eq!(
            (
                count("Sources/Kit/Shapes.bloom"),
                count("Sources/Kit/Sides.bloom"),
                count("Sources/App/Use.bloom")
            ),
            (2, 1, 1),
            "{changes:?}"
        );
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn definitions_in_other_bloom_and_ts_files() {
        let dir = std::env::temp_dir().join(format!("bloomc-lsp-files-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(
            dir.join("row.bloom"),
            "pub view Row(name: String) {\n  body {\n    Text(name)\n  }\n}\n",
        )
        .unwrap();
        std::fs::write(
            dir.join("names.ts"),
            "// names\nexport function greet(name: string): string {\n  return name;\n}\n",
        )
        .unwrap();
        let screen = "import { Row } from \"./row.bloom\"\nimport { greet } from \"./names\"\n\npub view Screen() {\n  body {\n    Row(name: gr|eet(\"a\"))\n  }\n}\n";
        let (text, line, column) = cursor(screen);
        let uri = uri_of(&dir.join("screen.bloom"));
        let out = replies(&[
            open(&uri, &text),
            request(1, "textDocument/definition", &uri, line, column),
            request(2, "textDocument/definition", &uri, line, 5),
        ]);
        assert_eq!(errors(&out[0]), Vec::<Value>::new(), "{:?}", out[0]);
        let ts = result(&out, 1);
        assert_eq!(ts.get("uri").as_str(), Some(uri_of(&dir.join("names.ts")).as_str()));
        assert_eq!(ts.get("range").get("start"), &json::parse(r#"{"line":1,"character":16}"#).unwrap());
        let bloom = result(&out, 2);
        assert_eq!(bloom.get("uri").as_str(), Some(uri_of(&dir.join("row.bloom")).as_str()));
        assert_eq!(bloom.get("range").get("start"), &json::parse(r#"{"line":0,"character":9}"#).unwrap());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_save_republishes_the_documents_that_import_it() {
        let dir = std::env::temp_dir().join(format!("bloomc-lsp-save-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(
            dir.join("row.bloom"),
            "pub view Row(name: String) {\n  body {\n    Text(name)\n  }\n}\n",
        )
        .unwrap();
        let screen = "import { Row } from \"./row.bloom\"\n\npub view Screen() {\n  body {\n    Row(name: \"a\")\n  }\n}\n";
        let (screen_uri, row_uri) = (uri_of(&dir.join("screen.bloom")), uri_of(&dir.join("row.bloom")));
        let saved = |uri: &str| {
            format!(
                r#"{{"jsonrpc":"2.0","method":"textDocument/didSave","params":{{"textDocument":{{"uri":"{uri}"}}}}}}"#
            )
        };
        let first = replies(&[open(&screen_uri, screen), saved(&row_uri)]);
        // Renamed on disk: the importer, analysed again, no longer finds `Row`.
        std::fs::write(
            dir.join("row.bloom"),
            "pub view Line(name: String) {\n  body {\n    Text(name)\n  }\n}\n",
        )
        .unwrap();
        let second = replies(&[open(&screen_uri, screen), saved(&row_uri), saved(&screen_uri)]);
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(first.len(), 2, "{first:?}");
        assert_eq!(first[1].get("params").get("uri").as_str(), Some(screen_uri.as_str()));
        assert_eq!(errors(&first[1]), Vec::<Value>::new());
        assert!(!second[1].get("params").get("diagnostics").as_array().is_empty(), "{second:?}");
        // A save of a file nothing open imports republishes nothing.
        assert_eq!(second.len(), 2, "{second:?}");
    }

    #[test]
    fn an_added_module_manifest_rebuilds_the_module_graph() {
        let dir = std::env::temp_dir().join(format!("bloomc-lsp-module-manifest-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("App")).unwrap();
        std::fs::write(
            dir.join("Package.bloom"),
            "let package = Package(\n  name: \"Demo\",\n  targets: [\n    .app(\"Demo\", path: \"App\", dependencies: .everyModule),\n    .modules(in: \"Sources\"),\n  ]\n)\n",
        )
        .unwrap();
        std::fs::create_dir_all(dir.join("Sources")).unwrap();
        let app = "import Search\n\npublic func shown() -> String {\n  query()\n}\n";
        let app_uri = uri_of(&dir.join("App/Shown.bloom"));
        let first = replies(&[open(&app_uri, app)]);
        // The module appears: its manifest and its file, reported by the client's watcher.
        std::fs::create_dir_all(dir.join("Sources/Search")).unwrap();
        std::fs::write(
            dir.join("Sources/Search/Query.bloom"),
            "public func query() -> String {\n  \"q\"\n}\n",
        )
        .unwrap();
        std::fs::write(dir.join("Sources/Search/Module.bloom"), "let module = Module()\n").unwrap();
        let created = uri_of(&dir.join("Sources/Search/Module.bloom"));
        let second = replies(&[
            open(&app_uri, app),
            format!(
                r#"{{"jsonrpc":"2.0","method":"workspace/didChangeWatchedFiles","params":{{"changes":[{{"uri":"{created}","type":1}}]}}}}"#
            ),
        ]);
        std::fs::remove_dir_all(&dir).unwrap();
        let codes = |publication: &Value| -> Vec<String> {
            errors(publication).iter().filter_map(|d| d.get("code").as_str().map(String::from)).collect()
        };
        // `Search` is unknown, and so is `query` it would bring.
        assert_eq!(codes(&first[0]), ["B0801", "B0202"], "{first:?}");
        assert_eq!(second.len(), 2, "{second:?}");
        assert_eq!(codes(&second[1]), Vec::<String>::new(), "{second:?}");
    }

    #[test]
    fn completion_offers_the_scope_and_the_keywords() {
        let items = complete_at(&PANEL.replace("Text(title)", "Text(t|)"));
        let labels = labels(&items);
        for wanted in ["title", "draft", "Draft", "Tone", "Panel", "VStack", "match", "let"] {
            assert!(labels.contains(&wanted.to_string()), "{wanted} in {labels:?}");
        }
    }

    #[test]
    fn completion_after_a_dot_offers_fields_and_modifiers() {
        let fields = labels(&complete_at(&PANEL.replace("Text(title)", "Text(draft.|)")));
        assert!(fields.contains(&"text".to_string()) && fields.contains(&"tone".to_string()), "{fields:?}");
        let modifiers = labels(&complete_at(&PANEL.replace("Text(title)", "Text(title)\n      .|")));
        for wanted in ["padding", "font", "foreground"] {
            assert!(modifiers.contains(&wanted.to_string()), "{wanted} in {modifiers:?}");
        }
    }

    #[test]
    fn completion_offers_the_expected_enums_cases() {
        let items = complete_at(
            &PANEL.replace("@state draft = Draft()", "@state draft = Draft()\n  let tone: Tone = .|"),
        );
        assert_eq!(labels(&items), ["plain", "loud"]);
    }

    #[test]
    fn completion_inside_a_modifiers_string_offers_its_tokens() {
        let items = complete_at(&PANEL.replace("Text(title)", "Text(title).font(\"he|\")"));
        let labels = labels(&items);
        assert!(labels.contains(&"headline".to_string()), "{labels:?}");
        let headline = items.as_array().iter().find(|i| i.get("label").as_str() == Some("headline")).unwrap();
        // It replaces what is typed inside the quotes.
        let edit = headline.get("textEdit").get("range");
        assert_eq!(edit.get("start").get("character"), &Value::Number(22.0));
        assert_eq!(edit.get("end").get("character"), &Value::Number(24.0));
    }

    /// A `bloom.json` app as `bloom new` lays one out, with a route that takes a value, a
    /// component module, a picture and two catalogs, in a fresh temp dir.
    fn app_package(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("bloomc-lsp-app-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        for sub in ["app/p", "components/cards", "lib/greeting", "assets/images", "locales"] {
            std::fs::create_dir_all(dir.join(sub)).unwrap();
        }
        let files: &[(&str, &str)] = &[
            (
                "bloom.json",
                "{\n  \"name\": \"Demo\",\n  \"app\": { \"id\": \"so.example.demo\", \"platforms\": { \"web\": true } },\n  \"dependencies\": {}\n}\n",
            ),
            (
                "app/_layout.bloom",
                "struct RootLayout: View {\n  let content: View\n\n  var body: some View {\n    VStack(spacing: .none) { content }\n  }\n}\n",
            ),
            (
                "app/index.bloom",
                "import Routes\nimport Greeting\n\n/// The first screen.\nstruct HomeScreen: View {\n  var body: some View {\n    VStack(alignment: .leading, spacing: .md) {\n      Text(greeting(name: \"Demo\")).padding(.lg)\n      NavigationLink(Route.home) { Text(\"Home\") }\n    }\n  }\n}\n",
            ),
            (
                "app/p/[id].bloom",
                "/// A post, at `/p/:id`.\nstruct PScreen: View {\n  let id: String\n\n  var body: some View {\n    Text(id)\n  }\n}\n",
            ),
            (
                "components/cards/Card.bloom",
                "/// A card with a title.\npublic struct PostCard: View {\n  let title: String\n\n  public var body: some View {\n    Text(title).padding(.md)\n  }\n}\n\n/// A card's title for `name`.\npublic func cardTitle(_ name: String) -> String { name }\n",
            ),
            (
                "lib/greeting/Greeting.bloom",
                "/// Hello to `name`.\npublic func greeting(name: String) -> String {\n  \"Hello, \\(name)!\"\n}\n",
            ),
            (
                "locales/en.json",
                "{ \"home\": { \"title\": \"Home\" }, \"settings\": { \"title\": \"Settings\" } }\n",
            ),
            ("locales/es.json", "{ \"home\": { \"title\": \"Inicio\" } }\n"),
        ];
        for (name, text) in files {
            std::fs::write(dir.join(name), text).unwrap();
        }
        std::fs::write(dir.join("assets/images/logo.png"), b"\x89PNG").unwrap();
        crate::files::normalize(&dir)
    }

    /// The completion at `needle`'s `|` in `file` of `dir`, with `needle` written over `replaced`.
    fn complete_in(dir: &Path, file: &str, replaced: &str, needle: &str) -> Value {
        let source = std::fs::read_to_string(dir.join(file)).unwrap();
        assert!(source.contains(replaced), "{replaced} in {file}");
        let (text, line, column) = cursor(&source.replacen(replaced, needle, 1));
        let uri = uri_of(&dir.join(file));
        let out = replies(&[open(&uri, &text), request(1, "textDocument/completion", &uri, line, column)]);
        result(&out, 1)
    }

    #[test]
    fn completion_of_a_routes_cases_inserts_their_values() {
        let dir = app_package("routes");
        let items = complete_in(&dir, "app/index.bloom", "Route.home", "Route.|");
        let p = items.as_array().iter().find(|i| i.get("label").as_str() == Some("p")).cloned();
        std::fs::remove_dir_all(&dir).unwrap();
        let p = p.unwrap_or_else(|| panic!("Route.p in {items:?}"));
        assert_eq!(p.get("insertText").as_str(), Some("p(id: ${1:id})"));
        assert_eq!(p.get("insertTextFormat"), &Value::Number(2.0));
        assert_eq!(p.get("detail").as_str(), Some("Route.p(id: String)"));
    }

    #[test]
    fn completion_offers_the_tokens_of_a_shorthand_argument() {
        let dir = app_package("tokens");
        let padding = labels(&complete_in(&dir, "app/index.bloom", ".padding(.lg)", ".padding(.|)"));
        let spacing = labels(&complete_in(&dir, "app/index.bloom", "spacing: .md", "spacing: .|"));
        let alignment = labels(&complete_in(&dir, "app/index.bloom", "alignment: .leading", "alignment: .|"));
        std::fs::remove_dir_all(&dir).unwrap();
        for wanted in ["horizontal", "md", "xxl"] {
            assert!(padding.contains(&wanted.to_string()), "{wanted} in {padding:?}");
        }
        assert!(spacing.contains(&"sm".to_string()), "{spacing:?}");
        assert!(alignment.contains(&"leading".to_string()), "{alignment:?}");
    }

    #[test]
    fn completion_offers_another_modules_names_with_their_import() {
        let dir = app_package("imports");
        let items = complete_in(&dir, "app/index.bloom", "Text(\"Home\")", "Pos|");
        let card = items.as_array().iter().find(|i| i.get("label").as_str() == Some("PostCard")).cloned();
        // A module this file imports already brings its names unimported.
        let greeting =
            items.as_array().iter().filter(|i| i.get("label").as_str() == Some("greeting")).count();
        let pictures = complete_in(&dir, "app/index.bloom", "Text(\"Home\")", "Image(\"|\", \"\")");
        let keys = complete_in(&dir, "app/index.bloom", "Text(\"Home\")", "Text(String(localized: \"|\"))");
        std::fs::remove_dir_all(&dir).unwrap();
        let card = card.unwrap_or_else(|| panic!("PostCard in {:?}", labels(&items)));
        assert_eq!(card.get("detail").as_str(), Some("import Cards"));
        let edit = &card.get("additionalTextEdits").as_array()[0];
        assert_eq!(edit.get("newText").as_str(), Some("import Cards\n"));
        // After `import Greeting`, the file's second line.
        assert_eq!(edit.get("range").get("start").get("line"), &Value::Number(2.0));
        assert!(greeting <= 1, "{items:?}");
        assert_eq!(labels(&pictures), ["logo"]);
        assert_eq!(labels(&keys), ["home.title", "settings.title"]);
    }

    /// The hover at `needle`'s `|` in `file` of `dir`: its markdown.
    fn hover_in(dir: &Path, file: &str, needle: &str) -> String {
        let source = std::fs::read_to_string(dir.join(file)).unwrap();
        let plain = needle.replace('|', "");
        let at =
            source.find(&plain).unwrap_or_else(|| panic!("{plain} in {file}")) + needle.find('|').unwrap();
        let (line, column) = text::position(&source, at as u32);
        let uri = uri_of(&dir.join(file));
        let out = replies(&[open(&uri, &source), request(1, "textDocument/hover", &uri, line, column)]);
        result(&out, 1).get("contents").get("value").as_str().unwrap_or("").to_string()
    }

    #[test]
    fn hover_shows_the_declaration_its_doc_and_the_references_sections() {
        let dir = app_package("hover");
        let function = hover_in(&dir, "app/index.bloom", "Text(gree|ting(");
        let modifier = hover_in(&dir, "app/index.bloom", ".padd|ing(.lg)");
        let token = hover_in(&dir, "app/index.bloom", "spacing: .m|d");
        let node = hover_in(&dir, "app/index.bloom", "VSta|ck(");
        let screen = hover_in(&dir, "app/index.bloom", "struct Home|Screen");
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(
            function,
            "```bloom\npublic func greeting(name: String) -> String\n```\n\n---\n\nHello to `name`."
        );
        assert!(modifier.starts_with("```bloom\n.padding(edge?, padding)\n```"), "{modifier}");
        assert!(modifier.contains("bloom-language-modifiers.mdx#padding"), "{modifier}");
        assert!(token.starts_with("`.md`: a token of `space`"), "{token}");
        assert!(node.contains("bloom-language-nodes.mdx#"), "{node}");
        assert!(
            screen.contains("struct HomeScreen: View") && screen.ends_with("The first screen."),
            "{screen}"
        );
    }

    /// The code actions at `needle`'s `|` in `file` of `dir`, with `needle` written over `replaced`.
    fn actions_in(dir: &Path, file: &str, replaced: &str, needle: &str) -> Vec<Value> {
        let source = std::fs::read_to_string(dir.join(file)).unwrap();
        let (text, line, column) = cursor(&source.replacen(replaced, needle, 1));
        let uri = uri_of(&dir.join(file));
        let out = replies(&[
            open(&uri, &text),
            format!(
                r#"{{"jsonrpc":"2.0","id":1,"method":"textDocument/codeAction","params":{{"textDocument":{{"uri":"{uri}"}},"range":{{"start":{{"line":{line},"character":{column}}},"end":{{"line":{line},"character":{column}}}}},"context":{{"diagnostics":[]}}}}}}"#
            ),
        ]);
        result(&out, 1).as_array().to_vec()
    }

    fn titled<'a>(actions: &'a [Value], start: &str) -> &'a Value {
        actions
            .iter()
            .find(|a| a.get("title").as_str().is_some_and(|t| t.starts_with(start)))
            .unwrap_or_else(|| panic!("`{start}…` in {actions:?}"))
    }

    #[test]
    fn code_actions_import_rewrite_a_margin_and_extract_a_string() {
        let dir = app_package("actions");
        let index = uri_of(&dir.join("app/index.bloom"));
        let en = uri_of(&dir.join("locales/en.json"));
        // A name of a module the file does not import.
        let import = actions_in(&dir, "app/index.bloom", "Text(\"Home\")", "Text(card|Title(\"a\"))");
        let margin = actions_in(&dir, "app/index.bloom", ".padding(.lg)", ".background(.card).mar|gin(.lg)");
        let extract =
            actions_in(&dir, "app/index.bloom", "Text(\"Home\")", "Text(\"Go to the fi|rst screen\")");
        let missing = actions_in(
            &dir,
            "app/index.bloom",
            "Text(\"Home\")",
            "Text(String(localized: \"settings.ti|tle\"))",
        );
        std::fs::remove_dir_all(&dir).unwrap();

        let action = titled(&import, "Add `import Cards`");
        let edit = &action.get("edit").get("changes").get(&index).as_array()[0];
        assert_eq!(edit.get("newText").as_str(), Some("import Cards\n"));
        assert_eq!(action.get("diagnostics").as_array()[0].get("code").as_str(), Some("B0202"));

        let action = titled(&margin, "Use `.padding`");
        let edit = &action.get("edit").get("changes").get(&index).as_array()[0];
        assert_eq!(edit.get("newText").as_str(), Some("padding"));

        let action = titled(&extract, "Extract to locales/en.json as `home.goToTheFirst`");
        assert_eq!(action.get("kind").as_str(), Some("refactor.extract"));
        let changes = action.get("edit").get("changes");
        assert_eq!(
            changes.get(&index).as_array()[0].get("newText").as_str(),
            Some("String(localized: \"home.goToTheFirst\", defaultValue: \"Go to the first screen\")")
        );
        let added = changes.get(&en).as_array()[0].get("newText").as_str().unwrap_or("").to_string();
        assert_eq!(added, ", \"goToTheFirst\": \"Go to the first screen\"");

        // `settings.title` is in en.json, not in es.json (B0842): added there with the English text.
        let action = titled(&missing, "Add \"settings.title\" to es.json");
        let es = action.get("edit").get("changes").as_array();
        assert!(es.is_empty());
        let es = action.get("edit").get("changes").get(&uri_of(&dir.join("locales/es.json"))).as_array();
        assert!(es[0].get("newText").as_str().is_some_and(|t| t.contains("\"Settings\"")), "{action:?}");
    }

    #[test]
    fn formatting_is_bloom_fmts_layout_and_leaves_a_file_that_does_not_parse() {
        let uri = "file:///tmp/bloomc-lsp-format.bloom";
        let messy = "struct Card: View {\nlet title: String\n    var body: some View {\n Text(title).padding(.md)\n}\n}\n";
        let formatting = |id: u32| {
            format!(
                r#"{{"jsonrpc":"2.0","id":{id},"method":"textDocument/formatting","params":{{"textDocument":{{"uri":"{uri}"}},"options":{{"tabSize":4,"insertSpaces":false}}}}}}"#
            )
        };
        let out = replies(&[open(uri, messy), formatting(1)]);
        let edits = result(&out, 1).as_array().to_vec();
        let expected = bloom_fmt::format(messy, "/tmp/bloomc-lsp-format.bloom").unwrap();
        assert_eq!(edits.len(), 1);
        assert_eq!(edits[0].get("newText").as_str(), Some(expected.as_str()));
        assert!(expected.contains("\n  let title: String\n"), "{expected}");
        let out = replies(&[open(uri, "struct Card: View {\n  var body: some View {\n"), formatting(2)]);
        assert_eq!(result(&out, 2), Value::Array(Vec::new()));
    }

    #[test]
    fn the_routes_are_the_file_routes_with_their_addresses_and_files() {
        let dir = app_package("routes-view");
        let ask = |uri: &str| {
            format!(r#"{{"jsonrpc":"2.0","id":1,"method":"bloom/routes","params":{{"uri":"{uri}"}}}}"#)
        };
        let out = replies(&[ask(&uri_of(&dir))]);
        let answer = result(&out, 1);
        // A hand-written enum (a `Package.bloom` app's form) is read the same way: its case's line.
        let hand = std::env::temp_dir().join(format!("bloomc-lsp-hand-routes-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&hand);
        std::fs::create_dir_all(&hand).unwrap();
        std::fs::write(hand.join("bloom.json"), "{ \"name\": \"Hand\", \"app\": { \"id\": \"a.b\" } }\n")
            .unwrap();
        std::fs::write(
            hand.join("App.bloom"),
            "public enum Route: Routable {\n  case feed\n  @route(\"/@:handle\")\n  case profile(handle: String)\n  case search(query: String?)\n}\n\nstruct App: View {\n  var body: some View {\n    NavigationStack(root: Route.feed) { route in Text(\"x\") }\n  }\n}\n",
        )
        .unwrap();
        let hand_out = replies(&[ask(&uri_of(&hand.join("App.bloom")))]);
        let hand_answer = result(&hand_out, 1);
        std::fs::remove_dir_all(&dir).unwrap();
        std::fs::remove_dir_all(&hand).unwrap();

        assert_eq!(answer.get("enum").as_str(), Some("Route"), "{answer:?}");
        let routes = answer.get("routes").as_array().to_vec();
        let find = |routes: &[Value], name: &str| {
            routes
                .iter()
                .find(|r| r.get("name").as_str() == Some(name))
                .cloned()
                .unwrap_or_else(|| panic!("{name} in {routes:?}"))
        };
        let home = find(&routes, "home");
        assert_eq!(home.get("pattern").as_str(), Some("/"));
        assert_eq!(home.get("root"), &Value::Bool(true));
        assert_eq!(home.get("uri").as_str(), Some(uri_of(&dir.join("app/index.bloom")).as_str()));
        let p = find(&routes, "p");
        assert_eq!(p.get("pattern").as_str(), Some("/p/:id"));
        assert_eq!(p.get("uri").as_str(), Some(uri_of(&dir.join("app/p/[id].bloom")).as_str()));
        assert_eq!(p.get("params").as_array()[0].get("type").as_str(), Some("String"));

        let routes = hand_answer.get("routes").as_array().to_vec();
        assert_eq!(find(&routes, "feed").get("pattern").as_str(), Some("/"));
        let profile = find(&routes, "profile");
        assert_eq!(profile.get("pattern").as_str(), Some("/@:handle"));
        assert_eq!(profile.get("line"), &Value::Number(3.0));
        assert_eq!(find(&routes, "search").get("pattern").as_str(), Some("/search/:query?"));
    }

    #[test]
    fn colour_roles_have_swatches_and_tokens_their_values() {
        let uri = "file:///tmp/bloomc-lsp-colours.bloom";
        let text = "struct Card: View {\n  var body: some View {\n    Text(\"a\").foregroundStyle(.primary).padding(.md).background(.card)\n  }\n}\n";
        let initialize = |scheme: &str| {
            format!(
                r#"{{"jsonrpc":"2.0","id":9,"method":"initialize","params":{{"initializationOptions":{{"colorScheme":"{scheme}"}}}}}}"#
            )
        };
        let colours = format!(
            r#"{{"jsonrpc":"2.0","id":1,"method":"textDocument/documentColor","params":{{"textDocument":{{"uri":"{uri}"}}}}}}"#
        );
        let light = result(&replies(&[initialize("light"), open(uri, text), colours.clone()]), 1);
        let dark = result(&replies(&[initialize("dark"), open(uri, text), colours]), 1);
        let swatches = light.as_array();
        // `.primary` and `.card`; `.md` is no colour.
        assert_eq!(swatches.len(), 2, "{light:?}");
        assert_eq!(swatches[0].get("range").get("start").get("character"), &Value::Number(30.0));
        assert_ne!(swatches[0].get("color"), dark.as_array()[0].get("color"));
        let (_, line, column) = cursor(&text.replace(".padding(.md)", ".padding(.m|d)"));
        let hover =
            result(&replies(&[open(uri, text), request(2, "textDocument/hover", uri, line, column)]), 2);
        let shown = hover.get("contents").get("value").as_str().unwrap_or("");
        assert!(shown.starts_with("`.md`: a token of `padding`, 12 px"), "{shown}");
        let (_, line, column) = cursor(&text.replace("(.primary)", "(.prim|ary)"));
        let hover =
            result(&replies(&[open(uri, text), request(3, "textDocument/hover", uri, line, column)]), 3);
        let shown = hover.get("contents").get("value").as_str().unwrap_or("");
        assert!(shown.contains("light and `#") && shown.contains("dark"), "{shown}");
    }

    #[test]
    fn a_string_key_shows_its_base_text_and_the_locales_that_miss_it() {
        let dir = app_package("translations");
        let source = std::fs::read_to_string(dir.join("app/index.bloom")).unwrap().replacen(
            "Text(\"Home\")",
            "Text(String(localized: \"settings.title\")).padding(\"md\")",
            1,
        );
        let uri = uri_of(&dir.join("app/index.bloom"));
        let hints = format!(
            r#"{{"jsonrpc":"2.0","id":1,"method":"textDocument/inlayHint","params":{{"textDocument":{{"uri":"{uri}"}},"range":{{"start":{{"line":0,"character":0}},"end":{{"line":99,"character":0}}}}}}}}"#
        );
        let out = replies(&[open(&uri, &source), hints]);
        std::fs::remove_dir_all(&dir).unwrap();
        let hints = result(&out, 1);
        let [hint] = hints.as_array() else { panic!("one hint (`\"md\"` is no key): {hints:?}") };
        assert_eq!(hint.get("label").as_str(), Some("= Settings"));
        let tooltip = hint.get("tooltip").get("value").as_str().unwrap_or("");
        assert!(tooltip.contains("**en**: Settings") && tooltip.contains("Missing in es"), "{tooltip}");
    }

    #[test]
    fn the_chosen_platform_resolves_its_files_and_its_conditions() {
        let dir = app_package("platform");
        std::fs::create_dir_all(dir.join("lib/kit")).unwrap();
        std::fs::write(dir.join("lib/kit/Row.web.bloom"), "func row() -> Int { 1 }\n").unwrap();
        std::fs::write(dir.join("lib/kit/Row.android.bloom"), "func row() -> String { \"a\" }\n").unwrap();
        let source = "public func count() -> Int {\n  let n: Int = row()\n  #if os(Android)\n  let s: Int = \"no\"\n  #endif\n  return n\n}\n";
        let uri = uri_of(&dir.join("lib/kit/Use.bloom"));
        let set = |platform: &str| {
            format!(
                r#"{{"jsonrpc":"2.0","method":"bloom/setPlatform","params":{{"platform":"{platform}"}}}}"#
            )
        };
        let out = replies(&[open(&uri, source), set("web"), set("android")]);
        std::fs::remove_dir_all(&dir).unwrap();
        let codes = |publication: &Value| -> Vec<String> {
            errors(publication).iter().filter_map(|d| d.get("code").as_str().map(String::from)).collect()
        };
        // For the web: `Row.web.bloom`'s `row() -> Int`, and the Android branch is not read.
        assert_eq!(codes(&out[1]), Vec::<String>::new(), "{:?}", out[1]);
        // For Android: `row() -> String` is no `Int`, and its branch's mistake is one too.
        assert_eq!(codes(&out[2]).len(), 2, "{:?}", out[2]);
    }

    #[test]
    fn file_uris_are_decoded_and_encoded() {
        assert_eq!(path_of("file:///a/My%20App/x.bloom"), "/a/My App/x.bloom");
        assert_eq!(path_of("file:///C:/a/x.bloom"), "C:/a/x.bloom");
        assert_eq!(uri_of(Path::new("/a/My App/x.bloom")), "file:///a/My%20App/x.bloom");
        assert_eq!(uri_of(Path::new("C:\\a\\x.bloom")), "file:///C:/a/x.bloom");
    }

    // ---- Devin review triage (#1108): each asserts the correct behaviour, so a failure confirms.

    /// Writes `files` into a fresh temp dir, opens `open_name` with its `|` cursor, renames there
    /// to `to`, and returns the dir and each file's edits as (file, line, column) triples.
    fn triage_rename(
        tag: &str,
        files: &[(&str, &str)],
        open_name: &str,
        to: &str,
    ) -> (PathBuf, Vec<(String, u32, u32)>) {
        let dir = std::env::temp_dir().join(format!("bloomc-triage-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        // A 2.0 package, so an item declared here reaches `across_files` (see triage_plain_dir).
        if !tag.starts_with("plain") {
            std::fs::write(dir.join("Package.bloom"), "").unwrap();
        }
        for (name, text) in files {
            std::fs::write(dir.join(name), text.replace('|', "")).unwrap();
        }
        let opened = files.iter().find(|(n, _)| *n == open_name).unwrap().1;
        let uri = uri_of(&dir.join(open_name));
        let (text, line, column) = cursor(opened);
        let out = replies(&[open(&uri, &text), rename(1, &uri, line, column, to)]);
        let reply = out.iter().find(|m| m.get("id") == &Value::Number(1.0)).expect("a reply").clone();
        eprintln!("{tag}: {}", json::write(&reply));
        let changes = reply.get("result").get("changes").clone();
        let mut edits = Vec::new();
        for (name, _) in files {
            for e in changes.get(&uri_of(&dir.join(name))).as_array().iter() {
                let start = e.get("range").get("start");
                edits.push((
                    name.to_string(),
                    start.get("line").as_u32().unwrap(),
                    start.get("character").as_u32().unwrap(),
                ));
            }
        }
        edits.sort();
        (dir, edits)
    }

    #[test]
    fn triage_named_import_is_renamed() {
        let (dir, edits) = triage_rename(
            "import",
            &[
                ("a.bloom", "public func title|Row() -> Int { 1 }\n"),
                (
                    "b.bloom",
                    "import { titleRow } from \"./a.bloom\"\n\npublic func use() -> Int { titleRow() }\n",
                ),
            ],
            "a.bloom",
            "row",
        );
        std::fs::remove_dir_all(dir).unwrap();
        // The declaration, the import's name, and the call.
        assert!(edits.contains(&("b.bloom".into(), 0, 9)), "the import is not renamed: {edits:?}");
    }

    #[test]
    fn triage_alias_rename_leaves_the_other_export() {
        let (dir, edits) = triage_rename(
            "alias",
            &[
                ("a.bloom", "public func load() -> Int { 1 }\npublic func fetch() -> Int { 2 }\n"),
                (
                    "b.bloom",
                    "import { load as fetch } from \"./a.bloom\"\n\npublic func use() -> Int { fe|tch() }\n",
                ),
            ],
            "b.bloom",
            "reload",
        );
        std::fs::remove_dir_all(dir).unwrap();
        assert!(
            !edits.iter().any(|(f, _, _)| f == "a.bloom"),
            "the unrelated `fetch` export is renamed: {edits:?}"
        );
    }

    #[test]
    fn triage_same_named_nested_fn_and_field_are_left() {
        let (dir, edits) = triage_rename(
            "nested",
            &[
                (
                    "a.bloom",
                    "public struct Stats {\n  public let count: Int\n}\n\npublic func cou|nt() -> Int { 1 }\n\nfunc other() -> Int {\n  func count() -> Int { 2 }\n  return count()\n}\n",
                ),
                (
                    "b.bloom",
                    "import { count, Stats } from \"./a.bloom\"\n\npublic func use(_ s: Stats) -> Int { s.count + count() }\n",
                ),
            ],
            "a.bloom",
            "total",
        );
        std::fs::remove_dir_all(dir).unwrap();
        let stray: Vec<_> = edits
            .iter()
            .filter(|(f, l, c)| (f == "a.bloom" && *l >= 7) || (f == "b.bloom" && *l == 2 && *c < 42))
            .collect();
        assert!(stray.is_empty(), "unrelated `count`s are renamed: {stray:?} of {edits:?}");
    }

    #[test]
    fn triage_extensionless_import_is_renamed() {
        let (dir, edits) = triage_rename(
            "extless",
            &[
                ("a.bloom", "public func row|Count() -> Int { 1 }\n"),
                ("b.bloom", "import { rowCount } from \"./a\"\n\npublic func use() -> Int { rowCount() }\n"),
            ],
            "a.bloom",
            "rows",
        );
        std::fs::remove_dir_all(dir).unwrap();
        assert!(
            edits.iter().any(|(f, _, _)| f == "b.bloom"),
            "the extensionless importer is skipped: {edits:?}"
        );
    }

    #[test]
    fn triage_named_import_from_the_importer_side() {
        let (dir, edits) = triage_rename(
            "plain-importer",
            &[
                ("a.bloom", "public func titleRow() -> Int { 1 }\n"),
                (
                    "b.bloom",
                    "import { titleRow } from \"./a.bloom\"\n\npublic func use() -> Int { title|Row() }\n",
                ),
            ],
            "b.bloom",
            "row",
        );
        std::fs::remove_dir_all(dir).unwrap();
        assert!(edits.contains(&("b.bloom".into(), 0, 9)), "the import is not renamed: {edits:?}");
    }

    #[test]
    fn triage_plain_dir_public_func_reaches_importers() {
        let (dir, edits) = triage_rename(
            "plain-decl",
            &[
                ("a.bloom", "public func title|Row() -> Int { 1 }\n"),
                (
                    "b.bloom",
                    "import { titleRow } from \"./a.bloom\"\n\npublic func use() -> Int { titleRow() }\n",
                ),
            ],
            "a.bloom",
            "row",
        );
        std::fs::remove_dir_all(dir).unwrap();
        assert!(edits.iter().any(|(f, _, _)| f == "b.bloom"), "renamed in its own file alone: {edits:?}");
    }
}
