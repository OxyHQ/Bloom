//! Pixels: decode a PNG, scale it, lay one picture over another, encode a PNG. What every icon
//! Bloom writes from an app's PNGs goes through here: Android's launcher densities
//! (`write_android_resources`) and the web's favicon set (`bloomc`'s `site`).
//!
//! The pixels are premultiplied RGBA floats, so a transparent edge never darkens what it is
//! scaled into and a layer lies over another by one addition.

/// A picture: `width` by `height` pixels, four premultiplied channels (0..=255) each.
#[derive(Debug, Clone, PartialEq)]
pub struct Raster {
    width: usize,
    height: usize,
    pixels: Vec<f32>,
}

impl Raster {
    /// The PNG in `bytes`, of any colour type and depth.
    pub fn decode(bytes: &[u8]) -> Result<Raster, String> {
        let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
        decoder.set_transformations(png::Transformations::normalize_to_color8());
        let mut reader = decoder.read_info().map_err(|e| e.to_string())?;
        let mut buf = vec![0; reader.output_buffer_size().ok_or("the image is too large")?];
        let info = reader.next_frame(&mut buf).map_err(|e| e.to_string())?;
        let (width, height) = (info.width as usize, info.height as usize);
        let source = &buf[..info.buffer_size()];
        // The pixels as the transforms wrote them: a palette expanded (to RGB, or RGBA with its
        // transparency), sixteen bits to eight.
        let (color, _) = reader.output_color_type();
        let mut pixels = vec![0f32; width * height * 4];
        for i in 0..width * height {
            let (r, g, b, a) = match color {
                png::ColorType::Rgba => {
                    (source[i * 4], source[i * 4 + 1], source[i * 4 + 2], source[i * 4 + 3])
                }
                png::ColorType::Rgb => (source[i * 3], source[i * 3 + 1], source[i * 3 + 2], 255),
                png::ColorType::GrayscaleAlpha => {
                    (source[i * 2], source[i * 2], source[i * 2], source[i * 2 + 1])
                }
                png::ColorType::Grayscale => (source[i], source[i], source[i], 255),
                // `normalize_to_color8` expands a palette, so the output is never indexed.
                png::ColorType::Indexed => unreachable!("a palette is expanded by the transforms"),
            };
            let alpha = f32::from(a) / 255.0;
            pixels[i * 4] = f32::from(r) * alpha;
            pixels[i * 4 + 1] = f32::from(g) * alpha;
            pixels[i * 4 + 2] = f32::from(b) * alpha;
            pixels[i * 4 + 3] = f32::from(a);
        }
        Ok(Raster { width, height, pixels })
    }

    /// `size` pixels square of one opaque colour.
    pub fn solid(size: u32, [r, g, b]: [u8; 3]) -> Raster {
        let n = size as usize;
        let pixel = [f32::from(r), f32::from(g), f32::from(b), 255.0];
        Raster { width: n, height: n, pixels: pixel.repeat(n * n) }
    }

    pub fn size(&self) -> (u32, u32) {
        (self.width as u32, self.height as u32)
    }

    /// This picture scaled to `size` pixels square. Smaller: each output pixel is the
    /// area-weighted mean of the source pixels it covers. Larger: bilinear, so an enlarged layer
    /// is smooth and not blocks.
    pub fn scaled(&self, size: u32) -> Raster {
        self.zoomed(size, 1.0)
    }

    /// The central `window` (0 to 1) of this picture, as wide and as high, scaled to `size` pixels
    /// square as [`Raster::scaled`] does: `1.0` is all of it, `0.5` its middle half.
    pub fn zoomed(&self, size: u32, window: f32) -> Raster {
        let n = size as usize;
        let across = resample(&self.pixels, self.width, self.height, n, window, Axis::Across);
        let pixels = resample(&across, n, self.height, n, window, Axis::Down);
        Raster { width: n, height: n, pixels }
    }

