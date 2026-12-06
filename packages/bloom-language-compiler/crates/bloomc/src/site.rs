//! The page's head and the site's files, for `bloom build web --renderer dom`.
//!
//! Everything a browser, a link preview or an install prompt reads about the app before it runs
//! comes from `Package.bloom`'s `App(…)` and the package's `public/` folder, never from a hand-kept
//! `index.html`:
//!
//! - **The head.** `<html lang>`, the `<title>`, `description`, a `theme-color` for each colour
//!   scheme, the manifest and icon links, and Open Graph and Twitter's basics.
//! - **`manifest.webmanifest`**, with the app's name, colours and icons.
//! - **The icon files**: `icon:` (a square PNG) is `icon.png` and `favicon.ico` (the same PNG in an
//!   ICO container, which every browser reads); an icon pack's `web/` folder is copied as it is, its
//!   PNGs the manifest's icons.
//! - **`public/`**, copied into the build as it is: `robots.txt`, `.well-known/…`, a `sw.js` the
//!   app asks for. A file there wins over a generated one of the same name, and may not take the
//!   name of one the build writes for the page (`index.html`, `bloom.css`, `entry.js`…).
//!
//! No service worker is written: one is the app's own `public/sw.js`, and nothing here registers it.

use std::path::Path;

use bloom_lang::package::AppSettings;

use crate::json::{self, Value};

/// What the page says about itself.
#[derive(Debug, Clone)]
pub struct Site {
    /// The app's name: the title, the manifest's `name` and Open Graph's site name.
    pub name: String,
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
    pub icons: Vec<Icon>,
    /// Whether the build writes a `favicon.ico` (or the icon pack brings one).
    pub favicon_ico: bool,
    /// The files the icons are written from.
    source: IconSource,
}

/// An icon the manifest lists.
#[derive(Debug, Clone, PartialEq)]
pub struct Icon {
    /// Its file, relative to the build's root.
    pub file: String,
    pub size: u32,
}

#[derive(Debug, Clone)]
enum IconSource {
    None,
    /// `icon:` is a PNG: written as `icon.png` and `favicon.ico`.
    Png(Vec<u8>),
    /// `icon:` is a pack: its `web/` folder is copied.
    Pack(std::path::PathBuf),
}

/// The names the build writes for the page itself: a file of `public/` may not take one.
pub const RESERVED: &[&str] = &["index.html", "bloom.css", "entry.js", "bundle.ts"];

/// The directories the build writes for the page itself.
const RESERVED_DIRS: &[&str] = &["resources", "fonts"];

