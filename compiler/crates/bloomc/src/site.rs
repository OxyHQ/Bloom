//! The page's head and the site's files, for `bloom build web --renderer dom`.
//!
//! Everything a browser, a link preview or an install prompt reads about the app before it runs
//! comes from `Package.bloom`'s `App(…)` and the package's `public/` folder, never from a hand-kept
//! `index.html`:
//!
//! - **The head.** `<html lang>`, the `<title>`, `description`, a `theme-color` for each colour
//!   scheme, the app's name for a phone's home screen, the manifest and icon links, and Open Graph
//!   and Twitter's basics.
//! - **`manifest.webmanifest`**, with the app's name, colours and icons.
//! - **The icon files**: `icon:` (a square PNG) is scaled, by the code that scales Android's
//!   launcher icons, to a `favicon.ico` (16, 32 and 48), `icons/icon-{32,192,512}.png`, an
//!   `apple-touch-icon.png` (180) and, with an `adaptiveIcon:` that has a background, a maskable
//!   `icons/maskable-512.png` (its layers, one over the other); a size larger than the icon is not
//!   written, since nothing is enlarged. An icon pack's `web/` folder is copied as it is, its PNGs
//!   the manifest's icons. `socialImage:` is the link preview's picture, copied as it is.
//! - **`public/`**, copied into the build as it is: `robots.txt`, `.well-known/…`, a `sw.js` the
//!   app asks for. A file there wins over a generated one of the same name, and may not take the
//!   name of one the build writes for the page (`index.html`, `bloom.css`, `entry.js`…).
//! - **`sw.js`**, Bloom's service worker (`dom/service-worker.js`), only for an app whose `config`
//!   names a Web Push key (`vapidPublicKey`, [`web_push_key`]): it shows the app's pushes, opens
//!   the app at a tapped one's path, and replaces any earlier worker of the scope, deleting its
//!   caches. It keeps none and answers no request. The runtime registers it (`service-worker.ts`);
//!   a `public/sw.js` beside it is an error. Without the key no worker is written or registered.

use std::path::Path;

use bloom_android_res::Raster;
use bloom_lang::package::{AdaptiveIcon, AppSettings};

use crate::json::{self, Value};

/// What the page says about itself.
#[derive(Debug, Clone)]
pub struct Site {
    /// The app's name: the manifest's `name` and the page's `application-name`.
    pub name: String,
    /// The short name the site goes by (`siteName:`, by default the app's name): Open Graph's site name, a home screen's label
    /// (`apple-mobile-web-app-title`) and the manifest's `short_name`.
    pub site_name: String,
    /// The page's title (`title:`), by default the app's name.
    pub title: String,
    pub description: Option<String>,
    pub lang: String,
    pub theme_light: String,
    pub theme_dark: String,
    /// What the page paints before any script runs when the browser has saved nothing of the app's own colour yet (`App(colorPreset:)`): the JSON the runtime saves
    /// (`dom/theme-prepaint.ts`), the preset's page background and text in each scheme.
    pub page_theme: Option<String>,
    /// The launch background the manifest names (`splash:`), else the light theme colour.
    pub background: String,
    /// `--base`, with a leading and a trailing slash.
    pub base: String,
    /// `url:`: the origin and path the app is served from, without a trailing slash.
    pub url: Option<String>,
    /// The icons the manifest lists.
    pub icons: Vec<Icon>,
    /// The PNGs the page links as its `icon`, as a browser's tab and bookmarks draw them.
    pub favicons: Vec<Icon>,
    /// The picture a phone's home screen takes (`apple-touch-icon`), a file of the build.
    pub touch_icon: Option<String>,
    /// Whether the build writes a `favicon.ico` (or the icon pack brings one).
    pub favicon_ico: bool,
    /// The link preview's picture (`socialImage:`).
    pub social: Option<Social>,
    /// The route a share opens (`App(shareTarget:)`): the manifest's `share_target`, which an installed web app is offered for in
    /// the system's share menu (the title, text and link it carries, as the route's query).
    pub share_path: Option<String>,
    /// The VAPID public key of Web Push (`config.vapidPublicKey`, [`web_push_key`]): the build writes Bloom's service worker.
    pub web_push: Option<String>,
    /// The files the icons are written from.
    source: IconSource,
}

/// An icon file of the build.
#[derive(Debug, Clone, PartialEq)]
pub struct Icon {
    /// Its file, relative to the build's root.
    pub file: String,
    pub size: u32,
    /// Drawn to fill a launcher's mask (`purpose: maskable`), not shown whole (`any`).
    pub maskable: bool,
}

/// The picture of a link preview: a file of the build with what a card says about it.
#[derive(Debug, Clone)]
pub struct Social {
    /// Its file, relative to the build's root (the source's own name).
    pub file: String,
    pub width: u32,
    pub height: u32,
    pub mime: &'static str,
    pub alt: Option<String>,
    bytes: Vec<u8>,
}

/// The icon's pictures, decoded once.
#[derive(Debug, Clone)]
struct Artwork {
    icon: Raster,
    /// The adaptive icon's layers (`adaptiveIcon:`), which a maskable icon is made of.
    adaptive: Option<(Backdrop, Raster)>,
}

/// The layer under an adaptive icon's foreground.
#[derive(Debug, Clone)]
enum Backdrop {
    Colour([u8; 3]),
    Picture(Raster),
}

#[derive(Debug, Clone)]
enum IconSource {
    None,
    /// `icon:` is a PNG: scaled to the favicon set.
    Png(Box<Artwork>),
    /// `icon:` is a pack: its `web/` folder is copied.
    Pack(std::path::PathBuf),
}

/// The sizes the favicon set is made of: the ICO's images, the PNGs the page links, the manifest's
/// icons (192 and 512 are what a browser asks of an installable app), the touch icon, the maskable one.
const ICO_SIZES: [u32; 3] = [16, 32, 48];
const FAVICON_SIZES: [u32; 2] = [32, 192];
const MANIFEST_SIZES: [u32; 2] = [192, 512];
const TOUCH_SIZE: u32 = 180;
const MASKABLE_SIZE: u32 = 512;
/// An adaptive icon's layer keeps its mark inside 66 of its 108 dp (a circle); a maskable icon
/// keeps it inside 80% of its width. Each layer shows the middle of itself that makes the one the other.
const MASKABLE_WINDOW: f32 = 66.0 / 108.0 / 0.8;
const TOUCH_FILE: &str = "apple-touch-icon.png";

/// The names the build writes for the page itself: a file of `public/` may not take one.
pub const RESERVED: &[&str] = &["index.html", "bloom.css", "entry.js", "bundle.ts"];

/// Bloom's service worker, its settings written into the line marked `bloom:settings`.
const SERVICE_WORKER: &str = include_str!("dom/service-worker.js");
const SERVICE_WORKER_SETTINGS: &str = "const SETTINGS = { name: '', icon: null, key: '' }; // bloom:settings";
/// Its file, at the app's base.
pub const SERVICE_WORKER_FILE: &str = "sw.js";
/// The configuration key that names the app's VAPID public key.
pub const WEB_PUSH_KEY: &str = "vapidPublicKey";

