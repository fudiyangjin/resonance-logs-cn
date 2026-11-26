use serde::Serialize;
use specta::Type;

/// What the share-code commands report to the window. `code` is the server's
/// error code (`docs/MARKET_PROTOCOL.md`) or one of the local ones below; the
/// window maps it to text.
#[derive(Debug, Clone, Serialize, Type, thiserror::Error)]
#[serde(rename_all = "camelCase")]
#[error("{code}: {message}")]
pub struct MarketError {
    pub code: String,
    /// HTTP status of a server answer; `None` for local failures.
    pub status: Option<u16>,
    pub message: String,
}

/// Local error codes (the server's own are passed through).
pub mod code {
    /// No answer from the server (offline, DNS, timeout).
    pub const OFFLINE: &str = "offline";
    /// The server answered something this client cannot read.
    pub const BAD_RESPONSE: &str = "bad_response";
    /// The bundle handed to `market_publish` is not a share bundle.
    pub const INVALID_BUNDLE: &str = "invalid_bundle";
    /// A clip's bytes do not match the hash recorded in the bundle.
    pub const AUDIO_MISMATCH: &str = "audio_mismatch";
    pub const AUDIO_QUOTA: &str = "audio_quota_exceeded";
    /// A downloaded clip that the phrase library does not take (not a WAV it
    /// can read, too short or too long).
    pub const INVALID_AUDIO: &str = "invalid_audio";
    /// A downloaded blob does not match its hash.
    pub const CORRUPT_DOWNLOAD: &str = "corrupt_download";
    pub const INVALID_CODE: &str = "invalid_code";
    /// Nothing to export: this install never registered with the server.
    pub const NO_CREDENTIAL: &str = "no_credential";
    /// The file is not an author credential, or the server does not know it.
    pub const INVALID_CREDENTIAL: &str = "invalid_credential";
    pub const IO: &str = "io";
    pub const INTERNAL: &str = "internal";
}

impl MarketError {
    pub fn local(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            status: None,
            message: message.into(),
        }
    }

    pub fn server(status: u16, code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            status: Some(status),
            message: message.into(),
        }
    }

    pub fn offline(error: &reqwest::Error) -> Self {
        Self::local(code::OFFLINE, error.to_string())
    }

    #[cfg(test)]
    pub fn is(&self, code: &str) -> bool {
        self.code == code
    }
}

impl From<crate::bptimer::ws::LinkError> for MarketError {
    fn from(error: crate::bptimer::ws::LinkError) -> Self {
        Self::local(code::OFFLINE, error.to_string())
    }
}
