//! Home-screen widgets on Android (docs/home-screen-widgets.mdx): what `bloom.json`'s `app.widgets` becomes in the
//! Gradle project.
//!
//! The views and data functions are the `Widgets` module's (`widgets/`), compiled by the Kotlin backend like any
//! module, its views against the Glance subset of the runtime (`runtime/android/so/oxy/bloom/widget/`). This file
//! writes what the declaration adds around them:
//!
//! - `<namespace>/widgets/BloomAppWidgets.kt`: per data function a `BloomWidgetGroup` (its read, its schedule, its
//!   rotation) with its refresh and advance workers, and per widget its `GlanceAppWidget` (the view called with its
//!   entry and size) and its `GlanceAppWidgetReceiver`;
//! - the manifest's `<receiver>`s, each with its `appwidget-provider` (`res/xml/bloom_widget_<name>.xml`: sizes,
//!   resize range, cells, description, preview);
//! - the picker's strings in every locale the app's catalogs carry (`values-<lang>/bloom_widgets.xml`).

use std::collections::BTreeMap;
use std::fmt::Write as _;

use bloom_lang::ast::{ItemKind, TypeKind};
use bloom_lang::package::{AppSettings, WidgetSettings};

use crate::{Module, Problem, Program, SourceFile};

/// Jetpack Glance's newest stable release (1.2 never left its candidates).
pub const GLANCE: &str = "1.1.1";
/// WorkManager (its coroutine worker is in `work-runtime` since 2.9), which Glance runs on: the app's refresh and rotation jobs.
pub const WORK: &str = "2.12.0";

/// The program's widget module, when the app declares widgets.
pub fn module(program: &Program) -> Option<&Module> {
    if program.app.widgets.is_empty() {
        return None;
    }
    program.modules.iter().find(|m| !m.std && m.name == bloom_lang::widgets::MODULE)
}

fn problem(
    file: &std::path::Path,
    span: bloom_lang::Span,
    source: &str,
    mut d: bloom_lang::Diagnostic,
) -> Problem {
    d.render(source, &file.to_string_lossy());
    Problem { file: file.to_path_buf(), span, message: d.rendered }
}

fn manifest_problem(root: &std::path::Path, message: String) -> Problem {
    Problem { file: bloom_lang::modules::manifest_path(root), span: bloom_lang::Span::default(), message }
}

/// What the app's widgets get wrong: a view of `widgets/` outside the subset, or a declaration whose view or data
/// function is not there in the shape a widget needs.
pub fn problems(modules: &[Module], app: &AppSettings, root: &std::path::Path) -> Vec<Problem> {
    let mut out = Vec::new();
    if app.widgets.is_empty() {
        return out;
    }
    let Some(module) = modules.iter().find(|m| !m.std && m.name == bloom_lang::widgets::MODULE) else {
        out.push(manifest_problem(
            root,
            "B0863: bloom.json declares widgets, and the package has no `widgets/` folder\n  help: a widget's view and data function are the `Widgets` module's: put them in `widgets/*.bloom`".into(),
        ));
        return out;
    };
    let views = bloom_lang::widgets::module_views(module.files.iter().map(|f| &f.ast));
    for file in &module.files {
        for d in bloom_lang::widgets::check_file(&file.ast, &views) {
            out.push(problem(&file.path, d.span, &file.source, d));
        }
    }
    for widget in &app.widgets {
        match find_view(module, &widget.view) {
            None => out.push(manifest_problem(
                root,
                format!(
                    "B0863: the widget `{}` draws `{}`, which `widgets/` does not declare\n  help: declare `public struct {}: View` in widgets/, its props `entry` and any of `width`, `height`, `tick`, `fontScale`",
                    widget.name, widget.view, widget.view
                ),
            )),
            Some((file, view)) => {
                for (name, span) in bloom_lang::widgets::unfit_props(view) {
                    let d = bloom_lang::Diagnostic::error(
                        "B0863",
                        span,
                        format!("the widget view `{}` takes `{name}`, which no widget passes", widget.view),
                    )
                    .label("a widget passes `entry`, `width`, `height`, `tick` and `fontScale`")
                    .help(format!("give `{name}` a default, or read it from the entry"));
                    out.push(problem(&file.path, span, &file.source, d));
                }
                if !view.params.iter().flatten().any(|p| p.name.name == "entry") {
                    let d = bloom_lang::Diagnostic::error(
                        "B0863",
                        view.name.span,
                        format!("the widget view `{}` takes no `entry`", widget.view),
                    )
                    .help(format!("add `let entry: T?`, where `T` is what `{}` returns", widget.data));
                    out.push(problem(&file.path, view.name.span, &file.source, d));
                }
            }
        }
        match find_data(module, &widget.data) {
            None => out.push(manifest_problem(
                root,
                format!(
                    "B0863: the widget `{}` reads `{}`, which `widgets/` does not declare\n  help: declare `public func {}() async throws -> T` in widgets/, `T` a `Codable` struct",
                    widget.name, widget.data, widget.data
                ),
            )),
            Some((file, f)) => {
                let entry = f.ret.as_ref().and_then(|t| match &t.kind {
                    TypeKind::Named { name, args, .. } if args.is_empty() => Some(name.name.clone()),
                    _ => None,
                });
                if !f.is_async || !f.params.is_empty() || entry.is_none() {
                    let d = bloom_lang::Diagnostic::error(
                        "B0863",
                        f.name.span,
                        format!("`{}` is not a widget's data function", widget.data),
                    )
                    .label("a widget's entry comes from an `async` function with no parameters returning a `Codable` struct")
                    .help(format!("write `public func {}() async throws -> {}Entry`", widget.data, widget.name));
                    out.push(problem(&file.path, f.name.span, &file.source, d));
                }
            }
        }
    }
    out
}

