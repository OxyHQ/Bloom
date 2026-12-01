//! The Android resources of a Bloom app's manifest, written into a Gradle project's `res/`:
//! `AppSettings::android_launcher_icon`'s files, copied, written, or scaled from the app's PNGs
//! to each density's size. Every Android build of the app writes them through here: React
//! Native's (`bloomc`), the native host's (`bloom-native`) and a store release.

use bloom_lang::package::AndroidResource;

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

/// The PNG at `path` scaled to `size` pixels square: each output pixel the area-weighted mean of
/// the source pixels it covers, in premultiplied alpha (so a transparent edge does not darken).
pub fn scaled_png(path: &std::path::Path, size: u32) -> Result<Vec<u8>, String> {
    let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
    let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    decoder.set_transformations(png::Transformations::normalize_to_color8());
    let mut reader = decoder.read_info().map_err(|e| e.to_string())?;
    let mut buf = vec![0; reader.output_buffer_size().ok_or("the image is too large")?];
    let info = reader.next_frame(&mut buf).map_err(|e| e.to_string())?;
    let (w, h) = (info.width as usize, info.height as usize);
    let pixels = &buf[..info.buffer_size()];
    // The pixels as the transforms wrote them: a palette expanded (to RGB, or RGBA with its
    // transparency), sixteen bits to eight.
    let (color, _) = reader.output_color_type();
    // RGBA, premultiplied, as floats.
    let mut rgba = vec![0f32; w * h * 4];
    for i in 0..w * h {
        let (r, g, b, a) = match color {
            png::ColorType::Rgba => (pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2], pixels[i * 4 + 3]),
            png::ColorType::Rgb => (pixels[i * 3], pixels[i * 3 + 1], pixels[i * 3 + 2], 255),
            png::ColorType::GrayscaleAlpha => {
                (pixels[i * 2], pixels[i * 2], pixels[i * 2], pixels[i * 2 + 1])
            }
            png::ColorType::Grayscale => (pixels[i], pixels[i], pixels[i], 255),
            // `normalize_to_color8` expands a palette, so the output is never indexed.
            png::ColorType::Indexed => unreachable!("a palette is expanded by the transforms"),
        };
        let alpha = f32::from(a) / 255.0;
        rgba[i * 4] = f32::from(r) * alpha;
        rgba[i * 4 + 1] = f32::from(g) * alpha;
        rgba[i * 4 + 2] = f32::from(b) * alpha;
        rgba[i * 4 + 3] = f32::from(a);
    }
    let n = size as usize;
    // Rows first, then columns.
    let across = resample(&rgba, w, h, n, true);
    let out = resample(&across, n, h, n, false);
    let mut bytes = Vec::with_capacity(n * n * 4);
    let (pixels, _) = out.as_chunks::<4>();
    for &[r, g, b, a] in pixels {
        let un = if a > 0.0 { 255.0 / a } else { 0.0 };
        for channel in [r, g, b] {
            bytes.push((channel * un).round().clamp(0.0, 255.0) as u8);
        }
        bytes.push(a.round().clamp(0.0, 255.0) as u8);
    }
    let mut encoded = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut encoded, size, size);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.set_compression(png::Compression::High);
        let mut writer = encoder.write_header().map_err(|e| e.to_string())?;
        writer.write_image_data(&bytes).map_err(|e| e.to_string())?;
    }
    Ok(encoded)
}

/// `src` (`w` by `h`, four channels) resampled to `n` along one axis by area averaging.
fn resample(src: &[f32], w: usize, h: usize, n: usize, horizontal: bool) -> Vec<f32> {
    let (len, other) = if horizontal { (w, h) } else { (h, w) };
    let (ow, oh) = if horizontal { (n, h) } else { (w, n) };
    let mut out = vec![0f32; ow * oh * 4];
    let scale = len as f32 / n as f32;
    for o in 0..n {
        let start = o as f32 * scale;
        let end = start + scale;
        for k in 0..other {
            let mut acc = [0f32; 4];
            let mut weight = 0f32;
            let mut i = start.floor() as usize;
            while (i as f32) < end && i < len {
                let cover = (end.min(i as f32 + 1.0) - start.max(i as f32)).max(0.0);
                let at = if horizontal { (k * w + i) * 4 } else { (i * w + k) * 4 };
                for c in 0..4 {
                    acc[c] += src[at + c] * cover;
                }
                weight += cover;
                i += 1;
            }
            let at = if horizontal { (k * ow + o) * 4 } else { (o * ow + k) * 4 };
            for c in 0..4 {
                out[at + c] = if weight > 0.0 { acc[c] / weight } else { 0.0 };
            }
        }
    }
    out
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
