//! `Package.bloom`: the package manifest (ADR 0002, section 2).
//!
//! The manifest is a declarative subset of Bloom: one `let package = Package(…)`
//! whose arguments are string, integer and boolean literals, arrays, and calls
//! of `Package` and the leading-dot members (`.app`, `.module`, `.iOS`, …). The
//! compiler evaluates it with no arbitrary code: there are no variables, no
//! functions, no interpolation and no imports, so reading a manifest can never
//! run anything.
//!
//! ```swift
//! let package = Package(
//!   name: "Mention",
//!   platforms: [.iOS(17), .android(26), .web],
//!   dependencies: [.package("BloomRouter", from: "1.0.0")],
//!   targets: [
//!     .app("Mention", dependencies: ["Posts"]),
//!     .module("Posts"),
//!     .bindings("Sentry", npm: "@sentry/react-native@6.2.0"),
//!     .tests("PostsTests", dependencies: ["Posts"]),
//!   ]
//! )
//! ```
//!
//! A package may also declare its modules beside their files: with `.modules(in: "Sources")`
//! among its targets, every `Sources/<Name>/Module.bloom` (`let module = Module(dependencies:
//! ["Posts"])`) is module `<Name>`, read by [`parse_package`] into the same target list. So a
//! new module adds a file and never edits `Package.bloom`. Its tests do the same: with
//! `.modules(in: "Tests")` too, every `Tests/<Name>/Module.bloom` that is `let module =
//! Tests(dependencies: ["Posts"])` is test target `<Name>`. Why: a `.tests(…)` line per test
//! target in `Package.bloom` was a list every pull request that added one collided on.

use std::fmt;
use std::path::{Path, PathBuf};

use crate::ast::Span;
use crate::diagnostic::{Diagnostic, closest};
use crate::lexer::{self, P, RawPart, Tok, Token};

/// The manifest's file name, at the package root.
pub const MANIFEST: &str = "Package.bloom";
/// The manifest of a package laid out by convention (ADR 0012): JSON with comments, the app's
/// identity and its external dependencies only; its modules, their dependencies, its routes and
/// its tests come from its folders ([`crate::layout`]).
pub const JSON_MANIFEST: &str = "bloom.json";
/// The lockfile beside it.
pub const RESOLVED: &str = "Package.resolved";
/// A module's own manifest, in its directory (`Sources/<Name>/Module.bloom`, or a test target's
/// `Tests/<Name>/Module.bloom`): read when the package's targets include `.modules(in:)` of that
/// directory, and never a module source.
pub const MODULE_MANIFEST: &str = "Module.bloom";

/// Whether a file named `name` is a manifest (`Package.bloom`, `Module.bloom`) rather than a
/// module source: walks of a target's `.bloom` files leave it out.
pub fn is_manifest(name: &str) -> bool {
    name == MANIFEST || name == MODULE_MANIFEST
}

/// The manifest of the package at `dir`: its `bloom.json`, else its `Package.bloom`; `None` when
/// `dir` is no package root. A directory with both is a package whose read reports it (B0817).
pub fn manifest_in(dir: &Path) -> Option<PathBuf> {
    [JSON_MANIFEST, MANIFEST].iter().map(|name| dir.join(name)).find(|path| path.is_file())
}

/// Whether `dir` is a package root: it holds a `bloom.json` or a `Package.bloom`.
pub fn is_package_dir(dir: &Path) -> bool {
    manifest_in(dir).is_some()
}

/// Whether `path` names a `bloom.json`.
pub fn is_json_manifest(path: &Path) -> bool {
    path.file_name().is_some_and(|name| name == JSON_MANIFEST)
}

/// Whether `path` is a test file of a package laid out by convention: `Feed.test.bloom`, or a
/// platform's (`Feed.test.web.bloom`).
pub fn is_test_file(path: &Path) -> bool {
    let Some(stem) = path.file_name().and_then(|n| n.to_str()).and_then(|n| n.strip_suffix(".bloom")) else {
        return false;
    };
    let stem = ["native", "android", "ios", "web"]
        .iter()
        .find_map(|p| stem.strip_suffix(&format!(".{p}")))
        .unwrap_or(stem);
    stem.ends_with(".test")
}

/// An evaluated `Package.bloom`.
#[derive(Debug, Clone, PartialEq)]
pub struct Manifest {
    pub name: String,
    pub name_span: Span,
    pub platforms: Vec<Platform>,
    pub dependencies: Vec<PackageDependency>,
    pub targets: Vec<Target>,
    /// `app: App(…)`: what the platform builds say about the app (its id, version, icon,
    /// splash, URL schemes and permissions). Every field has a default.
    pub app: AppSettings,
    /// Where a new `.package(…)` goes: the `dependencies:` array's `]`, or,
    /// without one, the `Package(` call's `)`.
    pub insert_dependency_at: InsertAt,
    /// `.modules(in: "Sources")`, `.modules(in: "Tests")`: the directories, relative to the package
    /// root, whose `<Name>/Module.bloom` files declare modules and test targets, each with the span
    /// of its string, in the manifest's order.
    pub modules_in: Vec<(String, Span)>,
    /// The `Module.bloom` files [`parse_package`] read, in target order: each one's path
    /// relative to the package root and its text (part of the package's cache keys).
    pub module_files: Vec<ModuleFile>,
    /// Read from a `bloom.json` (ADR 0012): the targets were found in the package's folders and
    /// their dependencies in their files' imports, so a file's imports are part of the graph.
    pub layout: bool,
    /// `bloom.json`'s `config` (ADR 0012): the values the module `BuildConfig` holds, each one per build. None without
    /// one, and for a `Package.bloom` package.
    pub config: Option<Vec<crate::build_config::Entry>>,
}

impl Manifest {
    /// Whether the package builds for `platform` (`"android"`, `"ios"`, `"web"`): its `platforms`
    /// list it (all three when it says none). A library's say where it may be built and used.
    pub fn builds_for(&self, platform: &str) -> bool {
        self.platforms.iter().any(|p| {
            matches!(
                (p, platform),
                (Platform::Android(_), "android") | (Platform::Ios(_), "ios") | (Platform::Web, "web")
            )
        })
    }

    /// Its platforms as `bloom.json` names them, for a message: `android, web`.
    pub fn platform_names(&self) -> String {
        let names: Vec<&str> = self
            .platforms
            .iter()
            .map(|p| match p {
                Platform::Android(_) => "android",
                Platform::Ios(_) => "ios",
                Platform::Web => "web",
            })
            .collect();
        names.join(", ")
    }

    /// `files`, the `.bloom` files under target `index`'s directory, as the target's own: a
    /// target nested deeper in it keeps its files, a test target beside a module (`beside_tests`)
    /// takes the `*.test.bloom` files and the module the others, and the target's generated files
    /// (`extra_files`) are added. `root` is the package's root, absolute.
    pub fn own_files(&self, root: &Path, index: usize, mut files: Vec<PathBuf>) -> Vec<PathBuf> {
        let abs = |p: &Path| crate::modules::absolute(p);
        let dir_of = |i: usize| abs(&root.join(self.targets[i].dir()));
        let own = dir_of(index);
        let nested: Vec<PathBuf> =
            (0..self.targets.len()).map(dir_of).filter(|d| *d != own && d.starts_with(&own)).collect();
        files.retain(|f| {
            let f = abs(f);
            !nested.iter().any(|n| f.starts_with(n))
        });
        let target = &self.targets[index];
        let splits = self.layout
            && (target.beside_tests
                || self.targets.iter().any(|t| t.beside_tests && abs(&root.join(t.dir())) == own));
        if splits {
            let tests = target.kind == TargetKind::Tests;
            files.retain(|f| is_test_file(f) == tests);
        }
        for extra in &target.extra_files {
            let path = root.join(extra);
            if path.is_file() && !files.contains(&path) {
                files.push(path);
            }
        }
        files.sort();
        files
    }

    /// Of `candidates` (targets whose directories hold `file`, the deepest first), the one that owns
    /// it: a `*.test.bloom` file is the test target's beside its module.
    pub fn owner_of(&self, file: &Path, candidates: &[usize]) -> Option<usize> {
        let first = *candidates.first()?;
        if !self.layout {
            return Some(first);
        }
        let generated = candidates
            .iter()
            .copied()
            .find(|&i| self.targets[i].extra_files.iter().any(|e| file.ends_with(e)));
        if let Some(i) = generated {
            return Some(i);
        }
        let depth = self.targets[first].depth();
        let tests = is_test_file(file);
        candidates
            .iter()
            .copied()
            .filter(|&i| self.targets[i].depth() == depth)
            .find(|&i| (self.targets[i].kind == TargetKind::Tests) == tests)
            .or(Some(first))
    }
}

/// A `Module.bloom` read into a [`Manifest`].
#[derive(Debug, Clone, PartialEq)]
pub struct ModuleFile {
    /// Relative to the package root: `Sources/Feed/Module.bloom`.
    pub path: PathBuf,
    pub source: String,
}

/// `app: App(id: "so.oxy.mention", version: "1.2.0", build: 42, displayName: "Mention",
/// schemes: ["mention"], icon: "Resources/AppIcon.png", splash: "#FFFFFF",
/// splashImage: "Resources/Splash.png", permissions: [.camera, .notifications])`.
/// `bloom build` writes the native projects' manifests from it (ADR 0002, section 7).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct AppSettings {
    /// The application id (bundle identifier); by default `so.bloom.<name>`.
    pub id: Option<String>,
    /// The version people see; by default "1.0.0".
    pub version: Option<String>,
    /// The build number (Android's version code); by default 1.
    pub build: Option<u32>,
    /// The name under the icon; by default the package's name.
    pub display_name: Option<String>,
    /// The URL schemes deep links use (`demo://post/2`); by default the package's name, lowercased.
    pub schemes: Vec<String>,
    /// `links: ["mention.org", "www.mention.org"]`: the web hosts whose `https` addresses the app
    /// opens (Android App Links, verified against each host's `/.well-known/assetlinks.json`; iOS
    /// Universal Links). A link's path is the route's, as the router's table writes it.
    pub links: Vec<String>,
    /// `shareTarget: ShareTarget(path: "/compose", types: ["text/*", "image/*", "video/*"])`: the app is offered in the
    /// system's share menu for these types, and a share opens the route at `path` with what it carries as the query
    /// (docs/bloom-toolchain.mdx, "Share target").
    pub share_target: Option<ShareTarget>,
    /// The app's icon, relative to the package root: a square PNG, or an icon pack, a directory
    /// whose `android/res/` holds the launcher's mipmaps as Android Studio's Image Asset writes
    /// them (`mipmap-<density>/ic_launcher*.png`, `mipmap-anydpi-v26/ic_launcher.xml`), beside
    /// `ios/` and `web/`; by default Bloom's icon.
    pub icon: Option<String>,
    /// Android's adaptive launcher icon (`adaptiveIcon: AdaptiveIcon(…)`), as Expo's
    /// `android.adaptiveIcon`: what Android 8+ masks to the launcher's shape.
    pub adaptive_icon: Option<AdaptiveIcon>,
    /// `supportsTablet: true` builds the iOS app for both iPhone and iPad. Defaults to iPhone only.
    pub supports_tablet: bool,
    /// `tv: TV(banner: "assets/tv-banner.png")`: the app has a TV bundle (`bloom build android --tv`, docs/tv.mdx): the same
    /// sources on Android TV and Google TV, its `.tv.bloom` files first.
    pub tv: Option<TvSettings>,
    /// `screensaver: Screensaver(screen: "screensaver/index.bloom", idle: 300, system: true)`: the app's screensaver
    /// (docs/screensaver.mdx), drawn by the app's own host after `idle` seconds without input and, with `system`, by the
    /// platform's (Android's dreams, later OxyOS).
    pub screensaver: Option<ScreensaverSettings>,
    /// The launch background, `#RRGGBB`; by default white.
    pub splash: Option<String>,
    /// `title:`: the page's title where it says more than the app's name (`"Mention: a social
    /// network connected to the Fediverse"`): the `<title>` and the Open Graph and Twitter title.
    /// The manifest's name and the site name stay `displayName:`; by default the title is that too.
    pub title: Option<String>,
    /// `siteName:`: the short name the site goes by where `displayName:` is the app's full name (`"Inbosh"` beside
    /// `"Inbosh by Oxy"`): a link preview's `og:site_name`, the label a home screen gives the page
    /// (`apple-mobile-web-app-title`) and the web manifest's `short_name`. By default `displayName:`.
    pub site_name: Option<String>,
    /// `description:`: what the app is, in a sentence. The web build writes it as the page's
    /// `description`, its Open Graph and Twitter description and the web manifest's.
    pub description: Option<String>,
    /// `lang:`: the language of the page (`<html lang>` and the manifest's `lang`), a BCP 47 tag
    /// such as `"en"` or `"pt-BR"`; by default `"en"`.
    pub lang: Option<String>,
    /// `themeColor:`: the colour a browser draws its own chrome in around the page (`theme-color`,
    /// the manifest's `theme_color`), `#RRGGBB`; by default the theme's page background.
    pub theme_color: Option<String>,
    /// `themeColorDark:`: the same under a dark colour scheme; by default `themeColor:` where
    /// given, else the theme's dark page background.
    pub theme_color_dark: Option<String>,
    /// `colorPreset:`: the app's own colour (`.blue`, `"forest-fire"`), the preset its root view names with `.colorPreset`, said where the page and the
    /// launch screen can paint it before the app runs: the web page's background and text in each scheme, `theme-color`, the Android splash in both.
    /// The name as the engine knows it (`forest-fire`).
    pub color_preset: Option<String>,
    /// `url:`: where the app is served from on the web, an `https` address (`"https://gemies.ai"`).
    /// With it the page names its canonical address and the Open Graph card its image.
    pub url: Option<String>,
    /// `socialImage:`: the picture a link preview shows (a `.png` or `.jpg` of the package, a
    /// 1200 by 630 card), written as it is; by default the icon, as a small card.
    pub social_image: Option<String>,
    /// `socialImageAlt:`: what `socialImage:` shows, in words, for the card's `og:image:alt`.
    pub social_image_alt: Option<String>,
    /// An image centered on the launch background, relative to the package root: a PNG, drawn `splashImageWidth` wide.
    pub splash_image: Option<String>,
    /// `splashImageWidth: 212`: how wide the launch image is drawn, in dp (Android) or points, its height in proportion; by
    /// default [`AppSettings::SPLASH_IMAGE_WIDTH`] (expo-splash-screen's `imageWidth`).
    pub splash_image_width: Option<u32>,
    /// `fonts: ["Resources/Fonts/Inter.ttf", …]`: font files (`.ttf`, `.otf`) the app packs, relative to the
    /// package root. The Android build puts each in the app's assets as `fonts/<file name>`, where the runtime
    /// reads Bloom's faces: `InterVariable.ttf` or `Inter.ttf` (the variable face the text is drawn in) and
    /// `BlomusModernus-Regular.ttf` with `BlomusModernus-Bold.ttf` (the display face).
    pub fonts: Vec<String>,
    /// `resources: ["Resources/Images/pepe.png", …]`: images (`.png`, `.jpg`, `.webp`) the app packs, relative to
    /// the package root, which `Image("pepe")` draws by their file name without its extension (the Android build
    /// puts each in the app's assets as `resources/<file name>`).
    pub resources: Vec<String>,
    pub permissions: Vec<Permission>,
    /// `declaredPermissions: ["so.oxy.permission.IDENTITY"]`: permissions the app defines for
    /// itself and the apps of its signer (`<permission android:protectionLevel="signature">`), the
    /// ones other apps of the ecosystem ask for in `permissions:`. Only the apps signed with the
    /// same key hold them: an app declaring one under another key takes the name from every app
    /// signed with the right one.
    pub declared_permissions: Vec<String>,
    /// `queries: [.package("so.oxy.commons"), .provider("so.oxy.commons.identity")]`: the
    /// packages and content providers the app talks to (Android 11's package visibility: what is not
    /// listed does not exist for it).
    pub queries: Vec<Query>,
    /// `cleartextHosts: ["localhost", "127.0.0.1"]`: the hosts the app talks plain `http://` to (a server on the device or the
    /// person's own network: a local model's Ollama, a dev server). Android refuses cleartext by default: the build permits it for
    /// these hosts alone (its network security config), and iOS's App Transport Security the same. None: `https` only, as before.
    pub cleartext_hosts: Vec<String>,
    /// Additional plain HTTP hosts the app explicitly opts into for debug builds only.
    pub debug_cleartext_hosts: Vec<String>,
    /// `googleServices: "google-services.json"`: the app's Firebase config for Android, the file Firebase gives, relative to the
    /// package root. An app that uses `Notifications` takes the client of its id (and of `<id>.dev`, a development build's) from
    /// it as the resources Firebase starts from. A file that is not there, or has no client for the id, builds the app without
    /// Firebase: it runs the same, with no push token.
    pub google_services: Option<String>,
    /// `widgets: [Widget(name: "TrendsList", view: "TrendsListWidget", data: "trendsWidgetData", …)]`:
    /// the app's home-screen widgets (docs/home-screen-widgets.mdx). Each draws a view of the package's
    /// `Widgets` module (`widgets/`) from what its data function last returned; the Android build compiles
    /// them to Jetpack Glance, iOS (WidgetKit) comes later and the web has none.
    pub widgets: Vec<WidgetSettings>,
}

/// One home-screen widget, as the platforms' widget pickers list it: what it is called, what it
/// draws and from what, how big it is and how often its data is read again.
///
/// The declaration names no platform: `cells` is the launcher grid's size (Android's
/// `targetCellWidth`/`targetCellHeight`; WidgetKit's families are picked from it), the lengths are
/// in dp (points on iOS), `label` and `description` are catalog keys every platform reads.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct WidgetSettings {
    /// The widget's kind, a Bloom type name (`TrendsList`): Android's provider is
    /// `<name>WidgetReceiver`, WidgetKit's kind the same name.
    pub name: String,
    /// Android's existing provider class when an app migrates an installed widget.
    /// The generated receiver keeps this component name so placements survive an update.
    pub android_receiver: Option<String>,
    /// The view of the `Widgets` module it draws (`TrendsListWidget`). Its props are `entry` (what
    /// `data` last returned, `none` before the first read) and any of `width`, `height` (dp),
    /// `tick` (the rotation's step) and `fontScale`.
    pub view: String,
    /// The `Widgets` module's `async throws` function the widget's entry comes from, whose result
    /// is `Codable`. Widgets naming the same function share one entry, one refresh and one rotation.
    pub data: String,
    /// The catalog key of the name the widget picker shows.
    pub label: String,
    /// The catalog key of the sentence under it.
    pub description: Option<String>,
    /// The launcher cells it takes when placed, `[width, height]`; by default `[2, 2]`.
    pub cells: Option<(u32, u32)>,
    /// Its smallest size when placed, `[width, height]` in dp; by default the cells' (`70 × n − 30`).
    pub min_size: Option<(u32, u32)>,
    /// The smallest it can be resized to; by default `min_size`.
    pub min_resize: Option<(u32, u32)>,
    /// The largest it can be resized to; by default unbounded.
    pub max_resize: Option<(u32, u32)>,
    /// `resizable: false`: a fixed size; by default it resizes both ways.
    pub resizable: bool,
    /// How often its data is read again, in minutes (at least 15, the platforms' floor); by default 30.
    pub refresh: Option<u32>,
    /// `rotate: 30`: the view's `tick` advances every that many seconds while the screen is on (at least 5).
    pub rotate: Option<u32>,
    /// The preset its colours come from where the device has no wallpaper colours (Android 11 and
    /// below, or `dynamicColors: false`); by default the app's `colorPreset`.
    pub color_preset: Option<String>,
    /// `dynamicColors: false`: always the preset's colours; by default the wallpaper's on Android 12+.
    pub dynamic_colors: bool,
    /// A picture of the placed widget the picker shows (a PNG of the package); by default the
    /// platform draws the widget itself.
    pub preview: Option<String>,
}

impl WidgetSettings {
    /// The cells it takes, `[2, 2]` unless it says.
    pub fn cells(&self) -> (u32, u32) {
        self.cells.unwrap_or((2, 2))
    }

    /// Its smallest placed size in dp: its own, else the cells' by the launcher grid's `70 × n − 30`.
    pub fn min_size(&self) -> (u32, u32) {
        let (w, h) = self.cells();
        self.min_size.unwrap_or((70 * w - 30, 70 * h - 30))
    }

    /// Minutes between two reads of its data.
    pub fn refresh_minutes(&self) -> u32 {
        self.refresh.unwrap_or(30).max(15)
    }
}