fn find_view<'m>(module: &'m Module, name: &str) -> Option<(&'m SourceFile, &'m bloom_lang::ast::ViewDecl)> {
    module.files.iter().find_map(|f| {
        f.ast.items.iter().find_map(|i| match &i.kind {
            ItemKind::View(v) if v.name.name == name => Some((f, v)),
            _ => None,
        })
    })
}

fn find_data<'m>(module: &'m Module, name: &str) -> Option<(&'m SourceFile, &'m bloom_lang::ast::FnDecl)> {
    module.files.iter().find_map(|f| {
        f.ast.items.iter().find_map(|i| match &i.kind {
            ItemKind::Fn(d) if d.name.name == name => Some((f, d)),
            _ => None,
        })
    })
}

/// The Kotlin package of the module that declares the type `name`, the widget module's first.
fn type_package(program: &Program, name: &str) -> Option<String> {
    let declares = |m: &&Module| {
        m.files.iter().any(|f| {
            f.ast.items.iter().any(|i| match &i.kind {
                ItemKind::Struct(s) => s.name.name == name,
                ItemKind::Enum(e) => e.name.name == name,
                _ => false,
            })
        })
    };
    let own =
        program.modules.iter().filter(|m| !m.std && m.name == bloom_lang::widgets::MODULE).find(declares);
    own.or_else(|| program.modules.iter().filter(|m| !m.std).find(declares))
        .map(|m| crate::kotlin::package_of(&program.name, &m.name))
}

/// A data function's widgets, in the order bloom.json lists them.
fn groups(widgets: &[WidgetSettings]) -> Vec<(&str, Vec<&WidgetSettings>)> {
    let mut out: Vec<(&str, Vec<&WidgetSettings>)> = Vec::new();
    for w in widgets {
        match out.iter_mut().find(|(data, _)| *data == w.data) {
            Some((_, list)) => list.push(w),
            None => out.push((w.data.as_str(), vec![w])),
        }
    }
    out
}

/// `trendsWidgetData` → `TrendsWidgetData`: a group's class names.
fn pascal(name: &str) -> String {
    let mut chars = name.chars();
    chars.next().map(|c| c.to_ascii_uppercase().to_string() + chars.as_str()).unwrap_or_default()
}

/// The props the view takes of those a widget passes, as Kotlin arguments.
fn view_args(view: &bloom_lang::ast::ViewDecl) -> Vec<String> {
    let mut args = Vec::new();
    for p in view.params.iter().flatten() {
        let value = match p.name.name.as_str() {
            "entry" => "value",
            "width" => "width",
            "height" => "height",
            "tick" => "tick",
            "fontScale" => "fontScale",
            _ => continue,
        };
        args.push(format!("{} = {value}", p.name.name));
    }
    args
}

/// Android identifies a placed widget by its package and receiver class. A
/// migrated app can preserve the original component while changing its view.
pub(crate) fn receiver_name(w: &WidgetSettings, namespace: &str) -> String {
    w.android_receiver.clone().unwrap_or_else(|| format!("{namespace}.widgets.{}WidgetReceiver", w.name))
}

