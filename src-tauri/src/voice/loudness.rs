//! One gain per generated utterance. Imported recordings, references, and
//! existing catalog assets never pass through this module.

use std::borrow::Cow;
use std::fs::File;
use std::io::{BufWriter, Read};
use std::path::{Path, PathBuf};

use ebur128::{EbuR128, Mode};

use super::audio::{self, WavInfo};
use super::audio_policy::generation::*;
use super::error::{VoiceError, VoiceResult};
use super::import::{self, IMPORT_SAMPLE_RATE as RATE};

#[derive(Debug, Clone, Copy)]
struct Levels {
    integrated: Option<f64>,
    peak_dbtp: f64,
}

impl Levels {
    fn gain_db(self) -> f64 {
        let loudness_gain = self.integrated.map_or(0.0, |lufs| {
            (TARGET_LUFS - lufs).clamp(MIN_GAIN_DB, MAX_GAIN_DB)
        });
        loudness_gain.min(MAX_PEAK_DBTP - self.peak_dbtp)
    }
}

fn meter_error(error: ebur128::Error) -> VoiceError {
    VoiceError::validation("audio", format!("loudness analysis failed: {error}"))
}

fn measure(samples: &[i16]) -> VoiceResult<Levels> {
    let mut meter = EbuR128::new(1, RATE, Mode::I | Mode::TRUE_PEAK).map_err(meter_error)?;
    meter.add_frames_i16(samples).map_err(meter_error)?;
    let integrated = if samples.len() >= BLOCK_SAMPLES {
        let lufs = meter.loudness_global().map_err(meter_error)?;
        lufs.is_finite().then_some(lufs)
    } else {
        None
    };
    // Drain the 12-tap 4x interpolator so the last intersample peak counts.
    // The padding participates in neither the loudness measurement nor the WAV.
    meter.add_frames_i16(&[0; 12]).map_err(meter_error)?;
    let peak = meter.true_peak(0).map_err(meter_error)?;
    if !peak.is_finite() || peak < 0.0 {
        return Err(VoiceError::validation("audio", "invalid true peak"));
    }
    Ok(Levels {
        integrated,
        peak_dbtp: if peak > 0.0 {
            20.0 * peak.log10()
        } else {
            f64::NEG_INFINITY
        },
    })
}

/// Input is mono PCM16 at 24 kHz. Keep a zero-gain clip byte-identical.
pub(super) fn normalize(samples: &[i16]) -> VoiceResult<Cow<'_, [i16]>> {
    if samples.is_empty() || samples.len() > MAX_SAMPLES {
        return Err(VoiceError::validation(
            "audio",
            "invalid generated sample count",
        ));
    }
    let mut gain_db = measure(samples)?.gain_db();
    if gain_db == 0.0 {
        return Ok(Cow::Borrowed(samples));
    }
    // Cover sub-LSB overshoots after rounding. Always render from the original
    // samples so a second pass never compounds quantization noise.
    for _ in 0..2 {
        let scale = 10_f64.powf(gain_db / 20.0);
        let output: Vec<i16> = samples
            .iter()
            .map(|&sample| (f64::from(sample) * scale).round() as i16)
            .collect();
        let after = measure(&output)?;
        if after.peak_dbtp <= MAX_PEAK_DBTP {
            return Ok(Cow::Owned(output));
        }
        gain_db -= after.peak_dbtp - MAX_PEAK_DBTP + 0.001;
    }
    Err(VoiceError::validation(
        "audio",
        "true peak exceeds the output limit",
    ))
}

pub(super) fn staging_path(path: &Path) -> PathBuf {
    let mut staging = path.as_os_str().to_owned();
    staging.push(".tmp");
    staging.into()
}