impl Site {
    /// A site that says only its name and where it is served from.
    pub fn plain(name: &str, base: &str) -> Site {
        Site {
            name: name.to_string(),
            description: None,
            lang: "en".into(),
            theme_light: "#ffffff".into(),
            theme_dark: "#000000".into(),
            page_theme: None,
            background: "#ffffff".into(),
            base: crate::dom::normalize_base(base),
            url: None,
            icons: Vec::new(),
            favicon_ico: false,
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
        let preset = app.color_preset.as_deref().and_then(|name| {
            bloom_lang::preset_pages::page(name).map(|page| (name, page))
        });
        let (default_light, default_dark) = match &preset {
            Some((_, page)) => (page.background[0].to_string(), page.background[1].to_string()),
            None => theme_background(css).unwrap_or(("#ffffff".into(), "#000000".into())),
        };
        let page_theme = preset.map(|(name, page)| {
            format!(
                "{{\"recipe\":{{\"preset\":\"{name}\"}},\"bg\":[\"{}\",\"{}\"],\"fg\":[\"{}\",\"{}\"]}}",
                page.background[0], page.background[1], page.text[0], page.text[1]
            )
        });
        let theme_light = app.theme_color.clone().unwrap_or(default_light);
        let theme_dark =
            app.theme_color_dark.clone().or_else(|| app.theme_color.clone()).unwrap_or(default_dark);
        let mut site = Site {
            name: app.display_name.clone().unwrap_or_else(|| package_name.to_string()),
            description: app.description.clone(),
            lang: app.lang.clone().unwrap_or_else(|| "en".into()),
            background: app.splash.clone().unwrap_or_else(|| theme_light.clone()),
            theme_light,
            theme_dark,
            page_theme,
            base: crate::dom::normalize_base(base),
            url: app.url.as_ref().map(|u| u.trim_end_matches('/').to_string()),
            icons: Vec::new(),
            favicon_ico: false,
            source: IconSource::None,
        };
        let Some(icon) = app.icon.as_deref() else { return Ok(site) };
        let path = root.join(icon);
        if path.is_dir() {
            let web = path.join("web");
            if let Ok(entries) = std::fs::read_dir(&web) {
                let mut names: Vec<String> = entries
                    .flatten()
                    .filter(|e| e.path().is_file())
                    .map(|e| e.file_name().to_string_lossy().into_owned())
                    .collect();
                names.sort();
                for name in names {
                    if name == "favicon.ico" {
                        site.favicon_ico = true;
                    } else if name.to_ascii_lowercase().ends_with(".png") {
                        let bytes = std::fs::read(web.join(&name))
                            .map_err(|e| format!("{}: {e}", web.join(&name).display()))?;
                        if let Some((w, h)) = png_size(&bytes)
                            && w == h
                        {
                            site.icons.push(Icon { file: name, size: w });
                        }
                    }
                }
            }
            site.source = IconSource::Pack(web);
        } else {
            let bytes = std::fs::read(&path).map_err(|e| format!("`App(icon:)` names {icon}: {e}"))?;
            let Some((w, h)) = png_size(&bytes) else {
                return Err(format!("`App(icon:)` names {icon}, which is not a PNG"));
            };
            if w != h {
                return Err(format!("`App(icon:)` names {icon}, a {w}x{h} PNG: the icon is a square"));
            }
            site.icons.push(Icon { file: "icon.png".into(), size: w });
            site.favicon_ico = w <= 256;
            site.source = IconSource::Png(bytes);
        }
        Ok(site)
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
        meta(format!("<link rel=\"manifest\" href=\"{base}manifest.webmanifest\">"));
        if self.favicon_ico {
            meta(format!("<link rel=\"icon\" href=\"{base}favicon.ico\" sizes=\"any\">"));
        }
        // The largest square PNG is the page's own icon and the touch icon.
        if let Some(icon) = self.icons.iter().max_by_key(|i| i.size) {
            meta(format!(
                "<link rel=\"icon\" type=\"image/png\" sizes=\"{0}x{0}\" href=\"{base}{1}\">",
                icon.size, icon.file
            ));
            meta(format!("<link rel=\"apple-touch-icon\" href=\"{base}{}\">", icon.file));
        }
        if let Some(url) = &self.url {
            meta(format!(
                "<link rel=\"canonical\" href=\"{}\">",
                escape(&format!("{url}{}", self.page_path()))
            ));
        }
        meta("<meta property=\"og:type\" content=\"website\">".into());
        meta(format!("<meta property=\"og:site_name\" content=\"{}\">", escape(&self.name)));
        meta(format!("<meta property=\"og:title\" content=\"{}\">", escape(&self.name)));
        meta(format!("<meta name=\"twitter:title\" content=\"{}\">", escape(&self.name)));
        if let Some(description) = &self.description {
            meta(format!("<meta property=\"og:description\" content=\"{}\">", escape(description)));
            meta(format!("<meta name=\"twitter:description\" content=\"{}\">", escape(description)));
        }
        if let Some(url) = &self.url {
            meta(format!(
                "<meta property=\"og:url\" content=\"{}\">",
                escape(&format!("{url}{}", self.page_path()))
            ));
        }
        meta("<meta name=\"twitter:card\" content=\"summary\">".into());
        // A card's image is an absolute address: only an app that says where it is served has one.
        if let (Some(url), Some(icon)) = (&self.url, self.icons.iter().max_by_key(|i| i.size)) {
            let image = escape(&format!("{url}{}{}", self.page_path(), icon.file));
            meta(format!("<meta property=\"og:image\" content=\"{image}\">"));
            meta(format!("<meta name=\"twitter:image\" content=\"{image}\">"));
        }
        out
    }

    /// The path the page is served under, with a trailing slash (`/` or `/app/`), as `url:` continues it.
    fn page_path(&self) -> &str {
        &self.base
    }

    /// `manifest.webmanifest`.
    pub fn manifest(&self) -> String {
        let text = |s: &str| Value::String(s.to_string());
        let mut map = std::collections::BTreeMap::new();
        map.insert("name".into(), text(&self.name));
        map.insert("short_name".into(), text(&self.name));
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
                entry.insert("purpose".into(), text("any"));
                Value::Object(entry)
            })
            .collect();
        if !icons.is_empty() {
            map.insert("icons".into(), Value::Array(icons));
        }
        json::write(&Value::Object(map)) + "\n"
    }

    /// Writes the manifest and the icon files into `dist`, except a file `public/` already brought.
    pub fn write(&self, dist: &Path) -> Result<(), String> {
        let put = |name: &str, bytes: &[u8]| -> Result<(), String> {
            let to = dist.join(name);
            if to.exists() {
                return Ok(());
            }
            std::fs::write(&to, bytes).map_err(|e| format!("{}: {e}", to.display()))
        };
        put("manifest.webmanifest", self.manifest().as_bytes())?;
        match &self.source {
            IconSource::None => {}
            IconSource::Png(bytes) => {
                put("icon.png", bytes)?;
                if self.favicon_ico {
                    put("favicon.ico", &ico_of_png(bytes))?;
                }
            }
            IconSource::Pack(web) => copy_tree(web, dist, false)?,
        }
        Ok(())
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

/// A PNG as an ICO file (the container holds a PNG as it is, since Windows Vista): one image, at most 256 pixels.
fn ico_of_png(png: &[u8]) -> Vec<u8> {
    let (w, h) = png_size(png).unwrap_or((256, 256));
    // 256 is written as 0.
    let side = |n: u32| if n >= 256 { 0u8 } else { n as u8 };
    let mut out = Vec::with_capacity(22 + png.len());
    out.extend_from_slice(&[0, 0, 1, 0, 1, 0]);
    out.extend_from_slice(&[side(w), side(h), 0, 0, 1, 0, 32, 0]);
    out.extend_from_slice(&(png.len() as u32).to_le_bytes());
    out.extend_from_slice(&22u32.to_le_bytes());
    out.extend_from_slice(png);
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

    fn png(side: u32) -> Vec<u8> {
        let mut bytes = vec![0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13];
        bytes.extend_from_slice(b"IHDR");
        bytes.extend_from_slice(&side.to_be_bytes());
        bytes.extend_from_slice(&side.to_be_bytes());
        bytes.extend_from_slice(&[8, 6, 0, 0, 0, 0, 0, 0, 0]);
        bytes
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
        assert_eq!(
            site.page_theme.as_deref(),
            Some(r##"{"recipe":{"preset":"blue"},"bg":["#e3efff","#000f1e"],"fg":["#001d33","#e3efff"]}"##)
        );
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
    fn a_png_header_gives_its_size_and_an_ico_wraps_it() {
        assert_eq!(png_size(&png(192)), Some((192, 192)));
        assert_eq!(png_size(b"not a png at all, but long enough to be read"), None);
        let ico = ico_of_png(&png(32));
        assert_eq!(&ico[..6], &[0, 0, 1, 0, 1, 0]);
        assert_eq!((ico[6], ico[7]), (32, 32));
        assert_eq!(u32::from_le_bytes([ico[18], ico[19], ico[20], ico[21]]), 22);
        assert_eq!(&ico[22..], &png(32)[..]);
        // 256 pixels is written 0.
        assert_eq!(ico_of_png(&png(256))[6], 0);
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
        // No description, no canonical address, no image, no icon links.
        for absent in ["name=\"description\"", "canonical", "og:image", "rel=\"icon\"", "og:url"] {
            assert!(!plain.contains(absent), "{absent} in {plain}");
        }
        let mut site = Site::plain("Gemies <&>", "/app");
        site.description = Some("Create \"Gemies\".".into());
        site.url = Some("https://gemies.ai".into());
        site.icons =
            vec![Icon { file: "icon.png".into(), size: 512 }, Icon { file: "small.png".into(), size: 48 }];
        site.favicon_ico = true;
        let head = site.head();
        assert!(head.contains("content=\"Gemies &lt;&amp;&gt;\""), "{head}");
        assert!(head.contains("name=\"description\" content=\"Create &quot;Gemies&quot;.\""), "{head}");
        assert!(head.contains("<link rel=\"canonical\" href=\"https://gemies.ai/app/\">"), "{head}");
        assert!(head.contains("og:image\" content=\"https://gemies.ai/app/icon.png\""), "{head}");
        assert!(head.contains("<link rel=\"icon\" href=\"/app/favicon.ico\" sizes=\"any\">"), "{head}");
        assert!(head.contains("<link rel=\"apple-touch-icon\" href=\"/app/icon.png\">"), "{head}");
        assert!(head.contains("href=\"/app/manifest.webmanifest\""), "{head}");
    }

    #[test]
    fn the_manifest_lists_the_name_the_colours_and_the_icons() {
        let mut site = Site::plain("Gemies", "/");
        site.description = Some("A gemie".into());
        site.icons = vec![Icon { file: "icon.png".into(), size: 512 }];
        let manifest = json::parse(&site.manifest()).unwrap();
        assert_eq!(manifest.get("name").as_str(), Some("Gemies"));
        assert_eq!(manifest.get("start_url").as_str(), Some("/"));
        assert_eq!(manifest.get("display").as_str(), Some("standalone"));
        assert_eq!(manifest.get("theme_color").as_str(), Some("#ffffff"));
        let icons = manifest.get("icons").as_array();
        assert_eq!(icons[0].get("src").as_str(), Some("/icon.png"));
        assert_eq!(icons[0].get("sizes").as_str(), Some("512x512"));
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
}
