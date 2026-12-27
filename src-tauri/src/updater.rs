//! One application-owned update task; windows only observe its latest snapshot.

use std::path::Path;
use std::sync::Arc;
use std::time::{Duration, Instant};

use log::{info, warn};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::live::bootstrap_snapshot::{AppLocale, load_monitor_runtime_snapshot};
use crate::live::store_file::{load_store_json, write_file_atomically};

const STATUS_EVENT: &str = "update-status-changed";
const SETTINGS_FILE: &str = "updater.json";
const STARTUP_DELAY: Duration = Duration::from_secs(2);
const PROGRESS_INTERVAL: Duration = Duration::from_millis(200);

#[derive(Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
struct UpdateSettings {
    auto_update_enabled: bool,
}

impl UpdateSettings {
    // Always commit to the preferred store directory. A fallback write could leave
    // an older readable preference taking precedence on the next launch.
    fn save(&self, directory: &Path) -> Result<(), String> {
        let bytes = serde_json::to_vec(self).map_err(|error| error.to_string())?;
        std::fs::create_dir_all(directory)
            .and_then(|()| write_file_atomically(directory, &directory.join(SETTINGS_FILE), &bytes))
            .map_err(|error| format!("{}: {error}", directory.join(SETTINGS_FILE).display()))
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum UpdatePhase {
    #[default]
    Idle,
    Checking,
    UpToDate,
    Available,
    Downloading,
    Verifying,
    Installing,
    Failed,
}

impl UpdatePhase {
    fn busy(self) -> bool {
        matches!(
            self,
            Self::Checking | Self::Downloading | Self::Verifying | Self::Installing
        )
    }
}

#[derive(Clone, Debug, Default, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    pub revision: u32,
    pub auto_update_enabled: bool,
    pub phase: UpdatePhase,
    pub version: Option<String>,
    pub notes: Option<String>,
    pub highlights: Vec<String>,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub error: Option<String>,
}

#[derive(Default)]
struct UpdateState {
    status: UpdateStatus,
    release: Option<Arc<Update>>,
    last_progress: Option<Instant>,
}

/// Work reserved under the state lock and executed after releasing it.
enum UpdateWork {
    Check,
    Download(Arc<Update>),
}

struct UpdateChange {
    status: UpdateStatus,
    work: Option<UpdateWork>,
}

fn release_highlights(manifest: &serde_json::Value) -> Vec<String> {
    let Some(items) = manifest["highlights"].as_array() else {
        return Vec::new();
    };
    items
        .iter()
        .filter_map(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .take(3)
        .map(str::to_owned)
        .collect()
}

impl UpdateState {
    fn transition(&mut self, phase: UpdatePhase) -> UpdateStatus {
        self.status.phase = phase;
        // Release details are only needed for confirmation, never for progress.
        if let (UpdatePhase::Available, Some(release)) = (phase, &self.release) {
            self.status.notes = release.body.clone();
            self.status.highlights = release_highlights(&release.raw_json);
        } else {
            self.status.notes = None;
            self.status.highlights.clear();
        }
        self.status.revision += 1;
        self.status.clone()
    }

    fn change(&mut self, phase: UpdatePhase, work: Option<UpdateWork>) -> UpdateChange {
        UpdateChange {
            status: self.transition(phase),
            work,
        }
    }

    fn begin_startup_check(&mut self) -> Option<UpdateChange> {
        if self.status.phase != UpdatePhase::Idle {
            return None;
        }
        self.begin_check()
    }

    fn begin_check(&mut self) -> Option<UpdateChange> {
        if self.status.phase.busy() {
            return None;
        }
        self.release = None;
        self.status.version = None;
        self.status.error = None;
        self.status.downloaded_bytes = 0;
        self.status.total_bytes = None;
        Some(self.change(UpdatePhase::Checking, Some(UpdateWork::Check)))
    }

    fn finish_check(&mut self, release: Option<Update>) -> UpdateChange {
        let Some(release) = release else {
            return self.change(UpdatePhase::UpToDate, None);
        };
        self.status.version = Some(release.version.clone());
        let release = Arc::new(release);
        self.release = Some(Arc::clone(&release));
        if self.status.auto_update_enabled {
            self.download(release)
        } else {
            self.change(UpdatePhase::Available, None)
        }
    }

    fn begin_download(&mut self) -> Result<Option<UpdateChange>, String> {
        if self.status.phase.busy() {
            return Ok(None);
        }
        let release = self
            .release
            .clone()
            .ok_or("no checked update is available")?;
        Ok(Some(self.download(release)))
    }

    fn download(&mut self, release: Arc<Update>) -> UpdateChange {
        self.status.error = None;
        self.status.downloaded_bytes = 0;
        self.status.total_bytes = None;
        self.last_progress = Some(Instant::now());
        self.change(
            UpdatePhase::Downloading,
            Some(UpdateWork::Download(release)),
        )
    }

    fn set_auto_update_enabled(
        &mut self,
        enabled: bool,
        save: impl FnOnce(&UpdateSettings) -> Result<(), String>,
    ) -> Result<Option<UpdateChange>, String> {
        if enabled == self.status.auto_update_enabled {
            return Ok(None);
        }
        save(&UpdateSettings {
            auto_update_enabled: enabled,
        })?;
        self.status.auto_update_enabled = enabled;
        if enabled {
            match self.status.phase {
                UpdatePhase::Idle | UpdatePhase::UpToDate => return Ok(self.begin_check()),
                UpdatePhase::Available => return self.begin_download(),
                _ => {}
            }
        }
        Ok(Some(self.change(self.status.phase, None)))
    }

    fn progress(&mut self, bytes: usize, total: Option<u64>, now: Instant) -> Option<UpdateStatus> {
        self.status.downloaded_bytes += bytes as u64;
        self.status.total_bytes = total.filter(|size| *size > 0);
        // Every snapshot has a revision, including progress not emitted yet.
        self.status.revision += 1;
        if self
            .last_progress
            .is_some_and(|last| now.duration_since(last) < PROGRESS_INTERVAL)
        {
            return None;
        }
        self.last_progress = Some(now);
        Some(self.status.clone())
    }

    fn fail(&mut self, error: String) -> UpdateStatus {
        self.status.error = Some(error);
        self.transition(UpdatePhase::Failed)
    }
}

pub struct UpdateService(Mutex<UpdateState>);

fn emit_status(app: &AppHandle, status: UpdateStatus) {
    if let Err(error) = app.emit_to(crate::WINDOW_MAIN_LABEL, STATUS_EVENT, status) {
        warn!(target: "app::updater", "could not emit update status: {error}");
    }
}

fn transition(app: &AppHandle, phase: UpdatePhase) {
    let status = app.state::<UpdateService>().0.lock().transition(phase);
    info!(target: "app::updater", "phase={phase:?} version={:?}", status.version);
    emit_status(app, status);
}

fn fail(app: &AppHandle, error: String) {
    warn!(target: "app::updater", "{error}");
    let status = app.state::<UpdateService>().0.lock().fail(error);
    emit_status(app, status);
}

fn endpoint_candidates(locale: AppLocale) -> &'static [&'static str] {
    // Keep fallbacks in the same locale: manifests also select the installer host.
    match locale {
        AppLocale::ZhCn => &[
            "https://bptimer.cn/resonance-logs/latest.json",
            "https://github.com/fudiyangjin/resonance-logs-cn/releases/latest/download/latest.json",
        ],
        AppLocale::EnUs => &[
            "https://bptimer.cn/resonance-logs/latest.en-US.json",
            "https://github.com/fudiyangjin/resonance-logs-cn/releases/latest/download/latest.en-US.json",
        ],
        AppLocale::JaJp => &[
            "https://bptimer.cn/resonance-logs/latest.ja-JP.json",
            "https://github.com/fudiyangjin/resonance-logs-cn/releases/latest/download/latest.ja-JP.json",
        ],
    }
}

/// The updater calls this only after extracting a valid installer. Its default
/// hook only cleans up Tauri resources, bypassing RunEvent::Exit/ExitRequested.
fn prepare_to_exit(app: &AppHandle) {
    save_settings_on_exit(app);
    if let Some(team_share) = app.try_state::<crate::team_share::TeamShareService>() {
        team_share.shutdown();
    }
    if let Some(hp_report) = app.try_state::<crate::hp_report::HpReportService>() {
        hp_report.shutdown();
    }
    if let Some(voice) = app.try_state::<crate::voice::VoiceService>() {
        voice.shutdown();
    }
    crate::stop_windivert();
    // Intentionally do not drain the current fight or wait for history writers.
    app.cleanup_before_exit();
}

fn save_settings_on_exit<R: tauri::Runtime>(app: &AppHandle<R>) {
    use tauri_plugin_svelte::{StoreCollection, SvelteMarker};

    // Respect saveOnExit (in particular, do not persist the live mirror stores).
    if let Some(stores) = app.try_state::<StoreCollection<R, SvelteMarker>>() {
        if let Err(error) = stores.on_exit() {
            warn!(target: "app::updater", "settings exit save failed: {error}");
        }
    }
}

async fn find_release(app: &AppHandle) -> Result<Option<Update>, String> {
    let locale = load_monitor_runtime_snapshot(app)
        .map(|snapshot| snapshot.i18n.locale)
        .unwrap_or_default();
    let endpoints = endpoint_candidates(locale)
        .iter()
        .map(|url| url.parse())
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("invalid update endpoint: {error}"))?;
    info!(target: "app::updater", "checking updates locale={}", locale.as_str());
    let exit_app = app.clone();
    let updater = app
        .updater_builder()
        .endpoints(endpoints)
        .map_err(|error| error.to_string())?
        .configure_client(|client| {
            client
                .connect_timeout(Duration::from_secs(10))
                .read_timeout(Duration::from_secs(30))
        })
        .on_before_exit(move || prepare_to_exit(&exit_app))
        .build()
        .map_err(|error| error.to_string())?;
    updater
        .check()
        .await
        .map_err(|error| format!("update check failed: {error}"))
}

