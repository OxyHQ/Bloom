//! The Gradle project around the kotlin-compose output: an app module with the emitted
//! sources, Bloom's Kotlin runtime (`runtime/android/`), and an activity that sets the
//! package's `App` view as its content. Compose Foundation only (no Material), R8 on, and
//! `profileinstaller` so the Compose libraries' baseline profiles are installed with the app.

use std::path::Path;

use crate::Program;

/// The runtime's sources, embedded so the binary writes a complete project.
/// Whether the runtime's own Kotlin (not `TokenTypes.kt`, which declares what it lacks) declares the class, object,
/// interface or type alias `name`.
pub(crate) fn runtime_declares(name: &str) -> bool {
    static DECLARED: std::sync::OnceLock<std::collections::HashSet<&'static str>> =
        std::sync::OnceLock::new();
    DECLARED
        .get_or_init(|| {
            let files =
                RUNTIME.iter().copied().chain(STD_RUNTIME.iter().map(|(_, path, text)| (*path, *text)));
            let mut names = std::collections::HashSet::new();
            for (_, text) in files {
                for line in text.lines().map(str::trim_start) {
                    if line.starts_with("//") || line.starts_with('*') {
                        continue;
                    }
                    let words: Vec<&'static str> = line
                        .split(|c: char| !c.is_alphanumeric() && c != '_')
                        .filter(|w| !w.is_empty())
                        .collect();
                    for w in words.windows(2) {
                        if matches!(w[0], "class" | "object" | "interface" | "typealias") {
                            names.insert(w[1]);
                        }
                    }
                }
            }
            names
        })
        .contains(name)
}

/// Whether the runtime's class or object `class` has a member `member` (an enum entry, or a `val`/`fun` in its body): a token's
/// constant (`Corner.panel`) the emitter may write only where it exists.
pub(crate) fn runtime_member(class: &str, member: &str) -> bool {
    let files = RUNTIME.iter().copied().chain(STD_RUNTIME.iter().map(|(_, path, text)| (*path, *text)));
    for (_, text) in files {
        for head in [
            format!("class {class} "),
            format!("class {class}("),
            format!("class {class}{{"),
            format!("object {class} "),
        ] {
            let Some(at) = text.find(&head) else { continue };
            let Some(open) = text[at..].find('{').map(|o| at + o) else { continue };
            let mut depth = 0usize;
            let mut end = text.len();
            for (i, c) in text[open..].char_indices() {
                match c {
                    '{' => depth += 1,
                    '}' => {
                        depth -= 1;
                        if depth == 0 {
                            end = open + i;
                            break;
                        }
                    }
                    _ => {}
                }
            }
            let body = &text[open + 1..end];
            let words: Vec<&str> = body
                .split(|c: char| !c.is_alphanumeric() && c != '_' && c != '`')
                .filter(|w| !w.is_empty())
                .collect();
            let entries = body.split(';').next().unwrap_or_default();
            let entry = entries.split(',').any(|e| {
                e.trim().trim_matches('`').split(|c: char| !c.is_alphanumeric() && c != '_').next()
                    == Some(member)
            });
            if entry
                || words
                    .windows(2)
                    .any(|w| matches!(w[0], "val" | "var" | "fun") && w[1].trim_matches('`') == member)
            {
                return true;
            }
        }
    }
    false
}

/// Every Kotlin file the backend may write beside an app's: the runtime, the standard library's, the glass engine's and a
/// widget's (Glance), whose functions an emitted call may name.
fn runtime_texts() -> impl Iterator<Item = &'static str> {
    RUNTIME
        .iter()
        .chain(ENGINE.iter())
        .chain(WIDGET_RUNTIME.iter())
        .chain(THEME_ENGINE.iter())
        .map(|(_, text)| *text)
        .chain(STD_RUNTIME.iter().map(|(_, _, text)| *text))
}

/// Whether the runtime declares a function `name` (`fun Modifier.bloomRing(`, `fun bloomTake(`): what a generic modifier call
/// names must exist, or kotlinc fails an app that `bloom check --platform android` passed.
pub(crate) fn runtime_function(name: &str) -> bool {
    let (dotted, bare) = (format!(".{name}("), format!("fun {name}("));
    runtime_texts().any(|text| {
        text.contains(&bare)
            || text
                .match_indices(&dotted)
                .any(|(at, _)| text[..at].rsplit('\n').next().is_some_and(|line| line.contains("fun ")))
    })
}

/// Whether some overload of the runtime's top-level `fun name(` takes a view (a parameter of a composable, function or any type): `None`
/// when the runtime has no such function. A node called with a view (`AccordionTrigger(HStack { … })`) whose every overload takes
/// none is reported by `bloom check --platform android`, never left to kotlinc's "Argument type mismatch" in the app's build.
pub(crate) fn runtime_takes_view(name: &str) -> Option<bool> {
    let needle = format!("fun {name}(");
    let mut found = false;
    for text in runtime_texts() {
        for (at, _) in text.match_indices(&needle) {
            // A whole name: not the tail of a longer one (`fun MyAccordionTrigger(`).
            if text[..at].chars().last().is_some_and(|c| c.is_alphanumeric() || c == '_' || c == '.') {
                continue;
            }
            found = true;
            let open = at + needle.len();
            let mut depth = 1;
            let mut end = open;
            for (i, c) in text[open..].char_indices() {
                match c {
                    '(' => depth += 1,
                    ')' => {
                        depth -= 1;
                        if depth == 0 {
                            end = open + i;
                            break;
                        }
                    }
                    _ => {}
                }
            }
            let params = &text[open..end];
            // A composable or function parameter, or one of any type (`Badge(content: Any?)`), takes the lambda a view is written as.
            if params.contains("@Composable") || params.contains("-> Unit") || params.contains(": Any") {
                return Some(true);
            }
        }
    }
    if found { Some(false) } else { None }
}

/// The parameter names of the runtime's top-level function `name` (each overload's, together), or `None` when it has none.
pub(crate) fn runtime_params(name: &str) -> Option<std::collections::HashSet<String>> {
    type Cache =
        std::sync::Mutex<std::collections::HashMap<String, Option<std::collections::HashSet<String>>>>;
    static CACHE: std::sync::OnceLock<Cache> = std::sync::OnceLock::new();
    let cache = CACHE.get_or_init(Default::default);
    if let Some(hit) = cache.lock().unwrap_or_else(|e| e.into_inner()).get(name) {
        return hit.clone();
    }
    let read = read_runtime_params(name);
    cache.lock().unwrap_or_else(|e| e.into_inner()).insert(name.to_string(), read.clone());
    read
}

fn read_runtime_params(name: &str) -> Option<std::collections::HashSet<String>> {
    // `fun Button(` at a line's start or after its annotations and modifiers (`@Composable fun Button(`, `internal fun …`), its type
    // parameters too (`fun <T> Option(`).
    let mut found = false;
    let mut params = std::collections::HashSet::new();
    for text in runtime_texts() {
        let opens: Vec<usize> = text
            .match_indices("fun ")
            .filter(|(at, _)| *at == 0 || matches!(text.as_bytes()[at - 1], b'\n' | b' ' | b'\t'))
            .filter_map(|(at, _)| {
                let mut rest = &text[at + 4..];
                if rest.starts_with('<') {
                    let close = rest.find("> ")?;
                    rest = &rest[close + 2..];
                }
                rest.strip_prefix(name)?.strip_prefix('(').map(|after| text.len() - after.len())
            })
            .collect();
        for open in opens {
            found = true;
            // The parameter list to its closing parenthesis: commas at its own depth split it; brackets, generics, a function
            // type's arrow (`-> Unit`) and string literals in default values do not.
            let mut depth = 1usize;
            let mut current = String::new();
            let mut parts = Vec::new();
            let mut quoted = false;
            let mut previous = ' ';
            // Comments in the list (`// .foreground(c): …`) are not code: dropped before it is read.
            let rest: String = text[open..]
                .lines()
                .take(200)
                .map(|line| match line.find("//") {
                    Some(at) if !line[..at].contains('"') => &line[..at],
                    _ => line,
                })
                .collect::<Vec<_>>()
                .join("\n");
            for c in rest.chars() {
                if quoted {
                    if c == '"' && previous != '\\' {
                        quoted = false;
                    }
                    previous = c;
                    continue;
                }
                match c {
                    '"' => quoted = true,
                    '(' | '<' | '[' | '{' => depth += 1,
                    '>' if previous == '-' => {}
                    ')' | '>' | ']' | '}' => {
                        depth -= 1;
                        if depth == 0 {
                            break;
                        }
                    }
                    ',' if depth == 1 => {
                        parts.push(std::mem::take(&mut current));
                        previous = c;
                        continue;
                    }
                    _ => {}
                }
                if depth == 1 {
                    current.push(c);
                }
                previous = c;
            }
            parts.push(current);
            for part in parts {
                let Some((head, _)) = part.split_once(':') else { continue };
                if let Some(name) = head.split_whitespace().last() {
                    params.insert(name.trim_matches('`').to_string());
                }
            }
        }
    }
    found.then_some(params)
}

/// [`runtime_params`], for the tests.
pub fn runtime_params_of(name: &str) -> Option<std::collections::HashSet<String>> {
    runtime_params(name)
}

/// [`runtime_declares`], for the tests.
pub fn runtime_declares_type(name: &str) -> bool {
    runtime_declares(name)
}