pub(crate) const APP_LABELS: &[&str] = &[
    "id",
    "version",
    "build",
    "displayName",
    "siteName",
    "title",
    "schemes",
    "links",
    "shareTarget",
    "icon",
    "adaptiveIcon",
    "supportsTablet",
    "tv",
    "screensaver",
    "splash",
    "splashImage",
    "splashImageWidth",
    "description",
    "lang",
    "themeColor",
    "themeColorDark",
    "colorPreset",
    "url",
    "socialImage",
    "socialImageAlt",
    "fonts",
    "resources",
    "permissions",
    "declaredPermissions",
    "queries",
    "cleartextHosts",
    "debugCleartextHosts",
    "widgets",
    "googleServices",
];

/// What a `Widget(…)` of `widgets:` says.
pub(crate) const WIDGET_LABELS: &[&str] = &[
    "name",
    "androidReceiver",
    "view",
    "data",
    "label",
    "description",
    "cells",
    "minSize",
    "minResize",
    "maxResize",
    "resizable",
    "refresh",
    "rotate",
    "colorPreset",
    "dynamicColors",
    "preview",
];

/// A dotted Android name: an application id or a permission, segments of letters, digits and `_`.
fn is_android_name(name: &str) -> bool {
    !name.is_empty()
        && name.split('.').all(|s| {
            s.chars().next().is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
                && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
        })
}

/// A content provider's authority: dotted segments that may also carry `-`.
fn is_authority(name: &str) -> bool {
    !name.is_empty()
        && name
            .split('.')
            .all(|s| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-'))
}

/// An entry of `queries:`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Query {
    /// `.package("so.oxy.commons")`: another app, by its application id.
    Package(String),
    /// `.provider("so.oxy.commons.identity")`: a content provider, by its authority.
    Provider(String),
    /// `.scheme("allo")`, `.scheme("tel")`: a URL scheme the app asks whether something on the device opens
    /// (`Browser.canOpen`, `InstalledApps.isInstalled`): iOS's `LSApplicationQueriesSchemes`, Android's `<intent>`s for it
    /// ([`scheme_intents`]).
    Scheme(String),
}

/// A URL scheme: lowercase letters, digits, `+`, `.` and `-`, starting with a letter.
/// A host `cleartextHosts:` takes: a name of lowercase labels (letters, digits and `-`; `localhost` is one label) or an IPv4 address.
fn is_cleartext_host(host: &str) -> bool {
    !host.is_empty()
        && host.split('.').all(|label| {
            !label.is_empty()
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        })
}

/// Whether a `cleartextHosts:` host is an IP address (`127.0.0.1`), which iOS's App Transport Security leaves alone already.
pub fn is_ip_host(host: &str) -> bool {
    let parts: Vec<&str> = host.split('.').collect();
    parts.len() == 4
        && parts.iter().all(|p| !p.is_empty() && p.len() <= 3 && p.chars().all(|c| c.is_ascii_digit()))
}

impl AppSettings {
    /// The network security config Android permits cleartext with (`res/xml/bloom_network_security.xml`): `cleartextHosts:`'
    /// hosts, each alone (no subdomain); none when the app lists none.
    pub fn android_network_security(&self) -> Option<String> {
        if self.cleartext_hosts.is_empty() {
            return None;
        }
        let domains: String = self
            .cleartext_hosts
            .iter()
            .map(|host| format!("    <domain includeSubdomains=\"false\">{}</domain>\n", xml_attribute(host)))
            .collect();
        Some(format!(
            "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!-- Generated by bloom-native from the app's cleartextHosts. Do not edit. -->\n<network-security-config>\n  <domain-config cleartextTrafficPermitted=\"true\">\n{domains}  </domain-config>\n</network-security-config>\n"
        ))
    }
}

fn is_url_scheme(scheme: &str) -> bool {
    scheme.chars().next().is_some_and(|c| c.is_ascii_lowercase())
        && scheme.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || "+.-".contains(c))
}

/// The Android manifest's `<uses-permission>` lines: `base` (`android.permission.INTERNET`), then
/// each permission's Android ones, each once, with the API ceiling a permission sets for it
/// (`.photos`' storage).
pub fn android_uses_permissions(base: &[&str], asked: &[Permission]) -> String {
    let mut permissions: Vec<(String, Option<u32>)> = base.iter().map(|n| (n.to_string(), None)).collect();
    for p in asked {
        for name in p.android() {
            let max_sdk = p.android_max_sdk(&name);
            match permissions.iter_mut().find(|(n, _)| *n == name) {
                // Asked for on every version by one permission: no ceiling.
                Some((_, ceiling)) => *ceiling = (*ceiling).zip(max_sdk).map(|(a, b)| a.max(b)),
                None => permissions.push((name, max_sdk)),
            }
        }
    }
    permissions
        .iter()
        .map(|(name, max_sdk)| match max_sdk {
            Some(sdk) => format!(
                "  <uses-permission android:name=\"{}\" android:maxSdkVersion=\"{sdk}\" />\n",
                xml_attribute(name)
            ),
            None => format!("  <uses-permission android:name=\"{}\" />\n", xml_attribute(name)),
        })
        .collect()
}

impl AppSettings {
    /// Whether the app asks only for the approximate location: `.approximateLocation` and not `.location`.
    pub fn approximate_location_only(&self) -> bool {
        self.permissions.contains(&Permission::ApproximateLocation)
            && !self.permissions.contains(&Permission::Location)
    }

    /// The manifest's `<permission>` lines: what the app declares, signature-level.
    pub fn android_declared_permissions(&self) -> String {
        self.declared_permissions
            .iter()
            .map(|name| {
                format!(
                    "  <permission android:name=\"{}\" android:protectionLevel=\"signature\" />\n",
                    xml_attribute(name)
                )
            })
            .collect()
    }

    /// The manifest's `<queries>` element: the packages and providers the app talks to, and the intents of the schemes it
    /// asks about; none when `queries:` lists none.
    pub fn android_queries(&self) -> String {
        if self.queries.is_empty() {
            return String::new();
        }
        let mut out = String::from("  <queries>\n");
        for query in &self.queries {
            match query {
                // Android 11+ answers `resolveActivity` only for an intent the manifest names: `Browser.canOpen`'s.
                Query::Scheme(scheme) => {
                    for action in scheme_intents(scheme) {
                        out.push_str(&format!(
                            "    <intent>\n      <action android:name=\"android.intent.action.{action}\" />\n      <data android:scheme=\"{}\" />\n    </intent>\n",
                            xml_attribute(scheme)
                        ));
                    }
                }
                Query::Package(name) => {
                    out.push_str(&format!("    <package android:name=\"{}\" />\n", xml_attribute(name)));
                }
                Query::Provider(authority) => {
                    out.push_str(&format!(
                        "    <provider android:authorities=\"{}\" />\n",
                        xml_attribute(authority)
                    ));
                }
            }
        }
        out.push_str("  </queries>\n");
        out
    }

    /// The URL schemes iOS lets the app ask `canOpenURL` about (`Info.plist`'s `LSApplicationQueriesSchemes`): the
    /// `queries:`' `.scheme`s, in their order.
    pub fn ios_query_schemes(&self) -> Vec<String> {
        self.queries
            .iter()
            .filter_map(|q| match q {
                Query::Scheme(scheme) => Some(scheme.clone()),
                _ => None,
            })
            .collect()
    }
}

/// The intents `Browser.canOpen` asks Android about for a URL of `scheme` (`BrowserExterns.kt`'s `browserCanOpen`): a view of
/// it, and the dialer's `DIAL` for `tel`, a message's `SENDTO` for `sms`, `smsto`, `mms`, `mmsto` and `mailto`.
pub fn scheme_intents(scheme: &str) -> &'static [&'static str] {
    match scheme {
        "tel" => &["VIEW", "DIAL"],
        "sms" | "smsto" | "mms" | "mmsto" | "mailto" => &["VIEW", "SENDTO"],
        _ => &["VIEW"],
    }
}

fn xml_attribute(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// `shareTarget: ShareTarget(path: "/compose", types: ["text/*", "image/*"])`: the app as a target of the system's share
/// menu (Android's `ACTION_SEND` and `ACTION_SEND_MULTIPLE`, the web manifest's `share_target`). A share opens the route at
/// `path` with its query: `text` (what was shared as text, a link included), `title` (its subject) and, on Android, `files`
/// (the shared files' `content:` addresses, one per line, which `HTTPClient.upload(file:)` reads) with `fileTypes` (their MIME
/// types, a line each).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct ShareTarget {
    /// The route a share opens, as the router's table writes it (`/compose`).
    pub path: String,
    /// The MIME types offered (`text/*`, `image/*`, `video/*`, `image/png`…); by default `text/*`.
    pub types: Vec<String>,
}

impl ShareTarget {
    /// The types that are files rather than text: what `ACTION_SEND_MULTIPLE` is offered for.
    pub fn file_types(&self) -> impl Iterator<Item = &String> {
        self.types.iter().filter(|t| !t.starts_with("text/"))
    }
}

/// `adaptiveIcon: AdaptiveIcon(foreground: "…", background: "…" | "#RRGGBB", monochrome: "…")`:
/// Android's adaptive launcher icon, its layers as PNGs relative to the package root (Expo's
/// `foregroundImage`, `backgroundImage` or `backgroundColor`, and `monochromeImage`, the themed
/// icon of Android 13+).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct AdaptiveIcon {
    pub foreground: String,
    /// A PNG, or a colour (`#RRGGBB`).
    pub background: Option<String>,
    pub monochrome: Option<String>,
}

/// `tv: TV(banner: "…")`: what the TV bundle says beyond the phone's (docs/tv.mdx, section 1).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct TvSettings {
    /// The TV launcher's banner, a 320 × 180 PNG relative to the package root (`android:banner`, in `drawable-xhdpi`).
    pub banner: String,
    /// `routes: ["index", "watch/**"]`: the routes the TV bundle carries, as their files' places in the routes folder without `.bloom`
    /// (`*` any one segment, `**` any number); every other screen, and the modules only it uses, is left out of the bundle. Empty: all.
    pub routes: Vec<String>,
}

impl TvSettings {
    /// The banner's size in pixels, as Android TV's launcher draws it from `drawable-xhdpi`.
    pub const BANNER: (u32, u32) = (320, 180);
}

/// `screensaver: Screensaver(screen: "…bloom", idle: 300, system: true)`: the app's screensaver (docs/screensaver.mdx).
#[derive(Debug, Clone, PartialEq)]
pub struct ScreensaverSettings {
    /// The `.bloom` file of the package, relative to its root and outside the routes folder, that declares
    /// `public struct Screensaver: View`: a self-contained entry (its own data, no shell, no navigation).
    pub screen: String,
    /// Seconds without input before the app's own host draws it ([`ScreensaverSettings::MIN_IDLE`] at least); a system host
    /// (Android's dreams, OxyOS) keeps its own timeout.
    pub idle: u32,
    /// `system: true`: the same view is also the platform's screensaver where it has one (an Android `DreamService`).
    pub system: bool,
    /// `on: ["tv"]`: the form factors it runs on ([`ScreensaverSettings::FORM_FACTORS`], the spec's `screensaverFormFactor`), the
    /// app's host and `system`'s alike; every one by default.
    pub on: Vec<String>,
}

impl ScreensaverSettings {
    /// The view the screen's file declares.
    pub const VIEW: &'static str = "Screensaver";
    /// The shortest idle the in-app host takes, in seconds.
    pub const MIN_IDLE: u32 = 60;
    /// The idle when the app says none (`spec.screensaver.idle`), in seconds.
    pub const DEFAULT_IDLE: u32 = 300;

    /// The form factors a screensaver may run on (the spec's `screensaverFormFactor`).
    pub fn form_factors() -> &'static [&'static str] {
        crate::ui::token_set("screensaverFormFactor").unwrap_or(&[])
    }

    /// Whether it runs on [form_factor] (`"tv"`, `"phone"`, `"tablet"`, `"desktop"`, `"web"`).
    pub fn runs_on(&self, form_factor: &str) -> bool {
        self.on.iter().any(|f| f == form_factor)
    }

    /// Of a build covering [covered] (an Android phone build: `["phone", "tablet"]`), the form factors it runs on there; none, and the
    /// build has no screensaver.
    pub fn on_of<'a>(&self, covered: &[&'a str]) -> Vec<&'a str> {
        covered.iter().copied().filter(|f| self.runs_on(f)).collect()
    }
}

/// A file of an Android project's `res/`: copied from the package, scaled from one of its PNGs, or
/// written as it is.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AndroidResource {
    /// A file relative to the package root.
    Copy(String),
    /// A PNG relative to the package root, scaled to `size` pixels square.
    Scaled {
        from: String,
        size: u32,
    },
    Text(String),
}

/// Android's launcher densities and their scale over `mdpi` (Android Studio's Image Asset set).
const DENSITIES: [(&str, u32); 5] = [("mdpi", 2), ("hdpi", 3), ("xhdpi", 4), ("xxhdpi", 6), ("xxxhdpi", 8)];

/// A launcher icon before Android 8 is 48dp; an adaptive icon's layer is 108dp.
const LEGACY_DP: u32 = 48;
const LAYER_DP: u32 = 108;

/// `name` in each density's `mipmap-…/`, scaled from `from` to `dp` at that density.
fn mipmaps(name: &str, from: &str, dp: u32) -> Vec<(String, AndroidResource)> {
    DENSITIES
        .iter()
        .map(|(density, half)| {
            (
                format!("mipmap-{density}/{name}.png"),
                AndroidResource::Scaled { from: from.to_string(), size: dp * half / 2 },
            )
        })
        .collect()
}

/// Bloom's own launcher icon (the app has none): its four-petal mark on Bloom's blue.
const BLOOM_ICON_FOREGROUND: &str = "<vector xmlns:android=\"http://schemas.android.com/apk/res/android\" android:width=\"108dp\" android:height=\"108dp\" android:viewportWidth=\"108\" android:viewportHeight=\"108\">\n  <path android:fillColor=\"#FFFFFF\" android:pathData=\"M54,30a12,12 0,0 1,12 12a12,12 0,0 1,12 12a12,12 0,0 1,-12 12a12,12 0,0 1,-12 12a12,12 0,0 1,-12 -12a12,12 0,0 1,-12 -12a12,12 0,0 1,12 -12a12,12 0,0 1,12 -12z\" />\n</vector>\n";

impl AppSettings {
    /// The launch image's width when `splashImageWidth:` says none, in dp: expo-splash-screen's `imageWidth`.
    pub const SPLASH_IMAGE_WIDTH: u32 = 100;

    /// The launch window's background on Android, light and night, `#RRGGBB`: `splash:` in both, else the page of
    /// `colorPreset:` in each scheme (as the web page paints it first), else none (the theme's own window).
    pub fn android_splash_background(&self) -> Option<[String; 2]> {
        if let Some(colour) = &self.splash {
            return Some([colour.clone(), colour.clone()]);
        }
        let name = self.color_preset.as_deref()?;
        let page = crate::preset_pages::page(name)?;
        Some([page.background[0].to_string(), page.background[1].to_string()])
    }

    /// The launcher icon's files under an Android project's `res/`, named as the manifest reads
    /// them (`android:icon="@mipmap/ic_launcher"`, `android:roundIcon="@mipmap/ic_launcher_round"`).
    /// One list for every Android build of the app (React Native's, the native host's, a store
    /// release's):
    /// - `adaptiveIcon:` is the adaptive icon of Android 8+ (`mipmap-anydpi-v26`), its layers in
    ///   scaled from its PNGs to 108dp at each density, the monochrome layer the themed icon;
    /// - `icon:` is the icon before Android 8 (or the only one, masked by the launcher), scaled to
    ///   48dp at each density; an icon pack's directory gives its own `android/res/` as it is;
    /// - neither is Bloom's own adaptive icon.
    pub fn android_launcher_icon(&self, root: &std::path::Path) -> Vec<(String, AndroidResource)> {
        let mut files = Vec::new();
        // An icon pack: its Android resources as they are, and the round icon (which the manifest
        // names) from the launcher icon where the pack has none.
        if let Some(pack) = self.icon.as_deref().filter(|icon| root.join(icon).is_dir()) {
            let res = root.join(pack).join("android/res");
            let mut dirs: Vec<std::path::PathBuf> = std::fs::read_dir(&res)
                .into_iter()
                .flatten()
                .filter_map(|e| e.ok().map(|e| e.path()))
                .filter(|p| {
                    p.is_dir() && p.file_name().is_some_and(|n| n.to_string_lossy().starts_with("mipmap"))
                })
                .collect();
            dirs.sort();
            for dir in dirs {
                let folder = dir.file_name().unwrap_or_default().to_string_lossy().into_owned();
                let mut names: Vec<String> = std::fs::read_dir(&dir)
                    .into_iter()
                    .flatten()
                    .filter_map(|e| e.ok().map(|e| e.file_name().to_string_lossy().into_owned()))
                    .collect();
                names.sort();
                for name in &names {
                    files.push((
                        format!("{folder}/{name}"),
                        AndroidResource::Copy(format!("{pack}/android/res/{folder}/{name}")),
                    ));
                }
                for (launcher, round) in [
                    ("ic_launcher.png", "ic_launcher_round.png"),
                    ("ic_launcher.xml", "ic_launcher_round.xml"),
                ] {
                    if names.iter().any(|n| n == launcher) && !names.iter().any(|n| n == round) {
                        files.push((
                            format!("{folder}/{round}"),
                            AndroidResource::Copy(format!("{pack}/android/res/{folder}/{launcher}")),
                        ));
                    }
                }
            }
            return files;
        }
        let adaptive = |background: &str, monochrome: bool| {
            let mono = if monochrome {
                "  <monochrome android:drawable=\"@mipmap/ic_launcher_monochrome\" />\n"
            } else {
                ""
            };
            format!(
                "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<adaptive-icon xmlns:android=\"http://schemas.android.com/apk/res/android\">\n  <background android:drawable=\"{background}\" />\n  <foreground android:drawable=\"@mipmap/ic_launcher_foreground\" />\n{mono}</adaptive-icon>\n"
            )
        };
        match (&self.adaptive_icon, &self.icon) {
            (Some(layers), icon) => {
                let background = match layers.background.as_deref() {
                    Some(color) if color.starts_with('#') => {
                        files.push((
                            "values/ic_launcher_background.xml".to_string(),
                            AndroidResource::Text(format!(
                                "<resources>\n  <color name=\"ic_launcher_background\">{color}</color>\n</resources>\n"
                            )),
                        ));
                        "@color/ic_launcher_background"
                    }
                    Some(image) => {
                        files.extend(mipmaps("ic_launcher_background", image, LAYER_DP));
                        "@mipmap/ic_launcher_background"
                    }
                    None => {
                        files.push((
                            "values/ic_launcher_background.xml".to_string(),
                            AndroidResource::Text(
                                "<resources>\n  <color name=\"ic_launcher_background\">#FFFFFF</color>\n</resources>\n".into(),
                            ),
                        ));
                        "@color/ic_launcher_background"
                    }
                };
                files.extend(mipmaps("ic_launcher_foreground", &layers.foreground, LAYER_DP));
                if let Some(mono) = &layers.monochrome {
                    files.extend(mipmaps("ic_launcher_monochrome", mono, LAYER_DP));
                }
                let xml = adaptive(background, layers.monochrome.is_some());
                files.push((
                    "mipmap-anydpi-v26/ic_launcher.xml".to_string(),
                    AndroidResource::Text(xml.clone()),
                ));
                files.push((
                    "mipmap-anydpi-v26/ic_launcher_round.xml".to_string(),
                    AndroidResource::Text(xml),
                ));
                // Before Android 8: the square icon, else the foreground.
                let legacy = icon.clone().unwrap_or_else(|| layers.foreground.clone());
                files.extend(mipmaps("ic_launcher", &legacy, LEGACY_DP));
                files.extend(mipmaps("ic_launcher_round", &legacy, LEGACY_DP));
            }
            (None, Some(icon)) => {
                files.extend(mipmaps("ic_launcher", icon, LEGACY_DP));
                files.extend(mipmaps("ic_launcher_round", icon, LEGACY_DP));
            }
            (None, None) => {
                files.push((
                    "values/ic_launcher_background.xml".to_string(),
                    AndroidResource::Text(
                        "<resources>\n  <color name=\"ic_launcher_background\">#0B57D0</color>\n</resources>\n".into(),
                    ),
                ));
                files.push((
                    "drawable/ic_launcher_foreground.xml".to_string(),
                    AndroidResource::Text(BLOOM_ICON_FOREGROUND.into()),
                ));
                let xml = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<adaptive-icon xmlns:android=\"http://schemas.android.com/apk/res/android\">\n  <background android:drawable=\"@color/ic_launcher_background\" />\n  <foreground android:drawable=\"@drawable/ic_launcher_foreground\" />\n</adaptive-icon>\n";
                files.push((
                    "mipmap-anydpi-v26/ic_launcher.xml".to_string(),
                    AndroidResource::Text(xml.into()),
                ));
                files.push((
                    "mipmap-anydpi-v26/ic_launcher_round.xml".to_string(),
                    AndroidResource::Text(xml.into()),
                ));
            }
        }
        files
    }
}

