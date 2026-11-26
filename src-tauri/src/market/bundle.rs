//! Converting between a share bundle file and what the server stores: the
//! bundle with its clips and fonts removed (gzip), plus one blob per clip.
//! Pure functions; the HTTP side is in `client.rs`.

use std::collections::BTreeMap;
use std::io::{Read, Write};

use base64::Engine as _;
use serde_json::Value;
use sha2::{Digest, Sha256};

use super::error::{MarketError, code};

pub const BUNDLE_KIND: &str = "resonance-logs-share";
pub const MEDIA_BUNDLE: &str = "application/vnd.rl-share+gzip";
pub const MEDIA_AUDIO: &str = "audio/wav";
/// Screenshots of public shares and their thumbnails (the window encodes them).
pub const MEDIA_IMAGE: &str = "image/webp";
/// Audio a version may carry (the server enforces the same limit).
pub const MAX_AUDIO_PER_VERSION: u64 = 30 * 1024 * 1024;
/// A downloaded bundle never inflates beyond this (the server accepts 1 MiB).
const MAX_BUNDLE_RAW: u64 = 2 * 1024 * 1024;

#[must_use]
pub fn sha256_hex(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

/// A bundle ready for upload.
#[derive(Debug)]
pub struct Stripped {
    pub gz: Vec<u8>,
    pub sha: String,
    /// One per distinct clip, with its sha256.
    pub clips: Vec<(String, Vec<u8>)>,
    pub audio_bytes: u64,
}

fn invalid(message: &str) -> MarketError {
    MarketError::local(code::INVALID_BUNDLE, message)
}

/// Removes the clips' bytes (uploaded as blobs) and the font files (share
/// codes carry font names only), then compresses what is left.
///
/// # Errors
/// [`code::INVALID_BUNDLE`] for anything but a share bundle,
/// [`code::AUDIO_MISMATCH`] when a clip does not match its recorded hash,
/// [`code::AUDIO_QUOTA`] past [`MAX_AUDIO_PER_VERSION`].
pub fn strip(bundle_json: &str) -> Result<Stripped, MarketError> {
    let mut bundle: Value =
        serde_json::from_str(bundle_json).map_err(|e| invalid(&e.to_string()))?;
    let object = bundle
        .as_object_mut()
        .ok_or_else(|| invalid("not an object"))?;
    if object.get("kind").and_then(Value::as_str) != Some(BUNDLE_KIND) {
        return Err(invalid("not a share bundle"));
    }
    object.insert("fonts".into(), Value::Array(Vec::new()));
    let mut clips: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    if let Some(assets) = object.get_mut("assets").and_then(Value::as_array_mut) {
        for asset in assets {
            let asset = asset
                .as_object_mut()
                .ok_or_else(|| invalid("asset is not an object"))?;
            let data = asset
                .get("data")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(data.trim())
                .map_err(|_| invalid("asset data is not base64"))?;
            let recorded = asset
                .get("sha256")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let sha = sha256_hex(&bytes);
            if bytes.is_empty() || sha != recorded {
                let id = asset.get("id").and_then(Value::as_str).unwrap_or_default();
                return Err(MarketError::local(
                    code::AUDIO_MISMATCH,
                    format!("clip {id} does not match its hash"),
                ));
            }
            clips.entry(sha).or_insert(bytes);
            asset.insert("data".into(), Value::String(String::new()));
        }
    }
    let audio_bytes: u64 = clips.values().map(|b| b.len() as u64).sum();
    if audio_bytes > MAX_AUDIO_PER_VERSION {
        return Err(MarketError::local(
            code::AUDIO_QUOTA,
            format!("{audio_bytes} bytes of audio; at most {MAX_AUDIO_PER_VERSION}"),
        ));
    }
    let json = serde_json::to_vec(&bundle).map_err(|e| invalid(&e.to_string()))?;
    let mut encoder = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::best());
    encoder
        .write_all(&json)
        .and_then(|()| encoder.finish())
        .map(|gz| Stripped {
            sha: sha256_hex(&gz),
            gz,
            clips: clips.into_iter().collect(),
            audio_bytes,
        })
        .map_err(|e| MarketError::local(code::INTERNAL, e.to_string()))
}