/// Package and class segments are validated in the manifest reader. Kotlin
/// keywords still need quoting in source, whereas the XML uses the raw name.
fn qualified(name: &str) -> String {
    name.split('.')
        .map(|s| if s.bytes().all(|c| c == b'_') { format!("`{s}`") } else { crate::kotlin::kw(s) })
        .collect::<Vec<_>>()
        .join(".")
}

fn receiver_class(class: &str, base: &str, widget: &str, group: &str) -> String {
    format!(
        "class {class} : {base}() {{\n  override val glanceAppWidget get() = {widget}()\n  override val group get() = {group}\n}}\n"
    )
}

/// A receiver with a published Android name can belong to a different package
/// from the app. Keep the file in the generated folder that a rebuild cleans.
pub(crate) fn receiver_file(w: &WidgetSettings, namespace: &str) -> Option<String> {
    let (package, class) = w.android_receiver.as_deref()?.rsplit_once('.')?;
    let package = qualified(package);
    let widget = format!("{namespace}.widgets.{}Widget", w.name);
    let group = format!("{namespace}.widgets.{}Group", pascal(&w.data));
    let receiver =
        receiver_class(&qualified(class), "so.oxy.bloom.widget.BloomWidgetReceiver", &widget, &group);
    Some(format!(
        "// Generated by bloom-native from app.widgets. Do not edit.\npackage {package}\n\n{receiver}"
    ))
}

/// `<namespace>/widgets/BloomAppWidgets.kt`.
pub fn glue(program: &Program, namespace: &str) -> Option<String> {
    let module = module(program)?;
    let widgets_package = crate::kotlin::package_of(&program.name, &module.name);
    let preset_default = program.app.color_preset.clone().unwrap_or_else(|| "blue".into());
    let mut out = String::new();
    let _ = writeln!(
        out,
        "// Generated by bloom-native from bloom.json's app.widgets (docs/home-screen-widgets.mdx). Do not edit.\n@file:Suppress(\"unused\", \"RedundantSuppression\")\n\npackage {namespace}.widgets\n\nimport android.content.Context\nimport androidx.compose.runtime.Composable\nimport androidx.compose.runtime.remember\nimport androidx.work.WorkerParameters\nimport so.oxy.bloom.widget.BloomGlanceWidget\nimport so.oxy.bloom.widget.BloomWidgetAdvanceWorker\nimport so.oxy.bloom.widget.BloomWidgetGroup\nimport so.oxy.bloom.widget.BloomWidgetReceiver\nimport so.oxy.bloom.widget.BloomWidgetRefreshWorker\n"
    );
    for (data, list) in groups(&program.app.widgets) {
        let group = format!("{}Group", pascal(data));
        let Some((_, f)) = find_data(module, data) else { continue };
        let Some(entry) = f.ret.as_ref().and_then(|t| match &t.kind {
            TypeKind::Named { name, .. } => Some(name.name.clone()),
            _ => None,
        }) else {
            continue;
        };
        let entry_package = type_package(program, &entry).unwrap_or_else(|| widgets_package.clone());
        let codec = format!("{entry_package}.{entry}__self");
        // The group reads as often as its most eager widget asks, and steps as its rotation does.
        let refresh = list.iter().map(|w| w.refresh_minutes()).min().unwrap_or(30);
        let rotate = list.iter().filter_map(|w| w.rotate).min().unwrap_or(0);
        let receivers: Vec<String> = list
            .iter()
            .map(|w| {
                let name = w
                    .android_receiver
                    .as_deref()
                    .map(qualified)
                    .unwrap_or_else(|| format!("{}WidgetReceiver", w.name));
                format!("{name}::class.java")
            })
            .collect();
        let widgets: Vec<String> = list.iter().map(|w| format!("{}Widget()", w.name)).collect();
        let _ = writeln!(
            out,
            "/** `{data}`'s entry: read every {refresh} minutes{}, drawn by {}. */\nobject {group} : BloomWidgetGroup(key = \"{data}\", refreshMinutes = {refresh}L, rotateSeconds = {rotate}L) {{\n  override val receivers get() = listOf({})\n  override fun widgets() = listOf({})\n  override val refreshWorker get() = {group}RefreshWorker::class.java\n  override val advanceWorker get() = {group}AdvanceWorker::class.java\n  override suspend fun load(): String = so.oxy.bloom.std.JSON__encode({codec}, {widgets_package}.{data}())\n  fun decode(json: String?): {entry_package}.{entry}? = json?.let {{ so.oxy.bloom.std.bloomTry {{ so.oxy.bloom.std.JSON__decode({codec}, it) }} }}\n}}\n\nclass {group}RefreshWorker(context: Context, parameters: WorkerParameters) : BloomWidgetRefreshWorker(context, parameters) {{\n  override val group get() = {group}\n}}\n\nclass {group}AdvanceWorker(context: Context, parameters: WorkerParameters) : BloomWidgetAdvanceWorker(context, parameters) {{\n  override val group get() = {group}\n}}\n",
            if rotate > 0 { format!(", stepped every {rotate} seconds") } else { String::new() },
            list.iter().map(|w| format!("`{}`", w.name)).collect::<Vec<_>>().join(", "),
            receivers.join(", "),
            widgets.join(", "),
        );
        for w in list {
            let Some((_, view)) = find_view(module, &w.view) else { continue };
            let args = view_args(view).join(", ");
            let preset = w.color_preset.clone().unwrap_or_else(|| preset_default.clone());
            let _ = writeln!(
                out,
                "/** The widget `{name}`: `{view}` drawn from `{data}`'s entry. */\nclass {name}Widget : BloomGlanceWidget() {{\n  override val group get() = {group}\n  override val colorPreset = \"{preset}\"\n  override val dynamicColors = {dynamic}\n\n  @Composable\n  override fun Content(entry: String?, width: Double, height: Double, tick: Long, fontScale: Double) {{\n    val value = remember(entry) {{ {group}.decode(entry) }}\n    {widgets_package}.{view}({args})\n  }}\n}}\n",
                name = w.name,
                view = w.view,
                dynamic = w.dynamic_colors,
            );
            if w.android_receiver.is_none() {
                let class = format!("{}WidgetReceiver", w.name);
                let widget = format!("{}Widget", w.name);
                let _ = writeln!(out, "{}", receiver_class(&class, "BloomWidgetReceiver", &widget, &group));
            }
        }
    }
    Some(out)
}