const RUNTIME: &[(&str, &str)] = &[
    ("so/oxy/bloom/std/Std.kt", include_str!("../../../../runtime/android/so/oxy/bloom/std/Std.kt")),
    ("so/oxy/bloom/std/Externs.kt", include_str!("../../../../runtime/android/so/oxy/bloom/std/Externs.kt")),
    (
        "so/oxy/bloom/std/CharacterKinds.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/CharacterKinds.kt"),
    ),
    (
        "so/oxy/bloom/std/EmojiOnly.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/EmojiOnly.kt"),
    ),
    (
        "so/oxy/bloom/std/EmojiTable.generated.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/EmojiTable.generated.kt"),
    ),
    (
        "so/oxy/bloom/std/Platform.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/Platform.kt"),
    ),
    // Whether the app is in front: `AppLifecycle`'s and the media's (`MediaLifecycle`).
    (
        "so/oxy/bloom/std/AppForeground.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/AppForeground.kt"),
    ),
    ("so/oxy/bloom/std/Files.kt", include_str!("../../../../runtime/android/so/oxy/bloom/std/Files.kt")),
    (
        "so/oxy/bloom/std/TimeExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/TimeExterns.kt"),
    ),
    (
        "so/oxy/bloom/std/Builtins.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/Builtins.kt"),
    ),
    ("so/oxy/bloom/std/InPlace.kt", include_str!("../../../../runtime/android/so/oxy/bloom/std/InPlace.kt")),
    (
        "so/oxy/bloom/std/KeyPaths.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/KeyPaths.kt"),
    ),
    ("so/oxy/bloom/std/Tuples.kt", include_str!("../../../../runtime/android/so/oxy/bloom/std/Tuples.kt")),
    (
        "so/oxy/bloom/std/ConcurrencyExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/ConcurrencyExterns.kt"),
    ),
    (
        "so/oxy/bloom/std/MainActor.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/MainActor.kt"),
    ),
    (
        "so/oxy/bloom/std/LocalizationExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/LocalizationExterns.kt"),
    ),
    (
        "so/oxy/bloom/std/MathExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/MathExterns.kt"),
    ),
    (
        "so/oxy/bloom/std/NumberFormatExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/NumberFormatExterns.kt"),
    ),
    ("so/oxy/bloom/ui/Tokens.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Tokens.kt")),
    (
        "so/oxy/bloom/ui/ThemeProof.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ThemeProof.kt"),
    ),
    (
        "so/oxy/bloom/ui/BloomTheme.generated.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/BloomTheme.generated.kt"),
    ),
    (
        "so/oxy/bloom/ui/Scale.generated.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/Scale.generated.kt"),
    ),
    ("so/oxy/bloom/ui/Views.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Views.kt")),
    (
        "so/oxy/bloom/ui/SelectionDrag.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/SelectionDrag.kt"),
    ),
    (
        "so/oxy/bloom/ui/KeyboardRows.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/KeyboardRows.kt"),
    ),
    ("so/oxy/bloom/ui/Focus.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Focus.kt")),
    ("so/oxy/bloom/ui/Tv.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Tv.kt")),
    // The app's screensaver and every window's input (docs/screensaver.mdx): the host, `.keepAwake()`, `.burnInDrift()`, the dream.
    (
        "so/oxy/bloom/ui/Screensaver.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/Screensaver.kt"),
    ),
    (
        "so/oxy/bloom/ui/ScreensaverIdle.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ScreensaverIdle.kt"),
    ),
    ("so/oxy/bloom/ui/Shapes.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Shapes.kt")),
    (
        "so/oxy/bloom/ui/ShapeTables.generated.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ShapeTables.generated.kt"),
    ),
    ("so/oxy/bloom/ui/Settings.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Settings.kt")),
    ("so/oxy/bloom/ui/Display.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Display.kt")),
    (
        "so/oxy/bloom/ui/InputGroup.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/InputGroup.kt"),
    ),
    (
        "so/oxy/bloom/ui/ResizeHandle.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ResizeHandle.kt"),
    ),
    (
        "so/oxy/bloom/ui/ChartPlot.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ChartPlot.kt"),
    ),
    (
        "so/oxy/bloom/ui/PlotGeometry.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/PlotGeometry.kt"),
    ),
    (
        "so/oxy/bloom/ui/PlotMotion.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/PlotMotion.kt"),
    ),
    (
        "so/oxy/bloom/ui/ContentTransition.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ContentTransition.kt"),
    ),
    (
        "so/oxy/bloom/ui/RollTiming.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/RollTiming.kt"),
    ),
    (
        "so/oxy/bloom/ui/Segmented.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/Segmented.kt"),
    ),
    ("so/oxy/bloom/ui/Pager.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Pager.kt")),
    (
        "so/oxy/bloom/ui/LayerGestures.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/LayerGestures.kt"),
    ),
    ("so/oxy/bloom/ui/Help.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Help.kt")),
    (
        "so/oxy/bloom/ui/Collapsible.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/Collapsible.kt"),
    ),
    (
        "so/oxy/bloom/ui/Accordion.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/Accordion.kt"),
    ),
    ("so/oxy/bloom/ui/Table.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Table.kt")),
    (
        "so/oxy/bloom/ui/Breadcrumb.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/Breadcrumb.kt"),
    ),
    ("so/oxy/bloom/ui/Picker.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Picker.kt")),
    ("so/oxy/bloom/ui/Command.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Command.kt")),
    (
        "so/oxy/bloom/ui/ItemPresence.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ItemPresence.kt"),
    ),
    ("so/oxy/bloom/ui/Kbd.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Kbd.kt")),
    // One choice of its options, as rows, cards, chips or swatches (`RadioGroup.kt`).
    (
        "so/oxy/bloom/ui/RadioGroup.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/RadioGroup.kt"),
    ),
    // A contribution graph of weeks (`ActivityHeatmap.kt`), its grid's arithmetic apart (`ActivityHeatmapGrid.kt`).
    (
        "so/oxy/bloom/ui/ActivityHeatmap.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ActivityHeatmap.kt"),
    ),
    (
        "so/oxy/bloom/ui/ActivityHeatmapGrid.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ActivityHeatmapGrid.kt"),
    ),
    // A rating on a 5 scale: a star or five, the value and its count (`Rating.kt`).
    ("so/oxy/bloom/ui/Rating.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Rating.kt")),
    (
        "so/oxy/bloom/ui/SortableChipRow.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/SortableChipRow.kt"),
    ),
    (
        "so/oxy/bloom/ui/AgentAvatar.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AgentAvatar.kt"),
    ),
    (
        "so/oxy/bloom/ui/AvatarBav.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AvatarBav.kt"),
    ),
    (
        "so/oxy/bloom/ui/AvatarCatalog.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AvatarCatalog.kt"),
    ),
    (
        "so/oxy/bloom/ui/AvatarCompose.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AvatarCompose.kt"),
    ),
    (
        "so/oxy/bloom/ui/AvatarFrame.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AvatarFrame.kt"),
    ),
    (
        "so/oxy/bloom/ui/AvatarLive.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AvatarLive.kt"),
    ),
    (
        "so/oxy/bloom/ui/AgentAvatarPresets.generated.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AgentAvatarPresets.generated.kt"),
    ),
    (
        "so/oxy/bloom/ui/AgentAvatarSelection.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AgentAvatarSelection.kt"),
    ),
    (
        "so/oxy/bloom/ui/ComposerParts.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ComposerParts.kt"),
    ),
    ("so/oxy/bloom/ui/Chat.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Chat.kt")),
    (
        "so/oxy/bloom/ui/MessageMedia.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/MessageMedia.kt"),
    ),
    (
        "so/oxy/bloom/ui/AiChatMessages.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AiChatMessages.kt"),
    ),
    (
        "so/oxy/bloom/ui/AliaLight.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AliaLight.kt"),
    ),
    (
        "so/oxy/bloom/ui/AmbientField.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AmbientField.kt"),
    ),
    ("so/oxy/bloom/ui/Markdown.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Markdown.kt")),
    (
        "so/oxy/bloom/ui/MarkdownParser.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/MarkdownParser.kt"),
    ),
    (
        "so/oxy/bloom/ui/PowerSelector.generated.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/PowerSelector.generated.kt"),
    ),
    (
        "so/oxy/bloom/ui/KeyboardOverlay.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/KeyboardOverlay.kt"),
    ),
    (
        "so/oxy/bloom/ui/ComposerFocusLayout.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ComposerFocusLayout.kt"),
    ),
    (
        "so/oxy/bloom/ui/ComposerImeBackController.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ComposerImeBackController.kt"),
    ),
    (
        "so/oxy/bloom/ui/DetentTrack.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/DetentTrack.kt"),
    ),
    (
        "so/oxy/bloom/ui/ComposerBar.generated.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ComposerBar.generated.kt"),
    ),
    (
        "so/oxy/bloom/ui/PortableComposer.generated.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/PortableComposer.generated.kt"),
    ),
    ("so/oxy/bloom/ui/Controls.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Controls.kt")),
    ("so/oxy/bloom/ui/Checkbox.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Checkbox.kt")),
    ("so/oxy/bloom/ui/Slider.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Slider.kt")),
    (
        "so/oxy/bloom/ui/ComposerStates.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ComposerStates.kt"),
    ),
    ("so/oxy/bloom/ui/ItemRow.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/ItemRow.kt")),
    ("so/oxy/bloom/ui/Card.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Card.kt")),
    ("so/oxy/bloom/ui/ListItem.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/ListItem.kt")),
    ("so/oxy/bloom/ui/Inputs.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Inputs.kt")),
    (
        "so/oxy/bloom/ui/PhoneInput.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/PhoneInput.kt"),
    ),
    (
        "so/oxy/bloom/ui/DatePicker.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/DatePicker.kt"),
    ),
    (
        "so/oxy/bloom/ui/SubscriptionPlans.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/SubscriptionPlans.kt"),
    ),
    (
        "so/oxy/bloom/ui/GlassPresentation.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/GlassPresentation.kt"),
    ),
    (
        "so/oxy/bloom/ui/SheetGestures.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/SheetGestures.kt"),
    ),
    // Every presented window (a sheet, a dialog, a panel, the media viewer, the fullscreen video, the keyboard overlay) edge to edge.
    (
        "so/oxy/bloom/ui/PresentationWindow.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/PresentationWindow.kt"),
    ),
    ("so/oxy/bloom/ui/Sheets.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Sheets.kt")),
    (
        "so/oxy/bloom/ui/PanelPlacement.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/PanelPlacement.kt"),
    ),
    (
        "so/oxy/bloom/ui/Navigation.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/Navigation.kt"),
    ),
    ("so/oxy/bloom/ui/FlexRow.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/FlexRow.kt")),
    (
        "so/oxy/bloom/ui/FlexColumn.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/FlexColumn.kt"),
    ),
    ("so/oxy/bloom/ui/Grid.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Grid.kt")),
    (
        "so/oxy/bloom/ui/ResponsiveGrid.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ResponsiveGrid.kt"),
    ),
    (
        "so/oxy/bloom/ui/GridColumns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/GridColumns.kt"),
    ),
    // The top chrome stack (ADR 0020): its one derivation, and the live stack each screen keeps.
    (
        "so/oxy/bloom/ui/ChromeStack.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ChromeStack.kt"),
    ),
    (
        "so/oxy/bloom/ui/ChromeStackLive.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ChromeStackLive.kt"),
    ),
    (
        "so/oxy/bloom/ui/ActionsAfterExit.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ActionsAfterExit.kt"),
    ),
    (
        "so/oxy/bloom/ui/TabsReveal.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/TabsReveal.kt"),
    ),
    (
        "so/oxy/bloom/ui/TopToolbarRoom.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/TopToolbarRoom.kt"),
    ),
    ("so/oxy/bloom/ui/Tabs.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Tabs.kt")),
    ("so/oxy/bloom/ui/Refresh.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Refresh.kt")),
    (
        "so/oxy/bloom/ui/PagerGestures.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/PagerGestures.kt"),
    ),
    (
        "so/oxy/bloom/ui/RefreshPlacement.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/RefreshPlacement.kt"),
    ),
    ("so/oxy/bloom/ui/Video.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Video.kt")),
    // Every player's rule as the app leaves the front and comes back (what plays pauses; nothing plays again with its sound).
    (
        "so/oxy/bloom/ui/MediaLifecycle.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/MediaLifecycle.kt"),
    ),
    // Who has the sound among the videos: the dock (a kept player) keeps it beside a feed's autoplaying preview.
    (
        "so/oxy/bloom/ui/MediaSound.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/MediaSound.kt"),
    ),
    // A video view's first frame: the poster until it, the surface for good after it (pure Kotlin, held on the JVM).
    (
        "so/oxy/bloom/ui/VideoFirstFrame.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/VideoFirstFrame.kt"),
    ),
    // Picture in picture: the playing video floating as the reader leaves the app (the activity's leaving and mode changes, its host).
    (
        "so/oxy/bloom/ui/PictureInPicture.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/PictureInPicture.kt"),
    ),
    // The app's one sound choice every video reads (`AudioSession.bloom`'s runtime, ADR 0017).
    (
        "so/oxy/bloom/ui/BloomAudio.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/BloomAudio.kt"),
    ),
    (
        "so/oxy/bloom/ui/PeerVideo.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/PeerVideo.kt"),
    ),
    ("so/oxy/bloom/ui/Lottie.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Lottie.kt")),
    // Bloom's map markers (`MapPriceMarker`, `MapClusterMarker`): what `MapView` draws for its markers, and an app on its own.
    (
        "so/oxy/bloom/ui/MapMarkers.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/MapMarkers.kt"),
    ),
    (
        "so/oxy/bloom/ui/VideoControls.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/VideoControls.kt"),
    ),
    ("so/oxy/bloom/ui/Toast.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Toast.kt")),
    (
        "so/oxy/bloom/ui/ToastPlacement.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ToastPlacement.kt"),
    ),
    (
        "so/oxy/bloom/ui/SocialButton.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/SocialButton.kt"),
    ),
    (
        "so/oxy/bloom/ui/SocialBrands.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/SocialBrands.kt"),
    ),
    (
        "so/oxy/bloom/ui/Shortcuts.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/Shortcuts.kt"),
    ),
    (
        "so/oxy/bloom/ui/DocumentHead.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/DocumentHead.kt"),
    ),
    ("so/oxy/bloom/ui/Share.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Share.kt")),
    // What another app shares to this one (`App(shareTarget:)`): the route it opens.
    (
        "so/oxy/bloom/ui/ShareTarget.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ShareTarget.kt"),
    ),
    // Every link the app opens: its own addresses in the app, the web in a Custom Tab, other schemes in the system's apps.
    ("so/oxy/bloom/ui/Links.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Links.kt")),
    ("so/oxy/bloom/ui/Paging.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Paging.kt")),
    (
        "so/oxy/bloom/ui/Modifiers.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/Modifiers.kt"),
    ),
    ("so/oxy/bloom/ui/Back.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Back.kt")),
    (
        "so/oxy/bloom/ui/Navigator.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/Navigator.kt"),
    ),
    // `.sharedElement`: a view two screens of a stack share, moved between them above both.
    (
        "so/oxy/bloom/ui/SharedElements.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/SharedElements.kt"),
    ),
    (
        "so/oxy/bloom/ui/SharedFlight.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/SharedFlight.kt"),
    ),
    ("so/oxy/bloom/ui/Slot.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Slot.kt")),
    (
        "so/oxy/bloom/ui/ScreenFocus.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ScreenFocus.kt"),
    ),
    ("so/oxy/bloom/ui/Image.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Image.kt")),
    // The media viewer's flight geometry (no Compose): the pictures `Image.kt` records under a viewer's view are its sources.
    (
        "so/oxy/bloom/ui/GalleryFlight.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/GalleryFlight.kt"),
    ),
    (
        "so/oxy/bloom/ui/ImageSources.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ImageSources.kt"),
    ),
    ("so/oxy/bloom/ui/Async.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Async.kt")),
    ("so/oxy/bloom/ui/Position.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Position.kt")),
    ("so/oxy/bloom/ui/Icons.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Icons.kt")),
    (
        "so/oxy/bloom/ui/ColorRole.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ColorRole.kt"),
    ),
    ("so/oxy/bloom/ui/Deck.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Deck.kt")),
    ("so/oxy/bloom/ui/Reorder.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Reorder.kt")),
    (
        "so/oxy/bloom/ui/TrustBadge.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/TrustBadge.kt"),
    ),
    ("so/oxy/bloom/ui/Material.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Material.kt")),
    (
        "so/oxy/bloom/ui/AvatarGroup.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AvatarGroup.kt"),
    ),
    (
        "so/oxy/bloom/ui/ProgressiveTopToolbar.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ProgressiveTopToolbar.kt"),
    ),
    (
        "so/oxy/bloom/ui/ProgressiveEdgeRamp.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ProgressiveEdgeRamp.kt"),
    ),
    (
        "so/oxy/bloom/ui/AiChatShell.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AiChatShell.kt"),
    ),
    (
        "so/oxy/bloom/ui/AnchoredMenu.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/AnchoredMenu.kt"),
    ),
    (
        "so/oxy/bloom/ui/HoldPicker.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/HoldPicker.kt"),
    ),
    (
        "so/oxy/bloom/ui/HoldPresentation.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/HoldPresentation.kt"),
    ),
    (
        "so/oxy/bloom/ui/MessageContextMenu.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/MessageContextMenu.kt"),
    ),
    ("so/oxy/bloom/ui/Popover.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Popover.kt")),
    (
        "so/oxy/bloom/ui/GlassMenu.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/GlassMenu.kt"),
    ),
    (
        "so/oxy/bloom/ui/SuggestionStack.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/SuggestionStack.kt"),
    ),
    (
        "so/oxy/bloom/ui/SuggestionStackMotion.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/SuggestionStackMotion.kt"),
    ),
    ("so/oxy/bloom/ui/Chrome.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Chrome.kt")),
    (
        "so/oxy/bloom/ui/BottomToolbar.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/BottomToolbar.kt"),
    ),
    (
        "so/oxy/bloom/ui/BottomToolbarMotion.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/BottomToolbarMotion.kt"),
    ),
    (
        "so/oxy/bloom/ui/BadgePlacement.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/BadgePlacement.kt"),
    ),
    ("so/oxy/bloom/ui/BloomRef.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/BloomRef.kt")),
];