/// The app's VAPID public key for the build (`dev`: a debug build's value), when its `config` names one: a P-256 public key
/// as Web Push servers give it, 65 bytes in base64url (87 characters).
pub fn web_push_key(
    config: Option<&[bloom_lang::build_config::Entry]>,
    dev: bool,
) -> Result<Option<String>, String> {
    let Some(entry) = config.unwrap_or_default().iter().find(|e| e.key == WEB_PUSH_KEY) else {
        return Ok(None);
    };
    let value = if dev { &entry.debug } else { &entry.release };
    let bloom_lang::build_config::Value::Str(key) = value else {
        return Err(format!(
            "bloom.json's `config.{WEB_PUSH_KEY}` is the Web Push server's VAPID public key, a string"
        ));
    };
    let key = key.trim();
    if key.is_empty() {
        return Ok(None);
    }
    if key.len() != 87 || !key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
        return Err(format!(
            "bloom.json's `config.{WEB_PUSH_KEY}` is not a VAPID public key: the server's, 65 bytes in base64url (87 characters, \
             `web-push generate-vapid-keys` prints one)"
        ));
    }
    Ok(Some(key.to_string()))
}

/// The directories the build writes for the page itself.
const RESERVED_DIRS: &[&str] = &["resources", "fonts"];

impl Site {
    /// The page's own title (`App(title:)`, else its display name, else the package's name): the `<title>` of the build's page, and
    /// the title the runtime gives the document where neither a screen nor the server says one (`__bloomApp.title`).
    pub fn page_title(package_name: &str, app: &AppSettings) -> String {
        app.title.clone().or_else(|| app.display_name.clone()).unwrap_or_else(|| package_name.to_string())
    }

    /// A site that says only its name and where it is served from.
    pub fn plain(name: &str, base: &str) -> Site {
        Site {
            name: name.to_string(),
            site_name: name.to_string(),
            title: name.to_string(),
            description: None,
            lang: "en".into(),
            theme_light: "#ffffff".into(),
            theme_dark: "#000000".into(),
            page_theme: None,
            background: "#ffffff".into(),
            base: crate::dom::normalize_base(base),
            url: None,
            icons: Vec::new(),
            favicons: Vec::new(),
            touch_icon: None,
            favicon_ico: false,
            social: None,
            share_path: None,
            web_push: None,
            source: IconSource::None,
        }
    }

    /// The site `app` describes. `css` is the page's stylesheet: the theme colours that `App(…)`
    /// does not name are the theme's own page background, read from it.
    pub fn of(
        root: &Path,
        package_name: &str,
        app: &AppSettings,
        base: &str,
        css: &str,
    ) -> Result<Site, String> {
        // The app's own colour, when `App(colorPreset:)` names it, is the page's: its background in each scheme, not the stylesheet's default theme's.
        let preset = app
            .color_preset
            .as_deref()
            .and_then(|name| bloom_lang::preset_pages::page(name).map(|page| (name, page)));
        let (default_light, default_dark) = match &preset {
            Some((_, page)) => (page.background[0].to_string(), page.background[1].to_string()),
            None => theme_background(css).unwrap_or(("#ffffff".into(), "#000000".into())),
        };
        // The preset's other roles too (its card, muted text, border, accent: `vars`), so a server's first frame and the page are in the app's
        // colour from the first paint (ADR 0013).
        let page_theme = preset.map(|(name, page)| {
            let vars = bloom_lang::preset_pages::vars(name).map(|json| format!(",\"vars\":{json}")).unwrap_or_default();
            format!(
                "{{\"recipe\":{{\"preset\":\"{name}\"}},\"bg\":[\"{}\",\"{}\"],\"fg\":[\"{}\",\"{}\"]{vars}}}",
                page.background[0], page.background[1], page.text[0], page.text[1]
            )
        });
        let theme_light = app.theme_color.clone().unwrap_or(default_light);
        let theme_dark =
            app.theme_color_dark.clone().or_else(|| app.theme_color.clone()).unwrap_or(default_dark);
        let name = app.display_name.clone().unwrap_or_else(|| package_name.to_string());
        let mut site = Site {
            title: Site::page_title(package_name, app),
            site_name: app.site_name.clone().unwrap_or_else(|| name.clone()),
            name,
            description: app.description.clone(),
            lang: app.lang.clone().unwrap_or_else(|| "en".into()),
            background: app.splash.clone().unwrap_or_else(|| theme_light.clone()),
            theme_light,
            theme_dark,
            page_theme,
            base: crate::dom::normalize_base(base),
            url: app.url.as_ref().map(|u| u.trim_end_matches('/').to_string()),
            share_path: app.share_target.as_ref().map(|t| t.path.clone()),
            ..Site::plain("", "/")
        };
        if let Some(file) = &app.social_image {
            site.social = Some(Social::read(root, file, app.social_image_alt.as_deref())?);
        }
        let Some(icon) = app.icon.as_deref() else { return Ok(site) };
        let path = root.join(icon);
        if path.is_dir() {
            site.take_icon_pack(&path.join("web"))?;
        } else {
            site.take_icon(root, icon, app.adaptive_icon.as_ref())?;
        }
        Ok(site)
    }

    /// `icon:` is a pack: its `web/` folder is copied as it is, a `favicon.ico` there is the favicon
    /// and each square PNG a manifest icon, the largest the page's own and the touch icon.
    fn take_icon_pack(&mut self, web: &Path) -> Result<(), String> {
        if let Ok(entries) = std::fs::read_dir(web) {
            let mut names: Vec<String> = entries
                .flatten()
                .filter(|e| e.path().is_file())
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .collect();
            names.sort();
            for name in names {
                if name == "favicon.ico" {
                    self.favicon_ico = true;
                } else if name.to_ascii_lowercase().ends_with(".png") {
                    let bytes = std::fs::read(web.join(&name))
                        .map_err(|e| format!("{}: {e}", web.join(&name).display()))?;
                    if let Some((w, h)) = png_size(&bytes)
                        && w == h
                    {
                        self.icons.push(Icon { file: name, size: w, maskable: false });
                    }
                }
            }
        }
        if let Some(largest) = self.icons.iter().max_by_key(|i| i.size) {
            self.favicons = vec![largest.clone()];
            self.touch_icon = Some(largest.file.clone());
        }
        self.source = IconSource::Pack(web.to_path_buf());
        Ok(())
    }

    /// `icon:` is a square PNG: the favicon set is scaled from it, and, when `adaptive` has a
    /// background, a maskable icon from its layers. A size above the icon's own is not written.
    fn take_icon(&mut self, root: &Path, icon: &str, adaptive: Option<&AdaptiveIcon>) -> Result<(), String> {
        let bytes = std::fs::read(root.join(icon)).map_err(|e| format!("`App(icon:)` names {icon}: {e}"))?;
        let Some((w, h)) = png_size(&bytes) else {
            return Err(format!("`App(icon:)` names {icon}, which is not a PNG"));
        };
        if w != h {
            return Err(format!("`App(icon:)` names {icon}, a {w}x{h} PNG: the icon is a square"));
        }
        let artwork = Artwork {
            icon: Raster::decode(&bytes).map_err(|e| format!("`App(icon:)` names {icon}: {e}"))?,
            adaptive: adaptive.map(|layers| Backdrop::read(root, layers)).transpose()?.flatten(),
        };
        let fits = |size: &u32| *size <= w;
        let any = |size: u32| Icon { file: format!("icons/icon-{size}.png"), size, maskable: false };
        self.favicon_ico = ICO_SIZES.iter().any(fits);
        self.favicons = FAVICON_SIZES.iter().copied().filter(fits).map(any).collect();
        self.icons = MANIFEST_SIZES.iter().copied().filter(fits).map(any).collect();
        if artwork.adaptive.is_some() && fits(&MASKABLE_SIZE) {
            self.icons.push(Icon {
                file: format!("icons/maskable-{MASKABLE_SIZE}.png"),
                size: MASKABLE_SIZE,
                maskable: true,
            });
        }
        self.touch_icon = fits(&TOUCH_SIZE).then(|| TOUCH_FILE.to_string());
        self.source = IconSource::Png(Box::new(artwork));
        Ok(())
    }

