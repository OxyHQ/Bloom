//! A QR code, for `bloom run go` to print (ADR 0005, D4): byte mode, error correction level L,
//! versions 1 to 10 (up to 271 bytes). Written here because the workspace takes no new crates.
//!
//! The encoder follows ISO/IEC 18004: the data and its Reed-Solomon codewords interleaved by block,
//! placed in the zigzag around the function patterns, the mask of the lowest penalty, then the format
//! (and, from version 7, version) information.

/// Data codewords, error correction codewords per block, blocks (of the shorter size, then of the
/// longer one, one codeword more), by version 1 to 10 at level L.
const VERSIONS: [(usize, usize, usize, usize); 10] = [
    (19, 7, 1, 0),
    (34, 10, 1, 0),
    (55, 15, 1, 0),
    (80, 20, 1, 0),
    (108, 26, 1, 0),
    (136, 18, 2, 0),
    (156, 20, 2, 0),
    (194, 24, 2, 0),
    (232, 30, 2, 0),
    (274, 18, 2, 2),
];

/// Where the alignment patterns' centres lie, by version 2 to 10.
const ALIGNMENT: [&[usize]; 10] = [
    &[],
    &[6, 18],
    &[6, 22],
    &[6, 26],
    &[6, 30],
    &[6, 34],
    &[6, 22, 38],
    &[6, 24, 42],
    &[6, 26, 46],
    &[6, 28, 50],
];

/// The most bytes a code holds.
pub const MAX_BYTES: usize = 271;

/// A code's modules, `true` for dark.
pub struct Code {
    pub size: usize,
    pub modules: Vec<Vec<bool>>,
}

struct Gf {
    exp: [u8; 512],
    log: [u8; 256],
}

impl Gf {
    fn new() -> Gf {
        let mut exp = [0u8; 512];
        let mut log = [0u8; 256];
        let mut x: u32 = 1;
        for (i, slot) in exp.iter_mut().enumerate().take(255) {
            *slot = x as u8;
            log[x as usize] = i as u8;
            x <<= 1;
            if x & 0x100 != 0 {
                x ^= 0x11D;
            }
        }
        for i in 255..512 {
            exp[i] = exp[i - 255];
        }
        Gf { exp, log }
    }

    fn mul(&self, a: u8, b: u8) -> u8 {
        if a == 0 || b == 0 {
            0
        } else {
            self.exp[self.log[a as usize] as usize + self.log[b as usize] as usize]
        }
    }

    /// The generator polynomial of degree `n`, highest power first, without its leading 1.
    fn generator(&self, n: usize) -> Vec<u8> {
        let mut poly = vec![0u8; n];
        poly[n - 1] = 1;
        let mut root = 1u8;
        for _ in 0..n {
            for j in 0..n {
                poly[j] = self.mul(poly[j], root);
                if j + 1 < n {
                    poly[j] ^= poly[j + 1];
                }
            }
            root = self.mul(root, 2);
        }
        poly
    }

    /// The `n` error correction codewords of `data`.
    fn remainder(&self, data: &[u8], n: usize) -> Vec<u8> {
        let generator = self.generator(n);
        let mut result = vec![0u8; n];
        for &byte in data {
            let factor = byte ^ result[0];
            result.remove(0);
            result.push(0);
            for (r, g) in result.iter_mut().zip(&generator) {
                *r ^= self.mul(*g, factor);
            }
        }
        result
    }
}

/// The smallest version that holds `len` bytes, and its data codeword capacity.
fn version_for(len: usize) -> Option<usize> {
    (1..=10).find(|&v| {
        let count_bits = if v <= 9 { 8 } else { 16 };
        (4 + count_bits + 8 * len).div_ceil(8) <= VERSIONS[v - 1].0
    })
}

fn push_bits(bits: &mut Vec<bool>, value: u32, count: usize) {
    for i in (0..count).rev() {
        bits.push((value >> i) & 1 == 1);
    }
}

/// The data codewords of `bytes` at `version`: mode, count, bytes, terminator and padding.
fn data_codewords(bytes: &[u8], version: usize) -> Vec<u8> {
    let capacity = VERSIONS[version - 1].0;
    let mut bits: Vec<bool> = Vec::new();
    push_bits(&mut bits, 0b0100, 4);
    push_bits(&mut bits, bytes.len() as u32, if version <= 9 { 8 } else { 16 });
    for &b in bytes {
        push_bits(&mut bits, b as u32, 8);
    }
    let terminator = (capacity * 8 - bits.len()).min(4);
    push_bits(&mut bits, 0, terminator);
    while !bits.len().is_multiple_of(8) {
        bits.push(false);
    }
    let mut out: Vec<u8> = bits.chunks(8).map(|c| c.iter().fold(0u8, |a, &b| (a << 1) | b as u8)).collect();
    let mut pad = 0xECu8;
    while out.len() < capacity {
        out.push(pad);
        pad = if pad == 0xEC { 0x11 } else { 0xEC };
    }
    out
}