/// The runtime's externs of a standard library module that names that module's own types
/// (`HTTPReply`, `HTTPError`): written only for a program that compiles the module (`--std HTTP`).
const STD_RUNTIME: &[(&str, &str, &str)] = &[
    // Gallery.bloom's `GalleryMedia`: the media viewer `.fullScreenCover` presents (`GalleryCover`).
    (
        "Gallery",
        "so/oxy/bloom/ui/Gallery.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/Gallery.kt"),
    ),
    (
        "Gallery",
        "so/oxy/bloom/ui/CoverHost.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/CoverHost.kt"),
    ),
    // Animation.bloom's timings and keyframe tracks, as `.animation` and `.keyframes` play them (`bloomMotion`).
    (
        "Animation",
        "so/oxy/bloom/std/AnimationModifiers.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/AnimationModifiers.kt"),
    ),
    // Navigation.bloom's `HistoryEntry` and `NavigationHistory` coders, over the runtime's types, for a program that codes JSON.
    (
        "JSON",
        "so/oxy/bloom/std/NavigationCodecs.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/NavigationCodecs.kt"),
    ),
    (
        "HTTP",
        "so/oxy/bloom/std/HttpExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/HttpExterns.kt"),
    ),
    // `HTTPClient.download` asks where to save through the activity (`BloomResults`' create-document launcher).
    (
        "HTTP",
        "so/oxy/bloom/std/BloomResults.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/BloomResults.kt"),
    ),
    // WebSocket.bloom's connection: OkHttp's WebSocket (its dependency is written into the app's build file).
    (
        "WebSocket",
        "so/oxy/bloom/std/WebSocketExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/WebSocketExterns.kt"),
    ),
    // Permissions.bloom, Media.bloom and Camera.bloom: what the activity is asked for (`BloomResults`, registered by the
    // generated `MainActivity`) and the externs over it. CameraX is a dependency of an app that uses the camera only.
    (
        "Permissions",
        "so/oxy/bloom/std/BloomResults.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/BloomResults.kt"),
    ),
    (
        "Permissions",
        "so/oxy/bloom/std/PermissionsExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/PermissionsExterns.kt"),
    ),
    (
        "Documents",
        "so/oxy/bloom/std/BloomResults.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/BloomResults.kt"),
    ),
    (
        "Documents",
        "so/oxy/bloom/std/DocumentsExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/DocumentsExterns.kt"),
    ),
    (
        "Media",
        "so/oxy/bloom/std/BloomResults.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/BloomResults.kt"),
    ),
    (
        "Media",
        "so/oxy/bloom/std/MediaExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/MediaExterns.kt"),
    ),
    (
        "Camera",
        "so/oxy/bloom/std/BloomResults.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/BloomResults.kt"),
    ),
    (
        "Camera",
        "so/oxy/bloom/std/CameraExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/CameraExterns.kt"),
    ),
    // Audio.bloom: the microphone (`MediaRecorder`), asked for through the same activity results.
    (
        "Audio",
        "so/oxy/bloom/std/BloomResults.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/BloomResults.kt"),
    ),
    (
        "Audio",
        "so/oxy/bloom/std/AudioExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/AudioExterns.kt"),
    ),
    // BottomAccessory.bloom: the view the app's bottom toolbar keeps above its island on every screen, handed to `ShellAccessories`.
    (
        "BottomAccessory",
        "so/oxy/bloom/std/BottomAccessoryExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/BottomAccessoryExterns.kt"),
    ),
    // Sound.bloom: a short sound or a ringtone by `MediaPlayer`, from the app's assets (`resources/`) or an address.
    (
        "Sound",
        "so/oxy/bloom/std/SoundPlayerExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/SoundPlayerExterns.kt"),
    ),
    // AudioStream.bloom: the microphone (`AudioRecord`, voice communication) and the speaker (`AudioTrack`) as live PCM16 streams, their
    // buffers in a file of their own with no Android (`PcmStream.kt`, which a JVM test reads). Its permission is `Permissions`'.
    (
        "AudioStream",
        "so/oxy/bloom/std/PcmStream.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/PcmStream.kt"),
    ),
    (
        "AudioStream",
        "so/oxy/bloom/std/AudioStreamExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/AudioStreamExterns.kt"),
    ),
    // The real-time media adapters are linked only if the app asks for their module.
    (
        "GroupMedia",
        "so/oxy/bloom/std/GroupMediaExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/GroupMediaExterns.kt"),
    ),
    (
        "PeerMedia",
        "so/oxy/bloom/std/PeerMediaExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/PeerMediaExterns.kt"),
    ),
    (
        "LiveAudio",
        "so/oxy/bloom/std/LiveAudioExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/LiveAudioExterns.kt"),
    ),
    // Map.bloom's `MapView`: MapLibre Native's `MapView` in an `AndroidView`, its markers composables placed on their points (its
    // dependency is written into the build file of an app that compiles the module only).
    (
        "Map",
        "so/oxy/bloom/std/MapExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/MapExterns.kt"),
    ),
    // Geolocation.bloom: one fix from LocationManager, its permission asked through the same activity results.
    (
        "Geolocation",
        "so/oxy/bloom/std/BloomResults.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/BloomResults.kt"),
    ),
    (
        "Geolocation",
        "so/oxy/bloom/std/GeolocationExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/GeolocationExterns.kt"),
    ),
    // DeviceContacts.bloom and DeviceCalendar.bloom: the address book and the calendars through the ContentResolver, their permissions
    // asked through the same activity results.
    (
        "DeviceContacts",
        "so/oxy/bloom/std/BloomResults.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/BloomResults.kt"),
    ),
    (
        "DeviceContacts",
        "so/oxy/bloom/std/DeviceContactsExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/DeviceContactsExterns.kt"),
    ),
    (
        "DeviceCalendar",
        "so/oxy/bloom/std/BloomResults.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/BloomResults.kt"),
    ),
    (
        "DeviceCalendar",
        "so/oxy/bloom/std/DeviceCalendarExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/DeviceCalendarExterns.kt"),
    ),
    // ImageManipulator.bloom: a Bitmap drawn through a Matrix and written with `compress`, its geometry Android-free.
    (
        "ImageManipulator",
        "so/oxy/bloom/std/ImageGeometry.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/ImageGeometry.kt"),
    ),
    (
        "ImageManipulator",
        "so/oxy/bloom/std/ImageManipulatorExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/ImageManipulatorExterns.kt"),
    ),
    // BlurHash.bloom: the image's pixels, scaled down, read as `ImageManipulator` reads an image (the hash itself is Bloom).
    (
        "BlurHash",
        "so/oxy/bloom/std/ImageGeometry.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/ImageGeometry.kt"),
    ),
    (
        "BlurHash",
        "so/oxy/bloom/std/ImageManipulatorExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/ImageManipulatorExterns.kt"),
    ),
    // MediaRender.bloom: a view's drawing replayed as a picture, a colour filter's layer, and Media3's Transformer (its dependencies are
    // written into the build file of an app that compiles the module only).
    (
        "MediaRender",
        "so/oxy/bloom/std/MediaRenderExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/MediaRenderExterns.kt"),
    ),
    // AvatarFlight.bloom: anchors recorded in graphics layers, and the flights drawn in a box over the screen.
    (
        "AvatarFlight",
        "so/oxy/bloom/std/AvatarFlightExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/AvatarFlightExterns.kt"),
    ),
    // FileDrop.bloom: the content as it is (a phone's files come from the pickers).
    (
        "FileDrop",
        "so/oxy/bloom/std/FileDropExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/FileDropExterns.kt"),
    ),
    // Dialogs.bloom's: the host's dialogs (`bloomDialogs`), which the app's host installs.
    (
        "Dialogs",
        "so/oxy/bloom/std/DialogsExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/DialogsExterns.kt"),
    ),
    // The host's side: the requests a program awaits (no Compose) and `DialogHost`, which the
    // generated activity places at the app's root and which draws them.
    (
        "Dialogs",
        "so/oxy/bloom/std/DialogQueue.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/DialogQueue.kt"),
    ),
    (
        "Dialogs",
        "so/oxy/bloom/ui/DialogHost.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/DialogHost.kt"),
    ),
    (
        "Logger",
        "so/oxy/bloom/std/LoggerExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/LoggerExterns.kt"),
    ),
    // Storage.bloom's stores: Bloom's own storage module's (`BloomStorage`, the files a React Native
    // build links as its TurboModule), with the externs over them. An island never compiles Storage
    // (`bloomc`'s islands take `JSON,Core`), so the module's classes are in an app once.
    (
        "Storage",
        "so/oxy/bloom/storage/Stores.kt",
        include_str!("../../../../stdlib/Bloom/Native/BloomStorage/android/so/oxy/bloom/storage/Stores.kt"),
    ),
    (
        "Storage",
        "so/oxy/bloom/storage/Databases.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomStorage/android/so/oxy/bloom/storage/Databases.kt"
        ),
    ),
    (
        "Storage",
        "so/oxy/bloom/std/StorageExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/StorageExterns.kt"),
    ),
    // Illustration.bloom's `IllustrationView`: the tree drawn on a Compose Canvas, its colours
    // blended towards the theme's roles (IllustrationBlend.kt, Compose-free for the JVM programs).
    (
        "Illustration",
        "so/oxy/bloom/std/IllustrationExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/IllustrationExterns.kt"),
    ),
    (
        "Illustration",
        "so/oxy/bloom/std/IllustrationBlend.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/IllustrationBlend.kt"),
    ),
    // Pasteboard.bloom's `Pasteboard.general`: the system's ClipboardManager, as text.
    // Bundle.bloom's: the version and build the manifest holds (`App(version:, build:)`).
    (
        "Bundle",
        "so/oxy/bloom/std/BundleExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/BundleExterns.kt"),
    ),
    // Viewport.bloom's: the window's size class (600 dp and up is regular).
    (
        "Viewport",
        "so/oxy/bloom/std/ViewportExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/ViewportExterns.kt"),
    ),
    // AvatarPaint.bloom's: `AgentAvatar`'s own paint, the skin floor and the account colours.
    (
        "AvatarPaint",
        "so/oxy/bloom/std/AvatarPaintExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/AvatarPaintExterns.kt"),
    ),
    // ColorPresets.bloom's: the theme's preset lists and the token a persisted name stands for.
    (
        "ColorPresets",
        "so/oxy/bloom/std/ColorPresetExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/ColorPresetExterns.kt"),
    ),
    // AppLifecycle.bloom's: the app is in front while one of its activities is started (`AppForeground`, every app's).
    (
        "AppLifecycle",
        "so/oxy/bloom/std/AppLifecycleExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/AppLifecycleExterns.kt"),
    ),
    // AudioSession.bloom's: the runtime's one sound choice (`BloomAudio`), which the players read too.
    (
        "AudioSession",
        "so/oxy/bloom/std/AudioSessionExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/AudioSessionExterns.kt"),
    ),
    // ScreensaverSettings.bloom's: whether the app's own screensaver may show, the in-app host's (`BloomScreensaver`).
    (
        "ScreensaverSettings",
        "so/oxy/bloom/std/ScreensaverSettingsExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/ScreensaverSettingsExterns.kt"),
    ),
    // Browser.bloom's: a URL in a Custom Tab; no popups.
    (
        "Browser",
        "so/oxy/bloom/std/BrowserExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/BrowserExterns.kt"),
    ),
    // Browser.bloom's: where a URL opens (the in-app browser, the dialer, a SENDTO, a view), with no Android types.
    (
        "Browser",
        "so/oxy/bloom/std/UrlOpener.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/UrlOpener.kt"),
    ),
    // WebContent.bloom's: a third party's page in a platform `WebView` and the platform's web message channel.
    (
        "WebContent",
        "so/oxy/bloom/std/WebContentExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/WebContentExterns.kt"),
    ),
    // HTML.bloom's: a sanitised document in a `WebView` with JavaScript off, loading only the pictures the sanitiser routed.
    (
        "HTML",
        "so/oxy/bloom/std/HTMLExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/HTMLExterns.kt"),
    ),
    // RichText.bloom's: the field as Bloom's plain-text `TextEditor`, its HTML shown as text and written back escaped.
    (
        "RichText",
        "so/oxy/bloom/std/RichTextExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/RichTextExterns.kt"),
    ),
    // BigInt.bloom's: exact integers over `java.math.BigInteger`, formatted from a `BigDecimal`.
    (
        "BigInt",
        "so/oxy/bloom/std/BigIntExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/BigIntExterns.kt"),
    ),
    // SecureRandom.bloom's generator: java.security.SecureRandom.
    (
        "SecureRandom",
        "so/oxy/bloom/std/SecureRandomExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/SecureRandomExterns.kt"),
    ),
    // SecretVault.bloom's store: an AndroidKeyStore AES-256-GCM key per vault, the sealed values in `noBackupFilesDir`.
    (
        "SecretVault",
        "so/oxy/bloom/std/SecretVaultExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/SecretVaultExterns.kt"),
    ),
    // IsolatedKey.bloom's keys: an AndroidKeyStore AES-256-GCM key per name, never readable.
    (
        "IsolatedKey",
        "so/oxy/bloom/std/IsolatedKeyExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/IsolatedKeyExterns.kt"),
    ),
    // Notifications.bloom's push: Firebase Cloud Messaging (its library linked only then, below), its service and the tapped intents.
    (
        "Notifications",
        "so/oxy/bloom/std/NotificationsExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/NotificationsExterns.kt"),
    ),
    // An app-owned call's silent controls. Independent of push, Firebase and the phone account.
    (
        "CallNotification",
        "so/oxy/bloom/std/CallNotificationExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/CallNotificationExterns.kt"),
    ),
    // InstalledApps.bloom's question: the package manager, for the packages the manifest's `<queries>` names.
    (
        "InstalledApps",
        "so/oxy/bloom/std/InstalledAppsExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/InstalledAppsExterns.kt"),
    ),
    // Device.bloom's reading: the release and the model (`Build`).
    (
        "Device",
        "so/oxy/bloom/std/DeviceExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/DeviceExterns.kt"),
    ),
    // Haptics.bloom's effects: the system's predefined vibrations.
    (
        "Haptics",
        "so/oxy/bloom/std/HapticsExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/HapticsExterns.kt"),
    ),
    (
        "Pasteboard",
        "so/oxy/bloom/std/PasteboardExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/PasteboardExterns.kt"),
    ),
    // Data.bloom's runtime: the data layer (bloom-data's port) and the externs over it.
    (
        "Data",
        "so/oxy/bloom/data/Environment.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/data/Environment.kt"),
    ),
    (
        "Data",
        "so/oxy/bloom/data/Query.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/data/Query.kt"),
    ),
    (
        "Data",
        "so/oxy/bloom/data/QueryObserver.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/data/QueryObserver.kt"),
    ),
    (
        "Data",
        "so/oxy/bloom/data/Values.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/data/Values.kt"),
    ),
    (
        "Data",
        "so/oxy/bloom/data/Store.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/data/Store.kt"),
    ),
    (
        "Data",
        "so/oxy/bloom/data/Entity.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/data/Entity.kt"),
    ),
    (
        "Data",
        "so/oxy/bloom/data/Action.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/data/Action.kt"),
    ),
    (
        "Data",
        "so/oxy/bloom/data/Source.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/data/Source.kt"),
    ),
    (
        "Data",
        "so/oxy/bloom/data/Realtime.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/data/Realtime.kt"),
    ),
    (
        "Data",
        "so/oxy/bloom/std/DataExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/DataExterns.kt"),
    ),
    // The device's network, reported to the data layer once a cache pauses reads offline (`pausesOffline`).
    (
        "Data",
        "so/oxy/bloom/std/DataNetwork.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/DataNetwork.kt"),
    ),
    (
        "Data",
        "so/oxy/bloom/std/DataHooks.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/DataHooks.kt"),
    ),
    (
        "Regex",
        "so/oxy/bloom/std/RegexExterns.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/std/RegexExterns.kt"),
    ),
];

/// The lens engine the runtime's material draws through (Bloom's `android/lens-engine`, free of
/// React Native): written beside the runtime, and replaced by the engine's own Gradle project
/// (`:oxy.so-bloom-lens-engine`) when an app links Bloom's Android library (`bloom build`'s
/// `:bloom-islands`), so its classes are in the app once.
pub const ENGINE_PACKAGE: &str = "so/oxy/bloom/glassmenu";
const ENGINE: &[(&str, &str)] = &[
    (
        "so/oxy/bloom/glassmenu/motion/GlassMotion.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/motion/GlassMotion.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/motion/GlassMorphTuning.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/motion/GlassMorphTuning.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/motion/GlassMorphFrame.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/motion/GlassMorphFrame.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/presentation/MatchedSheetMotion.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/presentation/MatchedSheetMotion.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/presentation/GlassMatchedSheetView.kt",
        include_str!(
            "../../../../runtime/android/so/oxy/bloom/glassmenu/presentation/GlassMatchedSheetView.kt"
        ),
    ),
    (
        "so/oxy/bloom/glassmenu/backdrop/GlassBackdrop.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/backdrop/GlassBackdrop.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/backdrop/GlassLens.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/backdrop/GlassLens.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/chrome/StaticGlassCache.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/chrome/StaticGlassCache.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/field/GlassFieldTexture.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/field/GlassFieldTexture.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/field/GlassGaussianField.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/field/GlassGaussianField.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/field/GlassShapes.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/field/GlassShapes.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/field/RoundedField.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/field/RoundedField.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/field/RoundedUnion.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/field/RoundedUnion.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/motion/GlassJelly.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/motion/GlassJelly.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/motion/GlassSpring.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/motion/GlassSpring.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/overlay/GlassMenuOverlay.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/overlay/GlassMenuOverlay.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/overlay/GlassMenuSession.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/overlay/GlassMenuSession.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/overlay/GlassMenuPlacement.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/overlay/GlassMenuPlacement.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/overlay/GlassSubmenuLayer.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/overlay/GlassSubmenuLayer.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/overlay/GlassDevGuard.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/overlay/GlassDevGuard.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/overlay/GlassScrub.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/overlay/GlassScrub.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/overlay/WindowAnchorBounds.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/overlay/WindowAnchorBounds.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/content/GlassMenuContent.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/content/GlassMenuContent.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/content/GlassRow.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/content/GlassRow.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/content/GlassIcons.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/content/GlassIcons.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/content/GlassHostHooks.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/content/GlassHostHooks.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/motion/GlassGroup.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/motion/GlassGroup.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/records/GlassMenuItem.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/records/GlassMenuItem.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/records/GlassMenuLook.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/records/GlassMenuLook.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/GlassMenuAnchorFrame.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/GlassMenuAnchorFrame.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/GlassMenuAnchorCore.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/GlassMenuAnchorCore.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/records/GlassMember.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/records/GlassMember.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/backdrop/SiblingLensBackdrop.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/backdrop/SiblingLensBackdrop.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/overlay/GlassFeedback.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/overlay/GlassFeedback.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/records/GlassAbsorbRecord.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/records/GlassAbsorbRecord.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/records/GlassMenuConfigRecord.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/records/GlassMenuConfigRecord.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/records/GlassShrinkRecord.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/records/GlassShrinkRecord.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/records/GlassTriggerConfigRecord.kt",
        include_str!(
            "../../../../runtime/android/so/oxy/bloom/glassmenu/records/GlassTriggerConfigRecord.kt"
        ),
    ),
    (
        "so/oxy/bloom/glassmenu/render/GlassRecipe.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/render/GlassRecipe.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/render/GlassTokens.generated.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/render/GlassTokens.generated.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/backdrop/ReadingEdges.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/backdrop/ReadingEdges.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/render/GlassRenderer.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/render/GlassRenderer.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/render/GlassShaders.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/render/GlassShaders.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/render/GlassStill.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/render/GlassStill.kt"),
    ),
    (
        "so/oxy/bloom/glassmenu/render/GlassSurfaceState.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/glassmenu/render/GlassSurfaceState.kt"),
    ),
];