    /// The icon a card shows when the app names no picture: the largest that is shown whole.
    fn card_icon(&self) -> Option<&Icon> {
        self.icons.iter().filter(|i| !i.maskable).max_by_key(|i| i.size)
    }

    /// The tags of the page's `<head>` after its `<title>`.
    pub fn head(&self) -> String {
        let base = &self.base;
        let mut out = String::new();
        let mut meta = |line: String| {
            out.push_str(&line);
            out.push('\n');
        };
        if let Some(description) = &self.description {
            meta(format!("<meta name=\"description\" content=\"{}\">", escape(description)));
        }
        meta(format!(
            "<meta name=\"theme-color\" content=\"{}\" media=\"(prefers-color-scheme: light)\">",
            escape(&self.theme_light)
        ));
        meta(format!(
            "<meta name=\"theme-color\" content=\"{}\" media=\"(prefers-color-scheme: dark)\">",
            escape(&self.theme_dark)
        ));
        // Both schemes from the first paint (form controls, scrollbars, the overscroll the browser draws); the runtime narrows it to the one an app chooses.
        meta("<meta name=\"color-scheme\" content=\"light dark\">".into());
        // The manifest says `display: standalone`: an app added to a home screen opens as an app, under its own name.
        meta(format!("<meta name=\"application-name\" content=\"{}\">", escape(&self.name)));
        meta("<meta name=\"mobile-web-app-capable\" content=\"yes\">".into());
        meta("<meta name=\"apple-mobile-web-app-capable\" content=\"yes\">".into());
        meta(format!("<meta name=\"apple-mobile-web-app-title\" content=\"{}\">", escape(&self.site_name)));
        meta(format!("<link rel=\"manifest\" href=\"{base}manifest.webmanifest\">"));
        if self.favicon_ico {
            meta(format!("<link rel=\"icon\" href=\"{base}favicon.ico\" sizes=\"any\">"));
        }
        for icon in &self.favicons {
            meta(format!(
                "<link rel=\"icon\" type=\"image/png\" sizes=\"{0}x{0}\" href=\"{base}{1}\">",
                icon.size, icon.file
            ));
        }
        if let Some(touch) = &self.touch_icon {
            meta(format!("<link rel=\"apple-touch-icon\" href=\"{base}{touch}\">"));
        }
        let address = self.url.as_ref().map(|url| format!("{url}{}", self.base));
        if let Some(address) = &address {
            meta(format!("<link rel=\"canonical\" href=\"{}\">", escape(address)));
        }
        meta("<meta property=\"og:type\" content=\"website\">".into());
        meta(format!("<meta property=\"og:site_name\" content=\"{}\">", escape(&self.site_name)));
        meta(format!("<meta property=\"og:title\" content=\"{}\">", escape(&self.title)));
        meta(format!("<meta name=\"twitter:title\" content=\"{}\">", escape(&self.title)));
        if let Some(description) = &self.description {
            meta(format!("<meta property=\"og:description\" content=\"{}\">", escape(description)));
            meta(format!("<meta name=\"twitter:description\" content=\"{}\">", escape(description)));
        }
        if let Some(address) = &address {
            meta(format!("<meta property=\"og:url\" content=\"{}\">", escape(address)));
        }
        // A card's image is an absolute address: only an app that says where it is served has one.
        // Its own picture makes a large card; the icon, a small one.
        let large = address.is_some() && self.social.is_some();
        meta(format!(
            "<meta name=\"twitter:card\" content=\"{}\">",
            if large { "summary_large_image" } else { "summary" }
        ));
        if let (Some(address), Some(social)) = (&address, &self.social) {
            let image = escape(&format!("{address}{}", social.file));
            meta(format!("<meta property=\"og:image\" content=\"{image}\">"));
            meta(format!("<meta property=\"og:image:width\" content=\"{}\">", social.width));
            meta(format!("<meta property=\"og:image:height\" content=\"{}\">", social.height));
            meta(format!("<meta property=\"og:image:type\" content=\"{}\">", social.mime));
            if let Some(alt) = &social.alt {
                meta(format!("<meta property=\"og:image:alt\" content=\"{}\">", escape(alt)));
                meta(format!("<meta name=\"twitter:image:alt\" content=\"{}\">", escape(alt)));
            }
            meta(format!("<meta name=\"twitter:image\" content=\"{image}\">"));
        } else if let (Some(address), Some(icon)) = (&address, self.card_icon()) {
            let image = escape(&format!("{address}{}", icon.file));
            meta(format!("<meta property=\"og:image\" content=\"{image}\">"));
            meta(format!("<meta name=\"twitter:image\" content=\"{image}\">"));
        }
        out
    }

    /// Bloom's service worker with this app's name, icon and key, when the app has Web Push.
    pub fn service_worker(&self) -> Option<String> {
        let key = self.web_push.as_ref()?;
        let icon =
            self.card_icon().map_or(Value::Null, |icon| Value::String(format!("{}{}", self.base, icon.file)));
        let settings =
            json::object([("name", self.name.as_str().into()), ("icon", icon), ("key", key.as_str().into())]);
        debug_assert!(SERVICE_WORKER.contains(SERVICE_WORKER_SETTINGS));
        Some(
            SERVICE_WORKER
                .replace(SERVICE_WORKER_SETTINGS, &format!("const SETTINGS = {};", json::write(&settings))),
        )
    }

    /// `manifest.webmanifest`.
    pub fn manifest(&self) -> String {
        let text = |s: &str| Value::String(s.to_string());
        let mut map = std::collections::BTreeMap::new();
        map.insert("name".into(), text(&self.name));
        map.insert("short_name".into(), text(&self.site_name));
        if let Some(description) = &self.description {
            map.insert("description".into(), text(description));
        }
        map.insert("lang".into(), text(&self.lang));
        map.insert("start_url".into(), text(&self.base));
        map.insert("scope".into(), text(&self.base));
        map.insert("id".into(), text(&self.base));
        map.insert("display".into(), text("standalone"));
        map.insert("background_color".into(), text(&self.background));
        map.insert("theme_color".into(), text(&self.theme_light));
        let icons: Vec<Value> = self
            .icons
            .iter()
            .map(|icon| {
                let mut entry = std::collections::BTreeMap::new();
                entry.insert("src".into(), text(&format!("{}{}", self.base, icon.file)));
                entry.insert("sizes".into(), text(&format!("{0}x{0}", icon.size)));
                entry.insert("type".into(), text("image/png"));
                entry.insert("purpose".into(), text(if icon.maskable { "maskable" } else { "any" }));
                Value::Object(entry)
            })
            .collect();
        if !icons.is_empty() {
            map.insert("icons".into(), Value::Array(icons));
        }
        // A share's title, text and link go to the route as its query (`GET`): the web shares no files without a service worker.
        if let Some(path) = &self.share_path {
            let mut params = std::collections::BTreeMap::new();
            params.insert("title".into(), text("title"));
            params.insert("text".into(), text("text"));
            params.insert("url".into(), text("url"));
            let mut target = std::collections::BTreeMap::new();
            target.insert("action".into(), text(&format!("{}{}", self.base, path.trim_start_matches('/'))));
            target.insert("method".into(), text("GET"));
            target.insert("enctype".into(), text("application/x-www-form-urlencoded"));
            target.insert("params".into(), Value::Object(params));
            map.insert("share_target".into(), Value::Object(target));
        }
        json::write(&Value::Object(map)) + "\n"
    }