    /// `top` laid over this picture (the same size): Porter-Duff "over".
    pub fn over(&mut self, top: &Raster) {
        assert_eq!((self.width, self.height), (top.width, top.height), "layers of one size");
        let (below, _) = self.pixels.as_chunks_mut::<4>();
        let (above, _) = top.pixels.as_chunks::<4>();
        for (below, above) in below.iter_mut().zip(above) {
            let keep = 1.0 - above[3] / 255.0;
            for c in 0..4 {
                below[c] = above[c] + below[c] * keep;
            }
        }
    }

    /// This picture as an RGBA PNG.
    pub fn to_png(&self) -> Result<Vec<u8>, String> {
        let mut bytes = Vec::with_capacity(self.width * self.height * 4);
        let (pixels, _) = self.pixels.as_chunks::<4>();
        for &[r, g, b, a] in pixels {
            let un = if a > 0.0 { 255.0 / a } else { 0.0 };
            for channel in [r, g, b] {
                bytes.push((channel * un).round().clamp(0.0, 255.0) as u8);
            }
            bytes.push(a.round().clamp(0.0, 255.0) as u8);
        }
        let mut encoded = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut encoded, self.width as u32, self.height as u32);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            encoder.set_compression(png::Compression::High);
            let mut writer = encoder.write_header().map_err(|e| e.to_string())?;
            writer.write_image_data(&bytes).map_err(|e| e.to_string())?;
        }
        Ok(encoded)
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Axis {
    Across,
    Down,
}

/// For each of `n` output positions along an axis, the source pixels and their weights (summing
/// to 1), the output showing the central `window` of the axis's `len` source pixels.
fn taps(len: usize, n: usize, window: f32) -> Vec<Vec<(usize, f32)>> {
    let scale = len as f32 * window / n as f32;
    let offset = len as f32 * (1.0 - window) / 2.0;
    (0..n)
        .map(|o| {
            if scale < 1.0 {
                // Enlarging: the two source pixels around this output pixel's centre.
                let centre = ((o as f32 + 0.5) * scale - 0.5 + offset).clamp(0.0, (len - 1) as f32);
                let first = centre.floor() as usize;
                let next = (first + 1).min(len - 1);
                let t = centre - first as f32;
                vec![(first, 1.0 - t), (next, t)]
            } else {
                // Reducing: every source pixel the output pixel covers, by how much of it.
                let (start, end) = (o as f32 * scale + offset, (o + 1) as f32 * scale + offset);
                let covered: Vec<(usize, f32)> = (start.floor() as usize..len)
                    .take_while(|&i| (i as f32) < end)
                    .map(|i| (i, (end.min(i as f32 + 1.0) - start.max(i as f32)).max(0.0)))
                    .collect();
                let total: f32 = covered.iter().map(|(_, w)| w).sum();
                covered.into_iter().map(|(i, w)| (i, w / total)).collect()
            }
        })
        .collect()
}