/// The versions the project builds with: React Native 0.88's AGP, and Compose and Kotlin
/// releases past the 7-day supply-chain quarantine.
/// The TV bundle's `versionCode` is the phone's plus this (docs/tv.mdx §6): one package on two Play tracks, whose codes never meet.
pub const TV_VERSION_OFFSET: u32 = 1_000_000_000;
/// The hardware the TV bundle never requires (a TV may lack it), whatever its permissions imply.
const TV_NOT_REQUIRED: &[&str] = &[
    "android.hardware.touchscreen",
    "android.hardware.location",
    "android.hardware.location.gps",
    "android.hardware.location.network",
    "android.hardware.bluetooth",
];
/// The largest `versionCode` Google Play takes.
const MAX_VERSION_CODE: u32 = 2_100_000_000;

const AGP: &str = "9.2.1";
const KOTLIN: &str = "2.2.10";
const COMPOSE: &str = "1.12.1";
const ACTIVITY: &str = "1.11.0";
/// The in-app browser's library (Custom Tabs, `Links.kt`).
const BROWSER: &str = "1.8.0";
const PROFILEINSTALLER: &str = "1.4.0";
const COROUTINES: &str = "1.10.2";
/// Media3, the version expo-video ships (one ExoPlayer in an app that has both).
const MEDIA3: &str = "1.9.1";
/// Airbnb's lottie-compose, which `Lottie` draws through (`Lottie.kt`): Oxy's stickers.
const LOTTIE: &str = "6.7.1";
/// OkHttp, which `WebSocket` is over (`WebSocketExterns.kt`): in an app that compiles the module only.
const OKHTTP: &str = "4.12.0";
/// Firebase Cloud Messaging (Notifications' push): in an app that compiles `Notifications` only.
const FIREBASE_MESSAGING: &str = "26.0.2";
/// CameraX and the EXIF reader its photos are turned upright by (`CameraExterns.kt`): in an app that compiles `Camera` only.
const CAMERAX: &str = "1.4.2";
const EXIFINTERFACE: &str = "1.3.7";
/// LiveKit's Android SDK and its WebRTC bindings. Apps without rooms or calls do not link it.
/// Its audio routing (`com.github.davidliu:audioswitch`) is published on JitPack only, so that app's build also reads JitPack, for that
/// group alone.
const LIVEKIT: &str = "2.31.0";
/// MapLibre Native for Android, which `MapView` draws through (`MapExterns.kt`): in an app that compiles `Map` only.
const MAPLIBRE: &str = "13.8.0";

/// The Kotlin runtime's sources, as files under a source root (`so/oxy/bloom/ui/Views.kt`).
/// Bloom's colour engine, written once in Bloom (`runtime/theme-engine`) and emitted by this
/// backend (`scripts/emit-runtime.sh`), with the standard library's `Math` and `Core` it calls: the theme of
/// a seed on the device, with the code the TypeScript goldens hold (`tests/theme_engine.rs` keeps
/// this copy fresh).
pub const THEME_ENGINE: &[(&str, &str)] = &[
    ("so/oxy/bloom/std/Math.kt", include_str!("../../../../runtime/android/so/oxy/bloom/std/Math.kt")),
    ("so/oxy/bloom/std/Core.kt", include_str!("../../../../runtime/android/so/oxy/bloom/std/Core.kt")),
    (
        "bloom/bloomthemeengine/colorengine/Cam16.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/Cam16.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/ColorPolicy.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/ColorPolicy.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/ColorRole.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/ColorRole.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/ColorRoles.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/ColorRoles.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/ColorUtils.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/ColorUtils.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/Contrast.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/Contrast.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/DynamicScheme.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/DynamicScheme.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/GenerateRoleColors.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/GenerateRoleColors.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/Hct.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/Hct.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/HctSolver.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/HctSolver.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/ImageSeed.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/ImageSeed.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/MathUtils.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/MathUtils.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/PresetLabels.generated.kt",
        include_str!(
            "../../../../runtime/android/bloom/bloomthemeengine/colorengine/PresetLabels.generated.kt"
        ),
    ),
    (
        "bloom/bloomthemeengine/colorengine/QuantizerWu.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/QuantizerWu.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/SchemeVariants.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/SchemeVariants.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/SeedTheme.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/SeedTheme.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/TonalPalette.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/TonalPalette.kt"),
    ),
    (
        "bloom/bloomthemeengine/colorengine/ViewingConditions.kt",
        include_str!("../../../../runtime/android/bloom/bloomthemeengine/colorengine/ViewingConditions.kt"),
    ),
];

/// Bloom's faces (`runtime/assets/fonts`), in every app's assets as `fonts/<name>`, where the runtime reads them (`BloomFonts`):
/// Inter, the text face, BlomusModernus's two cuts, the titles' face, and Caveat, the handwritten face `.font(.hand)` names;
/// with the OFL faces' licences beside them. An app needs none of its own: one it packs under the same name
/// (`assets/fonts/Inter.ttf`, `App(fonts:)`) replaces Bloom's.
pub(crate) const BLOOM_FONTS: &[(&str, &[u8])] = &[
    ("InterVariable.ttf", include_bytes!("../../../../runtime/assets/fonts/InterVariable.ttf")),
    ("Inter-OFL.txt", include_bytes!("../../../../runtime/assets/fonts/Inter-OFL.txt")),
    (
        "BlomusModernus-Regular.ttf",
        include_bytes!("../../../../runtime/assets/fonts/BlomusModernus-Regular.ttf"),
    ),
    ("BlomusModernus-Bold.ttf", include_bytes!("../../../../runtime/assets/fonts/BlomusModernus-Bold.ttf")),
    ("Caveat-Variable.ttf", include_bytes!("../../../../runtime/assets/fonts/Caveat-Variable.ttf")),
    ("Caveat-OFL.txt", include_bytes!("../../../../runtime/assets/fonts/Caveat-OFL.txt")),
];

/// The baked frames of the agent presets (`runtime/web/scripts/avatars/bake.ts`), by file name.
pub(crate) const AVATAR_FRAMES: &[(&str, &[u8])] = &[
    ("blue_beret.still.bav", include_bytes!("../../../../runtime/assets/avatars/blue_beret.still.bav")),
    ("blue_beret.loops.bav", include_bytes!("../../../../runtime/assets/avatars/blue_beret.loops.bav")),
    ("alfred.still.bav", include_bytes!("../../../../runtime/assets/avatars/alfred.still.bav")),
    ("alfred.loops.bav", include_bytes!("../../../../runtime/assets/avatars/alfred.loops.bav")),
    ("purple_heart.still.bav", include_bytes!("../../../../runtime/assets/avatars/purple_heart.still.bav")),
    ("purple_heart.loops.bav", include_bytes!("../../../../runtime/assets/avatars/purple_heart.loops.bav")),
    ("lime_frog.still.bav", include_bytes!("../../../../runtime/assets/avatars/lime_frog.still.bav")),
    ("lime_frog.loops.bav", include_bytes!("../../../../runtime/assets/avatars/lime_frog.loops.bav")),
    ("coral_monocle.still.bav", include_bytes!("../../../../runtime/assets/avatars/coral_monocle.still.bav")),
    ("coral_monocle.loops.bav", include_bytes!("../../../../runtime/assets/avatars/coral_monocle.loops.bav")),
    ("gus.still.bav", include_bytes!("../../../../runtime/assets/avatars/gus.still.bav")),
    ("gus.loops.bav", include_bytes!("../../../../runtime/assets/avatars/gus.loops.bav")),
    (
        "blue_spectacles.still.bav",
        include_bytes!("../../../../runtime/assets/avatars/blue_spectacles.still.bav"),
    ),
    (
        "blue_spectacles.loops.bav",
        include_bytes!("../../../../runtime/assets/avatars/blue_spectacles.loops.bav"),
    ),
    (
        "lime_headphones.still.bav",
        include_bytes!("../../../../runtime/assets/avatars/lime_headphones.still.bav"),
    ),
    (
        "lime_headphones.loops.bav",
        include_bytes!("../../../../runtime/assets/avatars/lime_headphones.loops.bav"),
    ),
    ("clippo.still.bav", include_bytes!("../../../../runtime/assets/avatars/clippo.still.bav")),
    ("clippo.loops.bav", include_bytes!("../../../../runtime/assets/avatars/clippo.loops.bav")),
];

/// The avatar catalogue for Kotlin (`runtime/web/scripts/avatars/catalog.ts`, format BAC1): every part a character is built
/// from, which the live engine (`AvatarLive.kt`) composes a character of its own from.
pub(crate) const AVATAR_CATALOG: &[u8] =
    include_bytes!("../../../../runtime/assets/avatar-parts/catalog.bac");

/// The countries and flags `PhoneInput` offers: the DOM runtime's own tables (`country-data.ts`, one JSON text each), the same
/// artwork on both platforms.
const COUNTRY_DATA: &str = include_str!("../../../../runtime/web/src/country-data.ts");

/// The JSON text of the `String.raw` constant `name` of [`COUNTRY_DATA`].
fn country_table(name: &str) -> &'static str {
    let start =
        COUNTRY_DATA.find(&format!("export const {name}: string = String.raw`")).expect("the country table");
    let text = &COUNTRY_DATA[start..];
    let text = &text[text.find('`').expect("its opening quote") + 1..];
    &text[..text.find('`').expect("its closing quote")]
}

/// The widget runtime (`so.oxy.bloom.widget`): Glance's subset of BloomUI and what every home-screen widget shares, written
/// only into an app that declares widgets (`app.widgets`, docs/home-screen-widgets.mdx).
const WIDGET_RUNTIME: &[(&str, &str)] = &[
    (
        "so/oxy/bloom/widget/WidgetViews.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/widget/WidgetViews.kt"),
    ),
    (
        "so/oxy/bloom/widget/Widgets.kt",
        include_str!("../../../../runtime/android/so/oxy/bloom/widget/Widgets.kt"),
    ),
];

/// The widget runtime's files `program` needs: all of them when it declares widgets, else none.
fn widget_runtime(program: &Program) -> &'static [(&'static str, &'static str)] {
    if crate::widgets::module(program).is_some() { WIDGET_RUNTIME } else { &[] }
}

/// Whether a module of the app draws a phone number (`PhoneInput`): only then does it pack the country tables.
fn uses_phone_input(program: &Program) -> bool {
    program.modules.iter().filter(|m| !m.std).flat_map(|m| &m.files).any(|f| f.source.contains("PhoneInput"))
}

/// Whether the app's own sources draw a character (`AgentAvatar`, a gemie in an `AvatarGroup`, `AgentAvatarSelection`).
pub(crate) fn uses_avatars(program: &Program) -> bool {
    program
        .modules
        .iter()
        .filter(|m| !m.std)
        .flat_map(|m| &m.files)
        .any(|f| f.source.contains("AgentAvatar") || f.source.contains("AvatarGroup"))
}

/// Whether the app's own sources draw a character the engine draws live (`drawsLive`): an `AgentAvatar` built from its parts
/// (`shape:`, `eyes:`, `eyewear:` or `eyeSpacing:` in its character) or in a mood (`.mood(…)` on it). Only then does it pack the
/// catalogue (`bloom/avatar-parts/catalog.bac`, about 2 MiB deflated).
pub(crate) fn uses_avatar_parts(program: &Program) -> bool {
    program.modules.iter().filter(|m| !m.std).flat_map(|m| &m.files).any(|f| draws_avatar_parts(&f.source))
}

/// Whether `source` has an `AgentAvatar(…)` whose arguments name a part, or whose modifiers set a mood.
fn draws_avatar_parts(source: &str) -> bool {
    const PARTS: [&str; 4] = ["shape:", "eyes:", "eyewear:", "eyeSpacing:"];
    let mut rest = source;
    while let Some(at) = rest.find("AgentAvatar(") {
        let call = &rest[at + "AgentAvatar(".len()..];
        // The arguments, to the parenthesis that closes them.
        let mut depth = 1;
        let mut end = call.len();
        for (i, c) in call.char_indices() {
            match c {
                '(' => depth += 1,
                ')' => {
                    depth -= 1;
                    if depth == 0 {
                        end = i;
                        break;
                    }
                }
                _ => {}
            }
        }
        let arguments = &call[..end];
        // The modifiers that follow it: a chain of `.name(…)` (or `.name`), over line breaks.
        let after = &call[end.min(call.len())..];
        let after = after.strip_prefix(')').unwrap_or(after);
        let mut chain = after.trim_start();
        let mut moody = false;
        while let Some(next) = chain.strip_prefix('.') {
            let name_end = next.find(|c: char| !(c.is_alphanumeric() || c == '_')).unwrap_or(next.len());
            if &next[..name_end] == "mood" {
                moody = true;
                break;
            }
            let tail = &next[name_end..];
            let Some(args) = tail.strip_prefix('(') else {
                chain = tail.trim_start();
                continue;
            };
            let mut depth = 1;
            let mut close = args.len();
            for (i, c) in args.char_indices() {
                match c {
                    '(' => depth += 1,
                    ')' => {
                        depth -= 1;
                        if depth == 0 {
                            close = i;
                            break;
                        }
                    }
                    _ => {}
                }
            }
            chain = args[(close + 1).min(args.len())..].trim_start();
        }
        if moody || PARTS.iter().any(|p| arguments.contains(p)) {
            return true;
        }
        rest = &call[end.min(call.len())..];
    }
    false
}

pub fn runtime_sources(program: &Program) -> Vec<crate::Emitted> {
    RUNTIME
        .iter()
        .chain(ENGINE)
        .chain(THEME_ENGINE)
        .chain(widget_runtime(program))
        .copied()
        .chain(std_runtime(program))
        .map(|(path, text)| crate::Emitted { path: path.into(), text: (*text).to_string() })
        .collect()
}

/// The standard library modules' externs `program` compiles (`STD_RUNTIME`).
fn std_runtime(program: &Program) -> impl Iterator<Item = (&'static str, &'static str)> + '_ {
    STD_RUNTIME
        .iter()
        .filter(|(module, _, _)| compiles_std(program, module))
        .map(|(_, path, text)| (*path, *text))
}

/// Whether the Android runtime has Kotlin for the standard library's `module` (`Storage`'s stores
/// and externs): an app that imports it links it. A module without (`Navigation`, whose names are
/// the runtime's own stack) is not compiled from its `.bloom`.
pub fn links_std(module: &str) -> bool {
    STD_RUNTIME.iter().any(|(name, _, _)| *name == module) || LINKED_BY_THE_BASE_RUNTIME.contains(&module)
}

/// The modules whose Kotlin is the base runtime's (`RUNTIME`, written for every app): `Concurrency`'s
/// `Task`, `TaskGroup`, `AsyncStream` and `sleep(for:cancellation:)` are written in Bloom over the
/// runtime's `TaskHandle` and `Channel` (`ConcurrencyExterns.kt`), so the module is compiled into an app
/// that imports it, as `Storage` is, with no file of its own to add. `Validation` is Bloom through and
/// through (no `extern` of its own): a `Validatable` struct's derived checks call it. `QRCode` is Bloom through and
/// through too (the encoder and `QRCodeView`), and so are `Appearance` (the person's light, dark or system scheme, kept in a store)
/// and `Presentation` (a sheet's `PresentationDetent`). `SocketIO` is Bloom over `WebSocket` and `AppLifecycle`, whose externs it
/// links (`std_closure`), and `Live` (the stores a live event lands in) is Bloom through and through. `AccountScope` (the account in
/// front and its stores) is Bloom too, its one extern (the error a scoped request throws) `ConcurrencyExterns.kt`'s, and so is
/// `AccountViews` (`PerAccount`).
const LINKED_BY_THE_BASE_RUNTIME: &[&str] = &[
    "Concurrency",
    "Validation",
    "QRCode",
    "Appearance",
    "Presentation",
    "SocketIO",
    "Live",
    "AccountScope",
    "AccountViews",
    // `ActivityHeatmapDay`, the day an `ActivityHeatmap` is given and gives (`.onPressDay`), Bloom through and through.
    "ActivityHeatmap", // `imageSource(bytes:mimeType:)`, an image's source from bytes in memory, Bloom over `SecureRandom`'s `base64Encoded`.
    "ImageSource",
    // Coordinates and raster projections do not require a MapLibre surface or a location grant.
    "Geography",
];