/// The data and error correction codewords of `data`, interleaved by block.
fn interleave(gf: &Gf, data: &[u8], version: usize) -> Vec<u8> {
    let (_, ec, short_blocks, long_blocks) = VERSIONS[version - 1];
    let blocks = short_blocks + long_blocks;
    let short_len = data.len() / blocks;
    let mut data_blocks: Vec<&[u8]> = Vec::new();
    let mut at = 0;
    for i in 0..blocks {
        let len = if i < short_blocks { short_len } else { short_len + 1 };
        data_blocks.push(&data[at..at + len]);
        at += len;
    }
    let ec_blocks: Vec<Vec<u8>> = data_blocks.iter().map(|b| gf.remainder(b, ec)).collect();
    let mut out = Vec::new();
    for i in 0..=short_len {
        for b in &data_blocks {
            if i < b.len() {
                out.push(b[i]);
            }
        }
    }
    for i in 0..ec {
        for b in &ec_blocks {
            out.push(b[i]);
        }
    }
    out
}

struct Grid {
    size: usize,
    dark: Vec<Vec<bool>>,
    function: Vec<Vec<bool>>,
}

impl Grid {
    fn new(size: usize) -> Grid {
        Grid { size, dark: vec![vec![false; size]; size], function: vec![vec![false; size]; size] }
    }

    fn set(&mut self, x: usize, y: usize, dark: bool) {
        self.dark[y][x] = dark;
        self.function[y][x] = true;
    }

    fn finder(&mut self, cx: i32, cy: i32) {
        for dy in -4..=4i32 {
            for dx in -4..=4i32 {
                let (x, y) = (cx + dx, cy + dy);
                if x < 0 || y < 0 || x >= self.size as i32 || y >= self.size as i32 {
                    continue;
                }
                let distance = dx.abs().max(dy.abs());
                self.set(x as usize, y as usize, distance != 2 && distance != 4);
            }
        }
    }

    fn alignment(&mut self, cx: usize, cy: usize) {
        for dy in -2..=2i32 {
            for dx in -2..=2i32 {
                let dark = dx.abs().max(dy.abs()) != 1;
                self.set((cx as i32 + dx) as usize, (cy as i32 + dy) as usize, dark);
            }
        }
    }

    fn format(&mut self, mask: usize) {
        let data = (0b01 << 3) | mask as u32;
        let mut rem = data;
        for _ in 0..10 {
            rem = (rem << 1) ^ ((rem >> 9) * 0x537);
        }
        let bits = ((data << 10) | rem) ^ 0x5412;
        let bit = |i: usize| (bits >> i) & 1 == 1;
        let size = self.size;
        for i in 0..=5 {
            self.set(8, i, bit(i));
        }
        self.set(8, 7, bit(6));
        self.set(8, 8, bit(7));
        self.set(7, 8, bit(8));
        for i in 9..15 {
            self.set(14 - i, 8, bit(i));
        }
        for i in 0..8 {
            self.set(size - 1 - i, 8, bit(i));
        }
        for i in 8..15 {
            self.set(8, size - 15 + i, bit(i));
        }
        self.set(8, size - 8, true);
    }

    fn version_info(&mut self, version: usize) {
        if version < 7 {
            return;
        }
        let mut rem = version as u32;
        for _ in 0..12 {
            rem = (rem << 1) ^ ((rem >> 11) * 0x1F25);
        }
        let bits = ((version as u32) << 12) | rem;
        for i in 0..18 {
            let dark = (bits >> i) & 1 == 1;
            let a = self.size - 11 + i % 3;
            let b = i / 3;
            self.set(a, b, dark);
            self.set(b, a, dark);
        }
    }

    /// Writes `codewords` in the zigzag, skipping the function modules.
    fn place(&mut self, codewords: &[u8]) {
        let size = self.size;
        let mut i = 0;
        let mut right = size as i32 - 1;
        while right >= 1 {
            if right == 6 {
                right = 5;
            }
            for vert in 0..size {
                for j in 0..2 {
                    let x = (right - j) as usize;
                    let upward = ((right + 1) & 2) == 0;
                    let y = if upward { size - 1 - vert } else { vert };
                    if !self.function[y][x] && i < codewords.len() * 8 {
                        self.dark[y][x] = (codewords[i >> 3] >> (7 - (i & 7))) & 1 == 1;
                        i += 1;
                    }
                }
            }
            right -= 2;
        }
    }

