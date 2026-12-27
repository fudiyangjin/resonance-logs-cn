//! Bounded preflight of local GGUF v3 files. Do not map or load the weights
//! just to distinguish a Base variant from an incompatible model.

use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::Path;

use super::{F16_TRANSFORMER_FILE, TOKENIZER_FILE, VoiceError, VoiceModelSize, VoiceResult};

const MAX_HEADER: u64 = 16 << 20;
const BAD: &str = "invalid or unsupported Qwen3-TTS GGUF header";

pub(super) fn validate(path: &Path, size: VoiceModelSize, name: &str) -> VoiceResult<()> {
    let file = std::fs::File::open(path).map_err(|e| VoiceError::io_at("open", path, e))?;
    let len = file
        .metadata()
        .map_err(|e| VoiceError::io_at("inspect", path, e))?
        .len();
    let mut header = Vec::new();
    file.take(MAX_HEADER)
        .read_to_end(&mut header)
        .map_err(|e| VoiceError::io_at("read", path, e))?;
    check(&header, len, size, name)
        .map_err(|reason| VoiceError::Incompatible(format!("{name}: {reason}")))
}

type Parsed<T> = Result<T, &'static str>;

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn take(&mut self, length: u64) -> Parsed<&'a [u8]> {
        let (value, tail) = self
            .0
            .split_at_checked(length.try_into().map_err(|_| BAD)?)
            .ok_or(BAD)?;
        self.0 = tail;
        Ok(value)
    }

    fn u32(&mut self) -> Parsed<u32> {
        Ok(u32::from_le_bytes(
            self.take(4)?.try_into().map_err(|_| BAD)?,
        ))
    }

    fn u64(&mut self) -> Parsed<u64> {
        Ok(u64::from_le_bytes(
            self.take(8)?.try_into().map_err(|_| BAD)?,
        ))
    }

    fn text(&mut self) -> Parsed<&'a str> {
        let length = self.u64()?;
        std::str::from_utf8(self.take(length)?).map_err(|_| BAD)
    }

    fn skip(&mut self, kind: u32, count: u64) -> Parsed<()> {
        if count > 1_000_000 {
            return Err(BAD);
        }
        let width = match kind {
            0 | 1 | 7 => 1,
            2 | 3 => 2,
            4..=6 => 4,
            10..=12 => 8,
            8 => {
                for _ in 0..count {
                    let len = self.u64()?;
                    self.take(len)?;
                }
                return Ok(());
            }
            _ => return Err(BAD),
        };
        self.take(width * count)?;
        Ok(())
    }
}