/// A permission the app asks for. Each names the platforms' own: `.camera` is Android's
/// `CAMERA` and iOS's camera usage; a string is an Android permission as written.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Permission {
    Camera,
    Microphone,
    Location,
    /// The approximate location only (`.approximateLocation`): Android's `ACCESS_COARSE_LOCATION` alone, iOS's reduced accuracy
    /// (`NSLocationDefaultAccuracyReduced`). Enough to name a neighbourhood or a city; the precise fix is never asked for.
    ApproximateLocation,
    Notifications,
    Contacts,
    /// The device's calendars, read (`DeviceCalendar.events`): Android's `READ_CALENDAR`, iOS's full access to events.
    Calendar,
    Photos,
    Biometrics,
    Vibrate,
    Android(String),
}

/// The leading-dot permissions, by name.
pub const PERMISSIONS: &[&str] = &[
    "camera",
    "microphone",
    "location",
    "approximateLocation",
    "notifications",
    "contacts",
    "calendar",
    "photos",
    "biometrics",
    "vibrate",
];

impl Permission {
    /// The Android permissions it is.
    pub fn android(&self) -> Vec<String> {
        let names: &[&str] = match self {
            Permission::Camera => &["CAMERA"],
            Permission::Microphone => &["RECORD_AUDIO"],
            Permission::Location => &["ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION"],
            Permission::ApproximateLocation => &["ACCESS_COARSE_LOCATION"],
            Permission::Notifications => &["POST_NOTIFICATIONS"],
            Permission::Contacts => &["READ_CONTACTS"],
            Permission::Calendar => &["READ_CALENDAR"],
            // Android 13's media permissions, and the storage one before them ([Self::android_max_sdk]).
            Permission::Photos => &["READ_MEDIA_IMAGES", "READ_MEDIA_VIDEO", "READ_EXTERNAL_STORAGE"],
            Permission::Biometrics => &["USE_BIOMETRIC"],
            Permission::Vibrate => &["VIBRATE"],
            Permission::Android(name) => return vec![name.clone()],
        };
        names.iter().map(|n| format!("android.permission.{n}")).collect()
    }

    /// The last Android version (API level) that asks for `name`, one of [Self::android]'s:
    /// `.photos` reads shared storage up to Android 12, and its media permissions after.
    pub fn android_max_sdk(&self, name: &str) -> Option<u32> {
        match self {
            Permission::Photos if name == "android.permission.READ_EXTERNAL_STORAGE" => Some(32),
            _ => None,
        }
    }
}

/// A place in the manifest's source where `bloom add` inserts text.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InsertAt {
    /// Before the `]` at this offset, into an array with this many elements.
    Array { close: u32, len: usize },
    /// Before the `)` at this offset: a new `dependencies:` argument.
    Call { close: u32 },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Platform {
    Ios(u32),
    Android(u32),
    Web,
}

impl fmt::Display for Platform {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Platform::Ios(v) => write!(f, "iOS {v}"),
            Platform::Android(v) => write!(f, "Android API {v}"),
            Platform::Web => f.write_str("web"),
        }
    }
}

/// `.package("BloomRouter", from: "1.0.0")`: another Bloom package.
#[derive(Debug, Clone, PartialEq)]
pub struct PackageDependency {
    pub name: String,
    pub requirement: Requirement,
    /// The npm package that carries it (`npm:`), when it is not one the toolchain knows.
    pub npm: Option<String>,
    pub span: Span,
}

impl PackageDependency {
    /// The npm package underneath: `npm:`, or the toolchain's own mapping.
    pub fn npm_name(&self) -> Option<String> {
        self.npm.clone().or_else(|| known_package(&self.name).map(|k| k.npm.to_string()))
    }
}

/// A version requirement.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Requirement {
    /// `from: "2.0.0"`: that version or a later one with the same major.
    From(Version),
    /// `exact: "2.0.0"`.
    Exact(Version),
    /// `path: "../BloomUI"`: a package on disk.
    Path(String),
}

impl Requirement {
    pub fn allows(&self, version: &Version) -> bool {
        match self {
            Requirement::From(min) => {
                version >= min && version.major == min.major && (version.pre.is_none() || min.pre.is_some())
            }
            Requirement::Exact(v) => v == version,
            Requirement::Path(_) => true,
        }
    }
}

impl fmt::Display for Requirement {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Requirement::From(v) => write!(f, "from: {v}"),
            Requirement::Exact(v) => write!(f, "exact: {v}"),
            Requirement::Path(p) => write!(f, "path: {p}"),
        }
    }
}

/// `major.minor.patch[-pre]`, ordered as semver orders them.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Version {
    pub major: u64,
    pub minor: u64,
    pub patch: u64,
    pub pre: Option<String>,
}

impl Version {
    pub fn parse(text: &str) -> Option<Version> {
        let text = text.trim().trim_start_matches('v');
        let (core, pre) = match text.split_once('-') {
            Some((core, pre)) => (core, Some(pre.to_string())),
            None => (text.split('+').next().unwrap_or(text), None),
        };
        let mut parts = core.split('.').map(|p| p.parse::<u64>().ok());
        let version = Version { major: parts.next()??, minor: parts.next()??, patch: parts.next()??, pre };
        parts.next().is_none().then_some(version)
    }
}

impl PartialOrd for Version {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for Version {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        (self.major, self.minor, self.patch).cmp(&(other.major, other.minor, other.patch)).then_with(
            || match (&self.pre, &other.pre) {
                (None, None) => std::cmp::Ordering::Equal,
                (None, Some(_)) => std::cmp::Ordering::Greater,
                (Some(_), None) => std::cmp::Ordering::Less,
                (Some(a), Some(b)) => a.cmp(b),
            },
        )
    }
}

impl fmt::Display for Version {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}.{}.{}", self.major, self.minor, self.patch)?;
        if let Some(pre) = &self.pre {
            write!(f, "-{pre}")?;
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TargetKind {
    /// `.app`: the app, its entry point. Nothing depends on it.
    App,
    /// `.module`: a library module of the package.
    Module,
    /// `.bindings(…, npm: "pkg@version")`: an `extern` binding module, the only
    /// place a JS package crosses into Bloom (ADR 0002, section 4).
    Bindings { npm: String },
    /// `.tests`: test files, run by `bloom test`.
    Tests,
    /// `.native("Haptics", kotlin: "…", swift: "…")`: a Bloom native module (ADR 0002,
    /// section 7). Its Bloom interface is the target's `.bloom` files (an `extern native`
    /// block); its implementations are Kotlin (Android) and Swift (iOS) sources, by
    /// default `Native/<Name>/android` and `Native/<Name>/ios`.
    Native { kotlin: Option<String>, swift: Option<String> },
}

impl TargetKind {
    pub fn word(&self) -> &'static str {
        match self {
            TargetKind::App => "app",
            TargetKind::Module => "module",
            TargetKind::Bindings { .. } => "bindings",
            TargetKind::Tests => "tests",
            TargetKind::Native { .. } => "native",
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Target {
    pub kind: TargetKind,
    pub name: String,
    pub name_span: Span,
    pub dependencies: Vec<(String, Span)>,
    /// `path:`: the directory, relative to the package root, when not the default.
    pub path: Option<String>,
    /// `.module("FeedIsland", native: .island)`: the module is also compiled to the platform's
    /// own UI (Kotlin + Compose on Android, ADR 0003) and hosted inside the React Native app as
    /// a native island (`bloom build android`'s `:bloom-islands` library).
    pub island: bool,
    /// `nativeExclude: ["components/Compose", "app/feed.bloom"]`: files and directories, relative to
    /// the target's directory (SwiftPM's `exclude:` paths), that the native build (Kotlin + Compose,
    /// `bloom-native`) leaves out of the target. The React Native and web builds still compile them:
    /// an app whose files move to the native backend one at a time builds natively meanwhile.
    pub native_exclude: Vec<String>,
    /// `routes: "app"`: the folder, relative to the target's directory, whose files are the target's routes (file routes, ADR 0010).
    pub routes: Option<String>,
    pub span: Span,
    /// Where a new dependency goes (as [`Manifest::insert_dependency_at`]).
    pub insert_dependency_at: InsertAt,
    /// `.app("Mention", dependencies: .everyModule)` (the span of `.everyModule`): the app
    /// depends on every module of its package, which `dependencies` lists once it is read.
    pub every_module: Option<Span>,
    /// The `Module.bloom` that declares the target, relative to the package root; `None` for a
    /// target of `Package.bloom`. Its spans are in that file.
    pub declared_in: Option<PathBuf>,
    /// A test target of a `bloom.json` package beside its module (ADR 0012): it shares the module's
    /// directory and takes its `*.test.bloom` files, which the module leaves out.
    pub beside_tests: bool,
    /// Files the toolchain writes for the target outside its directory, relative to the package
    /// root (the routes' `RouteScreen` and `App` under `.bloom/`): part of its files once written.
    pub extra_files: Vec<String>,
}

impl Target {
    /// The target's directory, relative to the package root: `Sources/<Name>`,
    /// `Bindings/<Name>` or `Tests/<Name>` unless `path:` says otherwise.
    pub fn dir(&self) -> PathBuf {
        if let Some(path) = &self.path {
            return PathBuf::from(path);
        }
        let base = match self.kind {
            TargetKind::App | TargetKind::Module => "Sources",
            TargetKind::Bindings { .. } => "Bindings",
            TargetKind::Tests => "Tests",
            TargetKind::Native { .. } => "Native",
        };
        PathBuf::from(base).join(&self.name)
    }

    /// How deep [`Self::dir`] is under the package root, in folders: the root itself (`"."`, a
    /// `bloom.json` package's app or library module) is 0, `state` 1, `lib/Feed` 2. `"."` is one path
    /// component, so counting components made the root as deep as a top-level folder, and the root
    /// took that folder's loose files (`state/*.bloom`, module `State`).
    pub fn depth(&self) -> usize {
        self.dir().components().filter(|c| matches!(c, std::path::Component::Normal(_))).count()
    }

    /// A `.native` target's Kotlin and Swift source directories, relative to the package root.
    pub fn native_sources(&self) -> Option<(PathBuf, PathBuf)> {
        let TargetKind::Native { kotlin, swift } = &self.kind else { return None };
        let dir = self.dir();
        Some((
            kotlin.as_ref().map(PathBuf::from).unwrap_or_else(|| dir.join("android")),
            swift.as_ref().map(PathBuf::from).unwrap_or_else(|| dir.join("ios")),
        ))
    }

    /// The npm package and version of a `.bindings` target.
    pub fn npm(&self) -> Option<(&str, Option<&str>)> {
        let TargetKind::Bindings { npm } = &self.kind else { return None };
        Some(split_npm_spec(npm))
    }
}

/// `@scope/name@1.2.3` as name and version.
pub fn split_npm_spec(spec: &str) -> (&str, Option<&str>) {
    let at = spec.char_indices().skip(1).find(|&(_, c)| c == '@').map(|(i, _)| i);
    match at {
        Some(i) => (&spec[..i], Some(&spec[i + 1..])),
        None => (spec, None),
    }
}

/// A Bloom package the toolchain ships or knows, and the npm packages it
/// stands on (ADR 0002: `Bloom` maps to today's runtime; the data layer, ADR 0002's `BloomData`,
/// is the standard library's own `Data.bloom`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct KnownPackage {
    pub name: &'static str,
    pub npm: &'static str,
    /// Further npm packages it needs at runtime.
    pub runtime: &'static [&'static str],
    /// Its import specifier in emitted code (what `import Name` maps to), when
    /// its names are imported from a module rather than built into the language.
    pub specifier: Option<&'static str>,
}

pub const KNOWN_PACKAGES: &[KnownPackage] = &[
    KnownPackage {
        name: "Bloom",
        // The language's web runtime is the released Bloom (`@oxy.so/bloom-language`, 3.0.0 on); the React kit
        // `@oxy.so/bloom` it once named is no longer released from this repository.
        npm: "@oxy.so/bloom-language",
        runtime: &[],
        // The UI nodes and modifiers are the language's own: nothing to import.
        specifier: None,
    },
    KnownPackage {
        name: "BloomRouter",
        npm: "@oxy.so/bloom-language",
        runtime: &[],
        specifier: Some("bloom/router"),
    },
];

pub fn known_package(name: &str) -> Option<&'static KnownPackage> {
    KNOWN_PACKAGES.iter().find(|k| k.name == name)
}

// ---- reading ---------------------------------------------------------------

/// Reads and evaluates a manifest. Errors are rendered against `source` and `filename`.
///
/// A manifest with `.modules(in:)` is read alone: its targets are `Package.bloom`'s, and a
/// dependency on a module a `Module.bloom` declares is not checked. [`parse_package`] reads
/// those files too and checks the whole graph.
pub fn parse(source: &str, filename: &str) -> Result<Manifest, Vec<Diagnostic>> {
    let mut errors = Vec::new();
    let manifest = read(source, &mut errors);
    alone(manifest, errors, source, filename)
}

/// `Package.bloom` read alone (see [`parse`]): checked, its errors rendered.
fn alone(
    mut manifest: Option<Manifest>,
    mut errors: Vec<Diagnostic>,
    source: &str,
    filename: &str,
) -> Result<Manifest, Vec<Diagnostic>> {
    if let Some(manifest) = manifest.as_mut() {
        let open = !manifest.modules_in.is_empty();
        if !open {
            expand_every_module(manifest);
        }
        errors.extend(validate(manifest, open).into_iter().map(|(_, d)| d));
    }
    for diagnostic in &mut errors {
        diagnostic.render(source, filename);
    }
    match manifest {
        Some(manifest) if errors.is_empty() => Ok(manifest),
        _ => Err(errors),
    }
}

/// Reads the package at `root` from its `Package.bloom` (`source`, shown as `filename`). With
/// `.modules(in: "Sources")` among its targets, every `Sources/<Name>/Module.bloom` is read too,
/// as module `<Name>` after the manifest's own targets, and the whole graph is checked (its
/// dependencies, `.everyModule`, cycles). A module declared both in `Package.bloom` and in a
/// `Module.bloom` is an error. Without `.modules(in:)`, this is [`parse`]. Each error is
/// rendered against the file it is in.
pub fn parse_package(source: &str, filename: &str, root: &Path) -> Result<Manifest, Vec<Diagnostic>> {
    let json = Path::new(filename).file_name().is_some_and(|n| n == JSON_MANIFEST);
    let other = if json { MANIFEST } else { JSON_MANIFEST };
    if root.join(other).is_file() && root.join(if json { JSON_MANIFEST } else { MANIFEST }).is_file() {
        let mut both = Diagnostic::error(
            "B0817",
            Span::default(),
            "the package has both a bloom.json and a Package.bloom",
        )
        .label("a package has one manifest")
        .help(
            "keep bloom.json (the app and its external dependencies; modules, routes and tests come from the folders) and remove Package.bloom, or the other way round",
        )
        .toolchain(SPEC);
        both.render(source, filename);
        return Err(vec![both]);
    }
    if json {
        return crate::layout::read(source, filename, root);
    }
    let mut errors = Vec::new();
    let manifest = read(source, &mut errors);
    let mut manifest = match manifest {
        Some(manifest) if !manifest.modules_in.is_empty() => manifest,
        other => return alone(other, errors, source, filename),
    };
    let mut out = errors;
    for diagnostic in &mut out {
        diagnostic.render(source, filename);
    }
    let shown_dir = Path::new(filename).parent().unwrap_or(Path::new("")).to_path_buf();
    let shown = |path: &Path| shown_dir.join(path).to_string_lossy().into_owned();
    for (dir, dir_span) in manifest.modules_in.clone() {
        if !root.join(&dir).is_dir() {
            let mut missing = Diagnostic::error("B0816", dir_span, format!("no directory \"{dir}\""))
                .label("`.modules(in:)` reads the `<Name>/Module.bloom` files of this directory")
                .help("name a directory beside Package.bloom, such as \"Sources\"")
                .toolchain(SPEC);
            missing.render(source, filename);
            out.push(missing);
        }
        for path in undeclared_directories(root, &dir) {
            let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
            // A directory Package.bloom declares a target in (`.tests("FeedTests")`) is declared.
            if manifest.targets.iter().any(|t| t.dir() == PathBuf::from(&dir).join(&name)) {
                continue;
            }
            let mut undeclared = Diagnostic::error(
                "B0816",
                dir_span,
                format!("\"{dir}/{name}\" holds .bloom files but no Module.bloom"),
            )
            .label("`.modules(in:)` reads a target from each directory's Module.bloom")
            .help(format!(
                "add {dir}/{name}/Module.bloom: `let module = Module(dependencies: [])` for a module, `let module = Tests(dependencies: [\"…\"])` for a test target"
            ))
            .toolchain(SPEC);
            undeclared.render(source, filename);
            out.push(undeclared);
        }
        for path in module_manifests(root, &dir) {
            let name =
                path.parent().and_then(Path::file_name).unwrap_or_default().to_string_lossy().into_owned();
            let relative = PathBuf::from(&dir).join(&name).join(MODULE_MANIFEST);
            let text = std::fs::read_to_string(&path).unwrap_or_default();
            let mut errors = Vec::new();
            if let Some(target) = read_module(&text, &name, &relative, &mut errors) {
                match manifest.targets.iter().find(|t| t.name == target.name) {
                    Some(other) => errors.push(
                        Diagnostic::error(
                            "B0813",
                            target.name_span,
                            format!("module `{name}` is declared in more than one place"),
                        )
                        .label(match &other.declared_in {
                            Some(file) => format!("{} declares it too", file.display()),
                            None => {
                                format!("Package.bloom declares it too: `.{}(\"{name}\")`", other.kind.word())
                            }
                        })
                        .help(format!(
                            "keep one: remove `.{}(\"{name}\")` from Package.bloom, or remove this file",
                            other.kind.word()
                        ))
                        .toolchain(SPEC),
                    ),
                    None => manifest.targets.push(target),
                }
            }
            for diagnostic in &mut errors {
                diagnostic.render(&text, &shown(&relative));
            }
            out.extend(errors);
            manifest.module_files.push(ModuleFile { path: relative, source: text });
        }
    }
    expand_every_module(&mut manifest);
    for (origin, mut diagnostic) in validate(&manifest, false) {
        match origin.and_then(|path| manifest.module_files.iter().find(|f| f.path == path)) {
            Some(file) => diagnostic.render(&file.source, &shown(&file.path)),
            None => diagnostic.render(source, filename),
        }
        out.push(diagnostic);
    }
    if out.is_empty() { Ok(manifest) } else { Err(out) }
}

/// The `Module.bloom` files of `root/<dir>`'s directories, sorted: the modules `.modules(in:
/// dir)` declares. A directory without one is not a module.
pub fn module_manifests(root: &Path, dir: &str) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = std::fs::read_dir(root.join(dir))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| !entry.file_name().to_string_lossy().starts_with('.'))
        .map(|entry| entry.path().join(MODULE_MANIFEST))
        .filter(|path| path.is_file())
        .collect();
    out.sort();
    out
}

/// The directories of `root/<dir>` that hold `.bloom` files but no `Module.bloom`, sorted: under `.modules(in:)` such a
/// directory, unless Package.bloom declares a target in it, is neither a module nor a test target, so its files would be
/// compiled by nothing and its tests never run.
pub fn undeclared_directories(root: &Path, dir: &str) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = std::fs::read_dir(root.join(dir))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| !entry.file_name().to_string_lossy().starts_with('.'))
        .map(|entry| entry.path())
        .filter(|path| path.is_dir() && !path.join(MODULE_MANIFEST).is_file())
        .filter(|path| {
            std::fs::read_dir(path)
                .into_iter()
                .flatten()
                .flatten()
                .any(|f| f.path().extension().is_some_and(|e| e == "bloom"))
        })
        .collect();
    out.sort();
    out
}