fn uses_livekit(program: &Program) -> bool {
    compiles_std(program, "LiveAudio") || uses_call_media(program)
}

fn uses_call_media(program: &Program) -> bool {
    compiles_std(program, "PeerMedia") || compiles_std(program, "GroupMedia")
}

/// Whether `program` compiles the standard library's `module` (`Dialogs`).
fn compiles_std(program: &Program, module: &str) -> bool {
    // The standard library is one module (`Bloom`), its files named after its modules (#1266).
    program.modules.iter().any(|m| {
        m.std
            && m.files.iter().any(|f| std::path::Path::new(&f.path).file_stem().is_some_and(|s| s == module))
    })
}

/// The resources Firebase starts from (what Google's services plugin writes from `google-services.json`), for an app that uses
/// `Notifications` and names its config (`app.googleServices`): the client of `id` for a release build and of `<id>.dev` for a
/// development one, each in its build type's resources. A config that is not there, that cannot be read, or that has no client
/// for one of the two ids writes nothing for it: that build has no Firebase, and no push token. An earlier build's files are
/// removed first.
fn write_firebase_config(dir: &Path, program: &Program, id: &str, notifications: bool) -> Result<(), String> {
    const FILE: &str = "values/bloom_firebase.xml";
    let builds = [("release", id.to_string()), ("debug", format!("{id}.dev"))];
    for (build, _) in &builds {
        let _ = std::fs::remove_file(dir.join("app/src").join(build).join("res").join(FILE));
    }
    let Some(config) = program.app.google_services.as_ref().filter(|_| notifications) else {
        return Ok(());
    };
    let Ok(source) = std::fs::read_to_string(program.root.join(config)) else {
        return Ok(());
    };
    let Ok(json) = bloom_lang::jsonc::parse(&source) else {
        return Err(format!("`app.googleServices` names {config}, which is not JSON"));
    };
    for (build, package) in &builds {
        if let Some(values) = firebase_values(&json, package) {
            write(&dir.join("app/src").join(build).join("res").join(FILE), &values)?;
        }
    }
    Ok(())
}

/// Why the release build of the project written in `dir` for `id` takes no push, or `None` when it does or the app has none: its
/// manifest declares FCM's service (the app uses `Notifications`) but no Firebase resources were written for the release build
/// ([write_firebase_config]: `app.googleServices` unnamed, missing, or without a client for `id`). Such a build installs and runs,
/// and never gets a push token, so the server has nowhere to send its notifications: what a store release must not ship silently.
pub fn release_push_without_firebase(dir: &Path, id: &str) -> Option<String> {
    let manifest = std::fs::read_to_string(dir.join("app/src/main/AndroidManifest.xml")).ok()?;
    if !manifest.contains("so.oxy.bloom.std.BloomMessagingService") {
        return None;
    }
    if dir.join("app/src/release/res/values/bloom_firebase.xml").is_file() {
        return None;
    }
    Some(format!(
        "the app uses Notifications, but its release build has no Firebase for `{id}`: bloom.json's `app.googleServices` must name a google-services.json with a client whose package_name is `{id}` (Firebase console → the project → add an Android app `{id}`, then download the project's google-services.json). Without it the app never gets a push token and no push reaches it"
    ))
}

/// The `<resources>` of `package`'s client in a `google-services.json`, or `None` without one.
fn firebase_values(json: &bloom_lang::jsonc::Json, package: &str) -> Option<String> {
    use bloom_lang::jsonc::Kind;
    let project = json.get("project_info")?;
    let Kind::Array(clients) = &json.get("client")?.kind else { return None };
    let client = clients.iter().find(|c| {
        c.get("client_info")
            .and_then(|i| i.get("android_client_info"))
            .and_then(|i| i.get("package_name"))
            .and_then(|n| n.as_str())
            == Some(package)
    })?;
    let app_id = client.get("client_info")?.get("mobilesdk_app_id")?.as_str()?;
    let api_key = match &client.get("api_key")?.kind {
        Kind::Array(keys) => keys.first()?.get("current_key")?.as_str()?,
        _ => return None,
    };
    let mut values = vec![
        ("google_app_id", app_id),
        ("google_api_key", api_key),
        ("google_crash_reporting_api_key", api_key),
        ("gcm_defaultSenderId", project.get("project_number")?.as_str()?),
        ("project_id", project.get("project_id")?.as_str()?),
    ];
    if let Some(bucket) = project.get("storage_bucket").and_then(|b| b.as_str()) {
        values.push(("google_storage_bucket", bucket));
    }
    if let Some(url) = project.get("firebase_url").and_then(|u| u.as_str()) {
        values.push(("firebase_database_url", url));
    }
    let mut out = String::from(
        "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!-- Generated by bloom-native from app.googleServices. Do not edit. -->\n<resources>\n",
    );
    for (name, value) in values {
        out.push_str(&format!("  <string name=\"{name}\" translatable=\"false\">{}</string>\n", xml(value)));
    }
    out.push_str("</resources>\n");
    Some(out)
}

/// The widgets' resources and glue (`crate::widgets`), and the manifest's `<receiver>`s for them; nothing, and every
/// file of an earlier build's widgets removed, for an app without.
fn write_widgets(dir: &Path, program: &Program, namespace: &str) -> Result<String, String> {
    let res = dir.join("app/src/main/res");
    let glue_dir = dir.join("app/src/main/kotlin").join(namespace.replace('.', "/")).join("widgets");
    let _ = std::fs::remove_dir_all(&glue_dir);
    for folder in std::fs::read_dir(&res).into_iter().flatten().flatten() {
        let _ = std::fs::remove_file(folder.path().join("bloom_widgets.xml"));
    }
    for entry in std::fs::read_dir(res.join("xml")).into_iter().flatten().flatten() {
        if entry.file_name().to_string_lossy().starts_with("bloom_widget_") {
            let _ = std::fs::remove_file(entry.path());
        }
    }
    let Some(glue) = crate::widgets::glue(program, namespace) else { return Ok(String::new()) };
    write(&glue_dir.join("BloomAppWidgets.kt"), &glue)?;
    let mut receivers = std::collections::HashSet::new();
    for widget in &program.app.widgets {
        let receiver = crate::widgets::receiver_name(widget, namespace);
        if !receivers.insert(receiver.clone()) {
            return Err(format!("two widgets use Android receiver `{receiver}`"));
        }
        if let Some(source) = crate::widgets::receiver_file(widget, namespace) {
            write(&glue_dir.join(format!("BloomReceiver{}.kt", widget.name)), &source)?;
        }
        let name = crate::widgets::resource_name(widget);
        write(&res.join("xml").join(format!("{name}.xml")), &crate::widgets::provider_info(widget))?;
        if let Some(preview) = &widget.preview {
            let bytes = std::fs::read(program.root.join(preview))
                .map_err(|e| format!("the widget `{}`'s preview {preview}: {e}", widget.name))?;
            let target = res.join("drawable-nodpi").join(format!("{name}_preview.png"));
            std::fs::create_dir_all(target.parent().unwrap_or(&res)).map_err(|e| e.to_string())?;
            std::fs::write(&target, bytes).map_err(|e| format!("{}: {e}", target.display()))?;
        }
    }
    let catalogs: Vec<(String, String)> = bloom_lang::i18n::build_catalog_files(&program.root)
        .into_iter()
        .map(|f| (f.locale, f.text))
        .collect();
    for (folder, text) in crate::widgets::strings(&program.app, &catalogs) {
        write(&res.join(folder).join("bloom_widgets.xml"), &text)?;
    }
    Ok(crate::widgets::manifest_receivers(&program.app, namespace))
}

/// The launch window of `App(splash:splashImage:splashImageWidth:)` (expo-splash-screen's): its colour in each scheme
/// (`values/bloom_splash.xml`, `values-night/`), the image as it is (`drawable-nodpi/bloom_splash_image.png`) drawn
/// `splashImageWidth` dp wide and centred, the window before Android 12 (`drawable/bloom_splash.xml`, the `BloomLaunch` theme's
/// background) and Android 12's splash (`values-v31`: `windowSplashScreenBackground` and the image as
/// `windowSplashScreenAnimatedIcon`, on the system's 288 dp icon canvas). Whether the app has one: with none, every file goes and
/// the window is the theme's.
fn write_splash(
    dir: &Path,
    app: &bloom_lang::package::AppSettings,
    root: &Path,
    tv: bool,
) -> Result<bool, String> {
    let res = dir.join("app/src/main/res");
    let files = [
        "values/bloom_splash.xml",
        "values-night/bloom_splash.xml",
        "values-v31/bloom_splash.xml",
        "drawable/bloom_splash.xml",
        "drawable/bloom_splash_icon.xml",
        "drawable-nodpi/bloom_splash_image.png",
    ];
    for file in files {
        let _ = std::fs::remove_file(res.join(file));
    }
    let image = app.splash_image.as_deref();
    let Some([light, night]) = app.android_splash_background().or_else(|| {
        image.map(|_| {
            let page = if tv { "#000000" } else { "#FFFFFF" };
            [page.to_string(), page.to_string()]
        })
    }) else {
        return Ok(false);
    };
    let colour = |c: &str| {
        format!(
            "<resources>\n  <!-- The launch window's background (App(splash:)). -->\n  <color name=\"bloom_splash\">{c}</color>\n</resources>\n"
        )
    };
    write(&res.join("values/bloom_splash.xml"), &colour(&light))?;
    if night != light {
        write(&res.join("values-night/bloom_splash.xml"), &colour(&night))?;
    }
    let logo = match image {
        Some(file) => {
            let bytes = std::fs::read(root.join(file)).map_err(|e| format!("`splashImage:` {file}: {e}"))?;
            let (w, h) = bloom_android_res::Raster::decode(&bytes)
                .map_err(|e| format!("`splashImage:` {file} is no PNG Android can draw: {e}"))?
                .size();
            let target = res.join("drawable-nodpi/bloom_splash_image.png");
            std::fs::create_dir_all(target.parent().unwrap_or(dir))
                .map_err(|e| format!("{}: {e}", target.display()))?;
            std::fs::write(&target, bytes).map_err(|e| format!("{}: {e}", target.display()))?;
            let width =
                app.splash_image_width.unwrap_or(bloom_lang::package::AppSettings::SPLASH_IMAGE_WIDTH);
            let height = (u64::from(width) * u64::from(h)).div_ceil(u64::from(w.max(1)));
            Some(format!(
                "  <item android:width=\"{width}dp\" android:height=\"{height}dp\" android:gravity=\"center\" android:drawable=\"@drawable/bloom_splash_image\" />\n"
            ))
        }
        None => None,
    };
    let head = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!-- Generated by bloom-native from App(splash:splashImage:splashImageWidth:). Do not edit. -->\n<layer-list xmlns:android=\"http://schemas.android.com/apk/res/android\">\n";
    write(
        &res.join("drawable/bloom_splash.xml"),
        &format!(
            "{head}  <item android:drawable=\"@color/bloom_splash\" />\n{}</layer-list>\n",
            logo.as_deref().unwrap_or("")
        ),
    )?;
    // Android 12 draws the icon on a 288 dp canvas (an icon with no background of its own, masked to a 192 dp circle): the
    // canvas is a clear 288 dp layer, so the image is its own width whether the system sizes the drawable or scales it.
    let icon = if let Some(logo) = &logo {
        write(
            &res.join("drawable/bloom_splash_icon.xml"),
            &format!(
                "{head}  <item android:width=\"288dp\" android:height=\"288dp\" android:drawable=\"@android:color/transparent\" />\n{logo}</layer-list>\n"
            ),
        )?;
        "    <item name=\"android:windowSplashScreenAnimatedIcon\">@drawable/bloom_splash_icon</item>\n"
    } else {
        ""
    };
    write(
        &res.join("values-v31/bloom_splash.xml"),
        &format!(
            "<resources>\n  <!-- Android 12's splash (App(splash:splashImage:)): its background and, with an image, the image in place of the launcher icon. -->\n  <style name=\"BloomLaunch\" parent=\"AppTheme\">\n    <item name=\"android:windowBackground\">@drawable/bloom_splash</item>\n    <item name=\"android:windowSplashScreenBackground\">@color/bloom_splash</item>\n{icon}  </style>\n</resources>\n"
        ),
    )?;
    Ok(true)
}

fn write(path: &Path, text: &str) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    std::fs::write(path, text).map_err(|e| format!("{}: {e}", path.display()))
}

/// The module whose `App` view is the activity's content: the app target, by convention the
/// module named like the package.
/// The Kotlin package of the module whose file is the app's screensaver (`app.screensaver.screen`, or the platform alternative of it the
/// build chose): where its `Screensaver` composable is.
fn screensaver_package(program: &Program) -> Option<String> {
    let screen = program.app.screensaver.as_ref()?;
    let base = bloom_lang::modules::absolute(&program.root.join(&screen.screen)).with_extension("");
    let module = program.modules.iter().filter(|m| !m.std).find(|m| {
        m.files.iter().any(|f| {
            let path = bloom_lang::modules::absolute(&f.path);
            path.with_extension("") == base
                || bloom_lang::modules::platform_base(&path).is_some_and(|b| b == base)
        })
    })?;
    Some(crate::kotlin::package_of(&program.name, &module.name))
}

fn app_module(program: &Program) -> String {
    program
        .modules
        .iter()
        .find(|m| m.name == program.name)
        .or_else(|| program.modules.iter().find(|m| m.files.iter().any(|f| f.source.contains("struct App:"))))
        .map(|m| m.name.clone())
        .unwrap_or_else(|| program.name.clone())
}

/// Text for an XML attribute or element.
fn xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "\\'")
}

/// Java's reserved words: a segment of an application ID that is one (`org.mention.app.native`)
/// cannot name a package, so the namespace (the code's package and `R`'s) takes it with a `_`.
const JAVA_RESERVED: &[&str] = &[
    "abstract",
    "assert",
    "boolean",
    "break",
    "byte",
    "case",
    "catch",
    "char",
    "class",
    "const",
    "continue",
    "default",
    "do",
    "double",
    "else",
    "enum",
    "extends",
    "final",
    "finally",
    "float",
    "for",
    "goto",
    "if",
    "implements",
    "import",
    "instanceof",
    "int",
    "interface",
    "long",
    "native",
    "new",
    "package",
    "private",
    "protected",
    "public",
    "return",
    "short",
    "static",
    "strictfp",
    "super",
    "switch",
    "synchronized",
    "this",
    "throw",
    "throws",
    "transient",
    "try",
    "void",
    "volatile",
    "while",
    "true",
    "false",
    "null",
];

/// The code's namespace for application ID `id`: the ID, each reserved segment with a `_`.
pub fn namespace_of(id: &str) -> String {
    id.split('.')
        .map(|s| if JAVA_RESERVED.contains(&s) { format!("{s}_") } else { s.to_string() })
        .collect::<Vec<_>>()
        .join(".")
}

pub fn write_project(dir: &Path, program: &Program, id: &str) -> Result<(), String> {
    project(dir, program, id, 26, true)
}

/// A distributable app uses the package's minimum SDK and the developer's release signing identity.
pub fn write_app_project(dir: &Path, program: &Program, id: &str, minimum_sdk: u32) -> Result<(), String> {
    project(dir, program, id, minimum_sdk.max(26), false)
}

