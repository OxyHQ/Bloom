//! The page a preset paints before any script runs (`App(colorPreset:)`): its background and text in each scheme, from Bloom's theme engine
//! (`preset_pages.generated.rs`, written by `packages/bloom-language/scripts/dom/generate.ts`).

include!("preset_pages.generated.rs");

/// A preset's page: the light and dark background, the light and dark text, each `#rrggbb`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PresetPage {
    pub background: [&'static str; 2],
    pub text: [&'static str; 2],
}

/// The engine's name of a preset written as the token (`forestFire`) or the name (`forest-fire`).
pub fn name_of(written: &str) -> Option<&'static str> {
    let mut kebab = String::new();
    for c in written.chars() {
        if c.is_ascii_uppercase() {
            kebab.push('-');
            kebab.push(c.to_ascii_lowercase());
        } else {
            kebab.push(c);
        }
    }
    PRESET_PAGES.iter().map(|(name, _)| *name).find(|name| *name == written || *name == kebab)
}

/// The page of a preset by its engine name.
pub fn page(name: &str) -> Option<PresetPage> {
    PRESET_PAGES
        .iter()
        .find(|(n, _)| *n == name)
        .map(|(_, [bl, bd, tl, td])| PresetPage { background: [bl, bd], text: [tl, td] })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_preset_is_known_by_its_token_or_its_name() {
        assert_eq!(name_of("blue"), Some("blue"));
        assert_eq!(name_of("forestFire"), Some("forest-fire"));
        assert_eq!(name_of("forest-fire"), Some("forest-fire"));
        assert_eq!(name_of("nowhere"), None);
    }

    /// The pages are the engine's, measured on Mention's web: `blue` is #e3efff in light and #000f1e in dark.
    #[test]
    fn the_page_of_a_preset_is_the_engines() {
        let blue = page("blue").unwrap();
        assert_eq!(blue.background, ["#e3efff", "#000f1e"]);
        assert_eq!(blue.text, ["#001d33", "#e3efff"]);
        assert_eq!(page("gemies").unwrap().background, ["#d5f8c6", "#001200"]);
        assert_eq!(PRESET_PAGES.len(), 65);
    }
}