#[tauri::command]
#[specta::specta]
pub fn get_update_status(service: State<'_, UpdateService>) -> UpdateStatus {
    service.0.lock().status.clone()
}

#[tauri::command]
#[specta::specta]
pub fn check_for_updates(app: AppHandle, service: State<'_, UpdateService>) -> UpdateStatus {
    let change = service.0.lock().begin_check();
    publish_change(&app, change)
}

#[tauri::command]
#[specta::specta]
pub fn start_update(
    app: AppHandle,
    service: State<'_, UpdateService>,
) -> Result<UpdateStatus, String> {
    let change = service.0.lock().begin_download()?;
    Ok(publish_change(&app, change))
}

#[tauri::command]
#[specta::specta]
pub fn set_auto_update_enabled(
    app: AppHandle,
    service: State<'_, UpdateService>,
    enabled: bool,
) -> Result<UpdateStatus, String> {
    let change = service
        .0
        .lock()
        .set_auto_update_enabled(enabled, |settings| {
            let data_dir = app
                .path()
                .app_data_dir()
                .map_err(|error| error.to_string())?;
            settings.save(&data_dir.join("stores"))
        })?;
    Ok(publish_change(&app, change))
}

fn publish_change(app: &AppHandle, change: Option<UpdateChange>) -> UpdateStatus {
    let Some(UpdateChange { status, work }) = change else {
        return app.state::<UpdateService>().0.lock().status.clone();
    };
    info!(target: "app::updater", "phase={:?} version={:?} auto={}", status.phase, status.version, status.auto_update_enabled);
    emit_status(app, status.clone());
    match work {
        Some(UpdateWork::Check) => {
            tauri::async_runtime::spawn(check_release(app.clone()));
        }
        Some(UpdateWork::Download(release)) => {
            tauri::async_runtime::spawn(download_and_install(app.clone(), release));
        }
        None => {}
    }
    status
}