    fn apply_mask(&mut self, mask: usize) {
        for y in 0..self.size {
            for x in 0..self.size {
                let invert = match mask {
                    0 => (x + y) % 2 == 0,
                    1 => y % 2 == 0,
                    2 => x % 3 == 0,
                    3 => (x + y) % 3 == 0,
                    4 => (x / 3 + y / 2) % 2 == 0,
                    5 => x * y % 2 + x * y % 3 == 0,
                    6 => (x * y % 2 + x * y % 3) % 2 == 0,
                    _ => ((x + y) % 2 + x * y % 3) % 2 == 0,
                };
                if invert && !self.function[y][x] {
                    self.dark[y][x] = !self.dark[y][x];
                }
            }
        }
    }

    /// The four penalty rules of the standard: runs, 2x2 blocks, finder-like patterns and balance.
    fn penalty(&self) -> u32 {
        let size = self.size;
        let mut score = 0u32;
        let line_runs = |get: &dyn Fn(usize) -> bool| -> u32 {
            let mut points = 0;
            let mut run = 1;
            for i in 1..size {
                if get(i) == get(i - 1) {
                    run += 1;
                } else {
                    if run >= 5 {
                        points += 3 + (run - 5);
                    }
                    run = 1;
                }
            }
            if run >= 5 {
                points += 3 + (run - 5);
            }
            points
        };
        let finder_like = |get: &dyn Fn(usize) -> bool| -> u32 {
            let pattern = [true, false, true, true, true, false, true];
            let mut points = 0;
            for start in 0..size.saturating_sub(6) {
                if !(0..7).all(|k| get(start + k) == pattern[k]) {
                    continue;
                }
                let before = start >= 4 && (start - 4..start).all(|k| !get(k));
                let after = start + 11 <= size && (start + 7..start + 11).all(|k| !get(k));
                if before || after {
                    points += 40;
                }
            }
            points
        };
        for i in 0..size {
            score += line_runs(&|k| self.dark[i][k]) + line_runs(&|k| self.dark[k][i]);
            score += finder_like(&|k| self.dark[i][k]) + finder_like(&|k| self.dark[k][i]);
        }
        for y in 0..size - 1 {
            for x in 0..size - 1 {
                let c = self.dark[y][x];
                if c == self.dark[y][x + 1] && c == self.dark[y + 1][x] && c == self.dark[y + 1][x + 1] {
                    score += 3;
                }
            }
        }
        let dark = self.dark.iter().flatten().filter(|&&d| d).count();
        let total = size * size;
        let percent = dark * 100 / total;
        let deviation = percent.abs_diff(50);
        score + (deviation / 5) as u32 * 10
    }
}

fn build(codewords: &[u8], version: usize, mask: usize) -> Grid {
    let size = 17 + 4 * version;
    let mut grid = Grid::new(size);
    for i in 0..size {
        grid.set(6, i, i % 2 == 0);
        grid.set(i, 6, i % 2 == 0);
    }
    grid.finder(3, 3);
    grid.finder(size as i32 - 4, 3);
    grid.finder(3, size as i32 - 4);
    let positions = ALIGNMENT[version - 1];
    let last = positions.len().saturating_sub(1);
    for (i, &cy) in positions.iter().enumerate() {
        for (j, &cx) in positions.iter().enumerate() {
            if (i == 0 && j == 0) || (i == 0 && j == last) || (i == last && j == 0) {
                continue;
            }
            grid.alignment(cx, cy);
        }
    }
    grid.format(0);
    grid.version_info(version);
    grid.place(codewords);
    grid.apply_mask(mask);
    grid.format(mask);
    grid
}

/// The QR code of `bytes`, or why it does not fit.
pub fn encode(bytes: &[u8]) -> Result<Code, String> {
    encode_with(bytes, None)
}

/// [`encode`] with `mask` (0 to 7) forced, for the tests that read every mask back.
pub fn encode_with(bytes: &[u8], mask: Option<usize>) -> Result<Code, String> {
    let version = version_for(bytes.len())
        .ok_or(format!("{} bytes do not fit a QR code here (the most is {MAX_BYTES})", bytes.len()))?;
    let gf = Gf::new();
    let codewords = interleave(&gf, &data_codewords(bytes, version), version);
    let best = match mask {
        Some(m) if m < 8 => m,
        _ => {
            (0..8).map(|mask| (build(&codewords, version, mask).penalty(), mask)).min().map_or(0, |(_, m)| m)
        }
    };
    let grid = build(&codewords, version, best);
    Ok(Code { size: grid.size, modules: grid.dark })
}

/// The quiet zone around the code, in modules, which a scanner needs to find its edges.
const QUIET: usize = 4;