/// `targets`' apps with `dependencies: .everyModule` depend on every module of the package:
/// its `.module`, `.native` and `.bindings` targets.
fn expand_every_module(manifest: &mut Manifest) {
    let modules: Vec<String> = manifest
        .targets
        .iter()
        .filter(|t| {
            matches!(t.kind, TargetKind::Module | TargetKind::Native { .. } | TargetKind::Bindings { .. })
        })
        .map(|t| t.name.clone())
        .collect();
    for target in &mut manifest.targets {
        let Some(span) = target.every_module else { continue };
        for module in &modules {
            if !target.dependencies.iter().any(|(d, _)| d == module) {
                target.dependencies.push((module.clone(), span));
            }
        }
    }
}

/// A value of the manifest's subset.
#[derive(Debug, Clone)]
enum Value {
    Str(String),
    Int(i64),
    /// `true` or `false` (a widget's `resizable:` and `dynamicColors:`).
    Bool(bool),
    Array(Vec<Spanned>, Span),
    /// `Package(…)` or `.app(…)` (`member` is true for the leading dot); `.web` has no arguments.
    Call {
        name: String,
        member: bool,
        args: Option<(Vec<Arg>, Span)>,
    },
}

#[derive(Debug, Clone)]
struct Spanned {
    value: Value,
    span: Span,
}

#[derive(Debug, Clone)]
struct Arg {
    label: Option<(String, Span)>,
    value: Spanned,
}

struct Reader<'s> {
    tokens: Vec<Token>,
    at: usize,
    source: &'s str,
}

pub(crate) const SPEC: &str = "packagebloom";

fn syntax(span: Span, message: impl Into<String>) -> Diagnostic {
    Diagnostic::error("B0810", span, message).toolchain(SPEC)
}

// The first syntax error ends a manifest's read, so the error path is cold.
#[allow(clippy::result_large_err)]
impl Reader<'_> {
    fn peek(&self) -> &Token {
        &self.tokens[self.at.min(self.tokens.len() - 1)]
    }

    fn bump(&mut self) -> Token {
        let token = self.peek().clone();
        if self.at < self.tokens.len() - 1 {
            self.at += 1;
        }
        token
    }

    fn eat(&mut self, p: P) -> bool {
        if self.peek().tok == Tok::P(p) {
            self.bump();
            true
        } else {
            false
        }
    }

    fn expect(&mut self, p: P, what: &str) -> Result<Span, Diagnostic> {
        let token = self.peek().clone();
        if token.tok == Tok::P(p) {
            self.bump();
            Ok(token.span)
        } else {
            Err(syntax(token.span, format!("expected {what}, found {}", self.describe(&token)))
                .label(format!("expected `{}`", p.text())))
        }
    }

    fn describe(&self, token: &Token) -> String {
        match &token.tok {
            Tok::Eof => "the end of the file".into(),
            _ => format!("`{}`", &self.source[token.span.start as usize..token.span.end as usize]),
        }
    }

    /// A name: an identifier, or a keyword used as one (`from:`, `default`).
    fn name(&mut self) -> Option<(String, Span)> {
        let token = self.peek().clone();
        let name = match &token.tok {
            Tok::Ident(name) => name.clone(),
            Tok::Kw(kw) => kw.word().to_string(),
            _ => return None,
        };
        self.bump();
        Some((name, token.span))
    }

    fn value(&mut self) -> Result<Spanned, Diagnostic> {
        let token = self.peek().clone();
        let start = token.span;
        let value = match &token.tok {
            Tok::Str { parts, .. } => {
                self.bump();
                let mut text = String::new();
                for part in parts {
                    match part {
                        RawPart::Text(t) => text.push_str(t),
                        RawPart::Interp(span) => {
                            return Err(syntax(*span, "a manifest has no interpolation")
                                .label("write the text out")
                                .help("Package.bloom is evaluated without running code: only literals, arrays and calls"));
                        }
                    }
                }
                Value::Str(text)
            }
            Tok::Int(n) => {
                self.bump();
                Value::Int(*n)
            }
            Tok::Kw(kw) if matches!(kw.word(), "true" | "false") => {
                let value = kw.word() == "true";
                self.bump();
                Value::Bool(value)
            }
            Tok::P(P::LBracket) => {
                self.bump();
                let mut items = Vec::new();
                loop {
                    if let Tok::P(P::RBracket) = self.peek().tok {
                        break;
                    }
                    items.push(self.value()?);
                    if !self.eat(P::Comma) {
                        break;
                    }
                }
                let close = self.expect(P::RBracket, "`,` or `]`")?;
                return Ok(Spanned { value: Value::Array(items, close), span: start.to(close) });
            }
            Tok::P(P::Dot) => {
                self.bump();
                let Some((name, span)) = self.name() else {
                    let found = self.peek().clone();
                    return Err(syntax(
                        found.span,
                        format!("expected a member after `.`, found {}", self.describe(&found)),
                    )
                    .label("such as `.app(\"Name\")` or `.web`"));
                };
                let args = self.args()?;
                let end = args.as_ref().map_or(span, |(_, close)| *close);
                return Ok(Spanned { value: Value::Call { name, member: true, args }, span: start.to(end) });
            }
            Tok::Ident(name) => {
                let name = name.clone();
                self.bump();
                let args = self.args()?;
                let Some(args) = args else {
                    return Err(syntax(start, format!("`{name}` is not a value here"))
                        .label("a manifest has no variables")
                        .help("write a string (\"…\"), a number, an array or a call such as `.module(\"Name\")`"));
                };
                let end = args.1;
                return Ok(Spanned {
                    value: Value::Call { name, member: false, args: Some(args) },
                    span: start.to(end),
                });
            }
            _ => {
                return Err(syntax(start, format!("expected a value, found {}", self.describe(&token)))
                    .label("a string, number, array or call"));
            }
        };
        Ok(Spanned { value, span: start })
    }

    /// `(label: value, value, …)`, when there is a `(`.
    fn args(&mut self) -> Result<Option<(Vec<Arg>, Span)>, Diagnostic> {
        if !self.eat(P::LParen) {
            return Ok(None);
        }
        let mut args = Vec::new();
        loop {
            if let Tok::P(P::RParen) = self.peek().tok {
                break;
            }
            let save = self.at;
            let label = match self.name() {
                Some(name) if self.eat(P::Colon) => Some(name),
                _ => {
                    self.at = save;
                    None
                }
            };
            let value = self.value()?;
            args.push(Arg { label, value });
            if !self.eat(P::Comma) {
                break;
            }
        }
        let close = self.expect(P::RParen, "`,` or `)`")?;
        Ok(Some((args, close)))
    }
}

/// What a manifest file declares: `let package = Package(…)` or `let module = Module(…)`.
struct Head {
    binding: &'static str,
    /// The call it binds and the file's name.
    call: &'static str,
    file: &'static str,
    /// The error for a file that does not start with it, and its help.
    expected: &'static str,
    start: &'static str,
    /// The error for anything after the declaration.
    only: &'static str,
}

const PACKAGE_HEAD: Head = Head {
    binding: "package",
    call: "Package",
    file: "Package.bloom",
    expected: "a manifest is `let package = Package(…)`",
    start: "start Package.bloom with `let package = Package(name: \"MyApp\", targets: [.app(\"MyApp\")])`",
    only: "a manifest declares only `package`",
};

const MODULE_HEAD: Head = Head {
    binding: "module",
    call: "Module",
    file: "Module.bloom",
    expected: "a module manifest is `let module = Module(…)`",
    start: "start Module.bloom with `let module = Module(dependencies: [])`",
    only: "a module manifest declares only `module`",
};

/// The value a manifest file binds (`Package(…)` of `let package = Package(…)`).
fn read_head(source: &str, head: &Head, errors: &mut Vec<Diagnostic>) -> Option<Spanned> {
    let lexed = lexer::lex(source, 0, source.len());
    errors.extend(lexed.diagnostics);
    if !errors.is_empty() {
        return None;
    }
    let tokens: Vec<Token> = lexed.tokens.into_iter().filter(|t| t.tok != Tok::Newline).collect();
    let mut reader = Reader { tokens, at: 0, source };
    let first = reader.peek().clone();
    let is_let = matches!(&first.tok, Tok::Kw(kw) if kw.word() == "let");
    let name = if is_let {
        reader.bump();
        reader.name()
    } else {
        None
    };
    if name.as_ref().map(|(n, _)| n.as_str()) != Some(head.binding) || !reader.eat(P::Eq) {
        errors.push(
            syntax(first.span, head.expected)
                .label(format!("expected `let {} =` here", head.binding))
                .help(head.start),
        );
        return None;
    }
    let value = match reader.value() {
        Ok(value) => value,
        Err(error) => {
            errors.push(error);
            return None;
        }
    };
    let trailing = reader.peek().clone();
    if trailing.tok != Tok::Eof {
        errors.push(
            syntax(trailing.span, head.only)
                .label(format!("nothing may follow `{}(…)`", head.call))
                .help(format!("{} is evaluated without running code", head.file)),
        );
        return None;
    }
    Some(value)
}

/// `Package.bloom` evaluated; not yet checked as a graph (`validate`).
pub(crate) fn read(source: &str, errors: &mut Vec<Diagnostic>) -> Option<Manifest> {
    let value = read_head(source, &PACKAGE_HEAD, errors)?;
    let mut eval = Eval { errors };
    eval.package(value)
}

/// `Module.bloom` of the directory `name`, at `path` (relative to the package root), as a target: a module, or a test target
/// (`Tests(…)`). Its directory is the one `Module.bloom` is in, whichever `.modules(in:)` directory that is.
fn read_module(source: &str, name: &str, path: &Path, errors: &mut Vec<Diagnostic>) -> Option<Target> {
    let value = read_head(source, &MODULE_HEAD, errors)?;
    let mut eval = Eval { errors };
    let mut target = eval.module_file(value, name)?;
    target.declared_in = Some(path.to_path_buf());
    if let Some(dir) = path.parent()
        && target.path.is_none()
        && target.dir() != dir
    {
        target.path = Some(dir.to_string_lossy().replace('\\', "/"));
    }
    Some(target)
}

struct Eval<'e> {
    errors: &'e mut Vec<Diagnostic>,
}

/// A call's arguments by label, checked against the labels it takes.
struct Labeled {
    args: Vec<Arg>,
    close: Span,
    span: Span,
}