/// The resource name of a widget's provider info and strings: `TrendsList` → `bloom_widget_trends_list`.
pub fn resource_name(widget: &WidgetSettings) -> String {
    let mut out = String::from("bloom_widget_");
    for (i, c) in widget.name.chars().enumerate() {
        if c.is_ascii_uppercase() {
            if i > 0 {
                out.push('_');
            }
            out.push(c.to_ascii_lowercase());
        } else {
            out.push(c);
        }
    }
    out
}

/// `res/xml/<resource>.xml`: the widget as the launcher's picker reads it.
pub fn provider_info(widget: &WidgetSettings) -> String {
    let res = resource_name(widget);
    let (cells_w, cells_h) = widget.cells();
    let (min_w, min_h) = widget.min_size();
    let mut attrs = vec![
        "android:initialLayout=\"@layout/glance_default_loading_layout\"".to_string(),
        format!("android:minWidth=\"{min_w}dp\""),
        format!("android:minHeight=\"{min_h}dp\""),
        format!("android:targetCellWidth=\"{cells_w}\""),
        format!("android:targetCellHeight=\"{cells_h}\""),
    ];
    if widget.description.is_some() {
        attrs.push(format!("android:description=\"@string/{res}_description\""));
    }
    if widget.resizable {
        let (rw, rh) = widget.min_resize.unwrap_or((min_w, min_h));
        attrs.push(format!("android:minResizeWidth=\"{rw}dp\""));
        attrs.push(format!("android:minResizeHeight=\"{rh}dp\""));
        if let Some((mw, mh)) = widget.max_resize {
            attrs.push(format!("android:maxResizeWidth=\"{mw}dp\""));
            attrs.push(format!("android:maxResizeHeight=\"{mh}dp\""));
        }
        attrs.push("android:resizeMode=\"horizontal|vertical\"".into());
    } else {
        attrs.push("android:resizeMode=\"none\"".into());
    }
    if widget.preview.is_some() {
        attrs.push(format!("android:previewImage=\"@drawable/{res}_preview\""));
    }
    // The schedule is WorkManager's (`refresh:`): the system's own update alarm stays off.
    attrs.push("android:updatePeriodMillis=\"0\"".into());
    attrs.push("android:widgetCategory=\"home_screen\"".into());
    format!(
        "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!-- Generated by bloom-native from bloom.json's widget `{}`. Do not edit. -->\n<appwidget-provider xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    {} />\n",
        widget.name,
        attrs.join("\n    ")
    )
}