/// The code as terminal text, two rows of modules per line (the half blocks `▀`, `▄` and `█`) with a
/// four-module quiet zone.
///
/// With `color` the code is black on white whatever the terminal's own colours are (a dark theme
/// or a light one), the one thing a scanner needs. Without it (no colour: `NO_COLOR`, a pipe) there
/// is no escape sequence and the dark modules are the ink of the terminal's foreground: right on a
/// light background, inverted on a dark one, which phone cameras read too.
pub fn render(code: &Code, color: bool) -> String {
    let total = code.size + 2 * QUIET;
    let dark = |x: usize, y: usize| {
        x >= QUIET
            && y >= QUIET
            && x < QUIET + code.size
            && y < QUIET + code.size
            && code.modules[y - QUIET][x - QUIET]
    };
    let mut out = String::new();
    for y in (0..total).step_by(2) {
        if color {
            out.push_str("\x1b[30;47m");
        }
        for x in 0..total {
            let (top, bottom) = (dark(x, y), y + 1 < total && dark(x, y + 1));
            out.push(match (top, bottom) {
                (true, true) => '█',
                (true, false) => '▀',
                (false, true) => '▄',
                (false, false) => ' ',
            });
        }
        if color {
            out.push_str("\x1b[0m");
        }
        out.push('\n');
    }
    out
}

/// The columns a rendered code takes.
pub fn columns(code: &Code) -> usize {
    code.size + 2 * QUIET
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_smallest_version_that_fits_is_chosen() {
        assert_eq!(version_for(0), Some(1));
        assert_eq!(version_for(17), Some(1));
        assert_eq!(version_for(18), Some(2));
        assert_eq!(version_for(MAX_BYTES), Some(10));
        assert_eq!(version_for(MAX_BYTES + 1), None);
    }

    #[test]
    fn the_size_follows_the_version() {
        assert_eq!(encode(b"hi").unwrap().size, 21);
        assert_eq!(encode(&[b'a'; 18]).unwrap().size, 25);
        assert_eq!(encode(&[b'a'; 200]).unwrap().size, 17 + 4 * 9);
        assert!(encode(&[b'a'; MAX_BYTES + 1]).is_err());
    }

    #[test]
    fn a_codeword_is_a_multiple_of_the_generator() {
        let gf = Gf::new();
        for n in [7, 10, 18, 30] {
            let data: Vec<u8> = (0..40u32).map(|i| (i * 37 + 11) as u8).collect();
            let mut word = data.clone();
            word.extend(gf.remainder(&data, n));
            for root in 0..n {
                let x = gf.exp[root];
                let mut sum = 0u8;
                for &c in &word {
                    sum = gf.mul(sum, x) ^ c;
                }
                assert_eq!(sum, 0, "n={n} root={root}");
            }
        }
    }

    #[test]
    fn the_finders_and_timing_are_drawn() {
        let code = encode(b"bloomgo://192.168.0.2:4040/abc#def").unwrap();
        let m = &code.modules;
        for (x0, y0) in [(0, 0), (code.size - 7, 0), (0, code.size - 7)] {
            for d in 0..7 {
                assert!(m[y0][x0 + d] && m[y0 + 6][x0 + d] && m[y0 + d][x0] && m[y0 + d][x0 + 6]);
            }
            assert!(m[y0 + 3][x0 + 3]);
            assert!(!m[y0 + 1][x0 + 1]);
        }
        for (i, row) in m.iter().enumerate().take(code.size - 8).skip(8) {
            assert_eq!(m[6][i], i % 2 == 0);
            assert_eq!(row[6], i % 2 == 0);
        }
    }

    #[test]
    fn the_format_information_is_a_valid_bch_codeword() {
        let code = encode(b"hello").unwrap();
        let mut bits = 0u32;
        for (i, row) in code.modules.iter().enumerate().take(6) {
            bits |= (row[8] as u32) << i;
        }
        bits |= (code.modules[7][8] as u32) << 6;
        bits |= (code.modules[8][8] as u32) << 7;
        bits |= (code.modules[8][7] as u32) << 8;
        for i in 9..15 {
            bits |= (code.modules[8][14 - i] as u32) << i;
        }
        let word = bits ^ 0x5412;
        let mut rem = word;
        for i in (10..15).rev() {
            if (rem >> i) & 1 == 1 {
                rem ^= 0x537 << (i - 10);
            }
        }
        assert_eq!(rem, 0);
        assert_eq!(word >> 13, 0b01, "level L");
    }

    #[test]
    fn rendering_has_one_line_per_two_rows() {
        let code = encode(b"hi").unwrap();
        let text = render(&code, true);
        assert_eq!(text.lines().count(), (code.size + 8).div_ceil(2));
        assert_eq!(render(&code, false).lines().count(), text.lines().count());
    }
}
