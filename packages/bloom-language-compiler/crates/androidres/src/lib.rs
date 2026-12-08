//! The Android resources of a Bloom app's manifest, written into a Gradle project's `res/`:
//! `AppSettings::android_launcher_icon`'s files, copied, written, or scaled from the app's PNGs
//! to each density's size. Every Android build of the app writes them through here: React
//! Native's (`bloomc`), the native host's (`bloom-native`) and a store release. The pixel work
//! (`Raster`: decode, scale, lay one picture over another, encode) is shared with the web
//! build's favicon set.

mod raster;

use bloom_lang::package::AndroidResource;
pub use raster::Raster;

/// Writes `files` (`AppSettings::android_launcher_icon`) under an Android project's `res`,
/// reading the package's images from `root`.
pub fn write_android_resources(
    files: &[(String, AndroidResource)],
    root: &std::path::Path,
    res: &std::path::Path,
) -> Result<(), String> {
    for (path, source) in files {
        let to = res.join(path);
        if let Some(parent) = to.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
        }
        match source {
            AndroidResource::Copy(from) => {
                let from = root.join(from);
                std::fs::copy(&from, &to).map_err(|e| format!("the app icon {}: {e}", from.display()))?;
            }
            AndroidResource::Scaled { from, size } => {
                let from = root.join(from);
                let bytes =
                    scaled_png(&from, *size).map_err(|e| format!("the app icon {}: {e}", from.display()))?;
                std::fs::write(&to, bytes).map_err(|e| format!("{}: {e}", to.display()))?;
            }
            AndroidResource::Text(text) => {
                std::fs::write(&to, text).map_err(|e| format!("{}: {e}", to.display()))?;
            }
        }
    }
    Ok(())
}

/// The PNG at `path` scaled to `size` pixels square (see [`Raster::scaled`]).
pub fn scaled_png(path: &std::path::Path, size: u32) -> Result<Vec<u8>, String> {
    let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
    Raster::decode(&bytes)?.scaled(size).to_png()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A paletted PNG (`size`² of one opaque red entry and one transparent entry, halves).
    fn indexed(size: u32) -> Vec<u8> {
        let mut out = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut out, size, size);
            encoder.set_color(png::ColorType::Indexed);
            encoder.set_depth(png::BitDepth::Eight);
            encoder.set_palette(vec![255, 0, 0, 0, 0, 0]);
            encoder.set_trns(vec![255, 0]);
            let mut writer = encoder.write_header().expect("header");
            let pixels: Vec<u8> =
                (0..size * size).map(|i| if (i % size) < size / 2 { 0 } else { 1 }).collect();
            writer.write_image_data(&pixels).expect("pixels");
        }
        out
    }

    #[test]
    fn a_paletted_png_is_scaled_to_rgba_in_premultiplied_alpha() {
        let dir = std::env::temp_dir().join(format!("bloom-android-res-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("dir");
        let path = dir.join("icon.png");
        std::fs::write(&path, indexed(64)).expect("png");
        let bytes = scaled_png(&path, 16).expect("scaled");
        let _ = std::fs::remove_dir_all(&dir);
        let mut reader = png::Decoder::new(std::io::Cursor::new(bytes)).read_info().expect("read");
        let mut buf = vec![0; reader.output_buffer_size().expect("size")];
        let info = reader.next_frame(&mut buf).expect("frame");
        assert_eq!((info.width, info.height, info.color_type), (16, 16, png::ColorType::Rgba));
        // The left half stays opaque red, the right half clear; the transparent half did not
        // darken the red edge (premultiplied).
        assert_eq!(&buf[0..4], &[255, 0, 0, 255]);
        assert_eq!(buf[15 * 4 + 3], 0);
        assert_eq!(&buf[7 * 4..7 * 4 + 4], &[255, 0, 0, 255]);
    }

    #[test]
    fn the_files_are_copied_written_and_scaled_under_res() {
        let dir = std::env::temp_dir().join(format!("bloom-android-res-w-{}", std::process::id()));
        let root = dir.join("app");
        std::fs::create_dir_all(&root).expect("root");
        std::fs::write(root.join("icon.png"), indexed(32)).expect("png");
        let files = vec![
            (
                "mipmap-mdpi/ic_launcher.png".to_string(),
                AndroidResource::Scaled { from: "icon.png".into(), size: 48 },
            ),
            ("mipmap-xxxhdpi/raw.png".to_string(), AndroidResource::Copy("icon.png".into())),
            ("values/c.xml".to_string(), AndroidResource::Text("<resources/>".into())),
        ];
        let res = dir.join("res");
        write_android_resources(&files, &root, &res).expect("written");
        let ok = res.join("mipmap-mdpi/ic_launcher.png").is_file()
            && res.join("mipmap-xxxhdpi/raw.png").is_file()
            && std::fs::read_to_string(res.join("values/c.xml")).unwrap_or_default() == "<resources/>";
        let missing = write_android_resources(
            &[("x.png".to_string(), AndroidResource::Copy("none.png".into()))],
            &root,
            &res,
        );
        let _ = std::fs::remove_dir_all(&dir);
        assert!(ok);
        assert!(missing.is_err_and(|e| e.contains("the app icon")));
    }
}