    /// Writes `public/`, then the manifest, the icon files and the card's picture into `dist`, except
    /// a file `public/` already brought: the app's own file wins over a generated one.
    pub fn write(&self, root: &Path, dist: &Path) -> Result<(), String> {
        let worker = self.service_worker();
        if worker.is_some() && root.join("public").join(SERVICE_WORKER_FILE).is_file() {
            return Err(format!(
                "`public/{SERVICE_WORKER_FILE}`: the app has Web Push (`config.{WEB_PUSH_KEY}`), and the build writes Bloom's service \
                 worker there, which replaces any earlier worker of the app's scope: delete `public/{SERVICE_WORKER_FILE}`"
            ));
        }
        copy_public(root, dist)?;
        let put = |name: &str, bytes: &[u8]| -> Result<(), String> {
            let to = dist.join(name);
            if to.exists() {
                return Ok(());
            }
            if let Some(parent) = to.parent() {
                std::fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
            }
            std::fs::write(&to, bytes).map_err(|e| format!("{}: {e}", to.display()))
        };
        put("manifest.webmanifest", self.manifest().as_bytes())?;
        if let Some(worker) = &worker {
            put(SERVICE_WORKER_FILE, worker.as_bytes())?;
        }
        if let Some(social) = &self.social {
            put(&social.file, &social.bytes)?;
        }
        match &self.source {
            IconSource::None => {}
            IconSource::Png(art) => {
                // Each file once, whichever of the lists names it.
                let mut files: std::collections::BTreeMap<&str, (u32, bool)> =
                    std::collections::BTreeMap::new();
                for icon in self.favicons.iter().chain(&self.icons) {
                    files.insert(&icon.file, (icon.size, icon.maskable));
                }
                if let Some(touch) = &self.touch_icon {
                    files.insert(touch, (TOUCH_SIZE, false));
                }
                for (file, (size, maskable)) in files {
                    put(file, &art.render(size, maskable)?)?;
                }
                if self.favicon_ico {
                    let images = ICO_SIZES
                        .iter()
                        .filter(|size| **size <= art.icon.size().0)
                        .map(|&size| Ok((size, art.render(size, false)?)))
                        .collect::<Result<Vec<_>, String>>()?;
                    put("favicon.ico", &ico(&images))?;
                }
            }
            IconSource::Pack(web) => copy_tree(web, dist, false)?,
        }
        Ok(())
    }
}

impl Social {
    /// `socialImage:`, a PNG or JPEG of the package: its bytes, its size and its type.
    fn read(root: &Path, file: &str, alt: Option<&str>) -> Result<Social, String> {
        let path = root.join(file);
        let bytes = std::fs::read(&path).map_err(|e| format!("`App(socialImage:)` names {file}: {e}"))?;
        let Some((width, height, mime)) = image_size(&bytes) else {
            return Err(format!("`App(socialImage:)` names {file}, which is not a PNG or a JPEG"));
        };
        let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        Ok(Social { file: name, width, height, mime, alt: alt.map(str::to_string), bytes })
    }
}

impl Backdrop {
    /// The adaptive icon's background: a colour, or a PNG of the package. `None` when it names none.
    fn read(root: &Path, layers: &AdaptiveIcon) -> Result<Option<(Backdrop, Raster)>, String> {
        let Some(background) = &layers.background else { return Ok(None) };
        let layer = |file: &str| -> Result<Raster, String> {
            let bytes = std::fs::read(root.join(file))
                .map_err(|e| format!("`App(adaptiveIcon:)` names {file}: {e}"))?;
            Raster::decode(&bytes).map_err(|e| format!("`App(adaptiveIcon:)` names {file}: {e}"))
        };
        let backdrop = match background.strip_prefix('#') {
            Some(hex) if hex.len() == 6 => {
                let channel = |at: usize| u8::from_str_radix(&hex[at..at + 2], 16).unwrap_or(0);
                Backdrop::Colour([channel(0), channel(2), channel(4)])
            }
            _ => Backdrop::Picture(layer(background)?),
        };
        Ok(Some((backdrop, layer(&layers.foreground)?)))
    }
}

impl Artwork {
    /// The icon scaled to `size` as a PNG, or, `maskable`, the adaptive icon's layers one over the
    /// other at `size` (what a launcher masks to its own shape).
    fn render(&self, size: u32, maskable: bool) -> Result<Vec<u8>, String> {
        match (&self.adaptive, maskable) {
            (Some((backdrop, foreground)), true) => {
                let mut picture = match backdrop {
                    Backdrop::Colour(rgb) => Raster::solid(size, *rgb),
                    Backdrop::Picture(layer) => layer.zoomed(size, MASKABLE_WINDOW),
                };
                picture.over(&foreground.zoomed(size, MASKABLE_WINDOW));
                picture.to_png()
            }
            _ => self.icon.scaled(size).to_png(),
        }
    }
}

/// `public/` copied into `dist` as it is (a `.well-known/` folder and a `sw.js` included). A file
/// of it that takes the name of a file the build writes for the page is an error naming it.
pub fn copy_public(root: &Path, dist: &Path) -> Result<(), String> {
    let public = root.join("public");
    if !public.is_dir() {
        return Ok(());
    }
    copy_tree(&public, dist, true)
}

fn copy_tree(from: &Path, to: &Path, reserved: bool) -> Result<(), String> {
    copy_dir(from, to, reserved, true)
}

fn copy_dir(from: &Path, to: &Path, reserved: bool, top: bool) -> Result<(), String> {
    std::fs::create_dir_all(to).map_err(|e| format!("{}: {e}", to.display()))?;
    let mut entries: Vec<_> =
        std::fs::read_dir(from).map_err(|e| format!("{}: {e}", from.display()))?.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path();
        // `.DS_Store` and the like are no part of a site.
        if name == ".DS_Store" {
            continue;
        }
        if reserved && top && (RESERVED.contains(&name.as_str()) || RESERVED_DIRS.contains(&name.as_str())) {
            return Err(format!(
                "{}: `public/` cannot hold `{name}`, which the build writes for the page itself",
                path.display()
            ));
        }
        if path.is_dir() {
            copy_dir(&path, &to.join(&name), reserved, false)?;
        } else if reserved || !to.join(&name).exists() {
            // `public/` is the app's own; an icon pack never replaces what it brought.
            std::fs::copy(&path, to.join(&name)).map_err(|e| format!("{}: {e}", path.display()))?;
        }
    }
    Ok(())
}

/// The width and height of a PNG, from its header.
pub fn png_size(bytes: &[u8]) -> Option<(u32, u32)> {
    const SIGNATURE: &[u8] = &[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
    if bytes.len() < 24 || &bytes[..8] != SIGNATURE || &bytes[12..16] != b"IHDR" {
        return None;
    }
    let word = |at: usize| u32::from_be_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]]);
    Some((word(16), word(20)))
}