// Both the v4 sidecar and our writer emit a fixed 44-byte PCM header. Reject
// other containers here instead of letting claimed chunk sizes drive allocation.
fn read_local_pcm(path: &Path) -> VoiceResult<Vec<i16>> {
    let mut file = File::open(path).map_err(|e| VoiceError::io_at("open", path, e))?;
    let mut header = [0u8; 44];
    file.read_exact(&mut header)
        .map_err(|e| VoiceError::io_at("read", path, e))?;
    let u16_at = |i: usize| u16::from_le_bytes([header[i], header[i + 1]]);
    let u32_at = |i: usize| u32::from_le_bytes(header[i..i + 4].try_into().unwrap());
    let bytes = u32_at(40) as usize;
    if &header[..4] != b"RIFF"
        || &header[8..16] != b"WAVEfmt "
        || u32_at(16) != 16
        || u16_at(20) != 1
        || u16_at(22) != 1
        || u32_at(24) != RATE
        || u32_at(28) != RATE * 2
        || u16_at(32) != 2
        || u16_at(34) != 16
        || &header[36..40] != b"data"
        || !bytes.is_multiple_of(2)
        || !(MIN_LOCAL_SAMPLES..=MAX_SAMPLES).contains(&(bytes / 2))
        || u32_at(4) as usize != bytes + 36
    {
        return Err(VoiceError::validation(
            "audio",
            "expected a 24 kHz mono PCM16 sidecar WAV",
        ));
    }
    let mut pcm = Vec::with_capacity(bytes + 1);
    file.take(bytes as u64 + 1)
        .read_to_end(&mut pcm)
        .map_err(|e| VoiceError::io_at("read", path, e))?;
    if pcm.len() != bytes {
        return Err(VoiceError::validation(
            "audio",
            "invalid sidecar WAV length",
        ));
    }
    Ok(pcm
        .chunks_exact(2)
        .map(|pair| i16::from_le_bytes([pair[0], pair[1]]))
        .collect())
}

