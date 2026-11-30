//! Deltas between two modules' bytes (docs/bloom-ir.mdx, "Deltas"): a patch's module against the
//! same module of the patch before it on the device, then compressed as a zstd frame.
//!
//! ```text
//! "BLD1"  32 bytes: the base's SHA-256   varint: the target's length   32 bytes: its SHA-256
//! ops:  0x01 COPY varint offset, varint length   (from the base)
//!       0x02 ADD  varint length, the bytes       (new)
//!       0x00 END
//! ```
//!
//! Varints are unsigned LEB128. The applier checks both hashes, every range and the length, so a
//! delta applied to the wrong base or cut short fails instead of making a module.

use crate::sha256;

const MAGIC: &[u8; 4] = b"BLD1";
/// The shortest match worth a `COPY` (shorter ones cost more than their bytes).
const MIN_MATCH: usize = 8;

fn varint(out: &mut Vec<u8>, mut v: u64) {
    loop {
        let b = (v & 0x7F) as u8;
        v >>= 7;
        if v == 0 {
            out.push(b);
            return;
        }
        out.push(b | 0x80);
    }
}

fn read_varint(b: &[u8], i: &mut usize) -> Result<u64, String> {
    let mut v = 0u64;
    for shift in (0..64).step_by(7) {
        let byte = *b.get(*i).ok_or("a delta cut short")?;
        *i += 1;
        v |= ((byte & 0x7F) as u64) << shift;
        if byte & 0x80 == 0 {
            return Ok(v);
        }
    }
    Err("a varint longer than 64 bits".into())
}

/// The delta that makes `target` from `base`.
pub fn diff(base: &[u8], target: &[u8]) -> Vec<u8> {
    let mut out = MAGIC.to_vec();
    out.extend_from_slice(&sha256::digest(base));
    varint(&mut out, target.len() as u64);
    out.extend_from_slice(&sha256::digest(target));
    // Every position of the base by its first 8 bytes (the last one seen wins: nearer matches
    // are as good, and the table stays one entry per key).
    let mut index: std::collections::HashMap<[u8; MIN_MATCH], Vec<usize>> = std::collections::HashMap::new();
    if base.len() >= MIN_MATCH {
        for i in 0..=base.len() - MIN_MATCH {
            let mut key = [0u8; MIN_MATCH];
            key.copy_from_slice(&base[i..i + MIN_MATCH]);
            let e = index.entry(key).or_default();
            if e.len() < 8 {
                e.push(i);
            }
        }
    }
    let mut pending: Vec<u8> = Vec::new();
    let flush = |out: &mut Vec<u8>, pending: &mut Vec<u8>| {
        if !pending.is_empty() {
            out.push(0x02);
            varint(out, pending.len() as u64);
            out.extend_from_slice(pending);
            pending.clear();
        }
    };
    let mut i = 0;
    while i < target.len() {
        let mut best = (0usize, 0usize);
        if i + MIN_MATCH <= target.len() {
            let mut key = [0u8; MIN_MATCH];
            key.copy_from_slice(&target[i..i + MIN_MATCH]);
            if let Some(starts) = index.get(&key) {
                for &s in starts {
                    let n = base[s..].iter().zip(&target[i..]).take_while(|(a, b)| a == b).count();
                    if n > best.1 {
                        best = (s, n);
                    }
                }
            }
        }
        if best.1 >= MIN_MATCH {
            flush(&mut out, &mut pending);
            out.push(0x01);
            varint(&mut out, best.0 as u64);
            varint(&mut out, best.1 as u64);
            i += best.1;
        } else {
            pending.push(target[i]);
            i += 1;
        }
    }
    flush(&mut out, &mut pending);
    out.push(0x00);
    out
}

/// The target `delta` makes from `base`.
pub fn apply(base: &[u8], delta: &[u8]) -> Result<Vec<u8>, String> {
    if delta.len() < 4 + 32 || &delta[..4] != MAGIC {
        return Err("not a Bloom delta".into());
    }
    if delta[4..36] != sha256::digest(base) {
        return Err("the delta is against another base".into());
    }
    let mut i = 36;
    let len = read_varint(delta, &mut i)? as usize;
    let want: [u8; 32] =
        delta.get(i..i + 32).ok_or("a delta cut short")?.try_into().map_err(|_| "a delta cut short")?;
    i += 32;
    let mut out = Vec::with_capacity(len.min(1 << 26));
    loop {
        let op = *delta.get(i).ok_or("a delta cut short")?;
        i += 1;
        match op {
            0x00 => break,
            0x01 => {
                let off = read_varint(delta, &mut i)? as usize;
                let n = read_varint(delta, &mut i)? as usize;
                let src =
                    off.checked_add(n).and_then(|end| base.get(off..end)).ok_or("a copy outside the base")?;
                out.extend_from_slice(src);
            }
            0x02 => {
                let n = read_varint(delta, &mut i)? as usize;
                let src = i.checked_add(n).and_then(|end| delta.get(i..end)).ok_or("a delta cut short")?;
                out.extend_from_slice(src);
                i += n;
            }
            _ => return Err(format!("delta op {op}")),
        }
        if out.len() > len {
            return Err("a delta longer than its target".into());
        }
    }
    if i != delta.len() {
        return Err("bytes after the delta's end".into());
    }
    if out.len() != len || sha256::digest(&out) != want {
        return Err("the delta did not make its target".into());
    }
    Ok(out)
}

/// `bytes` as one zstd frame.
pub fn compress(bytes: &[u8]) -> Vec<u8> {
    ruzstd::encoding::compress_to_vec(bytes, ruzstd::encoding::CompressionLevel::Fastest)
}

/// The bytes of one zstd frame, at most `limit` of them.
pub fn decompress(frame: &[u8], limit: usize) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let mut decoder = ruzstd::decoding::StreamingDecoder::new(frame).map_err(|e| format!("zstd: {e}"))?;
    let mut out = Vec::new();
    (&mut decoder).take(limit as u64 + 1).read_to_end(&mut out).map_err(|e| format!("zstd: {e}"))?;
    if out.len() > limit {
        return Err(format!("a zstd frame of more than {limit} bytes"));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_delta_round_trips_and_is_small_for_a_small_change() {
        let base: Vec<u8> = (0..4000u32).flat_map(|i| i.wrapping_mul(2654435761).to_le_bytes()).collect();
        let mut target = base.clone();
        target[1000] ^= 0xFF;
        target.splice(2000..2000, b"inserted".iter().copied());
        target.truncate(15_000);
        let d = diff(&base, &target);
        assert_eq!(apply(&base, &d).unwrap(), target);
        assert!(d.len() < 200, "{} bytes", d.len());
    }

    #[test]
    fn a_delta_refuses_another_base_and_a_cut() {
        let base = b"0123456789abcdef0123456789abcdef".to_vec();
        let target = b"0123456789abcdefXYZ0123456789abcdef".to_vec();
        let d = diff(&base, &target);
        assert!(apply(b"another base", &d).unwrap_err().contains("another base"));
        assert!(apply(&base, &d[..d.len() - 1]).is_err());
        let mut bad = d.clone();
        let last = bad.len() - 2;
        bad[last] ^= 1;
        assert!(apply(&base, &bad).is_err());
    }

    #[test]
    fn zstd_round_trips() {
        let data: Vec<u8> = b"Bloom IR ".iter().cycle().take(10_000).copied().collect();
        let z = compress(&data);
        assert!(z.len() < data.len() / 10);
        assert_eq!(decompress(&z, data.len()).unwrap(), data);
        assert!(decompress(&z, 100).is_err());
    }
}
