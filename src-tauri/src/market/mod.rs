//! Share codes on bptimer.cn: publishing loadout bundles (with their custom
//! clips) and fetching them back by code. The bundle format and the import
//! wizard live in the window (`src/lib/share`); this module only moves bytes.

pub mod bundle;
pub mod client;
pub mod commands;
pub mod error;
pub mod public;
pub mod tokens;

#[cfg(test)]
mod e2e;

pub use client::MarketService;