/// The manifest's providers, one per widget. Each is bound through the system's AppWidgetManager (not exported),
/// left out where Glance cannot draw (`glance_appwidget_available`), and drawn again after a language change.
pub fn manifest_receivers(app: &AppSettings, namespace: &str) -> String {
    let mut out = String::new();
    for w in &app.widgets {
        let res = resource_name(w);
        let _ = write!(
            out,
            "    <receiver android:name=\"{}\" android:enabled=\"@bool/glance_appwidget_available\" android:exported=\"false\" android:label=\"@string/{res}_label\">\n      <intent-filter>\n        <action android:name=\"android.appwidget.action.APPWIDGET_UPDATE\" />\n        <action android:name=\"android.intent.action.LOCALE_CHANGED\" />\n      </intent-filter>\n      <meta-data android:name=\"android.appwidget.provider\" android:resource=\"@xml/{res}\" />\n    </receiver>\n",
            receiver_name(w, namespace)
        );
    }
    out
}

/// A key's text in a catalog (`locales/<lang>.json`'s Bloom form): a flat key, or the path of its dotted parts.
fn catalog_text(catalog: &bloom_lang::jsonc::Json, key: &str) -> Option<String> {
    if let Some(text) = catalog.get(key).and_then(|v| v.as_str()) {
        return Some(text.to_string());
    }
    let mut at = catalog;
    for part in key.split('.') {
        at = at.get(part)?;
    }
    at.as_str().map(str::to_string)
}

/// Text for an Android string resource.
fn resource_text(text: &str) -> String {
    let escaped = text
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('\\', "\\\\")
        .replace('\'', "\\'")
        .replace('"', "\\\"");
    if escaped.starts_with('@') || escaped.starts_with('?') { format!("\\{escaped}") } else { escaped }
}

