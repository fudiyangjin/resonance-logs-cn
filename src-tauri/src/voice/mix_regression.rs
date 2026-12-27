//! Offline acceptance test for the device-format mono output. The countdown
//! phrases here are long utterances; player.rs exercises the game's short digits.

use std::path::Path;

use ebur128::{EbuR128, Mode};
use rodio::{ChannelCount, SampleRate, buffer::SamplesBuffer, source::UniformSourceIterator};
use sha2::{Digest, Sha256};

use super::super::mix::VoiceMix;
use super::{MAX_PEAK_DBTP, RATE, TARGET_LUFS, measure, normalize, read_local_pcm};

const MONO: ChannelCount = ChannelCount::MIN;
const RATES: [u32; 3] = [24_000, 44_100, 48_000];

// Original Sidecar WAVs, hashed as name + file bytes in model/seed/phrase order.
// The golden values are integrated LUFS of the previous 1.75x mixer's *float*
// output, including device resampling. Rows follow the same order, columns RATES.
const CORPUS_SHA256: &str = "3fc72619f606acabe5914a15f9d2954f786ed2b3f9954db6394f58abb3f59eb9";
const BASELINE_LUFS: [[f64; 3]; 20] = [
    [-13.13924, -13.25269, -13.22662],
    [-13.49612, -13.99615, -13.87364],
    [-13.13924, -13.50975, -13.42783],
    [-13.56745, -13.74311, -13.71720],
    [-13.19012, -13.37493, -13.34451],
    [-13.14422, -13.34561, -13.30987],
    [-15.88570, -16.07846, -16.02291],
    [-13.14401, -13.82017, -13.65836],
    [-13.30870, -13.45024, -13.43548],
    [-13.14789, -13.34061, -13.30669],
    [-13.13924, -13.31324, -13.28270],
    [-15.20734, -15.47426, -15.40276],
    [-13.13923, -13.60884, -13.49983],
    [-17.24593, -17.43804, -17.40597],
    [-13.13952, -13.24295, -13.21476],
    [-13.15408, -13.35293, -13.31754],
    [-16.05209, -16.47279, -16.38306],
    [-13.14034, -13.32704, -13.24499],
    [-16.36565, -16.29501, -16.52462],
    [-13.14650, -13.37076, -13.32929],
];

struct Clip {
    name: String,
    source: SamplesBuffer,
    baseline: [f64; 3],
}

fn corpus(root: &Path) -> Vec<Clip> {
    let mut clips = Vec::new();
    let mut digest = Sha256::new();
    let mut reached = 0;
    for size in ["0.6", "1.7"] {
        for seed in [42, 123] {
            for phrase in 1..=5 {
                let name = format!("{size}-{phrase}-{seed}.wav");
                let path = root.join(&name);
                let raw = read_local_pcm(&path).unwrap_or_else(|e| panic!("{name}: {e:?}"));
                digest.update(name.as_bytes());
                digest.update(std::fs::read(path).unwrap());

                let samples = normalize(&raw).unwrap();
                assert_eq!(samples.len(), raw.len());
                let levels = measure(&samples).unwrap();
                assert!(levels.peak_dbtp <= MAX_PEAK_DBTP, "{name}: {levels:?}");
                let lufs = levels.integrated.unwrap();
                reached += usize::from((lufs - TARGET_LUFS).abs() <= 0.5);
                let pcm = samples
                    .iter()
                    .map(|&x| f32::from(x) / 32768.0)
                    .collect::<Vec<_>>();
                clips.push(Clip {
                    name,
                    source: SamplesBuffer::new(MONO, SampleRate::new(RATE).unwrap(), pcm),
                    baseline: BASELINE_LUFS[clips.len()],
                });
            }
        }
    }
    assert_eq!(
        hex::encode(digest.finalize()),
        CORPUS_SHA256,
        "wrong Sidecar WAV corpus"
    );
    assert_eq!(clips.len(), BASELINE_LUFS.len());
    assert_eq!(reached, 15, "five of the original files are peak-limited");
    clips
}

struct Playback {
    name: String,
    sample_peak: f32,
    true_peak: f64,
    loss_lu: Option<f64>,
    reductions: (u64, u64),
}

fn inspect(
    name: String,
    hz: u32,
    samples: &[f32],
    baseline: Option<f64>,
    mix: &VoiceMix,
) -> Playback {
    let mut sample_peak = 0.0_f32;
    for (frame, &x) in samples.iter().enumerate() {
        assert!(x.abs() <= 1.0, "{name} @ {hz} frame {frame}: sample={x}");
        sample_peak = sample_peak.max(x.abs());
    }
    let mut mode = Mode::TRUE_PEAK;
    if baseline.is_some() {
        mode |= Mode::I;
    }
    let mut meter = EbuR128::new(1, hz, mode).unwrap();
    meter.add_frames_f32(samples).unwrap();
    let loss_lu = baseline.map(|old| old - meter.loudness_global().unwrap());
    // Measure the entire stream, including both transitions and the final
    // interpolated samples. Never quantize or saturate before measuring.
    meter.add_frames_f32(&[0.0; 12]).unwrap();
    let true_peak = meter.true_peak(0).unwrap();
    assert!(true_peak.is_finite() && true_peak > 0.0, "{name} @ {hz}");
    Playback {
        name,
        sample_peak,
        true_peak,
        loss_lu,
        reductions: mix.peak_reductions(),
    }
}

