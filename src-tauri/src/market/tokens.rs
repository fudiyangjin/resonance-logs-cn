//! Where the market client gets its client token: the app's stored credential
//! (`stores/bptimer.json`, shared with team sharing and HP reports), or memory
//! in tests that talk to a real server without a Tauri app.

use std::future::Future;

use tauri::AppHandle;

use super::error::MarketError;
use crate::bptimer::{Credentials, Endpoints};

pub trait Tokens: Sync {
    /// The token, registering one with the server on first use.
    fn token(
        &self,
        http: &reqwest::Client,
        endpoints: &Endpoints,
    ) -> impl Future<Output = Result<String, MarketError>> + Send;

    /// The token, without registering one.
    fn stored(&self) -> impl Future<Output = Option<String>> + Send;

    /// Forgets `token` after the server rejected it.
    fn invalidate(&self, token: &str) -> impl Future<Output = ()> + Send;
}

/// The app's credential.
pub struct AppTokens<'a> {
    app: &'a AppHandle,
    credentials: &'a Credentials,
}

impl<'a> AppTokens<'a> {
    #[must_use]
    pub fn new(app: &'a AppHandle, credentials: &'a Credentials) -> Self {
        Self { app, credentials }
    }
}

impl Tokens for AppTokens<'_> {
    async fn token(
        &self,
        http: &reqwest::Client,
        endpoints: &Endpoints,
    ) -> Result<String, MarketError> {
        Ok(self.credentials.token(self.app, http, endpoints).await?)
    }

    async fn stored(&self) -> Option<String> {
        self.credentials.stored(self.app).await
    }

    async fn invalidate(&self, token: &str) {
        self.credentials.invalidate(self.app, token).await;
    }
}

/// A token kept in memory (end-to-end tests: one per simulated player).
#[cfg(test)]
#[derive(Default)]
pub struct MemoryTokens(tokio::sync::Mutex<Option<String>>);

#[cfg(test)]
impl Tokens for MemoryTokens {
    async fn token(
        &self,
        http: &reqwest::Client,
        endpoints: &Endpoints,
    ) -> Result<String, MarketError> {
        let mut slot = self.0.lock().await;
        if let Some(token) = slot.as_ref() {
            return Ok(token.clone());
        }
        let token = crate::bptimer::credentials::register(http, endpoints).await?;
        *slot = Some(token.clone());
        Ok(token)
    }

    async fn stored(&self) -> Option<String> {
        self.0.lock().await.clone()
    }

    async fn invalidate(&self, token: &str) {
        let mut slot = self.0.lock().await;
        if slot.as_deref() == Some(token) {
            *slot = None;
        }
    }
}
