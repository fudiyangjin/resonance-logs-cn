//! Generation affects newly written files. Playback applies to all sources,
//! including existing assets. Keep these gain budgets independent.

pub(super) mod generation {
    use super::super::import::IMPORT_SAMPLE_RATE as RATE;

    pub(crate) const TARGET_LUFS: f64 = -18.0;
    pub(crate) const MIN_GAIN_DB: f64 = -8.0;
    pub(crate) const MAX_GAIN_DB: f64 = 10.0;
    pub(crate) const MAX_PEAK_DBTP: f64 = -1.5;
    // Integrated loudness needs a full 400 ms block. Shorter clips get peak protection only.
    pub(crate) const BLOCK_SAMPLES: usize = RATE as usize * 400 / 1000;
    pub(crate) const MIN_LOCAL_SAMPLES: usize = RATE as usize * 150 / 1000;
    pub(crate) const MAX_SAMPLES: usize = RATE as usize * 30;
}

pub(super) mod playback {
    const VOLUME_KNEE: f32 = 0.5;
    pub(crate) const MAX_GAIN: f32 = 1.75;
    pub(crate) const SAMPLE_CEILING: f32 = 0.94;
    // Reserve 1% for mixing before a full-scale digit. The final safety
    // check leaves a rounding margin for the independent f32 meter.
    pub(crate) const TRACK_PEAK_CEILING: f32 = 0.99;
    pub(crate) const TRUE_PEAK_CEILING: f32 = 0.9999;
    pub(crate) const FORECAST_TOLERANCE: f32 = 1e-5;
    pub(crate) const DIGIT_GATE: f32 = 0.005_623_413; // −45 dBFS, before the slider
    pub(crate) const DUCK: f32 = 0.501_187_2; // −6 dB
    pub(crate) const ATTACK_SEC: f32 = 0.005;
    pub(crate) const HOLD_SEC: f32 = 0.008;
    pub(crate) const RELEASE_SEC: f32 = 0.060;
    pub(crate) const LIMITER_RECOVERY_SEC: f32 = 0.020;

    // Below the knee the slider is linear. Above it, reach MAX_GAIN at 100%.
    pub(crate) fn playback_gain(volume: f32) -> f32 {
        if !volume.is_finite() {
            return 0.0;
        }
        let volume = volume.clamp(0.0, 1.0);
        const SLOPE: f32 = (MAX_GAIN - VOLUME_KNEE) / (1.0 - VOLUME_KNEE);
        if volume <= VOLUME_KNEE {
            volume
        } else {
            SLOPE * volume - (SLOPE - 1.0) * VOLUME_KNEE
        }
    }
}