/// The width and height of a JPEG, from its first frame header.
fn jpeg_size(bytes: &[u8]) -> Option<(u32, u32)> {
    if bytes.get(..2)? != [0xFF, 0xD8] {
        return None;
    }
    let mut at = 2;
    while at + 4 <= bytes.len() {
        if bytes[at] != 0xFF {
            return None;
        }
        let marker = bytes[at + 1];
        match marker {
            // Padding, and the markers that carry no length.
            0xFF => at += 1,
            0x01 | 0xD0..=0xD9 => at += 2,
            // The start of a frame: precision, height, width.
            0xC0..=0xC3 | 0xC5..=0xC7 | 0xC9..=0xCB | 0xCD..=0xCF => {
                let word = |from: usize| {
                    Some(u32::from(u16::from_be_bytes([*bytes.get(from)?, *bytes.get(from + 1)?])))
                };
                return Some((word(at + 7)?, word(at + 5)?));
            }
            _ => at += 2 + usize::from(u16::from_be_bytes([bytes[at + 2], bytes[at + 3]])),
        }
    }
    None
}

/// The size and media type of a PNG or a JPEG.
fn image_size(bytes: &[u8]) -> Option<(u32, u32, &'static str)> {
    png_size(bytes)
        .map(|(w, h)| (w, h, "image/png"))
        .or_else(|| jpeg_size(bytes).map(|(w, h)| (w, h, "image/jpeg")))
}

/// PNGs, each at its size (at most 256 pixels), as one ICO file: the container holds a PNG as it is,
/// since Windows Vista, and every browser reads it.
fn ico(images: &[(u32, Vec<u8>)]) -> Vec<u8> {
    // 256 is written as 0.
    let side = |n: u32| if n >= 256 { 0u8 } else { n as u8 };
    let mut out = vec![0, 0, 1, 0];
    out.extend_from_slice(&(images.len() as u16).to_le_bytes());
    let mut offset = 6 + 16 * images.len() as u32;
    for (size, png) in images {
        out.extend_from_slice(&[side(*size), side(*size), 0, 0, 1, 0, 32, 0]);
        out.extend_from_slice(&(png.len() as u32).to_le_bytes());
        out.extend_from_slice(&offset.to_le_bytes());
        offset += png.len() as u32;
    }
    for (_, png) in images {
        out.extend_from_slice(png);
    }
    out
}

/// The theme's page background in each colour scheme, `#rrggbb`, read from the stylesheet's
/// `--background:light-dark(rgb(r g b),rgb(r g b))`.
pub fn theme_background(css: &str) -> Option<(String, String)> {
    let at = css.find("--background:light-dark(")? + "--background:light-dark(".len();
    let rest = &css[at..];
    let end = rest.find("))")? + 1;
    let pair = &rest[..end];
    let mut colours = pair.split("rgb(").skip(1).map(|part| {
        let numbers: Vec<u8> = part
            .split(')')
            .next()?
            .split([' ', ','])
            .filter(|n| !n.is_empty())
            .filter_map(|n| n.parse::<u8>().ok())
            .collect();
        (numbers.len() == 3).then(|| format!("#{:02x}{:02x}{:02x}", numbers[0], numbers[1], numbers[2]))
    });
    Some((colours.next()??, colours.next()??))
}

