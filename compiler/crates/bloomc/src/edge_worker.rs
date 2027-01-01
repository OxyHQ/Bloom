//! The Worker of a web build (ADR 0013): `bloom build web` writes `.bloom/dist/web-worker/index.js`, a Cloudflare Worker
//! that answers each address with the build's page, its status from the app's routes, and what bloom.json's `web` adds
//! (a document origin, redirects). Its logic is `dom/edge-worker.js`, with this app's settings and routes written in.
//!
//! It is written beside the assets, never among them (`dist/web` is the asset directory, served as it is).

use std::path::{Path, PathBuf};

use bloom_lang::layout::{WebSettings, web_settings};

use crate::json::{Value, object, write};
use crate::project::Package;

const SOURCE: &str = include_str!("dom/edge-worker.js");
/// The source's last line, which the tests import; the Worker's own last line takes its place.
const TEST_EXPORT: &str = "export { createWorker }; // bloom:test-only";

/// Where the Worker of the package at `dot` (its `.bloom`) is written.
pub fn path(dot: &Path) -> PathBuf {
    dot.join("dist").join("web-worker").join("index.js")
}

/// The Worker's source with `config` (the JSON `createWorker` takes) written in.
pub fn source(config: &Value) -> String {
    debug_assert!(SOURCE.contains(TEST_EXPORT));
    SOURCE.replace(TEST_EXPORT, &format!("export default createWorker({});", write(config)))
}

/// The settings and routes the Worker takes: `documents` (or null), `redirects` as `[from, to]` pairs, `hostRedirects` as
/// `[from host, to host]` pairs, `headers` as `[address, [[name, value]…]]` pairs, `notFound` the
/// addresses a route draws that are no page, `noindex` the addresses whose page is kept out of search results, `routes` the addresses the app answers (null: an app with no route table, one
/// page that answers every address), and `routeChunks` the chunks a page at each route's address asks for with its entry, as
/// `[pattern, [href…]]` pairs. `pages` are `web.pages` as `[address, html]` pairs, the HTML their bundle wrote. `security`
/// (or null) is `web.security`, its `routes` as `[address, { appSources, sensitive, webAssembly, trustedTypes, sources }]` pairs,
/// a flag a route does not write null and `appSources` decided (whether the app's sources apply there too:
/// `RouteSecurity::takes_app_sources`).
pub fn config(
    settings: &WebSettings,
    routes: Option<Vec<String>>,
    route_chunks: &[(String, Vec<String>)],
    pages: &[(String, String)],
) -> Value {
    let documents = match &settings.documents {
        Some(d) => object([
            ("origin", d.origin.as_str().into()),
            ("host", d.host.as_deref().map_or(Value::Null, Value::from)),
        ]),
        None => Value::Null,
    };
    let redirects = settings
        .redirects
        .iter()
        .map(|(from, to)| Value::Array(vec![from.as_str().into(), to.as_str().into()]))
        .collect();
    let routes = routes.map_or(Value::Null, |r| Value::Array(r.into_iter().map(Value::from).collect()));
    let not_found = settings.not_found.iter().map(|a| Value::from(a.as_str())).collect();
    let paths = Value::Array(settings.noindex.iter().map(|a| Value::from(a.as_str())).collect());
    let noindex = if settings.noindex_nofollow {
        object([("paths", paths), ("follow", Value::Bool(false))])
    } else {
        paths
    };
    let security = match &settings.security {
        Some(s) => object([
            ("sensitive", Value::Bool(s.sensitive)),
            ("webAssembly", Value::Bool(s.web_assembly)),
            ("trustedTypes", Value::Bool(s.trusted_types)),
            ("embeds", Value::Array(s.embeds.iter().map(|a| Value::from(a.as_str())).collect())),
            ("sources", sources_json(&s.sources)),
            (
                "routes",
                Value::Array(
                    s.routes
                        .iter()
                        .map(|(address, route)| {
                            let flag = |on: Option<bool>| on.map_or(Value::Null, Value::Bool);
                            Value::Array(vec![
                                address.as_str().into(),
                                object([
                                    ("appSources", Value::Bool(route.takes_app_sources(s.sensitive))),
                                    ("sensitive", flag(route.sensitive)),
                                    ("webAssembly", flag(route.web_assembly)),
                                    ("trustedTypes", flag(route.trusted_types)),
                                    ("sources", sources_json(&route.sources)),
                                ]),
                            ])
                        })
                        .collect(),
                ),
            ),
        ]),
        None => Value::Null,
    };
    let route_chunks = route_chunks
        .iter()
        .map(|(pattern, hrefs)| {
            Value::Array(vec![
                pattern.as_str().into(),
                Value::Array(hrefs.iter().map(|h| Value::from(h.as_str())).collect()),
            ])
        })
        .collect();
    let host_redirects = settings
        .host_redirects
        .iter()
        .map(|(from, to)| Value::Array(vec![from.as_str().into(), to.as_str().into()]))
        .collect();
    let headers = settings
        .headers
        .iter()
        .map(|(address, fields)| {
            Value::Array(vec![
                address.as_str().into(),
                Value::Array(
                    fields
                        .iter()
                        .map(|(name, value)| Value::Array(vec![name.as_str().into(), value.as_str().into()]))
                        .collect(),
                ),
            ])
        })
        .collect();
    object([
        ("documents", documents),
        ("headers", Value::Array(headers)),
        ("hostRedirects", Value::Array(host_redirects)),
        ("notFound", Value::Array(not_found)),
        ("noindex", noindex),
        (
            "pages",
            Value::Array(
                pages
                    .iter()
                    .map(|(address, html)| Value::Array(vec![address.as_str().into(), html.as_str().into()]))
                    .collect(),
            ),
        ),
        ("redirects", Value::Array(redirects)),
        ("routeChunks", Value::Array(route_chunks)),
        ("routes", routes),
        ("security", security),
    ])
}