fn project(dir: &Path, program: &Program, id: &str, minimum_sdk: u32, benchmark: bool) -> Result<(), String> {
    let release_signing = if benchmark {
        "signingConfig = signingConfigs.getByName(\"debug\")"
    } else {
        "signingConfig = signingConfigs.findByName(\"bloomRelease\")"
    };
    let signing_configs = if benchmark {
        ""
    } else {
        r#"  signingConfigs {
    System.getenv("BLOOM_ANDROID_KEYSTORE")?.let { store ->
      create("bloomRelease") {
        storeFile = file(store)
        storePassword = requireNotNull(System.getenv("BLOOM_ANDROID_KEYSTORE_PASSWORD"))
        keyAlias = System.getenv("BLOOM_ANDROID_KEY_ALIAS") ?: "upload"
        keyPassword = System.getenv("BLOOM_ANDROID_KEY_PASSWORD") ?: storePassword
      }
    }
  }
"#
    };

    let (abi_properties, bundle_abis, split_apks) = if benchmark {
        ("", "", "")
    } else {
        (
            r#"val bloomAbis = providers.gradleProperty("bloomArchitectures").orNull?.split(",").orEmpty()
val bloomSplitApks = providers.gradleProperty("bloomAbiSplits").orNull == "true"

"#,
            r#"    if (!bloomSplitApks && bloomAbis.isNotEmpty()) { ndk { abiFilters += bloomAbis } }
"#,
            r#"  splits {
    abi {
      isEnable = bloomSplitApks
      reset()
      if (bloomAbis.isNotEmpty()) include(*bloomAbis.toTypedArray())
      isUniversalApk = false
    }
  }
"#,
        )
    };
    let namespace = namespace_of(id);
    // `Package.bloom`'s `app: App(…)`: the name under the icon, the version, the icon.
    let app = &program.app;
    let label = app.display_name.clone().unwrap_or_else(|| program.name.clone());
    let version_code = if program.tv {
        app.build
            .unwrap_or(1)
            .checked_add(TV_VERSION_OFFSET)
            .filter(|code| *code <= MAX_VERSION_CODE)
            .ok_or_else(|| {
                format!(
                    "the TV bundle's versionCode is `build:` plus {TV_VERSION_OFFSET}, past Google Play's {MAX_VERSION_CODE}: `build:` is at most {}",
                    MAX_VERSION_CODE - TV_VERSION_OFFSET
                )
            })?
    } else {
        app.build.unwrap_or(1)
    };
    let version_name = app.version.clone().unwrap_or_else(|| "1.0.0".into());
    let header = "// Generated by bloom-native --target kotlin-compose. Do not edit.\n";
    let mut std_dependencies = String::new();
    if compiles_std(program, "WebSocket") {
        std_dependencies.push_str(&format!("  implementation(\"com.squareup.okhttp3:okhttp:{OKHTTP}\")\n"));
    }
    let notifications = compiles_std(program, "Notifications");
    if notifications {
        std_dependencies.push_str(&format!(
            "  implementation(\"com.google.firebase:firebase-messaging:{FIREBASE_MESSAGING}\")\n"
        ));
    }
    // Home-screen widgets: Jetpack Glance draws them, WorkManager reads their data and steps their rotations.
    if crate::widgets::module(program).is_some() {
        std_dependencies.push_str(&format!(
            "  implementation(\"androidx.glance:glance-appwidget:{}\")\n  implementation(\"androidx.work:work-runtime:{}\")\n",
            crate::widgets::GLANCE,
            crate::widgets::WORK
        ));
    }
    if compiles_std(program, "Camera") {
        for artifact in ["camera-core", "camera-camera2", "camera-lifecycle", "camera-view", "camera-video"] {
            std_dependencies
                .push_str(&format!("  implementation(\"androidx.camera:{artifact}:{CAMERAX}\")\n"));
        }
        std_dependencies.push_str(&format!(
            "  implementation(\"androidx.exifinterface:exifinterface:{EXIFINTERFACE}\")\n"
        ));
    }
    // MediaRender: Media3's Transformer and its GL effects (ExoPlayer, which every app links, is the same version), and the EXIF reader.
    if compiles_std(program, "MediaRender") {
        for artifact in ["media3-transformer", "media3-effect", "media3-common"] {
            std_dependencies
                .push_str(&format!("  implementation(\"androidx.media3:{artifact}:{MEDIA3}\")\n"));
        }
        if !compiles_std(program, "Camera") {
            std_dependencies.push_str(&format!(
                "  implementation(\"androidx.exifinterface:exifinterface:{EXIFINTERFACE}\")\n"
            ));
        }
    }
    // Map: MapLibre Native (its OkHttp is the one `WebSocket` links).
    if compiles_std(program, "Map") {
        std_dependencies.push_str(&format!("  implementation(\"org.maplibre.gl:android-sdk:{MAPLIBRE}\")\n"));
    }
    let mut std_repositories = String::new();
    if uses_livekit(program) {
        std_dependencies.push_str(&format!("  implementation(\"io.livekit:livekit-android:{LIVEKIT}\")\n"));
        // The group adapter checks each publication's LiveKit encryption type. Its
        // generated enum implements protobuf-lite, otherwise a runtime-only dependency.
        if compiles_std(program, "GroupMedia") {
            std_dependencies.push_str("  implementation(\"com.google.protobuf:protobuf-javalite:3.25.9\")\n");
        }
        std_repositories.push_str(
            "    maven(\"https://jitpack.io\") {\n      content { includeGroup(\"com.github.davidliu\") }\n    }\n",
        );
    }
    write(
        &dir.join("settings.gradle.kts"),
        &format!(
            "{header}pluginManagement {{\n  repositories {{\n    google()\n    mavenCentral()\n    gradlePluginPortal()\n  }}\n}}\n\ndependencyResolutionManagement {{\n  repositories {{\n    google()\n    mavenCentral()\n{std_repositories}  }}\n}}\n\nrootProject.name = \"{}Compose\"\ninclude(\":app\")\n",
            program.name
        ),
    )?;
    write(
        &dir.join("build.gradle.kts"),
        &format!(
            "{header}plugins {{\n  id(\"com.android.application\") version \"{AGP}\" apply false\n  id(\"org.jetbrains.kotlin.android\") version \"{KOTLIN}\" apply false\n  id(\"org.jetbrains.kotlin.plugin.compose\") version \"{KOTLIN}\" apply false\n}}\n"
        ),
    )?;
    write(
        &dir.join("gradle.properties"),
        "org.gradle.jvmargs=-Xmx4g\n\
# The Kotlin daemon compiles the app with the runtime in one module (Mention's is ~10 MB of Kotlin). Its own heap, not the 3 GB it\n\
# inherited from Gradle's (GC overhead limit exceeded on CI, 2026-12-11), and an 8 MB thread stack: Compose's applier inference\n\
# recurses once per bound composable, past Linux's 1 MB default (a StackOverflowError on CI; macOS's default is 2 MB).\n\
kotlin.daemon.jvmargs=-Xmx6g -Xss8m\n\
android.useAndroidX=true\nandroid.builtInKotlin=false\nandroid.newDsl=false\nkotlin.code.style=official\n# Bloom writes the sources just before each build: Gradle hashes them as it starts rather than trusting its file-system watcher,\n# which missed those writes and reported a changed program up to date (the APK of the build before).\norg.gradle.vfs.watch=false\n",
    )?;
    write(
        &dir.join("gradle/wrapper/gradle-wrapper.properties"),
        "distributionBase=GRADLE_USER_HOME\ndistributionPath=wrapper/dists\ndistributionUrl=https\\://services.gradle.org/distributions/gradle-9.4.1-bin.zip\nzipStoreBase=GRADLE_USER_HOME\nzipStorePath=wrapper/dists\n",
    )?;
    write(
        &dir.join("app/build.gradle.kts"),
        &format!(
            r#"{header}plugins {{
  id("com.android.application")
  id("org.jetbrains.kotlin.android")
  id("org.jetbrains.kotlin.plugin.compose")
}}

{abi_properties}android {{
  namespace = "{namespace}"
  compileSdk = 37
  // The newest NDK the SDK holds (its tools strip the native libraries and extract their symbols for the store release, below);
  // none installed, the Android plugin's own default.
  (System.getenv("ANDROID_HOME") ?: System.getenv("ANDROID_SDK_ROOT"))?.let {{ File(it, "ndk").listFiles() }}?.filter {{ it.isDirectory }}?.maxByOrNull {{ f ->
    f.name.split('.').map {{ it.toIntOrNull() ?: 0 }}.fold(0L) {{ acc, part -> acc * 100000 + part }}
  }}?.let {{ ndkVersion = it.name }}
  defaultConfig {{
    applicationId = "{id}"
    minSdk = {minimum_sdk}
    targetSdk = 36
    versionCode = {version_code}
    versionName = "{version_name}"
{bundle_abis}  }}
{split_apks}{signing_configs}  buildTypes {{
    // A development build is its own app beside the release one: `<id>.dev` (Oxy's convention, `org.mention.app.dev`),
    // so both install on one device and a development build never replaces the store's.
    debug {{
      applicationIdSuffix = ".dev"
      // `bloom build android` and `bloom run android` hand an app to try at full speed (`-PbloomDebuggable=false`): not debuggable,
      // so ART compiles it as it would the store's and Compose runs without the debugger's checks, and shrunk and optimized by R8
      // as the store's is (unshrunk, Compose keeps every source-information and trace call, and its 40 MB of dex run slower);
      // `bloom dev android` keeps it debuggable (`run-as`) and builds at once.
      val bloomTry = (findProperty("bloomDebuggable") as String?)?.toBoolean() == false
      isDebuggable = !bloomTry
      isMinifyEnabled = bloomTry
      isShrinkResources = bloomTry
      if (bloomTry) proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
    }}
    release {{
      isMinifyEnabled = true
      isShrinkResources = true
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
      // The native libraries' symbol tables go into the app bundle (`BUNDLE-METADATA/com.android.tools.build.debugsymbols`), where
      // Play reads them to symbolicate native crashes and ANRs, and the libraries the APKs carry are stripped; R8's mapping
      // already goes in (`…obfuscation/proguard.map`). A library built with its symbols (Allo's engine) gives them; a stripped
      // one gives none.
      ndk {{ debugSymbolLevel = "SYMBOL_TABLE" }}
      {release_signing}
    }}
  }}
  compileOptions {{
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }}
  buildFeatures {{ compose = true }}
  packaging {{ resources {{ excludes += "/META-INF/{{AL2.0,LGPL2.1}}" }} }}
}}

kotlin {{
  compilerOptions {{ jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }}
}}