/// Inflates a downloaded bundle (bounded) and checks it is a share bundle.
/// It comes back as the server stores it: clips keep their hash and size
/// but no bytes, and fonts are names only.
///
/// # Errors
/// [`code::CORRUPT_DOWNLOAD`] when it is not a gzip share bundle.
pub fn unpack(gz: &[u8]) -> Result<String, MarketError> {
    let corrupt = |message: String| MarketError::local(code::CORRUPT_DOWNLOAD, message);
    let mut raw = Vec::new();
    flate2::read::GzDecoder::new(gz)
        .take(MAX_BUNDLE_RAW + 1)
        .read_to_end(&mut raw)
        .map_err(|e| corrupt(e.to_string()))?;
    if raw.len() as u64 > MAX_BUNDLE_RAW {
        return Err(corrupt("bundle too large".into()));
    }
    let text = String::from_utf8(raw).map_err(|e| corrupt(e.to_string()))?;
    let bundle: Value = serde_json::from_str(&text).map_err(|e| corrupt(e.to_string()))?;
    if bundle.get("kind").and_then(Value::as_str) != Some(BUNDLE_KIND) {
        return Err(corrupt("not a share bundle".into()));
    }
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn clip(seed: u8) -> Vec<u8> {
        let mut bytes = b"RIFF\0\0\0\0WAVE".to_vec();
        bytes.extend((0..200u16).map(|i| (i as u8).wrapping_mul(seed)));
        bytes
    }

    fn bundle(clips: &[Vec<u8>]) -> Value {
        let assets: Vec<Value> = clips
            .iter()
            .enumerate()
            .map(|(i, bytes)| {
                json!({
                    "id": format!("c{i}"),
                    "type": "audio/wav",
                    "sha256": sha256_hex(bytes),
                    "bytes": bytes.len(),
                    "data": base64::engine::general_purpose::STANDARD.encode(bytes),
                })
            })
            .collect();
        json!({
            "kind": BUNDLE_KIND,
            "format": 1,
            "items": [{ "kind": "dbm.skill", "v": 1, "key": "1", "data": { "alias": "撞球" } }],
            "assets": assets,
            "fonts": [{ "id": "f", "name": "站酷", "dataUrl": "data:font/ttf;base64,AAAA" }],
        })
    }

    #[test]
    fn strip_then_unpack_keeps_everything_but_bytes_and_fonts() {
        let a = clip(3);
        let b = clip(7);
        // The same clip twice uploads once.
        let original = bundle(&[a.clone(), b.clone(), a.clone()]);
        let stripped = strip(&original.to_string()).unwrap();
        assert_eq!(stripped.clips.len(), 2);
        assert_eq!(stripped.audio_bytes, (a.len() + b.len()) as u64);
        assert_eq!(stripped.sha, sha256_hex(&stripped.gz));
        let shas: Vec<&str> = stripped.clips.iter().map(|(sha, _)| sha.as_str()).collect();
        assert!(shas.contains(&sha256_hex(&a).as_str()));

        let opened: Value = serde_json::from_str(&unpack(&stripped.gz).unwrap()).unwrap();
        let mut expected = original;
        expected["fonts"] = json!([]);
        for asset in expected["assets"].as_array_mut().unwrap() {
            asset["data"] = json!("");
        }
        assert_eq!(opened, expected);
    }

    #[test]
    fn strip_rejects_tampered_clips_and_other_files() {
        let mut tampered = bundle(&[clip(3)]);
        tampered["assets"][0]["sha256"] = json!("0".repeat(64));
        assert!(
            strip(&tampered.to_string())
                .unwrap_err()
                .is(code::AUDIO_MISMATCH)
        );

        let legacy = json!({ "kind": "resonance-logs-loadout", "version": 2 });
        assert!(
            strip(&legacy.to_string())
                .unwrap_err()
                .is(code::INVALID_BUNDLE)
        );
        assert!(strip("not json").unwrap_err().is(code::INVALID_BUNDLE));
    }

    #[test]
    fn unpack_is_bounded() {
        let big = json!({ "kind": BUNDLE_KIND, "pad": "x".repeat(3 * 1024 * 1024) });
        let mut encoder = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
        encoder.write_all(big.to_string().as_bytes()).unwrap();
        let gz = encoder.finish().unwrap();
        assert!(unpack(&gz).unwrap_err().is(code::CORRUPT_DOWNLOAD));
        assert!(unpack(b"plain").unwrap_err().is(code::CORRUPT_DOWNLOAD));
    }
}