fn check(header: &[u8], len: u64, size: VoiceModelSize, name: &str) -> Parsed<()> {
    let mut read = Reader(header);
    if read.take(4)? != b"GGUF" || read.u32()? != 3 {
        return Err(BAD);
    }
    let tensors = read.u64()?;
    let fields = read.u64()?;
    if !(1..=4096).contains(&tensors) || !(1..=2048).contains(&fields) {
        return Err(BAD);
    }
    let mut seen = HashSet::new();
    let mut text = HashMap::new();
    let mut numbers = HashMap::new();
    for _ in 0..fields {
        let key = read.text()?;
        if !seen.insert(key) {
            return Err(BAD);
        }
        match read.u32()? {
            4 => {
                numbers.insert(key, read.u32()?);
            }
            8 => {
                text.insert(key, read.text()?);
            }
            9 => {
                let kind = read.u32()?;
                let count = read.u64()?;
                read.skip(kind, count)?;
            }
            kind => read.skip(kind, 1)?,
        }
    }
    let h = match size {
        VoiceModelSize::Base06b => 1024,
        VoiceModelSize::Base17b => 2048,
    };
    let decoder = name == TOKENIZER_FILE;
    let architecture = if decoder {
        "qwen3-tts-tokenizer"
    } else {
        "qwen3-tts"
    };
    if text.get("general.architecture") != Some(&architecture) {
        return Err("wrong GGUF architecture");
    }
    let required: &[(&str, u32)] = if decoder {
        &[
            ("num_codebooks", 16),
            ("sample_rate", 24000),
            ("decoder.hidden_size", 512),
        ]
    } else {
        let large = size == VoiceModelSize::Base17b;
        let kind = text.get("qwen3-tts.model_type").copied();
        let variant = text.get("qwen3-tts.model_size").copied();
        // The original 0.6B converter did not emit a variant or a type.
        if (kind != Some("base") && (large || seen.contains("qwen3-tts.model_type")))
            || (variant != Some(if large { "1b7" } else { "0b6" })
                && (large || seen.contains("qwen3-tts.model_size")))
        {
            return Err("expected the selected Qwen3-TTS Base variant");
        }
        if large
            && (numbers.get("qwen3-tts.code_predictor.embedding_length") != Some(&1024)
                || numbers.get("qwen3-tts.code_predictor.feed_forward_length") != Some(&3072))
        {
            return Err("invalid 1.7B code predictor");
        }
        &[
            ("embedding_length", h),
            ("feed_forward_length", 3 * h),
            ("speaker_encoder.embedding_length", h),
            ("block_count", 28),
            ("num_code_groups", 16),
        ]
    };
    for (field, value) in required {
        if numbers.get(format!("{architecture}.{field}").as_str()) != Some(value) {
            return Err("incompatible GGUF dimensions");
        }
    }
    let file_type = if decoder || name == F16_TRANSFORMER_FILE {
        1
    } else {
        7
    };
    if numbers.get("general.file_type") != Some(&file_type) {
        return Err("wrong GGUF quantization");
    }

    let alignment = u64::from(*numbers.get("general.alignment").unwrap_or(&32));
    if !alignment.is_power_of_two() || alignment > 4096 {
        return Err(BAD);
    }
    let mut shapes = HashMap::new();
    let mut spans = Vec::new();
    for _ in 0..tensors {
        let tensor = read.text()?;
        let rank = read.u32()?;
        if !(1..=4).contains(&rank) || tensor.len() > 127 {
            return Err(BAD);
        }
        let mut dims = Vec::with_capacity(rank as usize);
        let mut elements = 1u64;
        for _ in 0..rank {
            let n = read.u64()?;
            if n == 0 {
                return Err(BAD);
            }
            dims.push(n);
            elements = elements.checked_mul(n).ok_or(BAD)?;
        }
        let bytes = match read.u32()? {
            0 => elements.checked_mul(4),                              // F32
            1 => elements.checked_mul(2),                              // F16
            8 if dims[0] % 32 == 0 => (elements / 32).checked_mul(34), // Q8_0
            _ => return Err("unsupported GGML tensor type"),
        }
        .ok_or(BAD)?;
        let offset = read.u64()?;
        if offset % alignment != 0 || shapes.insert(tensor, dims).is_some() {
            return Err(BAD);
        }
        spans.push((offset, offset.checked_add(bytes).ok_or(BAD)?));
    }
    let data_start = ((header.len() - read.0.len()) as u64).next_multiple_of(alignment);
    spans.sort_unstable();
    let mut end = 0;
    for (offset, limit) in spans {
        if offset < end || limit > len.saturating_sub(data_start) {
            return Err("invalid GGUF tensor extent");
        }
        end = limit;
    }
    let h = u64::from(h);
    let matches = |key, dims: &[u64]| shapes.get(key).map(Vec::as_slice) == Some(dims);
    let valid = if decoder {
        matches("tok_dec.dec.0.conv.weight", &[7, 1024, 1536])
            && matches("tok_dec.dec.6.conv.weight", &[7, 96, 1])
            && matches("tok_dec.vq_first.0.codebook", &[256, 2048])
    } else {
        matches("talker.codec_embd.weight", &[h, 3072])
            && matches("spk_enc.fc.weight", &[1, 3072, h])
            && matches("code_pred.codec_embd.0.weight", &[h, 2048])
            && matches("code_pred.lm_head.0.weight", &[1024, 2048])
            && if size == VoiceModelSize::Base17b {
                matches("code_pred.mtp_proj.weight", &[2048, 1024])
                    && matches("code_pred.mtp_proj.bias", &[1024])
            } else {
                !shapes.contains_key("code_pred.mtp_proj.weight")
            }
    };
    if !valid {
        return Err("missing or incompatible GGUF tensors");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn malformed_counts_and_truncated_headers_are_rejected() {
        for data in [
            b"".as_slice(),
            b"GGUF",
            b"GGUF\x03\0\0\0\xff\xff\xff\xff\xff\xff\xff\xff\x01\0\0\0\0\0\0\0",
        ] {
            assert!(
                check(
                    data,
                    u64::MAX,
                    VoiceModelSize::Base17b,
                    super::super::LARGE_TRANSFORMER
                )
                .is_err()
            );
        }
    }
}