/// The picker's strings by resource folder (`values`, `values-es`, `values-zh`): each widget's label and description
/// in each locale whose catalog has them, English the default. A key no catalog has is its own text.
pub fn strings(app: &AppSettings, catalogs: &[(String, String)]) -> BTreeMap<String, String> {
    let parsed: Vec<(String, bloom_lang::jsonc::Json)> = catalogs
        .iter()
        .filter_map(|(locale, text)| Some((locale.clone(), bloom_lang::jsonc::parse(text).ok()?)))
        .collect();
    let english = parsed.iter().find(|(l, _)| l == "en").or_else(|| parsed.first());
    let mut out = BTreeMap::new();
    let mut folder = |name: String, catalog: Option<&bloom_lang::jsonc::Json>, fallback: bool| {
        let mut body = String::new();
        for w in &app.widgets {
            let res = resource_name(w);
            let keys = [("label", Some(&w.label)), ("description", w.description.as_ref())];
            for (what, key) in keys {
                let Some(key) = key else { continue };
                let text =
                    catalog.and_then(|c| catalog_text(c, key)).or_else(|| fallback.then(|| key.clone()));
                if let Some(text) = text {
                    let _ =
                        writeln!(body, "  <string name=\"{res}_{what}\">{}</string>", resource_text(&text));
                }
            }
        }
        if !body.is_empty() {
            out.insert(name, format!("<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!-- Generated by bloom-native from bloom.json's widgets and the app's catalogs. Do not edit. -->\n<resources>\n{body}</resources>\n"));
        }
    };
    folder("values".into(), english.map(|(_, c)| c), true);
    for (locale, catalog) in &parsed {
        if Some(locale) == english.map(|(l, _)| l) {
            continue;
        }
        // Android's folder for a BCP 47 tag: `pt-BR` is `values-b+pt+BR`, `es` is `values-es`.
        let name = if locale.contains('-') {
            format!("values-b+{}", locale.replace('-', "+"))
        } else {
            format!("values-{locale}")
        };
        folder(name, Some(catalog), false);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn widget(name: &str) -> WidgetSettings {
        WidgetSettings {
            name: name.into(),
            view: format!("{name}View"),
            data: "trendsData".into(),
            label: "widgets.trends.label".into(),
            description: Some("widgets.trends.description".into()),
            cells: Some((4, 3)),
            min_resize: Some((110, 72)),
            max_resize: Some((320, 320)),
            resizable: true,
            dynamic_colors: true,
            ..Default::default()
        }
    }

    #[test]
    fn a_widget_is_a_provider_of_its_sizes() {
        let xml = provider_info(&widget("TrendsList"));
        assert_eq!(
            xml,
            "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!-- Generated by bloom-native from bloom.json's widget `TrendsList`. Do not edit. -->\n<appwidget-provider xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    android:initialLayout=\"@layout/glance_default_loading_layout\"\n    android:minWidth=\"250dp\"\n    android:minHeight=\"180dp\"\n    android:targetCellWidth=\"4\"\n    android:targetCellHeight=\"3\"\n    android:description=\"@string/bloom_widget_trends_list_description\"\n    android:minResizeWidth=\"110dp\"\n    android:minResizeHeight=\"72dp\"\n    android:maxResizeWidth=\"320dp\"\n    android:maxResizeHeight=\"320dp\"\n    android:resizeMode=\"horizontal|vertical\"\n    android:updatePeriodMillis=\"0\"\n    android:widgetCategory=\"home_screen\" />\n"
        );
        let fixed = WidgetSettings { resizable: false, description: None, ..widget("Card") };
        let xml = provider_info(&fixed);
        assert!(
            xml.contains("android:resizeMode=\"none\"")
                && !xml.contains("minResizeWidth")
                && !xml.contains("description"),
            "{xml}"
        );
    }

    #[test]
    fn each_widget_is_a_receiver_bound_by_the_system() {
        let app =
            AppSettings { widgets: vec![widget("TrendsList"), widget("TrendsCard")], ..Default::default() };
        let receivers = manifest_receivers(&app, "org.mention.app");
        assert!(receivers.starts_with("    <receiver android:name=\"org.mention.app.widgets.TrendsListWidgetReceiver\" android:enabled=\"@bool/glance_appwidget_available\" android:exported=\"false\" android:label=\"@string/bloom_widget_trends_list_label\">\n"), "{receivers}");
        assert!(receivers.contains("<action android:name=\"android.intent.action.LOCALE_CHANGED\" />"));
        assert!(receivers.contains("<meta-data android:name=\"android.appwidget.provider\" android:resource=\"@xml/bloom_widget_trends_card\" />"));
        assert_eq!(receivers.matches("<receiver ").count(), 2);
    }

    #[test]
    fn the_pickers_strings_come_from_every_catalog() {
        let app = AppSettings { widgets: vec![widget("TrendsList")], ..Default::default() };
        let catalogs = vec![
            ("en".to_string(), r#"{ "widgets.trends.label": "Trending list", "widgets.trends.description": "What's moving & why" }"#.to_string()),
            ("es".to_string(), r#"{ "widgets": { "trends": { "label": "Lista de tendencias" } } }"#.to_string()),
            ("pt-BR".to_string(), r#"{ "widgets.trends.label": "Tendências" }"#.to_string()),
        ];
        let out = strings(&app, &catalogs);
        assert_eq!(
            out["values"],
            "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!-- Generated by bloom-native from bloom.json's widgets and the app's catalogs. Do not edit. -->\n<resources>\n  <string name=\"bloom_widget_trends_list_label\">Trending list</string>\n  <string name=\"bloom_widget_trends_list_description\">What\\'s moving &amp; why</string>\n</resources>\n"
        );
        // A locale that lacks a key leaves it to the default's.
        assert!(
            out["values-es"]
                .contains("<string name=\"bloom_widget_trends_list_label\">Lista de tendencias</string>")
        );
        assert!(!out["values-es"].contains("_description"));
        assert!(out["values-b+pt+BR"].contains("Tendências"));
    }

    #[test]
    fn widgets_sharing_a_data_function_share_a_group() {
        let a = widget("TrendsList");
        let b = WidgetSettings { refresh: Some(15), ..widget("TrendsCard") };
        let c = WidgetSettings { data: "postsData".into(), rotate: Some(30), ..widget("Posts") };
        let list = [a, b, c];
        let grouped = groups(&list);
        let names: Vec<(&str, Vec<&str>)> =
            grouped.iter().map(|(d, ws)| (*d, ws.iter().map(|w| w.name.as_str()).collect())).collect();
        assert_eq!(names, [("trendsData", vec!["TrendsList", "TrendsCard"]), ("postsData", vec!["Posts"])]);
        assert_eq!(resource_name(&list[0]), "bloom_widget_trends_list");
    }
}