async fn check_release(app: AppHandle) {
    match find_release(&app).await {
        Ok(release) => {
            let change = app.state::<UpdateService>().0.lock().finish_check(release);
            publish_change(&app, Some(change));
        }
        Err(error) => fail(&app, error),
    }
}

async fn download_and_install(app: AppHandle, release: Arc<Update>) {
    let downloaded = release
        .download(
            |bytes, total| {
                let progress =
                    app.state::<UpdateService>()
                        .0
                        .lock()
                        .progress(bytes, total, Instant::now());
                if let Some(status) = progress {
                    emit_status(&app, status);
                }
            },
            || transition(&app, UpdatePhase::Verifying),
        )
        .await;
    match downloaded {
        Ok(bytes) => {
            transition(&app, UpdatePhase::Installing);
            // install() extracts the installer before running our exit hook.
            let result = tauri::async_runtime::spawn_blocking(move || release.install(bytes)).await;
            match result {
                Ok(Ok(())) => {} // Windows exits inside install().
                Ok(Err(error)) => fail(&app, format!("could not install update: {error}")),
                Err(error) => fail(&app, format!("installer task failed: {error}")),
            }
        }
        Err(error) => fail(
            &app,
            format!("could not download or verify update: {error}"),
        ),
    }
}

pub fn initialize(app: &AppHandle) {
    let settings = load_store_json::<UpdateSettings>(app, SETTINGS_FILE)
        .map(|(_, settings)| settings)
        .unwrap_or_default();
    app.manage(UpdateService(Mutex::new(UpdateState {
        status: UpdateStatus {
            auto_update_enabled: settings.auto_update_enabled,
            ..Default::default()
        },
        ..Default::default()
    })));
    #[cfg(windows)]
    schedule_startup_check(app.clone());
}

fn schedule_startup_check(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(STARTUP_DELAY).await;
        let change = app.state::<UpdateService>().0.lock().begin_startup_check();
        publish_change(&app, change);
    });
}

