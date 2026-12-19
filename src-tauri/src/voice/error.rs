use std::path::Path;

use serde::Serialize;
use specta::Type;
use thiserror::Error;

pub type VoiceResult<T> = Result<T, VoiceError>;

#[derive(Debug, Error)]
pub enum VoiceError {
    #[error("invalid {field}: {message}")]
    Validation {
        field: &'static str,
        message: String,
    },
    #[error("{resource} not found: {id}")]
    NotFound { resource: &'static str, id: String },
    #[error("{0}")]
    Conflict(String),
    #[error("{0}")]
    Cancelled(String),
    #[error("{0}")]
    Incompatible(String),
    #[error("{0}")]
    Security(String),
    #[error("{context}: {source}")]
    Io {
        context: String,
        #[source]
        source: std::io::Error,
    },
    #[error("{context}: {source}")]
    Http {
        context: String,
        #[source]
        source: reqwest::Error,
    },
    #[error("{context}: {source}")]
    Json {
        context: String,
        #[source]
        source: serde_json::Error,
    },
    #[error("{0}")]
    Process(String),
    /// A remote service (HTTP TTS provider) answered with an error status.
    #[error("HTTP {status}: {message}")]
    Upstream { status: u16, message: String },
    #[error("Speech exceeded the per-request audio budget")]
    TtsBudget,
    #[error("Cloud speech request failed (HTTP {status})")]
    Bptimer {
        status: u16,
        retry_after_sec: Option<u32>,
    },
    #[error("{0}")]
    Internal(String),
}

impl VoiceError {
    pub fn validation(field: &'static str, message: impl Into<String>) -> Self {
        Self::Validation {
            field,
            message: message.into(),
        }
    }

    pub fn not_found(resource: &'static str, id: impl Into<String>) -> Self {
        Self::NotFound {
            resource,
            id: id.into(),
        }
    }

    pub fn io(context: impl Into<String>, source: std::io::Error) -> Self {
        Self::Io {
            context: context.into(),
            source,
        }
    }

    /// IO failure of `op` ("open", "write", ...) on `path`; the common shape
    /// of almost every IO error in this module, so callers don't each build
    /// the same `format!("{op} {}", path.display())` context.
    pub fn io_at(op: &'static str, path: &Path, source: std::io::Error) -> Self {
        Self::Io {
            context: format!("{op} {}", path.display()),
            source,
        }
    }

    pub fn json(context: impl Into<String>, source: serde_json::Error) -> Self {
        Self::Json {
            context: context.into(),
            source,
        }
    }

    pub fn security(message: impl Into<String>) -> Self {
        Self::Security(message.into())
    }

    pub fn code(&self) -> &'static str {
        match self {
            Self::Validation { .. } => "validation",
            Self::NotFound { .. } => "not_found",
            Self::Conflict(_) => "conflict",
            Self::Cancelled(_) => "cancelled",
            Self::Incompatible(_) => "incompatible",
            Self::Security(_) => "security",
            Self::Io { .. } => "io",
            Self::Http { .. } => "network",
            Self::Json { .. } => "invalid_data",
            Self::Process(_) => "sidecar",
            Self::Upstream { .. } => "upstream",
            Self::TtsBudget => "tts_budget",
            Self::Bptimer { status, .. } => match status {
                401 => "unauthorized",
                403 | 404 => "tts_disabled",
                409 | 412 => "voice_changed",
                429 => "rate_limited",
                503 | 502 | 504 => "unavailable",
                400 | 413 | 415 | 422 => "invalid_request",
                _ => "upstream",
            },
            Self::Internal(_) => "internal",
        }
    }

    pub fn is_retriable(&self) -> bool {
        matches!(
            self,
            Self::Conflict(_)
                | Self::Cancelled(_)
                | Self::Io { .. }
                | Self::Http { .. }
                | Self::Process(_)
                | Self::Upstream { .. }
                | Self::Bptimer {
                    status: 429 | 502 | 503 | 504,
                    ..
                }
        )
    }
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct VoiceCommandError {
    pub code: String,
    pub message: String,
    pub retriable: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub retry_after_sec: Option<u32>,
}

impl From<VoiceError> for VoiceCommandError {
    fn from(error: VoiceError) -> Self {
        Self {
            code: error.code().to_string(),
            retriable: error.is_retriable(),
            retry_after_sec: match error {
                VoiceError::Bptimer {
                    retry_after_sec, ..
                } => retry_after_sec,
                _ => None,
            },
            message: error.to_string(),
        }
    }
}