/// The sources each directive adds, as `[directive, [source…]]` pairs.
fn sources_json(sources: &[(String, Vec<String>)]) -> Value {
    Value::Array(
        sources
            .iter()
            .map(|(directive, sources)| {
                Value::Array(vec![
                    directive.as_str().into(),
                    Value::Array(sources.iter().map(|x| Value::from(x.as_str())).collect()),
                ])
            })
            .collect(),
    )
}

/// The addresses the app at `root` answers, as the Worker matches them: each route's pattern with an Optional value's
/// segment marked `?` (`/search/:query?`). The not-found route (`/*path`, `+not-found.bloom`) answers every address
/// and so answers none: an address only it has is a 404.
pub fn route_patterns(root: &Path) -> Option<Vec<String>> {
    let mut patterns: Vec<String> = case_patterns(root)?.into_iter().map(|(_, pattern)| pattern).collect();
    patterns.dedup();
    Some(patterns)
}

/// Each route of the app at `root` (but the not-found route) by case, with its pattern as [`route_patterns`] writes it.
fn case_patterns(root: &Path) -> Option<Vec<(String, String)>> {
    let (_, _, routes) = crate::routes::routes(root)?;
    Some(
        routes
            .into_iter()
            .filter(|r| !r.pattern.starts_with("/*"))
            .map(|r| {
                // The path alone: the query values a pattern names (`/login?screen=:startsAt`) are no part of the address it answers.
                let path = r.pattern.split_once('?').map_or(r.pattern.as_str(), |(path, _)| path);
                let pattern = path
                    .split('/')
                    .map(|segment| {
                        let optional = segment.strip_prefix(':').is_some_and(|label| {
                            r.params.iter().any(|(name, ty)| name == label && ty.trim_end().ends_with('?'))
                        });
                        if optional { format!("{segment}?") } else { segment.to_string() }
                    })
                    .collect::<Vec<_>>()
                    .join("/");
                (r.name, pattern)
            })
            .collect(),
    )
}