/// `src` (`w` by `h`, four channels) resampled to `n` along one axis, showing the central `window` of it.
fn resample(src: &[f32], w: usize, h: usize, n: usize, window: f32, axis: Axis) -> Vec<f32> {
    let across = axis == Axis::Across;
    let (len, other) = if across { (w, h) } else { (h, w) };
    let (ow, oh) = if across { (n, h) } else { (w, n) };
    let mut out = vec![0f32; ow * oh * 4];
    for (o, taps) in taps(len, n, window).iter().enumerate() {
        for k in 0..other {
            let to = if across { (k * ow + o) * 4 } else { (o * ow + k) * 4 };
            for &(i, weight) in taps {
                let from = if across { (k * w + i) * 4 } else { (i * w + k) * 4 };
                for c in 0..4 {
                    out[to + c] += src[from + c] * weight;
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `size`² RGBA pixels as a PNG.
    fn rgba(size: u32, pixel: impl Fn(u32, u32) -> [u8; 4]) -> Vec<u8> {
        let mut out = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut out, size, size);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().expect("header");
            let data: Vec<u8> = (0..size * size).flat_map(|i| pixel(i % size, i / size)).collect();
            writer.write_image_data(&data).expect("pixels");
        }
        out
    }

    fn pixels(png: &[u8]) -> (u32, Vec<u8>) {
        let mut reader = png::Decoder::new(std::io::Cursor::new(png)).read_info().expect("read");
        let mut buf = vec![0; reader.output_buffer_size().expect("size")];
        let info = reader.next_frame(&mut buf).expect("frame");
        assert_eq!((info.width, info.color_type), (info.height, png::ColorType::Rgba));
        (info.width, buf)
    }

    #[test]
    fn a_reduction_averages_the_pixels_it_covers_and_keeps_the_mean() {
        // A checkerboard of black and white pixels is mid grey, at any size it is reduced to.
        let source = rgba(64, |x, y| if (x + y) % 2 == 0 { [0, 0, 0, 255] } else { [255, 255, 255, 255] });
        for size in [32, 16, 7, 1] {
            let (side, buf) = pixels(&Raster::decode(&source).unwrap().scaled(size).to_png().unwrap());
            assert_eq!(side, size);
            for pixel in buf.chunks(4) {
                assert!(pixel[..3].iter().all(|&c| (126..=129).contains(&c)), "{size}: {pixel:?}");
                assert_eq!(pixel[3], 255);
            }
        }
    }

    #[test]
    fn an_enlargement_is_smooth_and_stays_inside_the_source_colours() {
        // Two columns, black then white, enlarged: a gradient between them, never outside 0..=255.
        let source = rgba(2, |x, _| if x == 0 { [0, 0, 0, 255] } else { [255, 255, 255, 255] });
        let (side, buf) = pixels(&Raster::decode(&source).unwrap().scaled(8).to_png().unwrap());
        assert_eq!(side, 8);
        let row: Vec<u8> = (0..8).map(|x| buf[x * 4]).collect();
        assert_eq!(row[0], 0);
        assert_eq!(row[7], 255);
        assert!(row.windows(2).all(|w| w[0] <= w[1]), "{row:?}");
        assert!(row[1..7].iter().any(|&c| c > 0 && c < 255), "a gradient, not blocks: {row:?}");
    }

    #[test]
    fn a_window_shows_the_middle_of_the_picture_scaled_to_the_size() {
        // A 8x8 picture whose middle 4x4 is white: its central half scaled to 4 is all white, all of it is white in the middle only.
        let source =
            rgba(
                8,
                |x, y| if (2..6).contains(&x) && (2..6).contains(&y) { [255; 4] } else { [0, 0, 0, 255] },
            );
        let raster = Raster::decode(&source).unwrap();
        let (_, whole) = pixels(&raster.scaled(4).to_png().unwrap());
        assert_eq!(whole[0], 0, "the corner of the whole picture is black");
        let (side, middle) = pixels(&raster.zoomed(4, 0.5).to_png().unwrap());
        assert_eq!(side, 4);
        assert!(middle.iter().all(|&c| c == 255), "{middle:?}");
        // A window of all of it is the picture scaled.
        assert_eq!(raster.zoomed(4, 1.0), raster.scaled(4));
    }

    #[test]
    fn a_layer_lies_over_another_in_premultiplied_alpha() {
        // A half-transparent red square over an opaque blue one: purple, fully opaque.
        let red = Raster::decode(&rgba(4, |_, _| [255, 0, 0, 128])).unwrap();
        let mut blue = Raster::solid(4, [0, 0, 255]);
        blue.over(&red);
        let (_, buf) = pixels(&blue.to_png().unwrap());
        assert_eq!(buf[3], 255);
        assert!(
            (127..=129).contains(&buf[0]) && buf[1] == 0 && (126..=128).contains(&buf[2]),
            "{:?}",
            &buf[..4]
        );
        // A transparent layer changes nothing.
        let mut same = Raster::solid(4, [1, 2, 3]);
        same.over(&Raster::decode(&rgba(4, |_, _| [9, 9, 9, 0])).unwrap());
        assert_eq!(same, Raster::solid(4, [1, 2, 3]));
    }
}