#[cfg(test)]
mod download_tests;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn startup_only_claims_the_first_check() {
        assert_eq!(STARTUP_DELAY, Duration::from_secs(2));
        let mut state = UpdateState::default();
        assert!(!state.status.auto_update_enabled);
        assert!(matches!(
            state.begin_startup_check().unwrap().work,
            Some(UpdateWork::Check)
        ));
        assert!(state.begin_startup_check().is_none());
        state.finish_check(None);
        assert!(state.begin_startup_check().is_none());
        let change = state
            .set_auto_update_enabled(true, |_| Ok(()))
            .unwrap()
            .unwrap();
        assert!(matches!(change.work, Some(UpdateWork::Check)));
        assert!(change.status.auto_update_enabled);
    }

    #[test]
    fn preference_is_saved_before_starting_work_and_only_on_change() {
        let mut state = UpdateState::default();
        let dir = tempfile::tempdir().unwrap();
        let blocked_dir = dir.path().join("file");
        std::fs::write(&blocked_dir, b"").unwrap();
        assert!(
            state
                .set_auto_update_enabled(true, |settings| settings.save(&blocked_dir))
                .is_err()
        );
        assert_eq!(state.status.revision, 0);
        assert!(!state.status.auto_update_enabled);
        assert_eq!(state.status.phase, UpdatePhase::Idle);

        let file = dir.path().join(SETTINGS_FILE);
        let change = state
            .set_auto_update_enabled(true, |settings| settings.save(dir.path()))
            .unwrap()
            .unwrap();
        let persisted: UpdateSettings =
            serde_json::from_slice(&std::fs::read(file).unwrap()).unwrap();
        assert!(persisted.auto_update_enabled);
        assert!(matches!(change.work, Some(UpdateWork::Check)));
        assert!(state.begin_startup_check().is_none());
        state.fail("offline".into());
        assert!(
            state
                .set_auto_update_enabled(true, |_| panic!("duplicate write"))
                .unwrap()
                .is_none()
        );
        assert_eq!(state.status.phase, UpdatePhase::Failed);
    }

    #[test]
    fn competing_checks_and_install_attempts_do_not_start_another_task() {
        let state = std::sync::Arc::new(Mutex::new(UpdateState::default()));
        let checks: Vec<_> = (0..12)
            .map(|_| {
                let state = state.clone();
                std::thread::spawn(move || state.lock().begin_check().is_some())
            })
            .collect();
        assert_eq!(
            checks
                .into_iter()
                .map(|task| usize::from(task.join().unwrap()))
                .sum::<usize>(),
            1
        );
        assert!(state.lock().begin_download().unwrap().is_none());
        for phase in [
            UpdatePhase::Downloading,
            UpdatePhase::Verifying,
            UpdatePhase::Installing,
        ] {
            state.lock().transition(phase);
            assert!(state.lock().begin_check().is_none());
            assert!(state.lock().begin_download().unwrap().is_none());
        }
    }

    #[test]
    fn failed_check_can_retry_and_never_claims_an_unchecked_download() {
        let mut state = UpdateState::default();
        state.begin_check().unwrap();
        let failed = state.fail("offline".into());
        assert!(state.begin_download().is_err());
        let retry = state.begin_check().unwrap();
        assert!(retry.status.revision > failed.revision);
        assert_eq!(retry.status.phase, UpdatePhase::Checking);
        assert!(retry.status.error.is_none());
    }

    #[test]
    fn progress_is_throttled_but_late_subscribers_get_all_bytes() {
        let mut state = UpdateState::default();
        let start = Instant::now();
        state.last_progress = Some(start);
        state.transition(UpdatePhase::Downloading);
        assert!(
            state
                .progress(50, None, start + Duration::from_millis(100))
                .is_none()
        );
        let snapshot = state.status.clone();
        assert_eq!(snapshot.downloaded_bytes, 50);
        assert_eq!(snapshot.total_bytes, None);
        let progress = state
            .progress(50, Some(100), start + PROGRESS_INTERVAL)
            .unwrap();
        assert!(progress.revision > snapshot.revision);
        assert_eq!(progress.downloaded_bytes, 100);
        let verifying = state.transition(UpdatePhase::Verifying);
        assert!(verifying.revision > progress.revision);
        assert_eq!(verifying.downloaded_bytes, 100);
    }

    #[test]
    fn all_locales_prefer_domestic_manifests_with_same_locale_github_fallback() {
        for (locale, filename) in [
            (AppLocale::ZhCn, "latest.json"),
            (AppLocale::EnUs, "latest.en-US.json"),
            (AppLocale::JaJp, "latest.ja-JP.json"),
        ] {
            let endpoints = endpoint_candidates(locale);
            assert_eq!(endpoints.len(), 2);
            assert!(endpoints[0].starts_with("https://bptimer.cn/"));
            assert!(endpoints[1].starts_with("https://github.com/"));
            assert!(
                endpoints
                    .iter()
                    .all(|endpoint| endpoint.ends_with(filename))
            );
        }
    }
}