dependencies {{
  implementation("androidx.activity:activity-compose:{ACTIVITY}")
  implementation("androidx.browser:browser:{BROWSER}")
  implementation("androidx.customview:customview:1.1.0")
  implementation("androidx.compose.runtime:runtime:{COMPOSE}")
  implementation("androidx.compose.ui:ui:{COMPOSE}")
  implementation("androidx.compose.foundation:foundation:{COMPOSE}")
  implementation("androidx.profileinstaller:profileinstaller:{PROFILEINSTALLER}")
  implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:{COROUTINES}")
  implementation("androidx.media3:media3-exoplayer:{MEDIA3}")
  implementation("androidx.media3:media3-exoplayer-hls:{MEDIA3}")
  implementation("androidx.media3:media3-session:{MEDIA3}")
  implementation("com.airbnb.android:lottie-compose:{LOTTIE}")
{std_dependencies}}}
"#
        ),
    )?;
    // Deep links: the app's URL schemes (`mention://p/42`) and, verified, its web hosts' `https`
    // addresses (`App(links:)`, Android App Links), each opening the route its path names.
    let schemes =
        if app.schemes.is_empty() { vec![program.name.to_lowercase()] } else { app.schemes.clone() };
    let mut links = String::new();
    for scheme in &schemes {
        let _ = std::fmt::Write::write_fmt(
            &mut links,
            format_args!(
                "      <intent-filter>\n        <action android:name=\"android.intent.action.VIEW\" />\n        <category android:name=\"android.intent.category.DEFAULT\" />\n        <category android:name=\"android.intent.category.BROWSABLE\" />\n        <data android:scheme=\"{}\" />\n      </intent-filter>\n",
                xml(scheme)
            ),
        );
    }
    if !app.links.is_empty() {
        links.push_str("      <intent-filter android:autoVerify=\"true\">\n        <action android:name=\"android.intent.action.VIEW\" />\n        <category android:name=\"android.intent.category.DEFAULT\" />\n        <category android:name=\"android.intent.category.BROWSABLE\" />\n        <data android:scheme=\"https\" />\n");
        for host in &app.links {
            let _ = std::fmt::Write::write_fmt(
                &mut links,
                format_args!("        <data android:host=\"{}\" />\n", xml(host)),
            );
        }
        links.push_str("      </intent-filter>\n");
    }
    // `App(shareTarget:)`: the app in the system's share menu, one item shared (`ACTION_SEND`) of any of its types, and several
    // files at once (`ACTION_SEND_MULTIPLE`) of its file types. The activity hands the share to the route (`BloomShareTarget`).
    if let Some(target) = &app.share_target {
        let data = |types: &mut dyn Iterator<Item = &String>| -> String {
            types.map(|t| format!("        <data android:mimeType=\"{}\" />\n", xml(t))).collect()
        };
        let _ = std::fmt::Write::write_fmt(
            &mut links,
            format_args!(
                "      <intent-filter>\n        <action android:name=\"android.intent.action.SEND\" />\n        <category android:name=\"android.intent.category.DEFAULT\" />\n{}      </intent-filter>\n",
                data(&mut target.types.iter())
            ),
        );
        if target.file_types().next().is_some() {
            let _ = std::fmt::Write::write_fmt(
                &mut links,
                format_args!(
                    "      <intent-filter>\n        <action android:name=\"android.intent.action.SEND_MULTIPLE\" />\n        <category android:name=\"android.intent.category.DEFAULT\" />\n{}      </intent-filter>\n",
                    data(&mut target.file_types())
                ),
            );
        }
    }
    // `App(permissions:, declaredPermissions:, queries:)`: what the app asks for, what it defines for
    // the apps of its signer, and the packages and providers it can see.
    let declared = app.android_declared_permissions();
    // An app that uses the camera declares it (and that a device without one still installs it).
    let camera = compiles_std(program, "Camera") || uses_call_media(program);
    let mut base = vec!["android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE"];
    if camera {
        base.push("android.permission.CAMERA");
    }
    // An app that records the microphone, streams it, or speaks in a live audio room, declares it, and that a device without one still
    // installs it.
    let live_audio = uses_livekit(program);
    let audio_stream = compiles_std(program, "AudioStream");
    let microphone = compiles_std(program, "Audio") || live_audio || audio_stream;
    if microphone {
        base.push("android.permission.RECORD_AUDIO");
    }
    // A live room or an audio stream routes its audio (speaker, earpiece, headset) and sets the communication mode: WebRTC's audio
    // device for a room, `AudioStreamExterns.kt` for a stream.
    if live_audio || audio_stream {
        base.push("android.permission.MODIFY_AUDIO_SETTINGS");
    }
    // An app that reads the device's location declares both of its permissions: the precise one is asked with the
    // approximate one, and a person may grant either. One that asks only for the approximate location
    // (`permissions: [.approximateLocation]`) declares the approximate one alone, so the precise fix is never offered.
    if compiles_std(program, "Geolocation") {
        base.push("android.permission.ACCESS_COARSE_LOCATION");
        if !app.approximate_location_only() {
            base.push("android.permission.ACCESS_FINE_LOCATION");
        }
    }
    // An app that reads the address book or the calendars declares that permission, and only then (`Permissions.request(.contacts)`,
    // `.calendar`, asked by `DeviceContacts.search` and `DeviceCalendar.events`).
    if compiles_std(program, "DeviceContacts") {
        base.push("android.permission.READ_CONTACTS");
    }
    if compiles_std(program, "DeviceCalendar") {
        base.push("android.permission.READ_CALENDAR");
    }
    // An app that shows notifications asks for them (Android 13+; `Permissions.request(.notifications)`), and sets its local
    // notifications' alarms again at boot (a permission the system grants at install, for a receiver enabled only while one is
    // scheduled). It declares no exact alarms (`SCHEDULE_EXACT_ALARM`, which the person grants in the system's settings).
    let call_notification = compiles_std(program, "CallNotification");
    if notifications || call_notification {
        base.push("android.permission.POST_NOTIFICATIONS");
    }
    if notifications {
        base.push("android.permission.RECEIVE_BOOT_COMPLETED");
    }
    let mut uses = bloom_lang::package::android_uses_permissions(&base, &app.permissions);
    if camera {
        uses.push_str(
            "  <uses-feature android:name=\"android.hardware.camera\" android:required=\"false\" />\n",
        );
    }
    if microphone {
        uses.push_str(
            "  <uses-feature android:name=\"android.hardware.microphone\" android:required=\"false\" />\n",
        );
    }
    // The TV bundle (docs/tv.mdx §1): only TVs install it (Leanback), and it requires no hardware a TV may lack (Play offers an app only to
    // devices with every feature it requires, and a permission implies its hardware: the location ones the location and its GPS, a
    // Bluetooth one, which LiveKit's SDK merges in, Bluetooth). A TV has no touch screen, and the location it reads comes from its network.
    let tv = program.tv.then(|| app.tv.as_ref().ok_or("`bloom build android --tv` builds the app's TV bundle: its bloom.json declares `app.tv` (`\"tv\": { \"banner\": \"assets/tv-banner.png\" }`)")).transpose()?;
    if tv.is_some() {
        uses.push_str(
            "  <uses-feature android:name=\"android.software.leanback\" android:required=\"true\" />\n",
        );
        // `replace`: a library's own declaration (LiveKit's Bluetooth) is this one, not merged with it.
        for hardware in TV_NOT_REQUIRED {
            uses.push_str(&format!(
                "  <uses-feature android:name=\"{hardware}\" android:required=\"false\" tools:node=\"replace\" />\n"
            ));
        }
    }
    // LiveKit's SDK merges in what a room with video and screen sharing needs: an audio room asks for none of it (no camera, unless the
    // app's own `Camera` does; no screen capture, its permission or its service).
    let mut removed = String::new();
    if live_audio {
        if !camera {
            removed.push_str(
                "  <uses-permission android:name=\"android.permission.CAMERA\" tools:node=\"remove\" />\n",
            );
        }
        removed.push_str(
            "  <uses-permission android:name=\"android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION\" tools:node=\"remove\" />\n",
        );
    }
    uses.push_str(&removed);
    let removed_services = if live_audio {
        "    <!-- LiveKit's screen sharing, which an audio room never starts. -->\n    <service android:name=\"io.livekit.android.room.track.screencapture.ScreenCaptureService\" tools:node=\"remove\" />\n"
    } else {
        ""
    };
    // The app's baseline profile: Bloom's runtime and the app's own code (`bloom/<app>/`, the theme engine, the activity) are
    // hot, so ART compiles them ahead of time when the app is installed (`profileinstaller`, a store's install, `bloom run`'s
    // `cmd package compile`) instead of interpreting a screen's composables and JIT-compiling them while it scrolls. The
    // Compose libraries bring their own.
    let activity_package = namespace.replace('.', "/");
    write(
        &dir.join("app/src/main/baseline-prof.txt"),
        &format!(
            "# Generated by bloom-native (target kotlin-compose). Do not edit.\nHSPLso/oxy/bloom/**->**(**)**\nHSPLbloom/**->**(**)**\nHSPL{activity_package}/**->**(**)**\n"
        ),
    )?;
    // R8 renames and merges classes: an error's class name is what `JSError` reads as its name (`error.name`), so every throwable
    // keeps its own, and a route's class is its case (`sameCase`), so no two cases become one.
    // LiveKit’s WebRTC (LiveKit's prefixed build) loads `livekit.org.jni_zero.JniInit` by name from `JNI_OnLoad`, and neither its AAR nor
    // LiveKit's keeps it: stripped, the release app aborts as it starts (Mention's Expo app kept it the same way).
    let live_audio_rules = if uses_livekit(program) {
        "# LiveKit’s WebRTC loads its JNI glue by name (LiveAudioExterns.kt): R8 keeps it. Its JniZero names a class the AAR\n# does not ship (JniZeroJni, generated for apps that register natives by hand), which nothing here loads.\n-keep class livekit.org.jni_zero.** { *; }\n-dontwarn livekit.org.jni_zero.JniZeroJni\n"
    } else {
        ""
    };
    write(
        &dir.join("app/proguard-rules.pro"),
        &format!(
            "# Generated by bloom-native (target kotlin-compose). Do not edit.\n# An error's class name is its `JSError` name.\n-keepnames class * extends java.lang.Throwable\n# Two routes are the same case by their class (`sameCase`): R8 never merges two cases into one class.\n-keep,allowshrinking,allowobfuscation class * implements so.oxy.bloom.ui.Routable\n{live_audio_rules}"
        ),
    )?;
    // A development build to try is profileable from the shell (Perfetto's app sections, simpleperf), though not debuggable: how
    // it scrolls can be measured as it runs. `bloom dev android` writes its own (debuggable, so profileable already).
    write(
        &dir.join("app/src/debug/AndroidManifest.xml"),
        "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!-- Generated by bloom-native (target kotlin-compose). Do not edit. -->\n<manifest xmlns:android=\"http://schemas.android.com/apk/res/android\">\n  <application>\n    <profileable android:shell=\"true\" />\n  </application>\n</manifest>\n",
    )?;
    // The Custom Tabs browsers (the in-app browser, `Links.kt`) and the web's handlers, which Android 11+ hides unless `<queries>`
    // names them; then the app's own (`bloom.json`'s `queries`).
    let queries = format!(
        "  <queries>\n    <intent>\n      <action android:name=\"android.support.customtabs.action.CustomTabsService\" />\n    </intent>\n    <intent>\n      <action android:name=\"android.intent.action.VIEW\" />\n      <category android:name=\"android.intent.category.BROWSABLE\" />\n      <data android:scheme=\"https\" />\n    </intent>\n  </queries>\n{}",
        app.android_queries()
    );
    // An app that picks media can take it with the system's camera (`PhotoPicker.pick(source: .camera)`), which writes into a file of the
    // app's cache shared through this provider (`MediaExterns.kt`); an app with files of its own can hand one to the share sheet
    // (`FileBytes.share`, `DocumentsExterns.kt`), read through the same provider from `cacheDir/bloom-files`.
    let media = compiles_std(program, "Media");
    let documents = compiles_std(program, "Documents");
    let files = if media || documents {
        "    <!-- The app's own files other apps read: the camera's photo or video (PhotoPicker.pick(source: .camera), so/oxy/bloom/std/MediaExterns.kt) and a file handed to the share sheet (FileBytes.share, DocumentsExterns.kt). -->\n    <provider android:name=\"androidx.core.content.FileProvider\" android:authorities=\"${applicationId}.bloom-files\" android:exported=\"false\" android:grantUriPermissions=\"true\">\n      <meta-data android:name=\"android.support.FILE_PROVIDER_PATHS\" android:resource=\"@xml/bloom_files\" />\n    </provider>\n"
    } else {
        ""
    };
    if media || documents {
        let capture = if media { "  <cache-path name=\"capture\" path=\"bloom-capture/\" />\n" } else { "" };
        let shared = if documents { "  <cache-path name=\"files\" path=\"bloom-files/\" />\n" } else { "" };
        write(
            &dir.join("app/src/main/res/xml/bloom_files.xml"),
            &format!(
                "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!-- Generated by bloom-native. Do not edit. -->\n<paths>\n{capture}{shared}</paths>\n"
            ),
        )?;
    }
    // Push (`Notifications`): FCM's service, the channel and the small icon of what FCM shows while the app is not in front, and
    // the Firebase config of the app's id, written as the resources Firebase starts from. Its local notifications: the alarm's
    // receiver, and the one that sets the alarms again at boot, disabled until the app schedules one.
    let push = if notifications {
        let icon = if app.adaptive_icon.as_ref().is_some_and(|icon| icon.monochrome.is_some()) {
            "    <meta-data android:name=\"com.google.firebase.messaging.default_notification_icon\" android:resource=\"@mipmap/ic_launcher_monochrome\" />\n"
        } else {
            ""
        };
        format!(
            "    <!-- Notifications' push (so/oxy/bloom/std/NotificationsExterns.kt): FCM's events, its channel and small icon. -->\n    <service android:name=\"so.oxy.bloom.std.BloomMessagingService\" android:exported=\"false\">\n      <intent-filter>\n        <action android:name=\"com.google.firebase.MESSAGING_EVENT\" />\n      </intent-filter>\n    </service>\n    <meta-data android:name=\"com.google.firebase.messaging.default_notification_channel_id\" android:value=\"default\" />\n{icon}    <!-- Notifications' local notifications: their alarms, and setting them again at boot while one is scheduled. -->\n    <receiver android:name=\"so.oxy.bloom.std.BloomNotificationAlarm\" android:exported=\"false\" />\n    <receiver android:name=\"so.oxy.bloom.std.BloomNotificationReschedule\" android:enabled=\"false\" android:exported=\"false\">\n      <intent-filter>\n        <action android:name=\"android.intent.action.BOOT_COMPLETED\" />\n      </intent-filter>\n    </receiver>\n"
        )
    } else {
        String::new()
    };
    let call_end = if call_notification {
        "    <receiver android:name=\"so.oxy.bloom.std.BloomCallEnd\" android:exported=\"false\" />\n"
    } else {
        ""
    };
    write_firebase_config(dir, program, id, notifications)?;
    // The app's home-screen widgets (docs/home-screen-widgets.mdx): their providers, each one's picker entry, and the
    // classes their views are drawn and their data read by.
    let widgets = write_widgets(dir, program, &namespace)?;
    // The app's screensaver where this build runs it (`app.screensaver.on`, docs/screensaver.mdx): the form factors it covers, the TV
    // bundle a TV's, the phone build a phone's and a tablet's. Of those two, one alone is told apart on the device by its smallest
    // width (600 dp and over is a tablet): the host checks it, and the dream is enabled by a `values-sw600dp` resource.
    let covered: &[&str] = if program.tv { &["tv"] } else { &["phone", "tablet"] };
    let runs_on = app.screensaver.as_ref().map(|s| s.on_of(covered)).unwrap_or_default();
    let only = (runs_on.len() == 1 && covered.len() > 1).then(|| runs_on[0]);
    for (folder, tablet) in [("values", false), ("values-sw600dp", true)] {
        let file = dir.join("app/src/main/res").join(folder).join("bloom_screensaver.xml");
        match only {
            Some(form_factor) => write(
                &file,
                &format!(
                    "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!-- Generated by bloom-native: whether the app's dream runs here (app.screensaver.on). Do not edit. -->\n<resources>\n  <bool name=\"bloom_screensaver_dream\">{}</bool>\n</resources>\n",
                    (form_factor == "tablet") == tablet
                ),
            )?,
            None => {
                let _ = std::fs::remove_file(&file);
            }
        }
    }
    // The app's screensaver as the system's (`app.screensaver.system`, docs/screensaver.mdx): an Android dream, which only the system binds.
    let dream = if !runs_on.is_empty() && app.screensaver.as_ref().is_some_and(|s| s.system) {
        let enabled = if only.is_some() { " android:enabled=\"@bool/bloom_screensaver_dream\"" } else { "" };
        format!(
            "    <!-- The app's screensaver as the system's (app.screensaver.system, docs/screensaver.mdx): Android TV lists it among its screensavers, a phone or tablet shows it while it charges or is docked. -->\n    <service android:name=\".ScreensaverDream\" android:exported=\"true\"{enabled} android:label=\"@string/app_name\" android:permission=\"android.permission.BIND_DREAM_SERVICE\">\n      <intent-filter>\n        <action android:name=\"android.service.dreams.DreamService\" />\n        <category android:name=\"android.intent.category.DEFAULT\" />\n      </intent-filter>\n    </service>\n"
        )
    } else {
        String::new()
    };
    // Plain `http://` to the hosts the app names (`cleartextHosts:`, a local model's server on the device), which Android refuses by
    // default: its network security config permits them alone. An app that names none has no config, and a stale one goes.
    let security_file = dir.join("app/src/main/res/xml/bloom_network_security.xml");
    let security = match app.android_network_security() {
        Some(config) => {
            write(&security_file, &config)?;
            " android:networkSecurityConfig=\"@xml/bloom_network_security\""
        }
        None => {
            let _ = std::fs::remove_file(&security_file);
            ""
        }
    };
    // The launch window (`App(splash:splashImage:splashImageWidth:)`): its resources, and the activity's launch theme while it has one.
    let splash = write_splash(dir, app, &program.root, tv.is_some())?;
    let launch_theme = if splash { " android:theme=\"@style/BloomLaunch\"" } else { "" };
    // The TV launcher lists the app by its banner, from the TV bundle's main activity (`LEANBACK_LAUNCHER`).
    let (banner, launcher) = if tv.is_some() {
        (" android:banner=\"@drawable/tv_banner\"", "LEANBACK_LAUNCHER")
    } else {
        ("", "LAUNCHER")
    };
    write(
        &dir.join("app/src/main/AndroidManifest.xml"),
        &format!(
            r#"<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by bloom-native (target kotlin-compose). Do not edit. -->
<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">
{declared}{uses}{queries}  <application android:label="@string/app_name" android:icon="@mipmap/ic_launcher" android:roundIcon="@mipmap/ic_launcher_round"{banner} android:allowBackup="false" android:supportsRtl="true" android:theme="@style/AppTheme" android:enableOnBackInvokedCallback="true"{security}>
    <activity android:name=".MainActivity"{launch_theme} android:exported="true" android:launchMode="singleTask" android:configChanges="keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|smallestScreenSize" android:supportsPictureInPicture="true" android:resizeableActivity="true" android:windowSoftInputMode="adjustResize">
      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.{launcher}" />
      </intent-filter>
{links}    </activity>
    <!-- BloomPlatform.context, set as the app starts (so/oxy/bloom/std/Platform.kt). -->
    <provider android:name="so.oxy.bloom.std.BloomPlatformInit" android:authorities="${{applicationId}}.bloom-platform" android:exported="false" />
{files}{removed_services}{push}{call_end}{widgets}{dream}  </application>
</manifest>
"#
        ),
    )?;
    write(
        &dir.join("app/src/main/res/values/strings.xml"),
        &format!("<resources>\n  <string name=\"app_name\">{}</string>\n</resources>\n", xml(&label)),
    )?;
    // The launcher icon, as every Android build of the app writes it (`adaptiveIcon:`, `icon:`,
    // else Bloom's own).
    bloom_android_res::write_android_resources(
        &app.android_launcher_icon(&program.root),
        &program.root,
        &dir.join("app/src/main/res"),
    )?;
    let banner_file = dir.join("app/src/main/res/drawable-xhdpi/tv_banner.png");
    let _ = std::fs::remove_file(&banner_file);
    if let Some(tv) = tv {
        let from = program.root.join(&tv.banner);
        let bytes = std::fs::read(&from).map_err(|e| format!("`tv.banner` {}: {e}", tv.banner))?;
        let size = bloom_android_res::Raster::decode(&bytes)
            .map_err(|e| format!("`tv.banner` {}: {e}", tv.banner))?
            .size();
        let (width, height) = bloom_lang::package::TvSettings::BANNER;
        if size != (width, height) {
            return Err(format!(
                "`tv.banner` {} is {} × {}: the TV launcher's banner is {width} × {height} pixels",
                tv.banner, size.0, size.1
            ));
        }
        std::fs::create_dir_all(banner_file.parent().unwrap_or(dir))
            .map_err(|e| format!("{}: {e}", banner_file.display()))?;
        std::fs::write(&banner_file, bytes).map_err(|e| format!("{}: {e}", banner_file.display()))?;
    }
    // The window behind the first frame: the TV's is dark, as its host is (docs/tv.mdx §1).
    let (theme, window) = if tv.is_some() {
        ("android:Theme.Material.NoActionBar", "@android:color/black")
    } else {
        ("android:Theme.Material.Light.NoActionBar", "@android:color/white")
    };
    write(
        &dir.join("app/src/main/res/values/styles.xml"),
        &format!(
            "<resources>\n  <style name=\"AppTheme\" parent=\"{theme}\">\n    <item name=\"android:windowBackground\">{window}</item>\n  </style>\n{}</resources>\n",
            if splash {
                "  <!-- The launch window (`App(splash:splashImage:)`) before Android 12: the activity's theme until its `onCreate` sets AppTheme. -->\n  <style name=\"BloomLaunch\" parent=\"AppTheme\">\n    <item name=\"android:windowBackground\">@drawable/bloom_splash</item>\n  </style>\n"
            } else {
                ""
            }
        ),
    )?;
    // The package's string catalogs, in the app's assets, registered before the first frame (as
    // `bloom build` registers them on TypeScript; the runtime's LocalizationExterns.kt is in every
    // build).
    let catalogs_dir = dir.join("app/src/main/assets/bloom/localizable");
    let _ = std::fs::remove_dir_all(&catalogs_dir);
    let mut register_catalogs = "";
    {
        // `Resources/Localizable/<locale>.json`, or `locales/<lang>.json` converted (ADR 0012), the app's
        // merged with those of the packages it depends on by `path:` (the app's entry wins).
        let files = bloom_lang::i18n::build_catalog_files(&program.root);
        for file in &files {
            write(&catalogs_dir.join(format!("{}.json", file.locale)), &file.text)?;
        }
        if !files.is_empty() {
            register_catalogs = "    so.oxy.bloom.std.registerBundledCatalogs(assets)\n";
        }
    }
    // The characters' frames (`AgentAvatar`, `AvatarGroup` of gemies, `AgentAvatarSelection`) are the app's assets
    // (`bloom/avatars/<preset>.{still,loops}.bav`), packed only into an app that draws one: about 3 MiB, deflated.
    let avatars_dir = dir.join("app/src/main/assets/bloom/avatars");
    let _ = std::fs::remove_dir_all(&avatars_dir);
    if uses_avatars(program) {
        for (name, bytes) in AVATAR_FRAMES {
            std::fs::create_dir_all(&avatars_dir).map_err(|e| format!("{}: {e}", avatars_dir.display()))?;
            std::fs::write(avatars_dir.join(name), bytes)
                .map_err(|e| format!("{}: {e}", avatars_dir.display()))?;
        }
    }
    // The catalogue a character built from its parts is drawn from (`bloom/avatar-parts/catalog.bac`), packed only into an app
    // that draws one (`uses_avatar_parts`): about 2 MiB, deflated.
    let parts_dir = dir.join("app/src/main/assets/bloom/avatar-parts");
    let _ = std::fs::remove_dir_all(&parts_dir);
    if uses_avatar_parts(program) {
        std::fs::create_dir_all(&parts_dir).map_err(|e| format!("{}: {e}", parts_dir.display()))?;
        std::fs::write(parts_dir.join("catalog.bac"), AVATAR_CATALOG)
            .map_err(|e| format!("{}: {e}", parts_dir.display()))?;
    }
    // The countries `PhoneInput` offers and their flags (`bloom/phone/{countries,flags}.json`, about 150 KB), packed only into
    // an app that draws one.
    let phone_dir = dir.join("app/src/main/assets/bloom/phone");
    let _ = std::fs::remove_dir_all(&phone_dir);
    if uses_phone_input(program) {
        write(&phone_dir.join("countries.json"), country_table("COUNTRIES_JSON"))?;
        write(&phone_dir.join("flags.json"), country_table("COUNTRY_FLAGS_JSON"))?;
    }
    // The files the app packs (`App(fonts:, resources:)`), in its assets: the runtime reads Bloom's faces from
    // `fonts/` by file name, and an `Image("name")` finds `resources/name.<ext>`. Bloom's own faces go first, in every
    // app (`BLOOM_FONTS`): a file the app packs under one of their names is its own face in their place.
    let resources: Vec<String> =
        program.bundled_resources().iter().map(|p| p.to_string_lossy().into_owned()).collect();
    for (folder, files) in [("fonts", &app.fonts), ("resources", &resources)] {
        let target = dir.join("app/src/main/assets").join(folder);
        let _ = std::fs::remove_dir_all(&target);
        if folder == "fonts" {
            std::fs::create_dir_all(&target).map_err(|e| format!("{}: {e}", target.display()))?;
            let own: Vec<&str> = files
                .iter()
                .filter_map(|f| Path::new(f.as_str()).file_name().and_then(|n| n.to_str()))
                .collect();
            // The runtime reads `InterVariable.ttf` before `Inter.ttf`: an app's `Inter.ttf` leaves Bloom's out.
            let replaced = |name: &str| {
                own.contains(&name) || (name == "InterVariable.ttf" && own.contains(&"Inter.ttf"))
            };
            for (name, bytes) in BLOOM_FONTS.iter().filter(|(name, _)| !replaced(name)) {
                std::fs::write(target.join(name), bytes).map_err(|e| format!("{}: {e}", target.display()))?;
            }
        }
        for file in files {
            let from = program.root.join(file);
            let bytes = std::fs::read(&from).map_err(|e| format!("`App({folder}:)` names {file}: {e}"))?;
            let name = from.file_name().unwrap_or_default();
            std::fs::create_dir_all(&target).map_err(|e| format!("{}: {e}", target.display()))?;
            std::fs::write(target.join(name), bytes).map_err(|e| format!("{}: {e}", target.display()))?;
        }
    }
    // What the activity is asked for (a permission, a picker) is registered as it is created.
    let register_results = if [
        "Permissions",
        "Media",
        "Camera",
        "Documents",
        "Audio",
        "Geolocation",
        "DeviceContacts",
        "DeviceCalendar",
        "HTTP",
    ]
    .iter()
    .any(|m| compiles_std(program, m))
    {
        "    so.oxy.bloom.std.BloomResults.register(this)\n"
    } else {
        ""
    };
    // Application-owned. A --runtime/--library island inherits this from its host.
    write(
        &dir.join("app/src/main/res/raw/bloom_connection_messages.json"),
        include_str!("../../../../runtime/assets/connection-messages.json"),
    )?;
    write(
        &dir.join("app/src/main/kotlin/so/oxy/bloom/ui/ConnectionFrame.kt"),
        include_str!("../../../../runtime/android/so/oxy/bloom/ui/ConnectionFrame.kt"),
    )?;
    let app_package = crate::kotlin::package_of(&program.name, &app_module(program));
    // The route a share opens (`App(shareTarget:)`), a Kotlin string; `null` where the app is no share target.
    let share_path = app.share_target.as_ref().map_or_else(
        || "null".to_string(),
        |t| format!("\"{}\"", t.path.replace('\\', "\\\\").replace('"', "\\\"").replace('$', "\\$")),
    );
    // A tapped notification's intent, as the activity starts and each time it is brought back (`Notifications.onOpen`).
    let (open_notification, reopen_notification) = if compiles_std(program, "Notifications") {
        (
            "    if (savedInstanceState == null) so.oxy.bloom.std.BloomNotifications.opened(intent)\n",
            "    so.oxy.bloom.std.BloomNotifications.opened(intent)\n",
        )
    } else {
        ("", "")
    };
    let open_notification = if call_notification {
        format!("{open_notification}    so.oxy.bloom.std.BloomCallNotifications.attach(this)\n")
    } else {
        open_notification.to_string()
    };
    // A program that awaits `confirm`/`alert` has the host's dialogs at its root.
    let root = if compiles_std(program, "Dialogs") { "App(); so.oxy.bloom.ui.DialogHost()" } else { "App()" };
    // A program that draws views off screen (`ViewSnapshot.render`) has their host at its root: it takes no room.
    let root = if compiles_std(program, "MediaRender") {
        format!("{root}; so.oxy.bloom.std.BloomSnapshotHost()")
    } else {
        root.to_string()
    };
    // The TV bundle's host (docs/tv.mdx §1): the overscan in the safe area (`bloomSafeDrawing`), the dark scheme unless the app says
    // otherwise, and the page's colour to the screen's edges.
    let (theme_provider, tv_host, tv_host_end, tv_bundle) = if tv.is_some() {
        (
            "BloomThemeProvider(dark = true)",
            "so.oxy.bloom.ui.BloomTvHost { ",
            " }",
            "    so.oxy.bloom.std.BloomWindow.tvBundle = true\n",
        )
    } else {
        ("BloomThemeProvider", "", "", "")
    };
    // A cover shares the activity's surface and its frame clock. Leave PiP above it.
    let (cover, cover_end) =
        if compiles_std(program, "Gallery") { ("so.oxy.bloom.ui.BloomCoverHost { ", " }") } else { ("", "") };
    let id_dir: std::path::PathBuf = namespace.split('.').collect();
    // The app's screensaver (docs/screensaver.mdx): the in-app host around the root, and with `system`, the dream that draws the same view.
    let screensaver = match app.screensaver.as_ref().filter(|_| !runs_on.is_empty()) {
        Some(settings) => Some((
            settings,
            screensaver_package(program).ok_or_else(|| {
                format!("`app.screensaver.screen` {}: no module of the program has it", settings.screen)
            })?,
        )),
        None => None,
    };
    let root = match &screensaver {
        Some((settings, package)) => format!(
            "so.oxy.bloom.ui.BloomScreensaverHost({}, {}screensaver = {{ {package}.Screensaver() }}) {{ {root}; so.oxy.bloom.ui.BloomToastStack() }}",
            settings.idle,
            only.map(|f| format!("formFactor = \"{f}\", ")).unwrap_or_default(),
        ),
        None => format!("{root}; so.oxy.bloom.ui.BloomToastStack()"),
    };
    let dream_file = dir.join("app/src/main/kotlin").join(&id_dir).join("ScreensaverDream.kt");
    match &screensaver {
        Some((settings, package)) if settings.system => write(
            &dream_file,
            &format!(
                "{header}package {namespace}\n\nimport androidx.compose.runtime.Composable\nimport so.oxy.bloom.ui.BloomThemeProvider\n\n/**\n * The app's screensaver as the system's (`app.screensaver.system`, docs/screensaver.mdx): an Android dream drawing the app's `Screensaver`\n * in its theme{tv_note}. The system owns its timeout and its waking.\n */\nclass ScreensaverDream : so.oxy.bloom.ui.BloomDreamService() {{\n  @Composable\n  override fun Screensaver() {{\n    {theme_provider} {{ {tv_host}{package}.Screensaver(){tv_host_end} }}\n  }}\n}}\n",
                tv_note = if tv.is_some() { ", in the TV host" } else { "" },
            ),
        )?,
        _ => {
            let _ = std::fs::remove_file(&dream_file);
        }
    }
    // A development build (debuggable, or `<id>.dev`) shows the screensaver on
    // `adb shell am start -n <id>.dev/<id>.MainActivity --ez bloom.screensaver true`.
    let (debug_screensaver, debug_screensaver_again) = if screensaver.is_some() {
        (
            "    so.oxy.bloom.ui.BloomScreensaver.debugIntent(this, intent)\n",
            "    so.oxy.bloom.ui.BloomScreensaver.debugIntent(this, intent)\n",
        )
    } else {
        ("", "")
    };
    // The launch window's theme (`BloomLaunch`, its splash) gives way to the app's before the window is made: the splash's logo is
    // never behind the app's views.
    let launch_set_theme = if splash { "    setTheme(R.style.AppTheme)\n" } else { "" };
    write(
        &dir.join("app/src/main/kotlin").join(id_dir).join("MainActivity.kt"),
        &format!(
            "{header}package {namespace}\n\nimport android.os.Bundle\nimport androidx.activity.ComponentActivity\nimport androidx.activity.compose.setContent\nimport androidx.activity.enableEdgeToEdge\nimport androidx.compose.runtime.CompositionLocalProvider\nimport {app_package}.App\nimport so.oxy.bloom.ui.BloomThemeProvider\nimport so.oxy.bloom.ui.LocalSystemBars\nimport so.oxy.bloom.ui.bloomSystemBars\nimport so.oxy.bloom.ui.ConnectionFrame\nimport so.oxy.bloom.ui.Navigation\n\nclass MainActivity : ComponentActivity() {{\n  override fun onCreate(savedInstanceState: Bundle?) {{\n{launch_set_theme}    so.oxy.bloom.std.bloomDevelopment = (applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0\n{register_catalogs}{register_results}    enableEdgeToEdge()\n    super.onCreate(savedInstanceState)\n{tv_bundle}    // A deep link or a share (`App(shareTarget:)`) that started the app opens its route as the stack starts.\n    if (savedInstanceState == null) (so.oxy.bloom.ui.BloomShareTarget.route(this, intent, {share_path}) ?: intent?.data)?.let {{ Navigation.open(it) }}\n{open_notification}{debug_screensaver}    setContent {{\n      // The app's root view may set the scheme (`.colorScope`): the system bars follow it.\n      CompositionLocalProvider(LocalSystemBars provides this@MainActivity.bloomSystemBars()) {{\n        {theme_provider} {{ {tv_host}so.oxy.bloom.ui.BloomLinkHost {{ so.oxy.bloom.ui.PictureInPictureHost {{ {cover}so.oxy.bloom.ui.BloomFocusHost {{ ConnectionFrame(R.raw.bloom_connection_messages) {{ {root} }} }}{cover_end} }} }}{tv_host_end} }}\n      }}\n    }}\n  }}\n\n  // Leaving the app while a video plays floats it (`BloomPictureInPicture`; Android 12+ enters on its own), and the window's comings and\n  // goings draw the video alone or the app again.\n  override fun onUserLeaveHint() {{\n    super.onUserLeaveHint()\n    so.oxy.bloom.ui.BloomPictureInPicture.leaving(this)\n  }}\n\n  override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: android.content.res.Configuration) {{\n    super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)\n    so.oxy.bloom.ui.BloomPictureInPicture.changed(isInPictureInPictureMode)\n  }}\n\n  // A deep link or a share while the app runs (`singleTask`): its route, over the screen in front.\n  override fun onNewIntent(intent: android.content.Intent) {{\n    super.onNewIntent(intent)\n    (so.oxy.bloom.ui.BloomShareTarget.route(this, intent, {share_path}) ?: intent.data)?.let {{ Navigation.open(it) }}\n{reopen_notification}{debug_screensaver_again}  }}\n\n  // Every key, touch, pointer and wheel goes to Bloom's input first (`BloomInput`): the screensaver takes what wakes it, then a key goes to\n  // the app's `.keyboardShortcut`s (the volume keys while a video plays set the app's sound too, and change the volume as always); the\n  // views get what nothing used.\n  override fun dispatchKeyEvent(event: android.view.KeyEvent): Boolean =\n    so.oxy.bloom.ui.BloomInput.key(this, event) || super.dispatchKeyEvent(event)\n\n  override fun dispatchTouchEvent(event: android.view.MotionEvent): Boolean =\n    so.oxy.bloom.ui.BloomInput.motion(event) || super.dispatchTouchEvent(event)\n\n  override fun dispatchGenericMotionEvent(event: android.view.MotionEvent): Boolean =\n    so.oxy.bloom.ui.BloomInput.motion(event) || super.dispatchGenericMotionEvent(event)\n}}\n"
        ),
    )?;
    for (path, text) in RUNTIME
        .iter()
        .chain(ENGINE)
        .chain(THEME_ENGINE)
        .chain(widget_runtime(program))
        .copied()
        .chain(std_runtime(program))
    {
        write(&dir.join("app/src/main/kotlin").join(path), text)?;
    }
    // A Kotlin class for each token set the runtime has none for, written from the spec as the project is (never a committed
    // copy, which every change to the spec or the runtime would leave stale).
    write(
        &dir.join("app/src/main/kotlin/so/oxy/bloom/tokens/TokenTypes.kt"),
        &crate::kotlin::token_types_source(),
    )?;
    Ok(())
}

#[cfg(test)]
mod view_argument_tests {
    use super::runtime_takes_view;

    /// A node whose every overload takes text is known to take no view; one with a composable content takes one; a name the runtime
    /// does not declare is unknown (nothing to report on).
    #[test]
    fn the_runtime_says_which_nodes_take_a_view() {
        assert_eq!(runtime_takes_view("CardTitle"), Some(false));
        assert_eq!(runtime_takes_view("Kbd"), Some(false));
        assert_eq!(runtime_takes_view("Button"), Some(true));
        assert_eq!(runtime_takes_view("Badge"), Some(true));
        assert_eq!(runtime_takes_view("NoSuchNodeAnywhere"), None);
    }
}