fn play_group(clips: &[Clip], rate_index: usize) -> Vec<Playback> {
    let hz = RATES[rate_index];
    let rate = SampleRate::new(hz).unwrap();
    let mut results = Vec::new();
    let mut solo = Vec::new();
    for (index, clip) in clips.iter().enumerate() {
        let (tracks, mut mix) = VoiceMix::new(MONO, rate);
        let track = if index == 3 {
            &tracks.digit
        } else {
            &tracks.cue
        };
        assert!(tracks.start(track, clip.source.clone(), || true));
        let len = UniformSourceIterator::new(clip.source.clone(), MONO, rate).count();
        let output: Vec<_> = mix.by_ref().take(len).collect();
        assert_eq!(mix.next(), Some(0.0));
        assert!(!track.busy());
        results.push(inspect(
            clip.name.clone(),
            hz,
            &output,
            Some(clip.baseline[rate_index]),
            &mix,
        ));
        solo.push(output);
    }

    let (cue, digit) = (&solo[0], &solo[3]);
    for ms in (0..1900).step_by(50) {
        let offset = (ms * hz / 1000) as usize;
        if offset >= digit.len() {
            break;
        }
        let name = format!("{} + {} at {ms}ms", clips[3].name, clips[0].name);
        let (tracks, mut mix) = VoiceMix::new(MONO, rate);
        assert!(tracks.start(&tracks.digit, clips[3].source.clone(), || true));
        let mut output: Vec<_> = mix.by_ref().take(offset).collect();
        assert!(
            output == digit[..offset],
            "{name} @ {hz}: digit start changed"
        );
        assert!(tracks.start(&tracks.cue, clips[0].source.clone(), || true));
        output.extend(mix.by_ref().take(cue.len().max(digit.len() - offset)));
        assert_eq!(mix.next(), Some(0.0));
        assert!(!tracks.cue.busy() && !tracks.digit.busy());

        // The residual can only be an attenuated sample of the solo cue.
        for (frame, &mixed) in output.iter().enumerate().skip(offset) {
            let speech = cue.get(frame - offset).copied().unwrap_or_default();
            let tick = digit.get(frame).copied().unwrap_or_default();
            let residual = mixed - tick;
            assert!(
                (speech.min(0.0) - 1e-6..=speech.max(0.0) + 1e-6).contains(&residual),
                "{name} @ {hz} frame {frame}: mixed={mixed} cue={speech} digit={tick}"
            );
        }
        results.push(inspect(name, hz, &output, None, &mix));
    }
    results
}

fn report(hz: u32, runs: &[Playback]) -> bool {
    let losses: Vec<_> = runs
        .iter()
        .filter_map(|r| r.loss_lu.map(|loss| (loss, &r.name)))
        .collect();
    assert_eq!(losses.len(), 20);
    assert_eq!(runs.len() - losses.len(), 151);
    let mean_loss = losses.iter().map(|(loss, _)| loss).sum::<f64>() / losses.len() as f64;
    let (max_loss, file) = losses.iter().max_by(|a, b| a.0.total_cmp(&b.0)).unwrap();
    let peak = runs.iter().map(|r| r.sample_peak).fold(0.0, f32::max);
    let worst = runs
        .iter()
        .max_by(|a, b| a.true_peak.total_cmp(&b.true_peak))
        .unwrap();
    let mut over = 0;
    for run in runs.iter().filter(|r| r.true_peak > 1.0) {
        over += 1;
        println!(
            "{hz} Hz mono: {} exceeded 0 dBTP ({:+.5} dBTP)",
            run.name,
            20.0 * run.true_peak.log10()
        );
    }
    let cue: u64 = runs.iter().map(|r| r.reductions.0).sum();
    let digit: u64 = runs.iter().map(|r| r.reductions.1).sum();
    println!(
        "{hz} Hz mono: 20 solos + 151 overlaps, sample_peak={peak:.5}, peak={:.5} dBTP ({}), over={over}, \
         reduced frames cue={cue} digit={digit}, mean loss={mean_loss:.4} LU, max loss={max_loss:.4} LU ({file})",
        20.0 * worst.true_peak.log10(),
        worst.name
    );
    over == 0 && digit == 0 && mean_loss <= 0.2
}

pub(super) fn verify(root: &Path) {
    let clips = corpus(root);
    // One independent worker per rate and model/seed pair. Run every case
    // before rejecting a peak or loudness regression, including in debug.
    std::thread::scope(|scope| {
        let jobs: Vec<_> = (0..RATES.len())
            .map(|index| {
                clips
                    .chunks_exact(5)
                    .map(|group| scope.spawn(move || play_group(group, index)))
                    .collect::<Vec<_>>()
            })
            .collect();
        let mut passed = true;
        for (hz, workers) in RATES.into_iter().zip(jobs) {
            let runs = workers
                .into_iter()
                .flat_map(|worker| worker.join().unwrap())
                .collect::<Vec<_>>();
            passed &= report(hz, &runs);
        }
        assert!(
            passed,
            "playback exceeded 0 dBTP, reduced a digit or lost more than 0.2 LU on average"
        );
    });
}