impl Eval<'_> {
    fn error(&mut self, diagnostic: Diagnostic) {
        self.errors.push(diagnostic);
    }

    /// The arguments of `call`, each label one of `labels` (the unlabeled first
    /// one, when `positional` names it, is given that label).
    fn labeled(
        &mut self,
        call: Spanned,
        what: &str,
        positional: Option<&str>,
        labels: &[&str],
    ) -> Option<Labeled> {
        let span = call.span;
        let Value::Call { args: Some((args, close)), .. } = call.value else {
            self.error(
                Diagnostic::error("B0811", span, format!("`{what}` takes arguments"))
                    .label(format!("write `{what}(…)`"))
                    .help("give it its arguments in parentheses")
                    .toolchain(SPEC),
            );
            return None;
        };
        let mut out = Vec::new();
        for (index, mut arg) in args.into_iter().enumerate() {
            match &arg.label {
                None if index == 0 && positional.is_some() => {
                    arg.label = Some((positional.unwrap_or_default().to_string(), arg.value.span));
                }
                None => {
                    let expected: Vec<String> = labels.iter().map(|l| format!("`{l}:`")).collect();
                    self.error(
                        Diagnostic::error(
                            "B0811",
                            arg.value.span,
                            format!("this argument of `{what}` needs a label"),
                        )
                        .label(format!("one of {}", expected.join(", ")))
                        .help("label the argument: `name: value`")
                        .toolchain(SPEC),
                    );
                    continue;
                }
                Some((label, label_span)) => {
                    if !labels.contains(&label.as_str()) {
                        let help =
                            closest(label, labels.iter().copied()).map(|n| format!("did you mean `{n}:`?"));
                        let expected: Vec<String> = labels.iter().map(|l| format!("`{l}:`")).collect();
                        self.error(
                            Diagnostic::error(
                                "B0811",
                                *label_span,
                                format!("`{what}` has no argument `{label}:`"),
                            )
                            .label(format!("it takes {}", expected.join(", ")))
                            .maybe_help(help)
                            .toolchain(SPEC),
                        );
                        continue;
                    }
                    if out.iter().any(|a: &Arg| a.label.as_ref().map(|l| &l.0) == Some(label)) {
                        self.error(
                            Diagnostic::error("B0811", *label_span, format!("`{label}:` is given twice"))
                                .label("remove one")
                                .help("give each label once")
                                .toolchain(SPEC),
                        );
                        continue;
                    }
                }
            }
            out.push(arg);
        }
        Some(Labeled { args: out, close, span })
    }

    fn take(&mut self, args: &mut Labeled, label: &str) -> Option<Spanned> {
        let at = args.args.iter().position(|a| a.label.as_ref().is_some_and(|l| l.0 == label))?;
        Some(args.args.remove(at).value)
    }

    fn flag(&mut self, args: &mut Labeled, label: &str, default: bool) -> bool {
        match self.take(args, label) {
            None => default,
            Some(Spanned { value: Value::Bool(b), .. }) => b,
            Some(other) => {
                self.error(
                    Diagnostic::error("B0811", other.span, format!("`{label}:` is `true` or `false`"))
                        .label("expected a boolean")
                        .help(format!("write `\"{label}\": {}`", !default))
                        .toolchain(SPEC),
                );
                default
            }
        }
    }

    fn required(&mut self, args: &mut Labeled, label: &str, what: &str) -> Option<Spanned> {
        let value = self.take(args, label);
        if value.is_none() {
            self.error(
                Diagnostic::error("B0812", args.span, format!("`{what}` needs `{label}:`"))
                    .label(format!("missing `{label}:`"))
                    .help("add the labelled argument it needs")
                    .toolchain(SPEC),
            );
        }
        value
    }

    fn string(&mut self, value: Spanned, what: &str) -> Option<(String, Span)> {
        match value.value {
            Value::Str(s) => Some((s, value.span)),
            _ => {
                self.error(
                    Diagnostic::error("B0811", value.span, format!("{what} is a string"))
                        .label("expected \"…\"")
                        .help("write a string: `\"…\"`")
                        .toolchain(SPEC),
                );
                None
            }
        }
    }

    fn array(&mut self, value: Spanned, what: &str) -> Option<(Vec<Spanned>, Span)> {
        match value.value {
            Value::Array(items, close) => Some((items, close)),
            _ => {
                self.error(
                    Diagnostic::error("B0811", value.span, format!("{what} is an array"))
                        .label("expected `[…]`")
                        .help("write an array: `[…]`")
                        .toolchain(SPEC),
                );
                None
            }
        }
    }

    /// A non-empty Bloom name: `Feed`, `MentionAPI`.
    fn module_name(&mut self, name: &str, span: Span, what: &str) -> bool {
        let valid = name.chars().next().is_some_and(|c| c.is_ascii_uppercase())
            && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
        if !valid {
            self.error(
                Diagnostic::error("B0813", span, format!("`{name}` is not a {what} name"))
                    .label("a name starts with a capital letter and has letters, digits and `_`")
                    .help("module names are imported as written: `import Feed`")
                    .toolchain(SPEC),
            );
        }
        valid
    }

    fn package(&mut self, value: Spanned) -> Option<Manifest> {
        let call_name = match &value.value {
            Value::Call { name, member: false, .. } => name.clone(),
            _ => String::new(),
        };
        if call_name != "Package" {
            self.error(
                Diagnostic::error("B0811", value.span, "`package` is a `Package(…)`")
                    .label("expected `Package(name: …, targets: […])`")
                    .help("write `let package = Package(name: \"…\", targets: […])`")
                    .toolchain(SPEC),
            );
            return None;
        }
        let mut args =
            self.labeled(value, "Package", None, &["name", "platforms", "dependencies", "targets", "app"])?;
        let name = self.required(&mut args, "name", "Package").and_then(|v| self.string(v, "`name:`"));
        let platforms = match self.take(&mut args, "platforms") {
            Some(v) => {
                self.array(v, "`platforms:`").map(|(items, _)| self.platforms(items)).unwrap_or_default()
            }
            None => vec![Platform::Ios(17), Platform::Android(26), Platform::Web],
        };
        let mut insert = InsertAt::Call { close: args.close.start };
        let mut dependencies = Vec::new();
        if let Some(v) = self.take(&mut args, "dependencies")
            && let Some((items, close)) = self.array(v, "`dependencies:`")
        {
            insert = InsertAt::Array { close: close.start, len: items.len() };
            for item in items {
                if let Some(dep) = self.dependency(item) {
                    dependencies.push(dep);
                }
            }
        }
        let mut targets = Vec::new();
        let mut modules_in: Vec<(String, Span)> = Vec::new();
        if let Some(v) = self.required(&mut args, "targets", "Package")
            && let Some((items, _)) = self.array(v, "`targets:`")
        {
            for item in items {
                if matches!(&item.value, Value::Call { name, member: true, .. } if name == "modules") {
                    let span = item.span;
                    if let Some(dir) = self.modules_in(item) {
                        if modules_in.iter().any(|(d, _)| *d == dir.0) {
                            self.error(
                                Diagnostic::error(
                                    "B0811",
                                    span,
                                    format!("`.modules(in: \"{}\")` is given twice", dir.0),
                                )
                                .label("remove one")
                                .help("a directory's `Module.bloom` files are read once")
                                .toolchain(SPEC),
                            );
                        } else {
                            modules_in.push(dir);
                        }
                    }
                } else if let Some(target) = self.target(item) {
                    targets.push(target);
                }
            }
        }
        let app = match self.take(&mut args, "app") {
            Some(v) => self.app(v).unwrap_or_default(),
            None => AppSettings::default(),
        };
        let (name, name_span) = name?;
        self.module_name(&name, name_span, "package");
        let manifest = Manifest {
            name,
            name_span,
            platforms,
            dependencies,
            targets,
            app,
            insert_dependency_at: insert,
            modules_in,
            module_files: Vec::new(),
            layout: false,
            config: None,
        };
        Some(manifest)
    }

    /// `.modules(in: "Sources")`: the directory whose `<Name>/Module.bloom` files declare modules.
    fn modules_in(&mut self, value: Spanned) -> Option<(String, Span)> {
        let mut args = self.labeled(value, ".modules", None, &["in"])?;
        let (dir, span) = self.required(&mut args, "in", ".modules").and_then(|v| self.string(v, "`in:`"))?;
        if dir.is_empty() || Path::new(&dir).is_absolute() || dir.split('/').any(|part| part == "..") {
            self.error(
                Diagnostic::error("B0811", span, format!("\"{dir}\" is not a directory of the package"))
                    .label("a path relative to Package.bloom, inside the package")
                    .help("write `.modules(in: \"Sources\")`")
                    .toolchain(SPEC),
            );
            return None;
        }
        Some((dir, span))
    }

    /// `let module = Module(dependencies: […], native: .island)` of `Sources/<name>/Module.bloom`:
    /// `.module(…)`'s labels, its name the directory's. `let module = Tests(dependencies: […])` (of
    /// `Tests/<name>/Module.bloom`) is a test target, as `.tests(…)`'s labels.
    fn module_file(&mut self, value: Spanned, name: &str) -> Option<Target> {
        let span = value.span;
        if matches!(&value.value, Value::Call { name, member: false, .. } if name == "Tests") {
            let name_span = Span::new(span.start, span.start + "Tests".len() as u32);
            let args = self.labeled(value, "Tests", None, &["dependencies", "path"])?;
            return self.target_rest(
                TargetKind::Tests,
                args,
                Some((name.to_string(), name_span)),
                span,
                "tests",
            );
        }
        if !matches!(&value.value, Value::Call { name, member: false, .. } if name == "Module") {
            self.error(
                Diagnostic::error("B0811", span, "`module` is a `Module(…)` or a `Tests(…)`")
                    .label("expected `Module(dependencies: […])`, or `Tests(dependencies: […])` for a test target")
                    .help("write `let module = Module(dependencies: [\"…\"])`")
                    .toolchain(SPEC),
            );
            return None;
        }
        // The module's name is its directory's: its spans are `Module`'s.
        let name_span = Span::new(span.start, span.start + "Module".len() as u32);
        let args = self.labeled(
            value,
            "Module",
            None,
            &["dependencies", "path", "native", "nativeExclude", "routes"],
        )?;
        self.target_rest(TargetKind::Module, args, Some((name.to_string(), name_span)), span, "module")
    }

    /// `colorPreset:`: a preset of Bloom's, as the token (`.blue`, `.forestFire`) or its name (`"forest-fire"`).
    fn color_preset(&mut self, v: Spanned) -> Option<String> {
        let written = match &v.value {
            Value::Call { name, member: true, args: None } => Some(name.clone()),
            Value::Str(s) => Some(s.clone()),
            _ => None,
        };
        let known = written.as_deref().and_then(crate::preset_pages::name_of);
        if known.is_none() {
            self.error(
                Diagnostic::error("B0811", v.span, "`colorPreset:` is one of Bloom's colour presets")
                    .label("such as `colorPreset: .blue`")
                    .help("write a preset of the colorPreset tokens, such as `.blue` or `.forestFire`")
                    .toolchain(SPEC),
            );
        }
        known.map(str::to_string)
    }

    /// `App(id:version:build:displayName:schemes:links:icon:adaptiveIcon:splash:splashImage:permissions:)`.
    fn app(&mut self, value: Spanned) -> Option<AppSettings> {
        if !matches!(&value.value, Value::Call { name, member: false, .. } if name == "App") {
            self.error(
                Diagnostic::error("B0811", value.span, "`app:` is an `App(…)`")
                    .label("expected `App(id: \"so.example.app\", version: \"1.0.0\")`")
                    .help("write `app: App(id: \"so.example.app\")`")
                    .toolchain(SPEC),
            );
            return None;
        }
        let labels = APP_LABELS;
        let mut args = self.labeled(value, "App", None, labels)?;
        let mut text = |eval: &mut Self, label: &str| {
            eval.take(&mut args, label).and_then(|v| eval.string(v, &format!("`{label}:`"))).map(|(s, _)| s)
        };
        let id = text(self, "id");
        let version = text(self, "version");
        let display_name = text(self, "displayName");
        let icon = text(self, "icon");
        let splash = text(self, "splash");
        let splash_image = text(self, "splashImage");
        let title = text(self, "title");
        let site_name = text(self, "siteName");
        let description = text(self, "description");
        let lang = text(self, "lang");
        let theme_color = text(self, "themeColor");
        let theme_color_dark = text(self, "themeColorDark");
        let url = text(self, "url");
        let social_image = text(self, "socialImage");
        let social_image_alt = text(self, "socialImageAlt");
        let google_services = text(self, "googleServices");
        let mut settings = AppSettings {
            id,
            version,
            display_name,
            icon,
            splash,
            splash_image,
            title,
            site_name,
            description,
            lang,
            theme_color,
            theme_color_dark,
            url,
            social_image,
            social_image_alt,
            google_services,
            supports_tablet: self.flag(&mut args, "supportsTablet", false),
            ..AppSettings::default()
        };
        if let Some(v) = self.take(&mut args, "colorPreset") {
            settings.color_preset = self.color_preset(v);
        }
        if let Some(v) = self.take(&mut args, "adaptiveIcon") {
            settings.adaptive_icon = self.adaptive_icon(v);
        }
        if let Some(v) = self.take(&mut args, "shareTarget") {
            settings.share_target = self.share_target(v);
        }
        if let Some(v) = self.take(&mut args, "tv") {
            settings.tv = self.tv(v);
        }
        if let Some(v) = self.take(&mut args, "screensaver") {
            settings.screensaver = self.screensaver(v);
        }
        if let Some(v) = self.take(&mut args, "splashImageWidth") {
            match v.value {
                Value::Int(n) if (1..=1000).contains(&n) => settings.splash_image_width = Some(n as u32),
                _ => self.error(
                    Diagnostic::error("B0811", v.span, "`splashImageWidth:` is a width in dp, from 1 to 1000")
                        .label("such as `splashImageWidth: 212`")
                        .help("write the launch image's width as a whole number of dp, such as `splashImageWidth: 200`")
                        .toolchain(SPEC),
                ),
            }
        }
        if let Some(v) = self.take(&mut args, "build") {
            match v.value {
                Value::Int(n) if n > 0 && n <= i64::from(u32::MAX) => settings.build = Some(n as u32),
                _ => self.error(
                    Diagnostic::error("B0811", v.span, "`build:` is a positive integer")
                        .label("such as `build: 42`")
                        .help("write a positive integer, such as `build: 1`")
                        .toolchain(SPEC),
                ),
            }
        }
        if let Some(v) = self.take(&mut args, "schemes")
            && let Some((items, _)) = self.array(v, "`schemes:`")
        {
            for item in items {
                if let Some((scheme, span)) = self.string(item, "a URL scheme") {
                    if !is_url_scheme(&scheme) {
                        self.error(
                            Diagnostic::error("B0811", span, format!("\"{scheme}\" is not a URL scheme"))
                                .label("a scheme is lowercase letters, digits, `+`, `.` and `-`, starting with a letter")
                                .help("write a URL scheme of letters, digits, `+`, `-` and `.`")
                                .toolchain(SPEC),
                        );
                    }
                    settings.schemes.push(scheme);
                }
            }
        }
        if let Some(v) = self.take(&mut args, "links")
            && let Some((items, _)) = self.array(v, "`links:`")
        {
            for item in items {
                if let Some((host, span)) = self.string(item, "a web host") {
                    // A host name: lowercase labels of letters, digits and `-`, at least two.
                    let labels: Vec<&str> = host.split('.').collect();
                    let valid = labels.len() >= 2
                        && labels.iter().all(|l| {
                            !l.is_empty()
                                && !l.starts_with('-')
                                && !l.ends_with('-')
                                && l.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
                        });
                    if !valid {
                        self.error(
                            Diagnostic::error("B0811", span, format!("\"{host}\" is not a web host"))
                                .label("a link is the host alone, lowercase, such as \"mention.org\"")
                                .help("write the host without `https://` or a path, such as `links: [\"example.com\"]`")
                                .toolchain(SPEC),
                        );
                    } else if !settings.links.contains(&host) {
                        settings.links.push(host);
                    }
                }
            }
        }
        for (label, colour) in [
            ("splash", &settings.splash),
            ("themeColor", &settings.theme_color),
            ("themeColorDark", &settings.theme_color_dark),
        ] {
            if let Some(colour) = colour
                && !(colour.len() == 7
                    && colour.starts_with('#')
                    && colour[1..].chars().all(|c| c.is_ascii_hexdigit()))
            {
                self.error(
                    Diagnostic::error("B0811", args.span, format!("`{label}:` \"{colour}\" is not a colour"))
                        .label("expected \"#RRGGBB\"")
                        .help("write a colour as `#rrggbb`")
                        .toolchain(SPEC),
                );
            }
        }
        if let Some(lang) = &settings.lang {
            let valid = !lang.is_empty()
                && lang.split('-').all(|part| {
                    !part.is_empty() && part.len() <= 8 && part.chars().all(|c| c.is_ascii_alphanumeric())
                })
                && lang.split('-').next().is_some_and(|first| {
                    (2..=3).contains(&first.len()) && first.chars().all(|c| c.is_ascii_alphabetic())
                });
            if !valid {
                self.error(
                    Diagnostic::error(
                        "B0811",
                        args.span,
                        format!("`lang:` \"{lang}\" is not a language tag"),
                    )
                    .label("expected a BCP 47 tag, such as \"en\" or \"pt-BR\"")
                    .help("write a language tag, such as `lang: \"es\"`")
                    .toolchain(SPEC),
                );
            }
        }
        if let Some(url) = &settings.url {
            let host = url.strip_prefix("https://").unwrap_or("");
            if host.is_empty()
                || host.contains(|c: char| c.is_whitespace() || c == '?' || c == '#')
                || host.starts_with('/')
            {
                self.error(
                    Diagnostic::error("B0811", args.span, format!("`url:` \"{url}\" is not an https address"))
                        .label("expected the address the app is served from, such as \"https://example.com\"")
                        .help("write an `https://` address with no query or fragment, such as `url: \"https://example.com\"`")
                        .toolchain(SPEC),
                );
            }
        }
        if let Some(image) = &settings.social_image
            && !["png", "jpg", "jpeg"]
                .contains(&image.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str())
        {
            self.error(
                Diagnostic::error("B0811", args.span, format!("`socialImage:` \"{image}\" is not a .png or .jpg"))
                    .label("expected the card's picture, a .png or a .jpg")
                    .help("name a file of the package, relative to its root, such as `socialImage: \"Resources/card.jpg\"`")
                    .toolchain(SPEC),
            );
        }
        for (label, extensions) in [
            ("fonts", &["ttf", "otf"][..]),
            ("resources", &["png", "jpg", "jpeg", "webp", "mp3", "m4a", "aac", "wav", "ogg"][..]),
        ] {
            if let Some(v) = self.take(&mut args, label)
                && let Some((items, _)) = self.array(v, &format!("`{label}:`"))
            {
                for item in items {
                    let Some((path, span)) = self.string(item, "a file path") else { continue };
                    let extension = path.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
                    if !extensions.contains(&extension.as_str()) {
                        self.error(
                            Diagnostic::error("B0811", span, format!("\"{path}\" is not a file `{label}:` packs"))
                                .label(format!("expected a {} file", extensions.iter().map(|e| format!(".{e}")).collect::<Vec<_>>().join(", ")))
                                .help("name a file of the package, relative to its root, such as `Resources/Fonts/Inter.ttf`")
                                .toolchain(SPEC),
                        );
                        continue;
                    }
                    let list = if label == "fonts" { &mut settings.fonts } else { &mut settings.resources };
                    if !list.contains(&path) {
                        list.push(path);
                    }
                }
            }
        }
        if let Some(v) = self.take(&mut args, "permissions")
            && let Some((items, _)) = self.array(v, "`permissions:`")
        {
            for item in items {
                if let Value::Str(name) = &item.value {
                    settings.permissions.push(Permission::Android(name.clone()));
                    continue;
                }
                let Some(name) = self.member(&item, "permission", PERMISSIONS) else { continue };
                settings.permissions.push(match name.as_str() {
                    "camera" => Permission::Camera,
                    "microphone" => Permission::Microphone,
                    "location" => Permission::Location,
                    "approximateLocation" => Permission::ApproximateLocation,
                    "notifications" => Permission::Notifications,
                    "contacts" => Permission::Contacts,
                    "calendar" => Permission::Calendar,
                    "photos" => Permission::Photos,
                    "biometrics" => Permission::Biometrics,
                    _ => Permission::Vibrate,
                });
            }
        }
        if let Some(v) = self.take(&mut args, "declaredPermissions")
            && let Some((items, _)) = self.array(v, "`declaredPermissions:`")
        {
            for item in items {
                if let Some((name, span)) = self.string(item, "a permission name") {
                    if !is_android_name(&name) {
                        self.error(
                            Diagnostic::error("B0811", span, format!("\"{name}\" is not a permission name"))
                                .label("a dotted name, such as \"so.oxy.permission.IDENTITY\"")
                                .help("write the permission as Android names it: segments of letters, digits and `_`")
                                .toolchain(SPEC),
                        );
                    } else if !settings.declared_permissions.contains(&name) {
                        settings.declared_permissions.push(name);
                    }
                }
            }
        }
        for (label, hosts) in [
            ("cleartextHosts", &mut settings.cleartext_hosts),
            ("debugCleartextHosts", &mut settings.debug_cleartext_hosts),
        ] {
            let Some(v) = self.take(&mut args, label) else { continue };
            let Some((items, _)) = self.array(v, &format!("`{label}:`")) else { continue };
            for item in items {
                if let Some((host, span)) = self.string(item, "a host") {
                    if !is_cleartext_host(&host) {
                        self.error(
                            Diagnostic::error("B0811", span, format!("\"{host}\" is not a host"))
                                .label("a host alone, lowercase, such as \"localhost\" or \"127.0.0.1\"")
                                .help(format!("write the host without its scheme, port or path: `{label}: [\"localhost\"]`"))
                                .toolchain(SPEC),
                        );
                    } else if !hosts.contains(&host) {
                        hosts.push(host);
                    }
                }
            }
        }
        if let Some(v) = self.take(&mut args, "queries")
            && let Some((items, _)) = self.array(v, "`queries:`")
        {
            for item in items {
                let Some(kind) = self.member(&item, "query", &["package", "provider", "scheme"]) else {
                    continue;
                };
                let Some(mut call) = self.labeled(item, &format!(".{kind}"), Some("name"), &["name"]) else {
                    continue;
                };
                let Some((name, span)) = self
                    .required(&mut call, "name", &format!(".{kind}"))
                    .and_then(|v| self.string(v, "the name"))
                else {
                    continue;
                };
                // A provider is named by its authority, which may carry `-`; a package by its id; a scheme as a URL's.
                let valid = match kind.as_str() {
                    "package" => is_android_name(&name),
                    "provider" => is_authority(&name),
                    _ => is_url_scheme(&name),
                };
                if !valid {
                    let (label, help) = match kind.as_str() {
                        "package" => {
                            ("an application id, such as \"so.oxy.commons\"", "write it as Android names it")
                        }
                        "provider" => (
                            "a provider authority, such as \"so.oxy.commons.identity\"",
                            "write it as Android names it",
                        ),
                        _ => (
                            "a scheme is lowercase letters, digits, `+`, `.` and `-`, starting with a letter",
                            "write the scheme alone, such as \"allo\", without `://`",
                        ),
                    };
                    self.error(
                        Diagnostic::error("B0811", span, format!("\"{name}\" is not a {kind} name"))
                            .label(label)
                            .help(help)
                            .toolchain(SPEC),
                    );
                    continue;
                }
                let query = match kind.as_str() {
                    "package" => Query::Package(name),
                    "provider" => Query::Provider(name),
                    _ => Query::Scheme(name),
                };
                if !settings.queries.contains(&query) {
                    settings.queries.push(query);
                }
            }
        }
        if let Some(v) = self.take(&mut args, "widgets")
            && let Some((items, _)) = self.array(v, "`widgets:`")
        {
            for item in items {
                let span = item.span;
                let Some(widget) = self.widget(item) else { continue };
                if settings.widgets.iter().any(|w| w.name == widget.name) {
                    self.error(
                        Diagnostic::error(
                            "B0811",
                            Span::default(),
                            format!("two widgets are named `{}`", widget.name),
                        )
                        .label("a widget's name is its kind on every platform")
                        .help("give each widget its own name")
                        .toolchain(SPEC),
                    );
                    continue;
                }
                if let Some(receiver) = widget.android_receiver.as_deref()
                    && settings.widgets.iter().any(|w| w.android_receiver.as_deref() == Some(receiver))
                {
                    self.error(
                        Diagnostic::error(
                            "B0811",
                            span,
                            format!("two widgets use Android receiver `{receiver}`"),
                        )
                        .label("each widget needs its own receiver")
                        .help("use the published receiver of this widget or omit `androidReceiver:`")
                        .toolchain(SPEC),
                    );
                    continue;
                }
                settings.widgets.push(widget);
            }
        }
        Some(settings)
    }

    /// `Widget(name: "TrendsList", view: "TrendsListWidget", data: "trendsWidgetData", label: "widgets.trends.label", …)`.
    fn widget(&mut self, value: Spanned) -> Option<WidgetSettings> {
        if !matches!(&value.value, Value::Call { name, member: false, .. } if name == "Widget") {
            self.error(
                Diagnostic::error("B0811", value.span, "a widget is a `Widget(…)`")
                    .label("expected `Widget(name: \"Trends\", view: \"TrendsWidget\", data: \"trendsData\", label: \"widgets.trends\")`")
                    .help("in bloom.json, write each widget as an object: `{ \"name\": \"Trends\", \"view\": \"TrendsWidget\", … }`")
                    .toolchain(SPEC),
            );
            return None;
        }
        let mut args = self.labeled(value, "Widget", None, WIDGET_LABELS)?;
        let name_of = |eval: &mut Self, args: &mut Labeled, label: &str, upper: bool| -> Option<String> {
            let (text, span) =
                eval.required(args, label, "Widget").and_then(|v| eval.string(v, &format!("`{label}:`")))?;
            let valid = text
                .chars()
                .next()
                .is_some_and(|c| if upper { c.is_ascii_uppercase() } else { c.is_ascii_lowercase() })
                && text.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
            if !valid {
                let (shape, example) = if upper {
                    ("a type name", "TrendsList")
                } else {
                    ("a function name", "trendsWidgetData")
                };
                eval.error(
                    Diagnostic::error("B0811", span, format!("`{label}:` \"{text}\" is not {shape}"))
                        .label(format!("expected {shape}, such as \"{example}\""))
                        .help("name it as the `Widgets` module declares it")
                        .toolchain(SPEC),
                );
                return None;
            }
            Some(text)
        };
        let name = name_of(self, &mut args, "name", true);
        let android_receiver = self
            .take(&mut args, "androidReceiver")
            .and_then(|v| self.string(v, "`androidReceiver:`"))
            .and_then(|(text, span)| {
                if text.contains('.') && is_android_name(&text) {
                    return Some(text);
                }
                self.error(
                    Diagnostic::error(
                        "B0811",
                        span,
                        "`androidReceiver:` needs a fully qualified Android class name",
                    )
                    .label("expected a package and class, such as `org.example.widget.DealsReceiver`")
                    .help("copy the existing widget receiver's full name from AndroidManifest.xml")
                    .toolchain(SPEC),
                );
                None
            });
        let view = name_of(self, &mut args, "view", true);
        let data = name_of(self, &mut args, "data", false);
        let label = self
            .required(&mut args, "label", "Widget")
            .and_then(|v| self.string(v, "`label:`"))
            .map(|(s, _)| s);
        let description = self
            .take(&mut args, "description")
            .and_then(|v| self.string(v, "`description:`"))
            .map(|(s, _)| s);
        let mut pair = |eval: &mut Self, label: &str, max: u32| -> Option<(u32, u32)> {
            let v = eval.take(&mut args, label)?;
            let span = v.span;
            let items = eval.array(v, &format!("`{label}:`"))?.0;
            let numbers: Vec<u32> = items
                .iter()
                .filter_map(|i| match i.value {
                    Value::Int(n) if n > 0 && n <= i64::from(max) => Some(n as u32),
                    _ => None,
                })
                .collect();
            if numbers.len() != 2 || items.len() != 2 {
                eval.error(
                    Diagnostic::error("B0811", span, format!("`{label}:` is `[width, height]`"))
                        .label(format!("two whole numbers from 1 to {max}"))
                        .help(format!("write `\"{label}\": [4, 3]`"))
                        .toolchain(SPEC),
                );
                return None;
            }
            Some((numbers[0], numbers[1]))
        };
        let cells = pair(self, "cells", 8);
        let min_size = pair(self, "minSize", 2000);
        let min_resize = pair(self, "minResize", 2000);
        let max_resize = pair(self, "maxResize", 2000);
        let resizable = self.flag(&mut args, "resizable", true);
        let dynamic_colors = self.flag(&mut args, "dynamicColors", true);
        let mut whole = |eval: &mut Self, label: &str, min: i64, unit: &str| -> Option<u32> {
            let v = eval.take(&mut args, label)?;
            match v.value {
                Value::Int(n) if n >= min && n <= 100_000 => Some(n as u32),
                _ => {
                    eval.error(
                        Diagnostic::error(
                            "B0811",
                            v.span,
                            format!("`{label}:` is a whole number of {unit}, at least {min}"),
                        )
                        .label(format!("at least {min} {unit}"))
                        .help(format!("write `\"{label}\": {}`", min.max(30)))
                        .toolchain(SPEC),
                    );
                    None
                }
            }
        };
        let refresh = whole(self, "refresh", 15, "minutes");
        let rotate = whole(self, "rotate", 5, "seconds");
        let color_preset = match self.take(&mut args, "colorPreset") {
            Some(v) => self.color_preset(v),
            None => None,
        };
        let preview =
            self.take(&mut args, "preview").and_then(|v| self.string(v, "`preview:`")).map(|(s, _)| s);
        Some(WidgetSettings {
            name: name?,
            android_receiver,
            view: view?,
            data: data?,
            label: label?,
            description,
            cells,
            min_size,
            min_resize,
            max_resize,
            resizable,
            refresh,
            rotate,
            color_preset,
            dynamic_colors,
            preview,
        })
    }

    /// `Expo(entry: "expo-router/entry", overrides: "Native")`.
    /// `ShareTarget(path: "/compose", types: ["text/*", "image/*"])`.
    fn share_target(&mut self, value: Spanned) -> Option<ShareTarget> {
        if !matches!(&value.value, Value::Call { name, member: false, .. } if name == "ShareTarget") {
            self.error(
                Diagnostic::error("B0811", value.span, "`shareTarget:` is a `ShareTarget(…)`")
                    .label("expected `ShareTarget(path: \"/compose\", types: [\"text/*\"])`")
                    .help("write `shareTarget: ShareTarget(path: \"/compose\")`")
                    .toolchain(SPEC),
            );
            return None;
        }
        let mut args = self.labeled(value, "ShareTarget", None, &["path", "types"])?;
        let (path, path_span) =
            self.required(&mut args, "path", "ShareTarget").and_then(|v| self.string(v, "`path:`"))?;
        if !path.starts_with('/') || path.contains('?') || path.contains('#') {
            self.error(
                Diagnostic::error("B0811", path_span, format!("\"{path}\" is not a route's path"))
                    .label("a share opens a route: its path, starting with `/`, without a query")
                    .help("write the route's path, such as `path: \"/compose\"`")
                    .toolchain(SPEC),
            );
        }
        let mut types = Vec::new();
        if let Some(v) = self.take(&mut args, "types")
            && let Some((items, _)) = self.array(v, "`types:`")
        {
            for item in items {
                if let Some((mime, span)) = self.string(item, "a MIME type") {
                    let parts: Vec<&str> = mime.split('/').collect();
                    let valid = parts.len() == 2
                        && parts.iter().all(|p| {
                            !p.is_empty()
                                && p.chars().all(|c| {
                                    c.is_ascii_lowercase() || c.is_ascii_digit() || "*.+-".contains(c)
                                })
                        });
                    if !valid {
                        self.error(
                            Diagnostic::error("B0811", span, format!("\"{mime}\" is not a MIME type"))
                                .label("a type is `type/subtype`, lowercase, the subtype `*` for every one")
                                .help("write a type such as \"text/*\", \"image/*\" or \"video/mp4\"")
                                .toolchain(SPEC),
                        );
                    } else if !types.contains(&mime) {
                        types.push(mime);
                    }
                }
            }
        }
        if types.is_empty() {
            types.push("text/*".to_string());
        }
        Some(ShareTarget { path, types })
    }

    /// `TV(banner: "…png")`.
    fn tv(&mut self, value: Spanned) -> Option<TvSettings> {
        if !matches!(&value.value, Value::Call { name, member: false, .. } if name == "TV") {
            self.error(
                Diagnostic::error("B0811", value.span, "`tv:` is a `TV(…)`")
                    .label("expected `TV(banner: \"…png\")`")
                    .help("write `tv: TV(banner: \"assets/tv-banner.png\")`, a 320 × 180 PNG")
                    .toolchain(SPEC),
            );
            return None;
        }
        let mut args = self.labeled(value, "TV", None, &["banner", "routes"])?;
        let (banner, span) =
            self.required(&mut args, "banner", "TV").and_then(|v| self.string(v, "`banner:`"))?;
        if !banner.to_ascii_lowercase().ends_with(".png") {
            self.error(
                Diagnostic::error("B0811", span, format!("`banner:` \"{banner}\" is not a .png"))
                    .label("expected the TV launcher's banner, a 320 × 180 PNG")
                    .help("name a PNG of the package, relative to its root, such as `banner: \"assets/tv-banner.png\"`")
                    .toolchain(SPEC),
            );
        }
        let mut routes = Vec::new();
        if let Some(v) = self.take(&mut args, "routes")
            && let Some((items, _)) = self.array(v, "`routes:`")
        {
            for item in items {
                let Some((pattern, span)) = self.string(item, "a route's file") else { continue };
                let valid = !pattern.is_empty()
                    && !pattern.starts_with('/')
                    && !pattern.ends_with(".bloom")
                    && pattern.split('/').all(|s| !s.is_empty());
                if !valid {
                    self.error(
                        Diagnostic::error(
                            "B0811",
                            span,
                            format!("`routes:` \"{pattern}\" is not a route's file"),
                        )
                        .label("expected its place in the routes folder, without `.bloom`")
                        .help("write it as `\"watch/[id]\"`, `\"search/*\"` or `\"watch/**\"`")
                        .toolchain(SPEC),
                    );
                } else if !routes.contains(&pattern) {
                    routes.push(pattern);
                }
            }
        }
        Some(TvSettings { banner, routes })
    }

    /// `Screensaver(screen: "…bloom", idle: 300, system: true)`.
    fn screensaver(&mut self, value: Spanned) -> Option<ScreensaverSettings> {
        if !matches!(&value.value, Value::Call { name, member: false, .. } if name == "Screensaver") {
            self.error(
                Diagnostic::error("B0811", value.span, "`screensaver:` is a `Screensaver(…)`")
                    .label("expected `Screensaver(screen: \"screensaver/index.bloom\")`")
                    .help(
                        "write `\"screensaver\": { \"screen\": \"screensaver/index.bloom\", \"idle\": 300 }`",
                    )
                    .toolchain(SPEC),
            );
            return None;
        }
        let mut args = self.labeled(value, "Screensaver", None, &["screen", "idle", "system", "on"])?;
        let (screen, span) =
            self.required(&mut args, "screen", "Screensaver").and_then(|v| self.string(v, "`screen:`"))?;
        let path = Path::new(&screen);
        let inside = !screen.is_empty()
            && path.is_relative()
            && path.components().all(|c| matches!(c, std::path::Component::Normal(_)));
        if !inside || !screen.ends_with(".bloom") {
            self.error(
                Diagnostic::error("B0811", span, format!("`screen:` \"{screen}\" is not a .bloom file of the package"))
                    .label("expected the file that declares `public struct Screensaver: View`, relative to the package's root")
                    .help("write `\"screen\": \"screensaver/index.bloom\"`")
                    .toolchain(SPEC),
            );
        }
        let idle = match self.take(&mut args, "idle") {
            None => ScreensaverSettings::DEFAULT_IDLE,
            Some(Spanned { value: Value::Int(n), .. })
                if n >= i64::from(ScreensaverSettings::MIN_IDLE) && n <= i64::from(u32::MAX) =>
            {
                n as u32
            }
            Some(other) => {
                self.error(
                    Diagnostic::error(
                        "B0811",
                        other.span,
                        format!(
                            "`idle:` is a whole number of seconds, at least {}",
                            ScreensaverSettings::MIN_IDLE
                        ),
                    )
                    .label(format!("at least {} seconds", ScreensaverSettings::MIN_IDLE))
                    .help(format!("write `\"idle\": {}`, the default", ScreensaverSettings::DEFAULT_IDLE))
                    .toolchain(SPEC),
                );
                ScreensaverSettings::DEFAULT_IDLE
            }
        };
        let system = self.flag(&mut args, "system", false);
        let known = ScreensaverSettings::form_factors();
        let mut on: Vec<String> = Vec::new();
        match self.take(&mut args, "on") {
            None => on = known.iter().map(|f| f.to_string()).collect(),
            Some(v) => {
                let span = v.span;
                if let Some((items, _)) = self.array(v, "`on:`") {
                    for item in items {
                        let written = match &item.value {
                            Value::Str(s) => Some(s.clone()),
                            Value::Call { name, member: true, args: None } => Some(name.clone()),
                            _ => None,
                        };
                        match written {
                            Some(f) if known.contains(&f.as_str()) => {
                                if !on.contains(&f) {
                                    on.push(f);
                                }
                            }
                            _ => self.error(
                                Diagnostic::error(
                                    "B0871",
                                    item.span,
                                    "`on:` names a form factor the screensaver runs on",
                                )
                                .label(format!("expected one of {}", known.join(", ")))
                                .help("write `\"on\": [\"tv\"]`, or leave `on` out for every form factor")
                                .toolchain(SPEC),
                            ),
                        }
                    }
                    if on.is_empty() {
                        self.error(
                            Diagnostic::error(
                                "B0871",
                                span,
                                "`on:` is empty: the screensaver would run nowhere",
                            )
                            .label("at least one form factor")
                            .help("name where it runs, `\"on\": [\"tv\"]`, or remove `screensaver`")
                            .toolchain(SPEC),
                        );
                    }
                }
            }
        }
        Some(ScreensaverSettings { screen, idle, system, on })
    }

    /// `AdaptiveIcon(foreground: "…", background: "…" | "#RRGGBB", monochrome: "…")`.
    fn adaptive_icon(&mut self, value: Spanned) -> Option<AdaptiveIcon> {
        if !matches!(&value.value, Value::Call { name, member: false, .. } if name == "AdaptiveIcon") {
            self.error(
                Diagnostic::error("B0811", value.span, "`adaptiveIcon:` is an `AdaptiveIcon(…)`")
                    .label("expected `AdaptiveIcon(foreground: \"…png\", background: \"#RRGGBB\")`")
                    .help("write `adaptiveIcon: AdaptiveIcon(foreground: \"Resources/IconForeground.png\")`")
                    .toolchain(SPEC),
            );
            return None;
        }
        let mut args =
            self.labeled(value, "AdaptiveIcon", None, &["foreground", "background", "monochrome"])?;
        let foreground = self
            .required(&mut args, "foreground", "AdaptiveIcon")
            .and_then(|v| self.string(v, "`foreground:`"))?
            .0;
        let background = self.take(&mut args, "background").and_then(|v| self.string(v, "`background:`"));
        if let Some((color, span)) = &background
            && color.starts_with('#')
            && !(color.len() == 7 && color[1..].chars().all(|c| c.is_ascii_hexdigit()))
        {
            self.error(
                Diagnostic::error("B0811", *span, format!("`background:` \"{color}\" is not a colour"))
                    .label("expected \"#RRGGBB\", or a PNG")
                    .help("write a colour as `#rrggbb`, or the background layer's PNG")
                    .toolchain(SPEC),
            );
        }
        let monochrome = self.take(&mut args, "monochrome").and_then(|v| self.string(v, "`monochrome:`"));
        Some(AdaptiveIcon {
            foreground,
            background: background.map(|(s, _)| s),
            monochrome: monochrome.map(|(s, _)| s),
        })
    }

    fn member(&mut self, value: &Spanned, what: &str, members: &[&str]) -> Option<String> {
        if let Value::Call { name, member: true, .. } = &value.value {
            if members.contains(&name.as_str()) {
                return Some(name.clone());
            }
            let help = closest(name, members.iter().copied()).map(|n| format!("did you mean `.{n}`?"));
            let listed: Vec<String> = members.iter().map(|m| format!("`.{m}`")).collect();
            self.error(
                Diagnostic::error("B0811", value.span, format!("`.{name}` is not a {what}"))
                    .label(format!("expected {}", listed.join(", ")))
                    .maybe_help(help)
                    .toolchain(SPEC),
            );
            return None;
        }
        let listed: Vec<String> = members.iter().map(|m| format!("`.{m}`")).collect();
        self.error(
            Diagnostic::error("B0811", value.span, format!("expected a {what}"))
                .label(format!("one of {}", listed.join(", ")))
                .help("write one of the values it lists")
                .toolchain(SPEC),
        );
        None
    }

    fn platforms(&mut self, items: Vec<Spanned>) -> Vec<Platform> {
        let mut out = Vec::new();
        for item in items {
            let Some(name) = self.member(&item, "platform", &["iOS", "android", "web"]) else { continue };
            let span = item.span;
            let version = match &item.value {
                Value::Call { args: Some((args, _)), .. } => match args.as_slice() {
                    [Arg { label: None, value: Spanned { value: Value::Int(n), .. } }] if *n > 0 => {
                        Some(*n as u32)
                    }
                    _ => {
                        self.error(
                            Diagnostic::error("B0811", span, format!("`.{name}` takes one version number"))
                                .label(format!("such as `.{name}({})`", if name == "iOS" { 17 } else { 26 }))
                                .help("write one version number, such as `.iOS(17)`")
                                .toolchain(SPEC),
                        );
                        continue;
                    }
                },
                _ => None,
            };
            let platform = match (name.as_str(), version) {
                ("web", None) => Platform::Web,
                ("web", Some(_)) => {
                    self.error(
                        Diagnostic::error("B0811", span, "`.web` has no version")
                            .label("write `.web`")
                            .help("write `.web`, without a version")
                            .toolchain(SPEC),
                    );
                    continue;
                }
                ("iOS", v) => Platform::Ios(v.unwrap_or(17)),
                (_, v) => Platform::Android(v.unwrap_or(26)),
            };
            if out.iter().any(|p: &Platform| std::mem::discriminant(p) == std::mem::discriminant(&platform)) {
                self.error(
                    Diagnostic::error("B0811", span, format!("{platform} is listed twice"))
                        .label("remove one")
                        .help("list each platform once")
                        .toolchain(SPEC),
                );
                continue;
            }
            out.push(platform);
        }
        out
    }

    fn version(&mut self, value: Spanned, label: &str) -> Option<Version> {
        let (text, span) = self.string(value, &format!("`{label}:`"))?;
        let version = Version::parse(&text);
        if version.is_none() {
            self.error(
                Diagnostic::error("B0814", span, format!("\"{text}\" is not a version"))
                    .label("expected major.minor.patch, such as \"2.0.0\"")
                    .help("write a version as major.minor.patch, such as `1.2.0`")
                    .toolchain(SPEC),
            );
        }
        version
    }

    fn dependency(&mut self, value: Spanned) -> Option<PackageDependency> {
        let span = value.span;
        self.member(&value, "dependency", &["package"])?;
        let mut args =
            self.labeled(value, ".package", Some("name"), &["name", "from", "exact", "path", "npm"])?;
        let name =
            self.required(&mut args, "name", ".package").and_then(|v| self.string(v, "the package name"));
        let from = self.take(&mut args, "from");
        let exact = self.take(&mut args, "exact");
        let path = self.take(&mut args, "path");
        let npm = self.take(&mut args, "npm").and_then(|v| self.string(v, "`npm:`")).map(|(s, _)| s);
        let requirement = match (from, exact, path) {
            (Some(v), None, None) => Requirement::From(self.version(v, "from")?),
            (None, Some(v), None) => Requirement::Exact(self.version(v, "exact")?),
            (None, None, Some(v)) => Requirement::Path(self.string(v, "`path:`")?.0),
            (None, None, None) => {
                self.error(
                    Diagnostic::error("B0812", span, "a package dependency needs a version")
                        .label("add `from: \"1.0.0\"`, `exact:` or `path:`")
                        .help("`bloom add <package>` writes it with the newest version past the quarantine")
                        .toolchain(SPEC),
                );
                return None;
            }
            _ => {
                self.error(
                    Diagnostic::error("B0811", span, "`from:`, `exact:` and `path:` exclude each other")
                        .label("keep one")
                        .help("give one of `from:`, `exact:` or `path:`")
                        .toolchain(SPEC),
                );
                return None;
            }
        };
        let (name, name_span) = name?;
        self.module_name(&name, name_span, "package");
        if npm.is_none() && known_package(&name).is_none() && !matches!(requirement, Requirement::Path(_)) {
            let known: Vec<&str> = KNOWN_PACKAGES.iter().map(|k| k.name).collect();
            let help = closest(&name, known.iter().copied())
                .map(|n| format!("did you mean `{n}`?"))
                .unwrap_or_else(|| format!("name the npm package that carries it: `.package(\"{name}\", npm: \"@scope/name\", from: …)`"));
            self.error(
                Diagnostic::error("B0815", name_span, format!("no Bloom package `{name}` is known"))
                    .label(format!("the toolchain knows {}", known.join(", ")))
                    .help(help)
                    .toolchain(SPEC),
            );
            return None;
        }
        Some(PackageDependency { name, requirement, npm, span })
    }

    fn target(&mut self, value: Spanned) -> Option<Target> {
        let span = value.span;
        let kind = self.member(&value, "target", &["app", "module", "bindings", "tests", "native"])?;
        let what = format!(".{kind}");
        let labels: &[&str] = match kind.as_str() {
            "bindings" => &["name", "npm", "path"],
            "native" => &["name", "dependencies", "path", "kotlin", "swift"],
            "module" => &["name", "dependencies", "path", "native", "nativeExclude", "routes"],
            "app" => &["name", "dependencies", "path", "nativeExclude", "routes"],
            _ => &["name", "dependencies", "path"],
        };
        let mut args = self.labeled(value, &what, Some("name"), labels)?;
        let name = self.required(&mut args, "name", &what).and_then(|v| self.string(v, "the target name"));
        let kind = match kind.as_str() {
            "app" => TargetKind::App,
            "module" => TargetKind::Module,
            "tests" => TargetKind::Tests,
            "native" => {
                let kotlin =
                    self.take(&mut args, "kotlin").and_then(|v| self.string(v, "`kotlin:`")).map(|(s, _)| s);
                let swift =
                    self.take(&mut args, "swift").and_then(|v| self.string(v, "`swift:`")).map(|(s, _)| s);
                TargetKind::Native { kotlin, swift }
            }
            _ => {
                let (npm, npm_span) =
                    self.required(&mut args, "npm", &what).and_then(|v| self.string(v, "`npm:`"))?;
                let (package, version) = split_npm_spec(&npm);
                if package.is_empty() || version.and_then(Version::parse).is_none() {
                    self.error(
                        Diagnostic::error(
                            "B0814",
                            npm_span,
                            format!("\"{npm}\" does not name an exact npm version"),
                        )
                        .label("expected \"package@1.2.3\"")
                        .help("a binding module is generated from one exact version's declarations")
                        .toolchain(SPEC),
                    );
                    return None;
                }
                TargetKind::Bindings { npm }
            }
        };
        self.target_rest(kind, args, name, span, "target")
    }

    /// A target's labels after its kind and name: `dependencies:`, `path:`, `native:` and
    /// `nativeExclude:` (`.module(…)`'s, and `Module(…)`'s of a `Module.bloom`).
    fn target_rest(
        &mut self,
        kind: TargetKind,
        mut args: Labeled,
        name: Option<(String, Span)>,
        span: Span,
        what_name: &str,
    ) -> Option<Target> {
        let mut dependencies = Vec::new();
        let mut insert = InsertAt::Call { close: args.close.start };
        let mut every_module = None;
        if let Some(v) = self.take(&mut args, "dependencies") {
            if matches!(&v.value, Value::Call { name, member: true, args: None } if name == "everyModule") {
                if kind == TargetKind::App {
                    every_module = Some(v.span);
                } else {
                    self.error(
                        Diagnostic::error("B0811", v.span, "only an `.app` depends on `.everyModule`")
                            .label("a module lists the modules it depends on")
                            .help("write `dependencies: [\"…\"]`")
                            .toolchain(SPEC),
                    );
                }
            } else if let Some((items, close)) = self.array(v, "`dependencies:`") {
                insert = InsertAt::Array { close: close.start, len: items.len() };
                for item in items {
                    if let Some(dep) = self.string(item, "a target dependency") {
                        dependencies.push(dep);
                    }
                }
            }
        }
        let path = self.take(&mut args, "path").and_then(|v| self.string(v, "`path:`")).map(|(s, _)| s);
        // `native: .island`: the only native compilation a module takes today.
        let island = self.take(&mut args, "native").is_some_and(|v| {
            if self.member(&v, "native compilation of a module", &["island"]).is_none() {
                return false;
            }
            // `.island` is the module on every native platform: it takes no arguments.
            if matches!(v.value, Value::Call { args: Some(_), .. }) {
                self.error(
                    Diagnostic::error("B0811", v.span, "`.island` takes no arguments")
                        .label("an island is the module on every native platform")
                        .help("write `native: .island`")
                        .toolchain(SPEC),
                );
                return false;
            }
            true
        });
        let mut native_exclude = Vec::new();
        if let Some(v) = self.take(&mut args, "nativeExclude")
            && let Some((items, _)) = self.array(v, "`nativeExclude:`")
        {
            for item in items {
                if let Some((entry, _)) = self.string(item, "a path the native build leaves out") {
                    native_exclude.push(entry);
                }
            }
        }
        // `routes: "app"`: a folder inside the target's directory.
        let routes = self.take(&mut args, "routes").and_then(|v| {
            let (dir, dir_span) = self.string(v, "`routes:`")?;
            let inside = !dir.is_empty()
                && !dir.starts_with('/')
                && std::path::Path::new(&dir)
                    .components()
                    .all(|c| matches!(c, std::path::Component::Normal(_)));
            if !inside {
                self.error(
                    Diagnostic::error(
                        "B0811",
                        dir_span,
                        format!("`routes: \"{dir}\"` is not a folder inside the target"),
                    )
                    .label("a path relative to the target's directory")
                    .help("write `routes: \"app\"`: the target's `app/` folder holds its routes")
                    .toolchain(SPEC),
                );
                return None;
            }
            Some(dir)
        });
        let (name, name_span) = name?;
        self.module_name(&name, name_span, what_name);
        Some(Target {
            kind,
            name,
            name_span,
            dependencies,
            path,
            island,
            native_exclude,
            routes,
            span,
            insert_dependency_at: insert,
            every_module,
            declared_in: None,
            beside_tests: false,
            extra_files: Vec::new(),
        })
    }
}

