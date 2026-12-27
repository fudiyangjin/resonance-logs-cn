//! The runtime owns capture preferences. Discovery may update the ranking hint,
//! but never silently turns automatic selection into a fixed device.
use crate::live::store_file::{store_file_candidates, write_file_atomically};
use serde::{Deserialize, Serialize};
use specta::Type;
use std::path::{Path, PathBuf};

const VERSION: u32 = 1;
const FILE: &str = "packetCapture.json";

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum CaptureMode {
    #[default]
    Auto,
    WinDivert,
    Npcap,
}

#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CapturePreference {
    pub mode: CaptureMode,
    /// Only fixed Npcap selections have a device. The empty string is never a device.
    pub device: Option<String>,
}

impl CapturePreference {
    pub fn windivert() -> Self {
        Self {
            mode: CaptureMode::WinDivert,
            device: None,
        }
    }

    pub fn npcap(device: Option<String>) -> Self {
        Self {
            mode: CaptureMode::Npcap,
            device,
        }
    }

    pub fn valid(&self) -> bool {
        self.device.as_ref().is_none_or(|name| {
            self.mode == CaptureMode::Npcap && !name.trim().is_empty() && !name.contains('\0')
        })
    }

    pub fn discovers(&self) -> bool {
        self.mode == CaptureMode::Npcap && self.device.is_none()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureConfig {
    schema_version: u32,
    pub preference: CapturePreference,
    pub preferred_device: Option<String>,
}

impl Default for CaptureConfig {
    fn default() -> Self {
        Self {
            schema_version: VERSION,
            preference: CapturePreference::default(),
            preferred_device: None,
        }
    }
}

fn parse(bytes: &[u8]) -> Result<(CaptureConfig, bool), String> {
    let json: serde_json::Value = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
    if json.get("schemaVersion").is_some() {
        let saved: CaptureConfig = serde_json::from_value(json).map_err(|e| e.to_string())?;
        if saved.schema_version != VERSION || !saved.preference.valid() {
            return Err("unsupported capture settings".into());
        }
        return Ok((saved, false));
    }
    let object = json.as_object().ok_or("expected a settings object")?;
    if (!object.is_empty() && !object.contains_key("method") && !object.contains_key("npcapDevice"))
        || ["method", "npcapDevice"].iter().any(|key| {
            object
                .get(*key)
                .is_some_and(|v| !v.is_string() && !v.is_null())
        })
    {
        return Err("invalid legacy capture settings".into());
    }
    let method = json.get("method").and_then(|v| v.as_str());
    let device = json
        .get("npcapDevice")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty());
    let mut config = CaptureConfig::default();
    // Explicit WinDivert always won over an old device left in the dropdown.
    if method == Some("Npcap") || (method != Some("WinDivert") && device.is_some()) {
        config.preference = CapturePreference::npcap(None);
        config.preferred_device = device.map(str::to_owned);
    }
    Ok((config, true))
}

pub struct ConfigFile {
    pub path: Option<PathBuf>,
}

impl ConfigFile {
    pub fn load(app: &tauri::AppHandle) -> (Self, CaptureConfig, Option<&'static str>) {
        Self::from_paths(store_file_candidates(app, FILE))
    }

    fn from_paths(paths: Vec<PathBuf>) -> (Self, CaptureConfig, Option<&'static str>) {
        let file = Self {
            path: paths.first().cloned(),
        };
        for primary in paths {
            // Only recognized legacy names. Never pick a partially written temp or backup.
            for name in [
                FILE,
                "packetCapture.bin",
                "packetCapture",
                "packetCapture.dev.json",
            ] {
                let path = primary.with_file_name(name);
                let bytes = match std::fs::read(&path) {
                    Ok(bytes) => bytes,
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
                    Err(e) => {
                        log::warn!(target:"app::capture","cannot read {}: {e}",path.display());
                        return (file, CaptureConfig::default(), Some("configInvalid"));
                    }
                };
                match parse(&bytes) {
                    Ok((config, migrate)) => {
                        let error = if migrate && file.save(&config).is_err() {
                            Some("saveFailed")
                        } else {
                            None
                        };
                        return (file, config, error);
                    }
                    Err(e) => {
                        log::warn!(target:"app::capture","invalid {}: {e}",path.display());
                        return (file, CaptureConfig::default(), Some("configInvalid"));
                    }
                }
            }
        }
        (file, CaptureConfig::default(), None)
    }

    pub fn save(&self, config: &CaptureConfig) -> Result<(), &'static str> {
        let path = self.path.as_deref().ok_or("saveFailed")?;
        let dir = path.parent().unwrap_or(Path::new("."));
        let bytes = serde_json::to_vec_pretty(config).map_err(|_| "saveFailed")?;
        std::fs::create_dir_all(dir)
            .and_then(|()| write_file_atomically(dir, path, &bytes))
            .map_err(|e| {
                log::warn!(target:"app::capture","capture settings write failed {}: {e}",path.display());
                "saveFailed"
            })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn migrate_only_old_preferences() {
        let auto = CaptureConfig::default();
        for value in [
            json!({}),
            json!({"method":"WinDivert","npcapDevice":"stale"}),
            json!({"method":"Other","npcapDevice":" "}),
        ] {
            assert_eq!(
                parse(&serde_json::to_vec(&value).unwrap()).unwrap(),
                (auto.clone(), true)
            );
        }
        for method in [None, Some("Other"), Some("Npcap")] {
            let value = json!({"method":method,"npcapDevice":"physical"});
            let (config, migrate) = parse(&serde_json::to_vec(&value).unwrap()).unwrap();
            assert!(migrate && config.preference.discovers());
            assert_eq!(config.preferred_device.as_deref(), Some("physical"));
        }
        assert!(
            parse(br#"{"method":"Npcap","npcapDevice":""}"#)
                .unwrap()
                .0
                .preference
                .discovers()
        );
        for preference in [
            CapturePreference::windivert(),
            CapturePreference::npcap(Some("fixed".into())),
        ] {
            let config = CaptureConfig {
                preference,
                ..auto.clone()
            };
            assert_eq!(
                parse(&serde_json::to_vec(&config).unwrap()).unwrap(),
                (config, false)
            );
        }
    }

    #[test]
    fn migration_preserves_legacy_and_ignores_leftover_temps() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("stores").join(FILE);
        let old = dir.path().join("packetCapture.bin");
        std::fs::write(&old, br#"{"npcapDevice":"wifi"}"#).unwrap();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path.with_extension("json.tmp.123"), b"broken").unwrap();
        let paths = vec![path.clone(), dir.path().join(FILE)];
        let (file, mut config, error) = ConfigFile::from_paths(paths.clone());
        assert!(error.is_none() && path.exists() && old.exists());
        assert_eq!(config.preferred_device.as_deref(), Some("wifi"));
        config.preference = CapturePreference::npcap(Some("manual".into()));
        file.save(&config).unwrap();
        assert_eq!(ConfigFile::from_paths(paths.clone()).1, config);
        std::fs::write(&path, b"broken").unwrap();
        assert_eq!(ConfigFile::from_paths(paths).2, Some("configInvalid"));
        assert_eq!(std::fs::read(path).unwrap(), b"broken");
    }
}