/// Only called for a newly generated path owned by GenerationArtifactsGuard.
/// It removes both the WAV and its staging file on failure or cancellation.
pub(super) fn normalize_local(path: &Path) -> VoiceResult<WavInfo> {
    let original = read_local_pcm(path)?;
    if let Cow::Owned(samples) = normalize(&original)? {
        let tmp = staging_path(path);
        let file = File::create_new(&tmp).map_err(|e| VoiceError::io_at("create", &tmp, e))?;
        import::write_pcm16(&mut BufWriter::new(file), &samples, RATE, |e| {
            VoiceError::io_at("write", &tmp, e)
        })?;
        if read_local_pcm(&tmp)? != samples {
            return Err(VoiceError::validation(
                "audio",
                "staged WAV did not round-trip",
            ));
        }
        std::fs::rename(&tmp, path).map_err(|e| VoiceError::io_at("replace", path, e))?;
    }
    audio::read_wav_info(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sine(count: usize, amplitude: f64) -> Vec<i16> {
        (0..count)
            .map(|i| {
                let phase = std::f64::consts::TAU * i as f64 / 24.0;
                (amplitude * phase.sin()).round() as i16
            })
            .collect()
    }

    fn assert_peak_and_len(input: &[i16]) -> Vec<i16> {
        let result = normalize(input).unwrap();
        assert_eq!(result.len(), input.len());
        assert!(measure(&result).unwrap().peak_dbtp <= MAX_PEAK_DBTP);
        result.into_owned()
    }

    #[test]
    fn gain_limits_and_peak_priority() {
        for (lufs, peak_dbtp, expected) in [
            (Some(-24.0), -8.0, 6.0),
            (Some(-30.0), -15.0, 10.0),
            (Some(-18.0), -3.0, 0.0),
            (Some(-20.0), -1.5, 0.0),
            (Some(-26.0), -2.0, 0.5),
            (Some(-7.0), -1.0, -8.0),
            (Some(-8.0), 8.0, -9.5),
            (None, -0.5, -1.0),
        ] {
            assert_eq!(
                Levels {
                    integrated: lufs,
                    peak_dbtp
                }
                .gain_db(),
                expected
            );
        }
    }

    #[test]
    fn first_complete_block_controls_loudness_without_changing_length() {
        assert!(normalize(&[]).is_err());
        for count in [3840, 9599, 9600, 9601] {
            let input = sine(count, 3000.);
            let result = assert_peak_and_len(&input);
            if count < BLOCK_SAMPLES {
                assert_eq!(result, input);
            } else {
                assert!((measure(&result).unwrap().integrated.unwrap() - TARGET_LUFS).abs() < 0.05);
                assert_ne!(result, input);
            }
        }
    }

    #[test]
    fn silence_and_inaudible_signal_are_not_boosted() {
        for value in [0, 1, -1] {
            let samples = vec![value; BLOCK_SAMPLES];
            assert_eq!(measure(&samples).unwrap().integrated, None);
            assert!(matches!(normalize(&samples).unwrap(), Cow::Borrowed(_)));
        }
    }

    #[test]
    fn peak_limited_short_clip_and_intersample_overshoot_at_end() {
        for tail in [&[i16::MIN][..], &[i16::MAX], &[25_000, 25_000]] {
            let mut samples = vec![0; 3840];
            samples[3840 - tail.len()..].copy_from_slice(tail);
            assert!(measure(&samples).unwrap().peak_dbtp > MAX_PEAK_DBTP);
            let result = assert_peak_and_len(&samples);
            assert_ne!(result, samples);
            assert!(result[..3840 - tail.len()].iter().all(|&v| v == 0));
        }
    }

    #[test]
    fn one_linear_gain_preserves_pauses_and_respects_caps() {
        let mut samples = sine(24_000, 400.);
        for range in [0..1500, 7000..14000, 20000..24000] {
            samples[range].fill(0);
        }
        let result = assert_peak_and_len(&samples);
        let scale = 10_f64.powf(MAX_GAIN_DB / 20.);
        for (&before, after) in samples.iter().zip(result) {
            assert_eq!(after, (f64::from(before) * scale).round() as i16);
        }
        samples[15_000] = i16::MAX;
        let result = assert_peak_and_len(&samples);
        assert!(result[15_000] < 28_000);
    }

    #[test]
    fn local_writer_rejects_invalid_pcm_and_accepts_a_two_frame_clip() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("语音.wav");
        let input = sine(3840, 31000.);
        import::write_pcm16_wav(&path, &input, RATE).unwrap();
        let info = normalize_local(&path).unwrap();
        assert_eq!(info.duration_sec, 0.16);
        assert_eq!(info.sample_rate, RATE);
        assert_eq!(read_local_pcm(&path).unwrap(), assert_peak_and_len(&input));
        assert!(!staging_path(&path).exists());
        let bytes = std::fs::read(&path).unwrap();
        for offset in [0, 4, 8, 12, 16, 20, 22, 24, 28, 32, 34, 36, 40] {
            let mut broken = bytes.clone();
            broken[offset] ^= 1;
            std::fs::write(&path, &broken).unwrap();
            assert!(normalize_local(&path).is_err(), "offset {offset}");
            assert_eq!(std::fs::read(&path).unwrap(), broken);
        }
        for length in [35, bytes.len() - 2, bytes.len() + 2] {
            let mut broken = bytes.clone();
            broken.resize(length, 0);
            std::fs::write(&path, broken).unwrap();
            assert!(normalize_local(&path).is_err());
        }
        for count in [MIN_LOCAL_SAMPLES - 1, MAX_SAMPLES + 1] {
            import::write_pcm16_wav(&path, &vec![0; count], RATE).unwrap();
            assert!(normalize_local(&path).is_err());
        }
    }

    #[test]
    #[ignore = "reads twelve local Qwen3-TTS samples and normalizes copies"]
    fn real_generated_samples() {
        let root = std::env::var_os("QWEN3_TTS_SAMPLE_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                Path::new(env!("CARGO_MANIFEST_DIR")).join("native/qwen3-tts/.cache/samples")
            });
        let dir = tempfile::tempdir().unwrap();
        for size in ["0.6", "1.7"] {
            for locale in ["zh-CN-1", "en-US-2", "ja-JP-3"] {
                for seed in [42, 123] {
                    let name = format!("{size}-{locale}-{seed}.wav");
                    let clip = dir.path().join(&name);
                    std::fs::copy(root.join(&name), &clip).unwrap();
                    let original = read_local_pcm(&clip).unwrap();
                    let before = measure(&original).unwrap();
                    let start = std::time::Instant::now();
                    let info = normalize_local(&clip).unwrap();
                    let elapsed_ms = start.elapsed().as_millis();
                    let processed = read_local_pcm(&clip).unwrap();
                    let after = measure(&processed).unwrap();
                    assert_eq!(info.sample_rate, RATE);
                    assert_eq!(processed.len(), original.len());
                    assert!(after.peak_dbtp <= MAX_PEAK_DBTP);
                    let initial = before.integrated.unwrap();
                    let adjusted = after.integrated.unwrap();
                    println!(
                        "{name} LUFS {initial:.2} -> {adjusted:.2}, dBTP {:.2} -> {:.2}, gain {:.2} dB, {elapsed_ms} ms",
                        before.peak_dbtp,
                        after.peak_dbtp,
                        before.gain_db()
                    );
                    assert!((adjusted - initial - before.gain_db()).abs() < 0.5);
                }
            }
        }
    }

    #[test]
    #[ignore = "requires 20 original Sidecar WAVs in QWEN3_TTS_MIX_SAMPLE_DIR"]
    fn real_announcement_overlap() {
        let root = std::env::var_os("QWEN3_TTS_MIX_SAMPLE_DIR").expect("sample folder");
        super::mix_regression::verify(Path::new(&root));
    }
}

#[cfg(test)]
#[path = "mix_regression.rs"]
mod mix_regression;