/// Unique names, known dependencies, nothing depends on an app or tests, and no cycles: each
/// error with the `Module.bloom` its span is in (`None`: `Package.bloom`). An `open` manifest
/// (`.modules(in:)`, read alone) may depend on modules it does not list.
pub(crate) fn validate(manifest: &Manifest, open: bool) -> Vec<(Option<PathBuf>, Diagnostic)> {
    let mut out: Vec<(Option<PathBuf>, Diagnostic)> = Vec::new();
    for (i, target) in manifest.targets.iter().enumerate() {
        if let Some(first) = manifest.targets[..i].iter().find(|t| t.name == target.name) {
            out.push((
                target.declared_in.clone(),
                Diagnostic::error(
                    "B0813",
                    target.name_span,
                    format!("two targets are named `{}`", target.name),
                )
                .label("the second")
                .with_label(first.name_span, "the first")
                .help("give each target its own name")
                .toolchain(SPEC),
            ));
            // Two files' spans are not one snippet's.
            if first.declared_in != target.declared_in
                && let Some((_, last)) = out.last_mut()
            {
                last.labels.clear();
            }
        }
        if let Some(dependency) = manifest.dependencies.iter().find(|d| d.name == target.name) {
            let by_path = matches!(dependency.requirement, Requirement::Path(_));
            let help = if by_path {
                format!(
                    "a package on disk is named here only for `dependencies:`: call it something else (`.package(\"{}Kit\", path: …)`, and list that name), and `import` its modules by their own names",
                    target.name
                )
            } else {
                format!("rename the target: `import {}` would not know which one it means", target.name)
            };
            let mut diagnostic = Diagnostic::error(
                "B0813",
                target.name_span,
                format!("`{}` is both a target and a package dependency", target.name),
            )
            .label("the target")
            .help(help)
            .toolchain(SPEC);
            // (Two files' spans are not one snippet's.)
            if target.declared_in.is_none() {
                diagnostic = diagnostic.with_label(dependency.span, "the package");
            }
            out.push((target.declared_in.clone(), diagnostic));
        }
    }
    if !open
        && !manifest.targets.iter().any(|t| t.kind == TargetKind::App)
        && manifest.targets.iter().all(|t| t.kind != TargetKind::Module)
    {
        out.push((
            None,
            Diagnostic::error("B0812", manifest.name_span, "the package has no `.app` or `.module` target")
                .label("add `.app(\"Name\")` or `.module(\"Name\")` to `targets:`")
                .help("add an `.app(…)` or a `.module(…)` target")
                .toolchain(SPEC),
        ));
    }
    for target in &manifest.targets {
        for (dep, span) in &target.dependencies {
            if manifest.dependencies.iter().any(|d| &d.name == dep) || known_package(dep).is_some() {
                continue;
            }
            match manifest.targets.iter().find(|t| &t.name == dep) {
                // A module of a `Module.bloom`, read by `parse_package`.
                None if open => {}
                None => {
                    let names = manifest
                        .targets
                        .iter()
                        .map(|t| t.name.as_str())
                        .chain(manifest.dependencies.iter().map(|d| d.name.as_str()));
                    let help = closest(dep, names).map(|n| format!("did you mean \"{n}\"?"));
                    out.push((
                        target.declared_in.clone(),
                        Diagnostic::error("B0816", *span, format!("no target or package `{dep}`"))
                            .label("not declared in this manifest")
                            .maybe_help(help)
                            .toolchain(SPEC),
                    ));
                }
                Some(t) if t.name == target.name => {
                    out.push((
                        target.declared_in.clone(),
                        Diagnostic::error("B0805", *span, format!("`{dep}` depends on itself"))
                            .label("remove it")
                            .help("remove the dependency on itself")
                            .toolchain(SPEC),
                    ));
                }
                Some(t) if matches!(t.kind, TargetKind::App | TargetKind::Tests) => {
                    out.push((
                        target.declared_in.clone(),
                        Diagnostic::error(
                            "B0816",
                            *span,
                            format!("`{dep}` is an `.{}` target", t.kind.word()),
                        )
                        .label("nothing depends on an app or a test target")
                        .help(format!("move what is shared into a `.module(\"{dep}Core\")`"))
                        .toolchain(SPEC),
                    ));
                }
                Some(t)
                    if matches!(target.kind, TargetKind::Bindings { .. })
                        && !matches!(t.kind, TargetKind::Bindings { .. }) =>
                {
                    out.push((
                        target.declared_in.clone(),
                        Diagnostic::error(
                            "B0816",
                            *span,
                            "a binding module depends only on other binding modules",
                        )
                        .label(format!("`{dep}` is an app module"))
                        .help("depend only on other `.bindings` targets from a binding module")
                        .toolchain(SPEC),
                    ));
                }
                Some(_) => {}
            }
        }
    }
    if let Some(cycle) = find_cycle(manifest) {
        let first = &manifest.targets[cycle[0]];
        let names: Vec<&str> = cycle.iter().map(|&i| manifest.targets[i].name.as_str()).collect();
        let span = first
            .dependencies
            .iter()
            .find(|(d, _)| *d == manifest.targets[cycle[1 % cycle.len()]].name)
            .map_or(first.name_span, |(_, s)| *s);
        out.push((
            first.declared_in.clone(),
            Diagnostic::error(
                "B0805",
                span,
                format!("the modules depend on each other: {} → {}", names.join(" → "), names[0]),
            )
            .label("this dependency closes the cycle")
            .help(
                "modules form a graph without cycles: move what both need into a module they both depend on",
            )
            .toolchain(SPEC),
        ));
    }
    out
}