/// The chunks each route's page asks for with its entry (`route-chunks.json`, which `bloom build web` writes beside its modules:
/// `{ "<case>": ["/chunk-….js", …] }`), by the route's pattern.
fn route_chunks(package: &Package) -> Vec<(String, Vec<String>)> {
    let Some(table) = std::fs::read_to_string(package.dot().join("build-dom/route-chunks.json"))
        .ok()
        .and_then(|text| crate::json::parse(&text).ok())
    else {
        return Vec::new();
    };
    case_patterns(&package.root)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|(case, pattern)| {
            let hrefs: Vec<String> =
                table.get(&case).as_array().iter().filter_map(Value::as_str).map(str::to_string).collect();
            (!hrefs.is_empty()).then_some((pattern, hrefs))
        })
        .collect()
}

/// Read only named JSON files of the package, including after resolving links. These public parts
/// are embedded in the Worker. Neither the file nor the request is used by the Worker at run time.
fn static_document(root: &Path, file: &str) -> Result<Value, String> {
    let path = root.join(file).canonicalize().map_err(|e| e.to_string())?;
    let package = root.canonicalize().map_err(|e| e.to_string())?;
    if !path.starts_with(&package)
        || path.starts_with(package.join("public"))
        || !path.is_file()
        || path.extension().is_none_or(|ext| ext != "json")
    {
        return Err("expected a JSON file in the package, outside public/".into());
    }
    let source = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    let document = crate::json::parse(&source)?;
    let Value::Object(fields) = &document else {
        return Err("a static document is a JSON object".into());
    };
    for (name, value) in fields {
        match (name.as_str(), value) {
            ("body" | "noscript", Value::String(html)) if !html.trim().is_empty() => {}
            ("lang", Value::String(tag))
                if (1..=35).contains(&tag.len())
                    && tag.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-') => {}
            ("structuredData", Value::Object(data)) if !data.is_empty() => {}
            ("structuredData", Value::Array(list))
                if !list.is_empty()
                    && list.iter().all(|row| matches!(row, Value::Object(data) if !data.is_empty())) => {}
            _ => {
                return Err(format!(
                    "invalid `{name}`: use body or noscript HTML, lang, or structuredData (a JSON-LD object or a list of them)"
                ));
            }
        }
    }
    if fields.keys().all(|name| name == "lang") {
        return Err("a static document needs body, noscript or structuredData".into());
    }
    Ok(document)
}

