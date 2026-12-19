//! The anonymous client token every bptimer service authenticates with.
//! Stored in `stores/bptimer.json`; it never crosses IPC.

use log::warn;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::AppHandle;
use tokio::sync::Mutex;

use super::ws::LinkError;
use super::{APP_NAME, Endpoints};
use crate::live::store_file::{load_store_json, save_store_json};

const FILE_NAME: &str = "bptimer.json";
/// Releases before the shared store kept the token with the team-share switch.
const LEGACY_FILE_NAME: &str = "teamShare.json";

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct StoredToken {
    token: Option<String>,
    /// Shared services can replace a rejected credential before voice starts.
    /// Keep this marker through re-registration until its old clips are detached.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    previous_identity_revoked: bool,
}

pub(crate) enum CredentialChange<'a> {
    Import(String),
    Reject(&'a str),
}

/// Shared by all services, so concurrent first uses register only once.
#[derive(Debug, Default)]
pub struct Credentials {
    /// `None` until first use, then the stored token (if any).
    token: Mutex<Option<Option<String>>>,
    // Playback can check this without waiting for a registration request.
    previous_identity_revoked: AtomicBool,
}

impl Credentials {
    /// Loads (and migrates) the stored token before any service runs, so a
    /// settings write cannot drop the legacy copy first.
    pub fn prime(&self, app: &AppHandle) {
        if let Ok(mut state) = self.token.try_lock() {
            state.get_or_insert_with(|| self.load(app));
        }
    }

    /// The stored token, registering a new one with the server when there is
    /// none. The lock is held across the registration on purpose: callers
    /// racing for a first token wait for the same one.
    ///
    /// # Errors
    /// Returns [`LinkError::Register`] when the registration request fails.
    pub async fn token(
        &self,
        app: &AppHandle,
        http: &reqwest::Client,
        endpoints: &Endpoints,
    ) -> Result<String, LinkError> {
        let mut state = self.token.lock().await;
        let stored = state.get_or_insert_with(|| self.load(app));
        if let Some(token) = stored.as_ref().filter(|token| !token.is_empty()) {
            return Ok(token.clone());
        }
        let token = register(http, endpoints).await?;
        *stored = Some(token.clone());
        self.save(app, Some(&token));
        Ok(token)
    }

    /// The stored token, without registering one.
    pub async fn stored(&self, app: &AppHandle) -> Option<String> {
        let mut state = self.token.lock().await;
        state
            .get_or_insert_with(|| self.load(app))
            .clone()
            .filter(|token| !token.is_empty())
    }

    /// Replaces the token (an imported author credential). Running sessions
    /// keep theirs until they reconnect; both stay valid on the server.
    pub async fn replace(&self, app: &AppHandle, token: String) {
        self.change(app, CredentialChange::Import(token), true)
            .await;
    }

    /// Forgets `token` after the server rejected it, unless another service
    /// already replaced it with a newer one.
    pub async fn invalidate(&self, app: &AppHandle, token: &str) {
        self.change(app, CredentialChange::Reject(token), true)
            .await;
    }

    /// The caller has already durably detached the old identity's audio.
    pub(crate) async fn change_after_suspension(
        &self,
        app: &AppHandle,
        change: CredentialChange<'_>,
    ) {
        self.change(app, change, false).await;
    }

    async fn change(&self, app: &AppHandle, change: CredentialChange<'_>, pending: bool) {
        let mut state = self.token.lock().await;
        let replacement = match change {
            CredentialChange::Import(token) => Some(token),
            CredentialChange::Reject(expected) => {
                if state.as_ref().and_then(Option::as_deref) != Some(expected) {
                    return;
                }
                None
            }
        };
        self.previous_identity_revoked
            .store(pending, Ordering::Release);
        self.save(app, replacement.as_deref());
        *state = Some(replacement);
    }

    pub(crate) fn previous_identity_revoked(&self) -> bool {
        self.previous_identity_revoked.load(Ordering::Acquire)
    }

    /// Do not clear a newer rejection that raced the catalog write.
    pub(crate) async fn acknowledge_revocation(&self, app: &AppHandle, token: &str) -> bool {
        let state = self.token.lock().await;
        if state.as_ref().and_then(Option::as_deref) != Some(token) {
            return false;
        }
        if self.previous_identity_revoked.swap(false, Ordering::AcqRel) {
            self.save(app, Some(token));
        }
        true
    }

    fn load(&self, app: &AppHandle) -> Option<String> {
        if let Some((_, stored)) = load_store_json::<StoredToken>(app, FILE_NAME) {
            self.previous_identity_revoked
                .store(stored.previous_identity_revoked, Ordering::Release);
            return stored.token;
        }
        let token = load_store_json::<StoredToken>(app, LEGACY_FILE_NAME)
            .and_then(|(_, legacy)| legacy.token)?;
        self.save(app, Some(&token));
        Some(token)
    }

    fn save(&self, app: &AppHandle, token: Option<&str>) {
        let stored = StoredToken {
            token: token.map(str::to_owned),
            previous_identity_revoked: self.previous_identity_revoked(),
        };
        if let Err(error) = save_store_json(app, FILE_NAME, &stored) {
            warn!(target: "app::bptimer", "could not persist the client token: {error}");
        }
    }
}

pub(crate) async fn register(
    http: &reqwest::Client,
    endpoints: &Endpoints,
) -> Result<String, LinkError> {
    #[derive(Deserialize)]
    struct Registered {
        token: String,
    }
    let response = http
        .post(endpoints.clients())
        .json(&serde_json::json!({ "app": APP_NAME }))
        .send()
        .await
        .map_err(|error| LinkError::Register(error.to_string()))?;
    if !response.status().is_success() {
        return Err(LinkError::Register(format!(
            "HTTP {}",
            response.status().as_u16()
        )));
    }
    let registered: Registered = response
        .json()
        .await
        .map_err(|error| LinkError::Register(error.to_string()))?;
    Ok(registered.token)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_replacement_preserves_a_pending_revocation_across_restart() {
        let legacy = r#"{"token":"fixture"}"#;
        let mut state: StoredToken = serde_json::from_str(legacy).unwrap();
        assert!(!state.previous_identity_revoked);
        assert_eq!(serde_json::to_string(&state).unwrap(), legacy);
        state.previous_identity_revoked = true;
        state.token = Some("replacement".into());
        let saved = serde_json::to_vec(&state).unwrap();
        let reloaded: StoredToken = serde_json::from_slice(&saved).unwrap();
        assert!(reloaded.previous_identity_revoked);
    }
}