/// A dependency cycle among the targets, as target indices in order.
pub fn find_cycle(manifest: &Manifest) -> Option<Vec<usize>> {
    #[derive(Clone, Copy, PartialEq)]
    enum Mark {
        New,
        Open,
        Done,
    }
    fn visit(
        manifest: &Manifest,
        at: usize,
        marks: &mut [Mark],
        stack: &mut Vec<usize>,
    ) -> Option<Vec<usize>> {
        marks[at] = Mark::Open;
        stack.push(at);
        for (dep, _) in &manifest.targets[at].dependencies {
            let Some(next) = manifest.targets.iter().position(|t| &t.name == dep) else { continue };
            if next == at {
                continue;
            }
            match marks[next] {
                Mark::Open => {
                    let from = stack.iter().position(|&i| i == next).unwrap_or(0);
                    return Some(stack[from..].to_vec());
                }
                Mark::New => {
                    if let Some(cycle) = visit(manifest, next, marks, stack) {
                        return Some(cycle);
                    }
                }
                Mark::Done => {}
            }
        }
        stack.pop();
        marks[at] = Mark::Done;
        None
    }
    let mut marks = vec![Mark::New; manifest.targets.len()];
    for start in 0..manifest.targets.len() {
        if marks[start] == Mark::New
            && let Some(cycle) = visit(manifest, start, &mut marks, &mut Vec::new())
        {
            return Some(cycle);
        }
    }
    None
}

/// The targets in dependency order (each after what it depends on), grouped in
/// levels whose targets can compile in parallel.
pub fn levels(manifest: &Manifest) -> Vec<Vec<usize>> {
    let n = manifest.targets.len();
    let mut level = vec![usize::MAX; n];
    fn depth(manifest: &Manifest, at: usize, level: &mut [usize], guard: usize) -> usize {
        if level[at] != usize::MAX {
            return level[at];
        }
        if guard > manifest.targets.len() {
            return 0;
        }
        let mut d = 0;
        for (dep, _) in &manifest.targets[at].dependencies {
            if let Some(next) = manifest.targets.iter().position(|t| &t.name == dep)
                && next != at
            {
                d = d.max(depth(manifest, next, level, guard + 1) + 1);
            }
        }
        level[at] = d;
        d
    }
    for i in 0..n {
        depth(manifest, i, &mut level, 0);
    }
    let max = level.iter().copied().max().unwrap_or(0);
    let mut out = vec![Vec::new(); if n == 0 { 0 } else { max + 1 }];
    for (i, &l) in level.iter().enumerate() {
        out[l].push(i);
    }
    out
}

// ---- editing ---------------------------------------------------------------

/// `source` with `.package("<name>", from: "<version>")` added to the package's
/// dependencies (in place when it is there with another requirement).
pub fn with_dependency(source: &str, manifest: &Manifest, entry: &str) -> String {
    insert_into(source, manifest.insert_dependency_at, entry, "dependencies")
}

/// `source` with `"<dep>"` added to the dependencies of `target`.
pub fn with_target_dependency(source: &str, target: &Target, dep: &str) -> String {
    insert_into(source, target.insert_dependency_at, &format!("\"{dep}\""), "dependencies")
}

/// `source` with `.target` added at the end of the `targets:` array.
pub fn with_target(source: &str, entry: &str) -> Option<String> {
    let lexed = lexer::lex(source, 0, source.len());
    // The `]` closing the array that follows `targets:`.
    let tokens: Vec<&Token> = lexed.tokens.iter().filter(|t| t.tok != Tok::Newline).collect();
    let start = tokens.windows(3).position(|w| {
        matches!(&w[0].tok, Tok::Ident(n) if n == "targets")
            && w[1].tok == Tok::P(P::Colon)
            && w[2].tok == Tok::P(P::LBracket)
    })? + 2;
    let mut depth = 0usize;
    let mut items = 0usize;
    for (i, token) in tokens.iter().enumerate().skip(start) {
        match token.tok {
            Tok::P(P::LBracket | P::LParen) => depth += 1,
            Tok::P(P::RBracket | P::RParen) => {
                depth -= 1;
                if depth == 0 {
                    let len = if i == start + 1 { 0 } else { items + 1 };
                    return Some(insert_into(
                        source,
                        InsertAt::Array { close: token.span.start, len },
                        entry,
                        "targets",
                    ));
                }
            }
            // A trailing comma before `]` does not start another element.
            Tok::P(P::Comma)
                if depth == 1 && tokens.get(i + 1).is_some_and(|t| t.tok != Tok::P(P::RBracket)) =>
            {
                items += 1;
            }
            _ => {}
        }
    }
    None
}

fn insert_into(source: &str, at: InsertAt, entry: &str, label: &str) -> String {
    match at {
        InsertAt::Array { close, len } => {
            let close = close as usize;
            let before = &source[..close];
            let trimmed = before.trim_end();
            let multiline = before[trimmed.len()..].contains('\n');
            let indent = line_indent(source, close);
            let needs_comma = len > 0 && !trimmed.ends_with(',') && !trimmed.ends_with('[');
            let comma = if needs_comma { "," } else { "" };
            if multiline {
                format!("{trimmed}{comma}\n{indent}  {entry},\n{indent}{}", &source[close..])
            } else {
                let sep = if len > 0 { " " } else { "" };
                format!("{trimmed}{comma}{sep}{entry}{}", &source[close..])
            }
        }
        InsertAt::Call { close } => {
            let close = close as usize;
            let before = &source[..close];
            let trimmed = before.trim_end();
            let comma = if trimmed.ends_with(',') || trimmed.ends_with('(') { "" } else { "," };
            if before[trimmed.len()..].contains('\n') {
                let indent = line_indent(source, close);
                format!("{trimmed}{comma}\n{indent}  {label}: [{entry}],\n{indent}{}", &source[close..])
            } else {
                let sep = if trimmed.ends_with('(') { "" } else { " " };
                format!("{trimmed}{comma}{sep}{label}: [{entry}]{}", &source[close..])
            }
        }
    }
}