/// `text` as an HTML attribute's or text's content.
pub fn escape(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A real PNG of `side` pixels: one opaque colour.
    fn png(side: u32, [r, g, b]: [u8; 3]) -> Vec<u8> {
        let mut out = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut out, side, side);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().unwrap();
            let data: Vec<u8> = (0..side * side).flat_map(|_| [r, g, b, 255]).collect();
            writer.write_image_data(&data).unwrap();
        }
        out
    }

    /// A PNG of `side` pixels with a transparent middle: what an adaptive icon's foreground is.
    fn mark(side: u32) -> Vec<u8> {
        let mut out = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut out, side, side);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().unwrap();
            let inside = |x: u32, y: u32| {
                (side / 4..side * 3 / 4).contains(&x) && (side / 4..side * 3 / 4).contains(&y)
            };
            let data: Vec<u8> = (0..side * side)
                .flat_map(|i| if inside(i % side, i / side) { [255, 255, 255, 255] } else { [0, 0, 0, 0] })
                .collect();
            writer.write_image_data(&data).unwrap();
        }
        out
    }

    /// A folder with the given files.
    fn package(name: &str, files: &[(&str, Vec<u8>)]) -> std::path::PathBuf {
        let root = std::env::temp_dir().join(format!("bloom-site-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        for (file, bytes) in files {
            let path = root.join(file);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, bytes).unwrap();
        }
        root
    }

    fn app(icon: &str) -> AppSettings {
        AppSettings { icon: Some(icon.into()), ..AppSettings::default() }
    }

    #[test]
    fn the_theme_colours_are_the_stylesheets_page_background() {
        let css = ":root{--foreground:red;--background:light-dark(rgb(247 235 240),rgb(31 3 29));--x:1}";
        assert_eq!(theme_background(css), Some(("#f7ebf0".into(), "#1f031d".into())));
        assert_eq!(theme_background("a{}"), None);
    }

    /// `App(colorPreset:)`: the page, its `theme-color` and what it paints before any script are the preset's, not the stylesheet's default theme.
    #[test]
    fn the_apps_own_colour_is_the_pages_before_any_script() {
        let app = AppSettings { color_preset: Some("blue".into()), ..AppSettings::default() };
        let css = ":root{--background:light-dark(rgb(247 235 240),rgb(31 3 29))}";
        let site = Site::of(Path::new("."), "Demo", &app, "/", css).unwrap();
        assert_eq!((site.theme_light.as_str(), site.theme_dark.as_str()), ("#e3efff", "#000f1e"));
        let theme = site.page_theme.as_deref().unwrap();
        assert!(
            theme.starts_with(r##"{"recipe":{"preset":"blue"},"bg":["#e3efff","#000f1e"],"fg":["#001d33","#e3efff"],"vars":{"##),
            "{theme}"
        );
        // The card a server's first frame is drawn on is the preset's too.
        assert!(theme.contains(r#""--card":["rgb(247 249 255)","rgb(20 55 84)"]"#), "{theme}");
        // `themeColor:` still wins for the browser's chrome; the page's own colour is the preset's.
        let named = AppSettings { theme_color: Some("#112233".into()), ..app };
        let site = Site::of(Path::new("."), "Demo", &named, "/", css).unwrap();
        assert_eq!(site.theme_light, "#112233");
        assert!(site.page_theme.is_some());
        let none = Site::of(Path::new("."), "Demo", &AppSettings::default(), "/", css).unwrap();
        assert_eq!(none.page_theme, None);
        assert_eq!(none.theme_light, "#f7ebf0");
    }

    #[test]
    fn a_header_gives_the_size_of_a_png_and_of_a_jpeg() {
        assert_eq!(png_size(&png(192, [0; 3])), Some((192, 192)));
        assert_eq!(png_size(b"not a png at all, but long enough to be read"), None);
        // A JPEG: SOI, an APP0 segment to skip, then SOF0 (precision 8, 630 high, 1200 wide).
        let jpeg = [
            &[0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 0, 0][..],
            &[0xFF, 0xC0, 0, 17, 8, 0x02, 0x76, 0x04, 0xB0, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1][..],
        ]
        .concat();
        assert_eq!(image_size(&jpeg), Some((1200, 630, "image/jpeg")));
        assert_eq!(image_size(&png(7, [0; 3])), Some((7, 7, "image/png")));
        assert_eq!(image_size(&[0xFF, 0xD8, 0xFF]), None);
        assert_eq!(image_size(b"GIF89a"), None);
    }

    #[test]
    fn an_ico_holds_each_png_at_its_size_with_its_offset() {
        let images = vec![(16, png(16, [1, 2, 3])), (32, png(32, [1, 2, 3])), (256, png(256, [1, 2, 3]))];
        let file = ico(&images);
        assert_eq!(&file[..6], &[0, 0, 1, 0, 3, 0]);
        let mut offset = 6 + 16 * 3;
        for (n, (size, bytes)) in images.iter().enumerate() {
            let entry = &file[6 + n * 16..6 + (n + 1) * 16];
            // 256 is written 0.
            assert_eq!((entry[0], entry[1]), (if *size == 256 { 0 } else { *size as u8 }, entry[0]));
            assert_eq!(u32::from_le_bytes(entry[8..12].try_into().unwrap()) as usize, bytes.len());
            assert_eq!(u32::from_le_bytes(entry[12..16].try_into().unwrap()) as usize, offset);
            assert_eq!(&file[offset..offset + bytes.len()], &bytes[..]);
            offset += bytes.len();
        }
        assert_eq!(offset, file.len());
    }

    #[test]
    fn the_head_says_what_the_app_gives_and_nothing_it_does_not() {
        let plain = Site::plain("Gemies", "/").head();
        assert!(plain.contains(
            "<meta name=\"theme-color\" content=\"#ffffff\" media=\"(prefers-color-scheme: light)\">"
        ));
        assert!(plain.contains("media=\"(prefers-color-scheme: dark)\""));
        assert!(plain.contains("<link rel=\"manifest\" href=\"/manifest.webmanifest\">"));
        assert!(plain.contains("og:title\" content=\"Gemies\""));
        assert!(plain.contains("<meta name=\"application-name\" content=\"Gemies\">"));
        assert!(plain.contains("<meta name=\"apple-mobile-web-app-title\" content=\"Gemies\">"));
        assert!(plain.contains("<meta name=\"apple-mobile-web-app-capable\" content=\"yes\">"));
        assert!(plain.contains("<meta name=\"mobile-web-app-capable\" content=\"yes\">"));
        assert!(plain.contains("twitter:card\" content=\"summary\""));
        // No description, no canonical address, no image, no icon links.
        for absent in
            ["name=\"description\"", "canonical", "og:image", "rel=\"icon\"", "apple-touch-icon", "og:url"]
        {
            assert!(!plain.contains(absent), "{absent} in {plain}");
        }
    }

    /// The whole head of an app that says everything: a golden.
    #[test]
    fn the_head_of_an_app_that_says_everything_is_this() {
        let mut site = Site::plain("Gemies <&>", "/app");
        site.title = "Gemies: teammates".into();
        site.description = Some("Create \"Gemies\".".into());
        site.url = Some("https://gemies.ai".into());
        site.icons = vec![
            Icon { file: "icons/icon-192.png".into(), size: 192, maskable: false },
            Icon { file: "icons/icon-512.png".into(), size: 512, maskable: false },
            Icon { file: "icons/maskable-512.png".into(), size: 512, maskable: true },
        ];
        site.favicons = vec![Icon { file: "icons/icon-32.png".into(), size: 32, maskable: false }];
        site.touch_icon = Some("apple-touch-icon.png".into());
        site.favicon_ico = true;
        site.theme_dark = "#001200".into();
        site.social = Some(Social {
            file: "og-image.jpg".into(),
            width: 1200,
            height: 630,
            mime: "image/jpeg",
            alt: Some("Two <people>".into()),
            bytes: Vec::new(),
        });
        let expected = r##"<meta name="description" content="Create &quot;Gemies&quot;.">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#001200" media="(prefers-color-scheme: dark)">
<meta name="color-scheme" content="light dark">
<meta name="application-name" content="Gemies &lt;&amp;&gt;">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Gemies &lt;&amp;&gt;">
<link rel="manifest" href="/app/manifest.webmanifest">
<link rel="icon" href="/app/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="/app/icons/icon-32.png">
<link rel="apple-touch-icon" href="/app/apple-touch-icon.png">
<link rel="canonical" href="https://gemies.ai/app/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Gemies &lt;&amp;&gt;">
<meta property="og:title" content="Gemies: teammates">
<meta name="twitter:title" content="Gemies: teammates">
<meta property="og:description" content="Create &quot;Gemies&quot;.">
<meta name="twitter:description" content="Create &quot;Gemies&quot;.">
<meta property="og:url" content="https://gemies.ai/app/">
<meta name="twitter:card" content="summary_large_image">
<meta property="og:image" content="https://gemies.ai/app/og-image.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:alt" content="Two &lt;people&gt;">
<meta name="twitter:image:alt" content="Two &lt;people&gt;">
<meta name="twitter:image" content="https://gemies.ai/app/og-image.jpg">
"##;
        assert_eq!(site.head(), expected);
        // Without a picture of its own the card is the icon, small: the largest one shown whole, never the maskable one.
        site.social = None;
        let head = site.head();
        assert!(head.contains("twitter:card\" content=\"summary\""), "{head}");
        assert!(head.contains("og:image\" content=\"https://gemies.ai/app/icons/icon-512.png\""), "{head}");
        assert!(!head.contains("maskable") && !head.contains("og:image:width"), "{head}");
        // Without an address there is no image: a card's image is absolute.
        site.url = None;
        let head = site.head();
        assert!(
            !head.contains("og:image") && !head.contains("canonical") && !head.contains("og:url"),
            "{head}"
        );
    }

    #[test]
    fn the_manifest_lists_the_name_the_colours_and_the_icons_with_their_purpose() {
        let mut site = Site::plain("Gemies", "/");
        site.description = Some("A gemie".into());
        site.icons = vec![
            Icon { file: "icons/icon-512.png".into(), size: 512, maskable: false },
            Icon { file: "icons/maskable-512.png".into(), size: 512, maskable: true },
        ];
        let manifest = json::parse(&site.manifest()).unwrap();
        assert_eq!(manifest.get("name").as_str(), Some("Gemies"));
        assert_eq!(manifest.get("short_name").as_str(), Some("Gemies"));
        assert_eq!(manifest.get("start_url").as_str(), Some("/"));
        assert_eq!(manifest.get("scope").as_str(), Some("/"));
        assert_eq!(manifest.get("display").as_str(), Some("standalone"));
        assert_eq!(manifest.get("theme_color").as_str(), Some("#ffffff"));
        let icons = manifest.get("icons").as_array();
        assert_eq!(icons[0].get("src").as_str(), Some("/icons/icon-512.png"));
        assert_eq!(icons[0].get("sizes").as_str(), Some("512x512"));
        assert_eq!(icons[0].get("purpose").as_str(), Some("any"));
        assert_eq!(icons[1].get("purpose").as_str(), Some("maskable"));
        // The name stays the app's, whatever the page's title says.
        let mut titled = Site::plain("Mention", "/app");
        titled.title = "Mention: a social network".into();
        let manifest = json::parse(&titled.manifest()).unwrap();
        assert_eq!(manifest.get("name").as_str(), Some("Mention"));
        assert_eq!(manifest.get("start_url").as_str(), Some("/app/"));
        assert!(manifest.get("share_target").is_null());
        // A share target: a share's title, text and link open the route, under the base.
        titled.share_path = Some("/compose".into());
        let manifest = json::parse(&titled.manifest()).unwrap();
        let target = manifest.get("share_target");
        assert_eq!(target.get("action").as_str(), Some("/app/compose"));
        assert_eq!(target.get("method").as_str(), Some("GET"));
        assert_eq!(target.get("params").get("text").as_str(), Some("text"));
    }

    /// The decoded sides of the PNGs a build wrote.
    fn side(path: &Path) -> u32 {
        png_size(&std::fs::read(path).unwrap()).unwrap().0
    }

    #[test]
    fn the_icon_is_scaled_to_the_favicon_set_and_a_size_above_it_is_not_written() {
        let root = package("set", &[("icon.png", png(1024, [0, 68, 3]))]);
        let site = Site::of(&root, "Demo", &app("icon.png"), "/", "").unwrap();
        let dist = root.join("dist");
        std::fs::create_dir_all(&dist).unwrap();
        site.write(&root, &dist).unwrap();
        for (file, size) in [
            ("icons/icon-32.png", 32),
            ("icons/icon-192.png", 192),
            ("icons/icon-512.png", 512),
            ("apple-touch-icon.png", 180),
        ] {
            assert_eq!(side(&dist.join(file)), size, "{file}");
        }
        // No maskable icon without an adaptive icon's background, and the original 1024 is not shipped.
        assert!(!dist.join("icons/maskable-512.png").exists() && !dist.join("icon.png").exists());
        let ico = std::fs::read(dist.join("favicon.ico")).unwrap();
        assert_eq!(&ico[..6], &[0, 0, 1, 0, 3, 0]);
        let sizes: Vec<u8> = (0..3).map(|n| ico[6 + n * 16]).collect();
        assert_eq!(sizes, vec![16, 32, 48]);
        let manifest =
            json::parse(&std::fs::read_to_string(dist.join("manifest.webmanifest")).unwrap()).unwrap();
        let sizes: Vec<&str> =
            manifest.get("icons").as_array().iter().filter_map(|i| i.get("sizes").as_str()).collect();
        assert_eq!(sizes, vec!["192x192", "512x512"]);
        // A 100-pixel icon: nothing is enlarged. The ICO still has its 16, 32 and 48, the page its 32.
        let small = package("small", &[("icon.png", png(100, [0, 68, 3]))]);
        let site = Site::of(&small, "Demo", &app("icon.png"), "/", "").unwrap();
        assert!(site.icons.is_empty() && site.touch_icon.is_none() && site.favicon_ico);
        assert_eq!(site.favicons.iter().map(|i| i.size).collect::<Vec<_>>(), vec![32]);
        let tiny = package("tiny", &[("icon.png", png(20, [0, 68, 3]))]);
        let site = Site::of(&tiny, "Demo", &app("icon.png"), "/", "").unwrap();
        assert!(site.favicons.is_empty() && site.favicon_ico);
        std::fs::create_dir_all(tiny.join("dist")).unwrap();
        site.write(&tiny, &tiny.join("dist")).unwrap();
        assert_eq!(std::fs::read(tiny.join("dist/favicon.ico")).unwrap()[4], 1);
        for dir in [root, small, tiny] {
            let _ = std::fs::remove_dir_all(dir);
        }
    }

    #[test]
    fn a_maskable_icon_is_the_adaptive_layers_one_over_the_other() {
        let root = package(
            "maskable",
            &[("icon.png", png(1024, [9, 9, 9])), ("fg.png", mark(432)), ("bg.png", png(432, [0, 0, 255]))],
        );
        let layers = |background: &str| AdaptiveIcon {
            foreground: "fg.png".into(),
            background: Some(background.into()),
            monochrome: None,
        };
        for (name, background, corner) in
            [("colour", "#ff0000", [255, 0, 0, 255]), ("picture", "bg.png", [0, 0, 255, 255])]
        {
            let mut settings = app("icon.png");
            settings.adaptive_icon = Some(layers(background));
            let site = Site::of(&root, "Demo", &settings, "/", "").unwrap();
            let maskable: Vec<&Icon> = site.icons.iter().filter(|i| i.maskable).collect();
            assert_eq!(maskable.len(), 1, "{name}");
            let dist = root.join(format!("dist-{name}"));
            std::fs::create_dir_all(&dist).unwrap();
            site.write(&root, &dist).unwrap();
            let raster = Raster::decode(&std::fs::read(dist.join(&maskable[0].file)).unwrap()).unwrap();
            assert_eq!(raster.size(), (512, 512));
            let again = |raster: &Raster, x: u32, y: u32| {
                // One pixel of it, through the PNG.
                let mut reader =
                    png::Decoder::new(std::io::Cursor::new(raster.to_png().unwrap())).read_info().unwrap();
                let mut buf = vec![0; reader.output_buffer_size().unwrap()];
                reader.next_frame(&mut buf).unwrap();
                let at = ((y * 512 + x) * 4) as usize;
                [buf[at], buf[at + 1], buf[at + 2], buf[at + 3]]
            };
            // The background shows at a corner, the foreground's white in the middle.
            assert_eq!(again(&raster, 2, 2), corner, "{name}");
            assert_eq!(again(&raster, 256, 256), [255, 255, 255, 255], "{name}");
            // The mark is enlarged to the maskable's own safe zone: the layer's white starts at 25% of its width, here before 20%.
            assert_eq!(again(&raster, 102, 256), [255, 255, 255, 255], "{name}");
        }
        // No background: no maskable icon.
        let mut none = app("icon.png");
        none.adaptive_icon =
            Some(AdaptiveIcon { foreground: "fg.png".into(), background: None, monochrome: None });
        assert!(Site::of(&root, "Demo", &none, "/", "").unwrap().icons.iter().all(|i| !i.maskable));
        let _ = std::fs::remove_dir_all(root);
    }

    /// `siteName:` is the short name a link preview and a home screen use; the app's full name stays the manifest's `name`
    /// and the page's `application-name`. Without it, both are `displayName:`.
    #[test]
    fn the_site_name_is_the_short_name_and_the_display_name_stays_the_apps() {
        let root = package("site-name", &[]);
        let settings = AppSettings {
            display_name: Some("Inbosh by Oxy".into()),
            site_name: Some("Inbosh".into()),
            ..AppSettings::default()
        };
        let site = Site::of(&root, "Inbox", &settings, "/", "").unwrap();
        let head = site.head();
        assert!(head.contains("<meta property=\"og:site_name\" content=\"Inbosh\">"), "{head}");
        assert!(head.contains("<meta name=\"apple-mobile-web-app-title\" content=\"Inbosh\">"), "{head}");
        assert!(head.contains("<meta name=\"application-name\" content=\"Inbosh by Oxy\">"), "{head}");
        assert!(head.contains("<meta property=\"og:title\" content=\"Inbosh by Oxy\">"), "{head}");
        let manifest = json::parse(&site.manifest()).unwrap();
        assert_eq!(manifest.get("name").as_str(), Some("Inbosh by Oxy"));
        assert_eq!(manifest.get("short_name").as_str(), Some("Inbosh"));

        let unset = AppSettings { display_name: Some("Inbosh by Oxy".into()), ..AppSettings::default() };
        let site = Site::of(&root, "Inbox", &unset, "/", "").unwrap();
        assert!(site.head().contains("<meta property=\"og:site_name\" content=\"Inbosh by Oxy\">"));
        assert_eq!(json::parse(&site.manifest()).unwrap().get("short_name").as_str(), Some("Inbosh by Oxy"));
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn the_social_image_is_copied_as_it_is_and_a_wrong_one_is_an_error() {
        let jpeg = [
            &[0xFF, 0xD8][..],
            &[0xFF, 0xC0, 0, 17, 8, 0x02, 0x76, 0x04, 0xB0, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1][..],
        ]
        .concat();
        let root =
            package("social", &[("assets/og-image.jpg", jpeg.clone()), ("assets/bad.jpg", b"nope".to_vec())]);
        let settings = AppSettings {
            social_image: Some("assets/og-image.jpg".into()),
            social_image_alt: Some("Two people".into()),
            ..AppSettings::default()
        };
        let site = Site::of(&root, "Demo", &settings, "/", "").unwrap();
        let social = site.social.clone().unwrap();
        assert_eq!(
            (social.file.as_str(), social.width, social.height, social.mime),
            ("og-image.jpg", 1200, 630, "image/jpeg")
        );
        let dist = root.join("dist");
        std::fs::create_dir_all(&dist).unwrap();
        site.write(&root, &dist).unwrap();
        assert_eq!(std::fs::read(dist.join("og-image.jpg")).unwrap(), jpeg);
        let bad = AppSettings { social_image: Some("assets/bad.jpg".into()), ..AppSettings::default() };
        assert!(Site::of(&root, "Demo", &bad, "/", "").unwrap_err().contains("not a PNG or a JPEG"));
        let missing = AppSettings { social_image: Some("assets/none.png".into()), ..AppSettings::default() };
        assert!(Site::of(&root, "Demo", &missing, "/", "").unwrap_err().contains("socialImage"));
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn an_icon_that_is_not_a_square_png_is_an_error_naming_it() {
        let wide = {
            let mut out = Vec::new();
            let mut encoder = png::Encoder::new(&mut out, 8, 4);
            encoder.set_color(png::ColorType::Grayscale);
            encoder.set_depth(png::BitDepth::Eight);
            encoder.write_header().unwrap().write_image_data(&[0; 32]).unwrap();
            out
        };
        let root =
            package("wide", &[("wide.png", wide), ("text.png", b"hello hello hello hello hello".to_vec())]);
        assert!(Site::of(&root, "D", &app("wide.png"), "/", "").unwrap_err().contains("8x4"));
        assert!(Site::of(&root, "D", &app("text.png"), "/", "").unwrap_err().contains("not a PNG"));
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn public_is_copied_whole_and_may_not_take_a_name_the_build_writes() {
        let root = std::env::temp_dir().join(format!("bloom-site-public-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("public/.well-known")).unwrap();
        std::fs::write(root.join("public/robots.txt"), "User-agent: *\n").unwrap();
        std::fs::write(root.join("public/.well-known/assetlinks.json"), "[]").unwrap();
        let dist = root.join("dist");
        copy_public(&root, &dist).unwrap();
        assert!(dist.join("robots.txt").is_file() && dist.join(".well-known/assetlinks.json").is_file());
        std::fs::write(root.join("public/index.html"), "mine").unwrap();
        let error = copy_public(&root, &dist).unwrap_err();
        assert!(error.contains("index.html") && error.contains("the build writes"), "{error}");
        let _ = std::fs::remove_dir_all(&root);
    }

    const VAPID: &str =
        "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";

    fn config(json: &str) -> Vec<bloom_lang::build_config::Entry> {
        let parsed = bloom_lang::jsonc::parse(json).unwrap();
        let mut errors = Vec::new();
        let entries = bloom_lang::build_config::read(&parsed, &mut errors);
        assert!(errors.is_empty(), "{errors:?}");
        entries
    }

    /// `config.vapidPublicKey` is the build's own value (a debug build's, a release build's); none without it or empty, and anything
    /// that is not a VAPID public key is an error saying what one is.
    #[test]
    fn the_web_push_key_is_the_builds_value_of_vapid_public_key() {
        let one = config(&format!("{{ \"vapidPublicKey\": \"{VAPID}\" }}"));
        assert_eq!(web_push_key(Some(&one), true).unwrap().as_deref(), Some(VAPID));
        assert_eq!(web_push_key(Some(&one), false).unwrap().as_deref(), Some(VAPID));
        let release_only =
            config(&format!("{{ \"vapidPublicKey\": {{ \"debug\": \"\", \"release\": \"{VAPID}\" }} }}"));
        assert_eq!(web_push_key(Some(&release_only), true).unwrap(), None);
        assert_eq!(web_push_key(Some(&release_only), false).unwrap().as_deref(), Some(VAPID));
        assert_eq!(web_push_key(None, false).unwrap(), None);
        assert_eq!(web_push_key(Some(&config("{ \"api\": \"x\" }")), false).unwrap(), None);
        let short = web_push_key(Some(&config("{ \"vapidPublicKey\": \"BEl62\" }")), false).unwrap_err();
        assert!(short.contains("not a VAPID public key"), "{short}");
        assert!(
            web_push_key(Some(&config("{ \"vapidPublicKey\": 3 }")), false).unwrap_err().contains("a string")
        );
    }

    /// With Web Push the build writes Bloom's worker at the base with the app's name, icon and key; without it, none. An app's own
    /// `public/sw.js` beside Bloom's is an error: the worker replaces every earlier one of the scope.
    #[test]
    fn a_web_push_app_gets_blooms_service_worker() {
        let root = package("worker", &[("icon.png", png(512, [1, 2, 3]))]);
        let dist = root.join("dist");
        std::fs::create_dir_all(&dist).unwrap();
        let mut site = Site::of(&root, "Gemies", &app("icon.png"), "/", "").unwrap();
        site.write(&root, &dist).unwrap();
        assert!(!dist.join(SERVICE_WORKER_FILE).exists());
        site.web_push = Some(VAPID.into());
        site.write(&root, &dist).unwrap();
        let worker = std::fs::read_to_string(dist.join(SERVICE_WORKER_FILE)).unwrap();
        assert!(
            worker.contains(&format!("const SETTINGS = {{\"icon\":\"/icons/icon-512.png\",\"key\":\"{VAPID}\",\"name\":\"Gemies\"}};")),
            "{worker}"
        );
        assert!(
            !worker.contains(SERVICE_WORKER_SETTINGS) && !worker.contains("addEventListener('fetch'"),
            "{worker}"
        );
        std::fs::create_dir_all(root.join("public")).unwrap();
        std::fs::write(root.join("public/sw.js"), "// an old worker").unwrap();
        let error = site.write(&root, &dist).unwrap_err();
        assert!(error.contains("public/sw.js") && error.contains("vapidPublicKey"), "{error}");
        site.web_push = None;
        site.write(&root, &dist).unwrap();
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn a_file_of_public_wins_over_a_generated_one() {
        let root =
            package("wins", &[("icon.png", png(512, [1, 2, 3])), ("public/favicon.ico", b"mine".to_vec())]);
        let site = Site::of(&root, "Demo", &app("icon.png"), "/", "").unwrap();
        let dist = root.join("dist");
        std::fs::create_dir_all(&dist).unwrap();
        site.write(&root, &dist).unwrap();
        assert_eq!(std::fs::read(dist.join("favicon.ico")).unwrap(), b"mine");
        assert!(dist.join("icons/icon-512.png").is_file());
        let _ = std::fs::remove_dir_all(root);
    }
}