/// Writes the Worker of `package`'s web build (served from `base`, `dev` a development build), with its `web.pages` bundled into the
/// build; its path. A page at an address a route of the app has is an error: the app's route table never claims a page's address.
pub fn write_worker(package: &Package, base: &str, dev: bool) -> Result<PathBuf, String> {
    let manifest = package.root.join("bloom.json");
    let settings = match std::fs::read_to_string(&manifest) {
        Ok(source) => web_settings(&source).map_err(|e| format!("{}: web: {e}", manifest.display()))?,
        Err(_) => WebSettings::default(),
    };
    let target = path(&package.dot());
    let routes = route_patterns(&package.root);
    let routed = |address: &str| {
        routes.iter().flatten().any(|pattern| pattern.trim_end_matches('/') == address.trim_end_matches('/'))
    };
    if let Some((address, file)) = settings.pages.iter().find(|(address, _)| routed(address)) {
        return Err(format!(
            "{}: web.pages[\"{address}\"] ({file}): a route of the app answers `{address}`; a page of its own takes an address no route has",
            manifest.display()
        ));
    }
    let mut documents = Vec::new();
    for (address, file) in &settings.static_documents {
        let context = || format!("web.staticDocuments[\"{address}\"] ({file})");
        if routes.is_some() && !routed(address) {
            return Err(format!("{}: no fixed app route answers this address", context()));
        }
        let parts = static_document(&package.root, file).map_err(|e| format!("{}: {e}", context()))?;
        documents.push(Value::Array(vec![address.as_str().into(), parts]));
    }
    let dist = package.dot().join("dist").join("web");
    let pages = crate::dom::pages::bundle(package, &settings.pages, &dist, base, dev)?;
    std::fs::create_dir_all(target.parent().expect("a folder"))
        .map_err(|e| format!("{}: {e}", target.display()))?;
    let mut worker = config(&settings, routes, &route_chunks(package), &pages);
    if !documents.is_empty()
        && let Value::Object(options) = &mut worker
    {
        options.insert("staticDocuments".into(), Value::Array(documents));
    }
    std::fs::write(&target, source(&worker)).map_err(|e| format!("{}: {e}", target.display()))?;
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;
    use bloom_lang::layout::Documents;

    #[test]
    fn the_worker_is_the_source_with_the_settings_written_in() {
        let settings = WebSettings {
            documents: Some(Documents {
                origin: "https://api.example.com".into(),
                host: Some("example.com".into()),
            }),
            redirects: vec![("/post/[id]".into(), "/p/[id]".into())],
            not_found: vec!["/clips".into()],
            noindex: vec!["/[...rest]".into()],
            noindex_nofollow: false,
            security: None,
            pages: Vec::new(),
            static_documents: Vec::new(),
            host_redirects: vec![("www.example.com".into(), "example.com".into())],
            headers: vec![(
                "/sdk/[...rest]".into(),
                vec![("Access-Control-Allow-Origin".into(), "*".into())],
            )],
        };
        let worker = source(&config(&settings, Some(vec!["/".into(), "/p/:id".into()]), &[], &[]));
        assert!(!worker.contains("bloom:test-only"));
        assert!(worker.trim_end().ends_with(
            "export default createWorker({\"documents\":{\"host\":\"example.com\",\"origin\":\"https://api.example.com\"},\"headers\":[[\"/sdk/[...rest]\",[[\"Access-Control-Allow-Origin\",\"*\"]]]],\"hostRedirects\":[[\"www.example.com\",\"example.com\"]],\"noindex\":[\"/[...rest]\"],\"notFound\":[\"/clips\"],\"pages\":[],\"redirects\":[[\"/post/[id]\",\"/p/[id]\"]],\"routeChunks\":[],\"routes\":[\"/\",\"/p/:id\"],\"security\":null});"
        ), "{}", &worker[worker.len().saturating_sub(300)..]);
        assert!(worker.contains("function createWorker(config)"));
    }

    #[test]
    fn page_links_are_followed_by_default_and_the_worker_can_opt_out() {
        let settings = web_settings(r#"{"web":{"noindex":{"paths":["/account"],"follow":false}}}"#).unwrap();
        let worker = source(&config(&settings, None, &[], &[]));
        assert!(worker.contains(r#""noindex":{"follow":false,"paths":["/account"]}"#));
    }

    #[test]
    fn the_security_settings_are_written_in() {
        let settings = WebSettings {
            security: Some(bloom_lang::layout::WebSecurity {
                sensitive: true,
                web_assembly: true,
                trusted_types: true,
                embeds: vec!["/embed/[id]".into()],
                sources: vec![("connect-src".into(), vec!["https://api.oxy.so".into()])],
                routes: vec![(
                    "/authorize".into(),
                    bloom_lang::layout::RouteSecurity {
                        sensitive: Some(true),
                        sources: vec![("connect-src".into(), vec!["https://auth.example.com".into()])],
                        ..Default::default()
                    },
                )],
            }),
            ..WebSettings::default()
        };
        let worker = source(&config(&settings, None, &[], &[]));
        assert!(worker.contains(
            "\"security\":{\"embeds\":[\"/embed/[id]\"],\"routes\":[[\"/authorize\",{\"appSources\":true,\"sensitive\":true,\"sources\":[[\"connect-src\",[\"https://auth.example.com\"]]],\"trustedTypes\":null,\"webAssembly\":null}]],\"sensitive\":true,\"sources\":[[\"connect-src\",[\"https://api.oxy.so\"]]],\"trustedTypes\":true,\"webAssembly\":true}"
        ), "{}", &worker[worker.len().saturating_sub(500)..]);
    }

    #[test]
    fn an_app_without_settings_or_routes_is_one_page() {
        let worker = source(&config(&WebSettings::default(), None, &[], &[]));
        assert!(worker.contains(
            "createWorker({\"documents\":null,\"headers\":[],\"hostRedirects\":[],\"noindex\":[],\"notFound\":[],\"pages\":[],\"redirects\":[],\"routeChunks\":[],\"routes\":null,\"security\":null});"
        ));
    }
}