fn line_indent(source: &str, at: usize) -> String {
    let line_start = source[..at].rfind('\n').map_or(0, |i| i + 1);
    source[line_start..].chars().take_while(|c| *c == ' ' || *c == '\t').collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const MENTION: &str = r#"// The manifest of ADR 0002, section 2.
let package = Package(
  name: "Mention",
  platforms: [.iOS(17), .android(26), .web],
  dependencies: [
    .package("Bloom", from: "24.0.0"),
    .package("Charts", npm: "@oxy.so/charts", from: "2.0.0"),
  ],
  targets: [
    .app("Mention", dependencies: ["Feed", "Posts", "Settings"]),
    .module("Feed", dependencies: ["Posts"]),
    .module("Settings"),
    .module("Posts", dependencies: ["MentionAPI"]),
    .module("MentionAPI"),
    .bindings("Sentry", npm: "@sentry/react-native@6.2.0"),
    .tests("PostsTests", dependencies: ["Posts"]),
  ]
)
"#;

    fn errors(source: &str) -> Vec<String> {
        match parse(source, "Package.bloom") {
            Ok(_) => Vec::new(),
            Err(errors) => errors.iter().map(|d| format!("{}: {}", d.code, d.message)).collect(),
        }
    }

    #[test]
    fn reads_the_adr_manifest() {
        let m = parse(MENTION, "Package.bloom").unwrap();
        assert_eq!(m.name, "Mention");
        assert_eq!(m.platforms, [Platform::Ios(17), Platform::Android(26), Platform::Web]);
        assert_eq!(m.dependencies.len(), 2);
        assert_eq!(m.dependencies[1].requirement, Requirement::From(Version::parse("2.0.0").unwrap()));
        assert_eq!(m.dependencies[1].npm_name().as_deref(), Some("@oxy.so/charts"));
        let kinds: Vec<&str> = m.targets.iter().map(|t| t.kind.word()).collect();
        assert_eq!(kinds, ["app", "module", "module", "module", "module", "bindings", "tests"]);
        assert_eq!(m.targets[5].npm(), Some(("@sentry/react-native", Some("6.2.0"))));
        assert_eq!(m.targets[5].dir(), PathBuf::from("Bindings/Sentry"));
        assert_eq!(m.targets[6].dir(), PathBuf::from("Tests/PostsTests"));
        let levels: Vec<Vec<&str>> = levels(&m)
            .into_iter()
            .map(|l| l.into_iter().map(|i| m.targets[i].name.as_str()).collect())
            .collect();
        assert_eq!(levels[0], ["Settings", "MentionAPI", "Sentry"]);
        assert_eq!(levels[1], ["Posts"]);
        assert_eq!(levels[2], ["Feed", "PostsTests"]);
        assert_eq!(levels[3], ["Mention"]);
    }

    #[test]
    fn a_module_marked_native_island_is_an_island() {
        let source = MENTION.replace(r#".module("Settings"),"#, r#".module("Settings", native: .island),"#);
        let manifest = parse(&source, "Package.bloom").unwrap();
        let islands: Vec<&str> =
            manifest.targets.iter().filter(|t| t.island).map(|t| t.name.as_str()).collect();
        assert_eq!(islands, ["Settings"]);
        let bad = MENTION.replace(r#".module("Settings"),"#, r#".module("Settings", native: .compose),"#);
        assert_eq!(errors(&bad), ["B0811: `.compose` is not a native compilation of a module"]);
        let tests = MENTION.replace(r#".tests("PostsTests","#, r#".tests("PostsTests", native: .island,"#);
        assert_eq!(errors(&tests), ["B0811: `.tests` has no argument `native:`"]);
    }

    #[test]
    fn the_apps_own_colour_is_a_preset_of_blooms() {
        let with = |value: &str| {
            parse(
                &format!(
                    r#"let package = Package(name: "Demo", app: App(colorPreset: {value}), targets: [.app("Demo")])"#
                ),
                "Package.bloom",
            )
        };
        assert_eq!(with(".blue").unwrap().app.color_preset.as_deref(), Some("blue"));
        assert_eq!(with(".forestFire").unwrap().app.color_preset.as_deref(), Some("forest-fire"));
        assert_eq!(with(r#""forest-fire""#).unwrap().app.color_preset.as_deref(), Some("forest-fire"));
        let bad = with(".nowhere").unwrap_err();
        assert_eq!(bad[0].code, "B0811");
        assert!(bad[0].message.contains("colour presets"), "{}", bad[0].message);
    }

    #[test]
    fn an_island_takes_no_arguments() {
        let ios =
            MENTION.replace(r#".module("Settings"),"#, r#".module("Settings", native: .island("ios")),"#);
        assert_eq!(errors(&ios), ["B0811: `.island` takes no arguments"]);
        let empty = MENTION.replace(r#".module("Settings"),"#, r#".module("Settings", native: .island()),"#);
        assert_eq!(errors(&empty), ["B0811: `.island` takes no arguments"]);
    }

    #[test]
    fn a_target_names_what_the_native_build_leaves_out() {
        let m = parse(
            r#"let package = Package(name: "Demo", targets: [.app("Demo", path: ".", nativeExclude: ["components/Batches", "app/web.bloom"]), .module("Feed", nativeExclude: ["Web"])])"#,
            "Package.bloom",
        )
        .unwrap();
        assert_eq!(m.targets[0].native_exclude, ["components/Batches", "app/web.bloom"]);
        assert_eq!(m.targets[1].native_exclude, ["Web"]);
        let tests =
            MENTION.replace(r#".tests("PostsTests","#, r#".tests("PostsTests", nativeExclude: ["x"],"#);
        assert_eq!(errors(&tests), ["B0811: `.tests` has no argument `nativeExclude:`"]);
    }

    #[test]
    fn reads_the_app_settings_and_native_targets() {
        let m = parse(
            r##"let package = Package(
  name: "Demo",
  app: App(id: "so.oxy.demo", version: "2.1.0", build: 7, schemes: ["demo"], splash: "#101820", permissions: [.camera, "android.permission.NFC"]),
  targets: [.app("Demo"), .native("Haptics", kotlin: "Native/Haptics/kt")]
)"##,
            "Package.bloom",
        )
        .unwrap();
        assert_eq!(m.app.id.as_deref(), Some("so.oxy.demo"));
        assert_eq!(m.app.build, Some(7));
        assert_eq!(m.app.schemes, ["demo"]);
        assert_eq!(m.app.permissions[0].android(), ["android.permission.CAMERA"]);
        assert_eq!(m.app.permissions[1], Permission::Android("android.permission.NFC".into()));
        let (kotlin, swift) = m.targets[1].native_sources().unwrap();
        assert_eq!(
            (kotlin, swift),
            (PathBuf::from("Native/Haptics/kt"), PathBuf::from("Native/Haptics/ios"))
        );
        let e = errors(
            "let package = Package(name: \"A\", app: App(splash: \"white\", schemes: [\"Demo\"]), targets: [.app(\"A\")])",
        );
        assert!(e.iter().any(|e| e.contains("\"Demo\" is not a URL scheme")), "{e:?}");
        assert!(e.iter().any(|e| e.contains("\"white\" is not a colour")), "{e:?}");
    }

    /// The launch image's width (`splashImageWidth:`, expo-splash-screen's `imageWidth`): dp from 1 to 1000.
    #[test]
    fn reads_the_splash_image_width() {
        let m = parse(
            r##"let package = Package(name: "A", app: App(splash: "#004403", splashImage: "assets/mark.png", splashImageWidth: 212), targets: [.app("A")])"##,
            "Package.bloom",
        )
        .unwrap();
        let app = m.app;
        assert_eq!(app.splash_image_width, Some(212));
        assert_eq!(app.android_splash_background(), Some(["#004403".to_string(), "#004403".to_string()]));
        let e = errors(
            "let package = Package(name: \"A\", app: App(splashImageWidth: 0), targets: [.app(\"A\")])",
        );
        assert!(e.iter().any(|e| e.contains("`splashImageWidth:` is a width in dp")), "{e:?}");
    }

    /// What the web build says about the app: its description, language, theme colours and address.
    #[test]
    fn reads_what_the_web_page_says_about_the_app() {
        let m = parse(
            r##"let package = Package(
  name: "Demo",
  app: App(description: "Create gemies.", lang: "pt-BR", themeColor: "#112233", themeColorDark: "#000011", url: "https://demo.example"),
  targets: [.app("Demo")]
)"##,
            "Package.bloom",
        )
        .unwrap();
        assert_eq!(m.app.description.as_deref(), Some("Create gemies."));
        assert_eq!(m.app.lang.as_deref(), Some("pt-BR"));
        assert_eq!(m.app.theme_color.as_deref(), Some("#112233"));
        assert_eq!(m.app.theme_color_dark.as_deref(), Some("#000011"));
        assert_eq!(m.app.url.as_deref(), Some("https://demo.example"));
        let e = errors(
            "let package = Package(name: \"A\", app: App(themeColor: \"blue\", themeColorDark: \"#12\", lang: \"1\", url: \"http://a.b\"), targets: [.app(\"A\")])",
        );
        assert!(e.iter().any(|e| e.contains("`themeColor:` \"blue\" is not a colour")), "{e:?}");
        assert!(e.iter().any(|e| e.contains("`themeColorDark:` \"#12\" is not a colour")), "{e:?}");
        assert!(e.iter().any(|e| e.contains("\"1\" is not a language tag")), "{e:?}");
        assert!(e.iter().any(|e| e.contains("is not an https address")), "{e:?}");
    }

    /// What the link preview and the page's title say: `title:`, `socialImage:` and its words.
    #[test]
    fn reads_the_title_and_the_social_image_of_the_page() {
        let m = parse(
            r##"let package = Package(
  name: "Demo",
  app: App(title: "Demo: a network", siteName: "Demo", socialImage: "assets/og-image.jpg", socialImageAlt: "Two people"),
  targets: [.app("Demo")]
)"##,
            "Package.bloom",
        )
        .unwrap();
        assert_eq!(m.app.title.as_deref(), Some("Demo: a network"));
        assert_eq!(m.app.site_name.as_deref(), Some("Demo"));
        assert_eq!(m.app.social_image.as_deref(), Some("assets/og-image.jpg"));
        assert_eq!(m.app.social_image_alt.as_deref(), Some("Two people"));
        let e = errors(
            "let package = Package(name: \"A\", app: App(socialImage: \"card.gif\"), targets: [.app(\"A\")])",
        );
        assert!(e.iter().any(|e| e.contains("`socialImage:` \"card.gif\" is not a .png or .jpg")), "{e:?}");
    }

    /// The permissions an Oxy app shares with its siblings: asked by name, declared with the
    /// signature protection, and the packages and providers it queries.
    #[test]
    fn reads_the_approximate_location_as_the_coarse_permission_alone() {
        let m = parse(
            "let package = Package(\n  name: \"Mention\",\n  app: App(id: \"org.mention.app\", permissions: [.approximateLocation]),\n  targets: [.app(\"Mention\")]\n)",
            "Package.bloom",
        )
        .unwrap();
        assert_eq!(m.app.permissions, [Permission::ApproximateLocation]);
        assert_eq!(Permission::ApproximateLocation.android(), ["android.permission.ACCESS_COARSE_LOCATION"]);
        assert!(m.app.approximate_location_only());
        assert_eq!(
            android_uses_permissions(&[], &m.app.permissions),
            "  <uses-permission android:name=\"android.permission.ACCESS_COARSE_LOCATION\" />\n"
        );
    }

    /// A local model's server on the device: `cleartextHosts:` permits plain `http://` to its hosts alone, each once; a host with a
    /// scheme, a port or capitals is B0811, and an app that names none has no config.
    #[test]
    fn reads_the_cleartext_hosts() {
        let m = parse(
            "let package = Package(name: \"Gemies\", app: App(cleartextHosts: [\"localhost\", \"127.0.0.1\", \"ollama.local\", \"localhost\"]), targets: [.app(\"Gemies\")])",
            "Package.bloom",
        )
        .unwrap();
        assert_eq!(m.app.cleartext_hosts, ["localhost", "127.0.0.1", "ollama.local"]);
        assert_eq!(
            m.app.android_network_security().as_deref(),
            Some(
                "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!-- Generated by bloom-native from the app's cleartextHosts. Do not edit. -->\n<network-security-config>\n  <domain-config cleartextTrafficPermitted=\"true\">\n    <domain includeSubdomains=\"false\">localhost</domain>\n    <domain includeSubdomains=\"false\">127.0.0.1</domain>\n    <domain includeSubdomains=\"false\">ollama.local</domain>\n  </domain-config>\n</network-security-config>\n"
            )
        );
        assert!(is_ip_host("127.0.0.1") && !is_ip_host("localhost") && !is_ip_host("1.2.3"));
        for key in ["cleartextHosts", "debugCleartextHosts"] {
            for bad in ["http://localhost", "localhost:11434", "Localhost", "a..b", ""] {
                let e = errors(&format!(
                    "let package = Package(name: \"A\", app: App({key}: [\"{bad}\"]), targets: [.app(\"A\")])"
                ));
                assert!(e.iter().any(|e| e.contains("is not a host")), "{key} {bad}: {e:?}");
            }
        }
        let none =
            parse("let package = Package(name: \"A\", targets: [.app(\"A\")])", "Package.bloom").unwrap();
        assert_eq!(none.app.android_network_security(), None);
    }

    #[test]
    fn reads_the_declared_permissions_and_queries() {
        let m = parse(
            r##"let package = Package(
  name: "Gemies",
  app: App(
    id: "ai.gemies.app",
    permissions: ["so.oxy.permission.IDENTITY", .camera],
    declaredPermissions: ["so.oxy.permission.DEVICE_SESSION"],
    queries: [.package("so.oxy.commons"), .provider("so.oxy.commons.identity"), .provider("so.oxy.accounts.dev.devicesession"), .scheme("allo"), .scheme("oxy-auth+v1.x"), .scheme("allo")]
  ),
  targets: [.app("Gemies")]
)"##,
            "Package.bloom",
        )
        .unwrap();
        assert_eq!(m.app.permissions[0], Permission::Android("so.oxy.permission.IDENTITY".into()));
        assert_eq!(m.app.declared_permissions, ["so.oxy.permission.DEVICE_SESSION"]);
        assert_eq!(
            m.app.queries,
            [
                Query::Package("so.oxy.commons".into()),
                Query::Provider("so.oxy.commons.identity".into()),
                Query::Provider("so.oxy.accounts.dev.devicesession".into()),
                Query::Scheme("allo".into()),
                Query::Scheme("oxy-auth+v1.x".into()),
            ]
        );
        // The schemes are iOS's `LSApplicationQueriesSchemes`, each once, and Android's view intents.
        assert_eq!(m.app.ios_query_schemes(), ["allo", "oxy-auth+v1.x"]);
        assert_eq!(
            m.app.android_declared_permissions(),
            "  <permission android:name=\"so.oxy.permission.DEVICE_SESSION\" android:protectionLevel=\"signature\" />\n"
        );
        assert_eq!(
            m.app.android_queries(),
            "  <queries>\n    <package android:name=\"so.oxy.commons\" />\n    <provider android:authorities=\"so.oxy.commons.identity\" />\n    <provider android:authorities=\"so.oxy.accounts.dev.devicesession\" />\n    <intent>\n      <action android:name=\"android.intent.action.VIEW\" />\n      <data android:scheme=\"allo\" />\n    </intent>\n    <intent>\n      <action android:name=\"android.intent.action.VIEW\" />\n      <data android:scheme=\"oxy-auth+v1.x\" />\n    </intent>\n  </queries>\n"
        );
        let e = errors(
            "let package = Package(name: \"A\", app: App(declaredPermissions: [\"not a name\"], queries: [.package(\"x y\"), .intent(\"a\")]), targets: [.app(\"A\")])",
        );
        assert!(e.iter().any(|e| e.contains("\"not a name\" is not a permission name")), "{e:?}");
        assert!(e.iter().any(|e| e.contains("\"x y\" is not a package name")), "{e:?}");
        assert!(e.iter().any(|e| e.contains("intent")), "{e:?}");
        let e = errors(
            "let package = Package(name: \"A\", app: App(queries: [.scheme(\"Allo\"), .scheme(\"allo://\"), .scheme(\"1allo\"), .scheme(\"allo\")]), targets: [.app(\"A\")])",
        );
        for bad in ["Allo", "allo://", "1allo"] {
            assert!(
                e.iter().any(|e| e.contains(&format!("B0811: \"{bad}\" is not a scheme name"))),
                "{bad}: {e:?}"
            );
        }
        assert_eq!(e.len(), 3, "{e:?}");
        // A phone's schemes are the dialer's and the messages' intents too (`Browser.canOpen("tel:…")`).
        let m = parse(
            "let package = Package(name: \"A\", app: App(queries: [.scheme(\"tel\"), .scheme(\"sms\")]), targets: [.app(\"A\")])",
            "Package.bloom",
        )
        .unwrap();
        let queries = m.app.android_queries();
        for (action, scheme) in [("VIEW", "tel"), ("DIAL", "tel"), ("VIEW", "sms"), ("SENDTO", "sms")] {
            assert!(
                queries.contains(&format!(
                    "<action android:name=\"android.intent.action.{action}\" />\n      <data android:scheme=\"{scheme}\" />"
                )),
                "{action} {scheme}: {queries}"
            );
        }
        assert_eq!(m.app.ios_query_schemes(), ["tel", "sms"]);
    }

    /// `links:`: the web hosts the app opens, each a host alone.
    #[test]
    fn reads_the_apps_links_and_rejects_a_url() {
        let m = parse(
            r#"let package = Package(name: "Mention", app: App(id: "org.mention.app", links: ["mention.org", "www.mention.org", "mention.org"]), targets: [.app("Mention")])"#,
            "Package.bloom",
        )
        .unwrap();
        assert_eq!(m.app.links, ["mention.org", "www.mention.org"]);
        let e = errors(
            r#"let package = Package(name: "A", app: App(links: ["https://mention.org/p", "Mention.org", "localhost"]), targets: [.app("A")])"#,
        );
        assert_eq!(e.iter().filter(|e| e.contains("is not a web host")).count(), 3, "{e:?}");
    }

    /// `shareTarget: ShareTarget(…)`: the route a share opens and the types it is offered for, `text/*` by default.
    #[test]
    fn reads_the_share_target() {
        let m = parse(
            r#"let package = Package(
  name: "Mention",
  app: App(shareTarget: ShareTarget(path: "/compose", types: ["text/*", "image/*", "video/*", "image/*"])),
  targets: [.app("Mention")]
)"#,
            "Package.bloom",
        )
        .unwrap();
        let target = m.app.share_target.clone().unwrap();
        assert_eq!(target.path, "/compose");
        assert_eq!(target.types, ["text/*", "image/*", "video/*"]);
        assert_eq!(target.file_types().cloned().collect::<Vec<_>>(), ["image/*", "video/*"]);
        let plain = parse(
            r#"let package = Package(name: "A", app: App(shareTarget: ShareTarget(path: "/write")), targets: [.app("A")])"#,
            "Package.bloom",
        )
        .unwrap();
        assert_eq!(plain.app.share_target.unwrap().types, ["text/*"]);
        let e = errors(
            r#"let package = Package(name: "A", app: App(shareTarget: ShareTarget(path: "compose?x=1", types: ["image", "Image/PNG"])), targets: [.app("A")])"#,
        );
        assert!(e.iter().any(|e| e.contains("is not a route's path")), "{e:?}");
        assert_eq!(e.iter().filter(|e| e.contains("is not a MIME type")).count(), 2, "{e:?}");
    }

    /// `adaptiveIcon: AdaptiveIcon(…)`: Android's adaptive launcher icon, and the files every
    /// Android build writes for it (and for an app with only `icon:`, or with neither).
    #[test]
    fn reads_the_adaptive_icon_and_lists_the_launcher_icon_files() {
        let m = parse(
            r##"let package = Package(
  name: "Mention",
  app: App(id: "org.mention.app", icon: "assets/icon.png", adaptiveIcon: AdaptiveIcon(foreground: "assets/fg.png", background: "assets/bg.png", monochrome: "assets/mono.png")),
  targets: [.app("Mention")]
)"##,
            "Package.bloom",
        )
        .unwrap();
        let icon = m.app.adaptive_icon.clone().unwrap();
        assert_eq!(icon.foreground, "assets/fg.png");
        assert_eq!(icon.background.as_deref(), Some("assets/bg.png"));
        assert_eq!(icon.monochrome.as_deref(), Some("assets/mono.png"));
        let files = m.app.android_launcher_icon(std::path::Path::new("/nonexistent"));
        let copy = |path: &str| files.iter().find(|(p, _)| p == path).map(|(_, s)| s.clone());
        let scaled = |from: &str, size: u32| Some(AndroidResource::Scaled { from: from.into(), size });
        // The sizes of Android Studio's Image Asset set: 108dp layers, a 48dp icon.
        assert_eq!(copy("mipmap-mdpi/ic_launcher_foreground.png"), scaled("assets/fg.png", 108));
        assert_eq!(copy("mipmap-hdpi/ic_launcher_background.png"), scaled("assets/bg.png", 162));
        assert_eq!(copy("mipmap-xxhdpi/ic_launcher_monochrome.png"), scaled("assets/mono.png", 324));
        assert_eq!(copy("mipmap-xxxhdpi/ic_launcher_foreground.png"), scaled("assets/fg.png", 432));
        assert_eq!(copy("mipmap-xhdpi/ic_launcher.png"), scaled("assets/icon.png", 96));
        assert_eq!(copy("mipmap-xxxhdpi/ic_launcher_round.png"), scaled("assets/icon.png", 192));
        let Some(AndroidResource::Text(xml)) = copy("mipmap-anydpi-v26/ic_launcher_round.xml") else {
            panic!("no round adaptive icon: {files:?}")
        };
        assert!(xml.contains("@mipmap/ic_launcher_background") && xml.contains("<monochrome"), "{xml}");

        let colour = AppSettings {
            adaptive_icon: Some(AdaptiveIcon {
                foreground: "fg.png".into(),
                background: Some("#0B0B0F".into()),
                monochrome: None,
            }),
            ..AppSettings::default()
        };
        let files = colour.android_launcher_icon(std::path::Path::new("/nonexistent"));
        assert!(files.iter().any(|(p, s)| p == "values/ic_launcher_background.xml"
            && matches!(s, AndroidResource::Text(t) if t.contains("#0B0B0F"))));
        assert!(
            files.iter().all(|(_, s)| !matches!(s, AndroidResource::Text(t) if t.contains("<monochrome")))
        );
        // Bloom's own icon, round too, when the app has none.
        let none = AppSettings::default().android_launcher_icon(std::path::Path::new("/nonexistent"));
        assert!(none.iter().any(|(p, _)| p == "mipmap-anydpi-v26/ic_launcher_round.xml"), "{none:?}");

        let e = errors(
            "let package = Package(name: \"A\", app: App(adaptiveIcon: AdaptiveIcon(foreground: \"f.png\", background: \"#12\")), targets: [.app(\"A\")])",
        );
        assert!(e.iter().any(|e| e.contains("\"#12\" is not a colour")), "{e:?}");
        let e = errors(
            "let package = Package(name: \"A\", app: App(adaptiveIcon: \"f.png\"), targets: [.app(\"A\")])",
        );
        assert!(e.iter().any(|e| e.contains("is an `AdaptiveIcon(…)`")), "{e:?}");
    }

    #[test]
    fn evaluates_no_code() {
        let e = errors("let package = Package(name: name, targets: [])");
        assert!(e[0].contains("`name` is not a value here"), "{e:?}");
        let e = errors("let package = Package(name: \"A${x}\", targets: [.app(\"A\")])");
        assert!(e[0].contains("no interpolation"), "{e:?}");
        let e = errors("let package = Package(name: \"A\", targets: [.app(\"A\")])\nprint(1)");
        assert!(e[0].contains("declares only `package`"), "{e:?}");
        let e = errors("import Foo");
        assert!(e[0].contains("`let package = Package(…)`"), "{e:?}");
    }

    #[test]
    fn names_the_mistake() {
        let e = errors("let package = Package(name: \"A\", target: [.app(\"A\")])");
        assert!(e.iter().any(|e| e.contains("no argument `target:`")), "{e:?}");
        let rendered = parse("let package = Package(name: \"A\", target: [])", "Package.bloom").unwrap_err();
        assert!(rendered.iter().any(|d| d.help.as_deref() == Some("did you mean `targets:`?")));
        let e = errors("let package = Package(name: \"A\", targets: [.ap(\"A\")])");
        assert!(e.iter().any(|e| e.contains("`.ap` is not a target")), "{e:?}");
        let e = errors(
            "let package = Package(name: \"A\", targets: [.app(\"A\", dependencies: [\"Feeds\"]), .module(\"Feed\")])",
        );
        assert!(e.iter().any(|e| e.contains("B0816: no target or package `Feeds`")), "{e:?}");
        let e = errors(
            "let package = Package(name: \"A\", dependencies: [.package(\"BloomDta\", from: \"2.0.0\")], targets: [.app(\"A\")])",
        );
        assert!(e.iter().any(|e| e.contains("B0815")), "{e:?}");
        let e = errors(
            "let package = Package(name: \"A\", dependencies: [.package(\"BloomRouter\", from: \"two\")], targets: [.app(\"A\")])",
        );
        assert!(e.iter().any(|e| e.contains("B0814")), "{e:?}");
        let e = errors(
            "let package = Package(name: \"A\", targets: [.bindings(\"S\", npm: \"@sentry/react-native\")])",
        );
        assert!(e.iter().any(|e| e.contains("exact npm version")), "{e:?}");
        let e = errors("let package = Package(name: \"a\", targets: [.app(\"A\"), .module(\"A\")])");
        assert!(e.iter().any(|e| e.contains("not a package name")), "{e:?}");
        assert!(e.iter().any(|e| e.contains("two targets are named `A`")), "{e:?}");
    }

    #[test]
    fn rejects_cycles_and_app_dependencies() {
        let e = errors(
            "let package = Package(name: \"A\", targets: [.module(\"X\", dependencies: [\"Y\"]), .module(\"Y\", dependencies: [\"Z\"]), .module(\"Z\", dependencies: [\"X\"])])",
        );
        assert!(
            e.iter().any(|e| e.contains("B0805: the modules depend on each other: X → Y → Z → X")),
            "{e:?}"
        );
        let e = errors(
            "let package = Package(name: \"A\", targets: [.app(\"A\"), .module(\"M\", dependencies: [\"A\"])])",
        );
        assert!(e.iter().any(|e| e.contains("is an `.app` target")), "{e:?}");
    }

    #[test]
    fn versions_order_as_semver() {
        let v = |s| Version::parse(s).unwrap();
        assert!(v("1.10.0") > v("1.9.9"));
        assert!(v("2.0.0-rc.1") < v("2.0.0"));
        let from = Requirement::From(v("2.0.0"));
        assert!(from.allows(&v("2.3.1")));
        assert!(!from.allows(&v("3.0.0")));
        assert!(!from.allows(&v("2.1.0-beta.1")));
        assert!(Version::parse("1.2").is_none());
        assert_eq!(split_npm_spec("@a/b@1.0.0"), ("@a/b", Some("1.0.0")));
        assert_eq!(split_npm_spec("left-pad"), ("left-pad", None));
    }

    #[test]
    fn adds_dependencies_and_targets_in_the_authors_layout() {
        let m = parse(MENTION, "Package.bloom").unwrap();
        let out = with_dependency(MENTION, &m, ".package(\"BloomRouter\", from: \"1.0.0\")");
        assert!(out.contains("    .package(\"Charts\", npm: \"@oxy.so/charts\", from: \"2.0.0\"),\n    .package(\"BloomRouter\", from: \"1.0.0\"),\n  ],"), "{out}");
        assert!(parse(&out, "Package.bloom").is_ok());
        let one = "let package = Package(name: \"A\", targets: [.app(\"A\")])";
        let m = parse(one, "Package.bloom").unwrap();
        let out = with_dependency(one, &m, ".package(\"BloomRouter\", from: \"1.0.0\")");
        assert_eq!(
            out,
            "let package = Package(name: \"A\", targets: [.app(\"A\")], dependencies: [.package(\"BloomRouter\", from: \"1.0.0\")])"
        );
        assert!(parse(&out, "Package.bloom").is_ok());
        let out = with_target(one, ".bindings(\"Sentry\", npm: \"@sentry/react-native@6.2.0\")").unwrap();
        assert_eq!(
            out,
            "let package = Package(name: \"A\", targets: [.app(\"A\"), .bindings(\"Sentry\", npm: \"@sentry/react-native@6.2.0\")])"
        );
        let out = with_target(MENTION, ".bindings(\"X\", npm: \"x@1.0.0\")").unwrap();
        assert!(out.contains("    .tests(\"PostsTests\", dependencies: [\"Posts\"]),\n    .bindings(\"X\", npm: \"x@1.0.0\"),\n  ]"), "{out}");
        let app = &parse(&out, "Package.bloom").unwrap().targets[0];
        let out2 = with_target_dependency(&out, app, "X");
        assert!(
            out2.contains(".app(\"Mention\", dependencies: [\"Feed\", \"Posts\", \"Settings\", \"X\"])"),
            "{out2}"
        );
    }
}
