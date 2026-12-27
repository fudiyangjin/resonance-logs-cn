//! Which game client the capture follows.
//!
//! Everything downstream of the capture assumes one game session: one
//! `EntityContext`, one local player, one team-share identity. With two game
//! clients running on this machine (dual-boxing) their traffic would interleave
//! and the local player would flip with every packet, so the capture follows
//! one game process and ignores the other's connections:
//!
//! - the first game process seen with traffic is followed;
//! - another game process is ignored for as long as the followed one runs;
//! - once the liveness check observes that it exited, capture can follow the next process.
//!
//! The stream processor announces each new owner with `GameClientIdentified`.

use std::time::{Duration, Instant};

use log::info;

use crate::packets::game_connections::GameProcess;

/// Minimum spacing of liveness checks of the followed process while another
/// game client sends traffic.
const ALIVE_RECHECK_INTERVAL: Duration = Duration::from_secs(1);

pub struct GameFollow {
    followed: Option<u32>,
    /// When the followed process was last confirmed running.
    checked_at: Option<Instant>,
    /// The other process last reported as ignored, so it is logged once.
    reported_ignored: Option<u32>,
    alive: fn(u32) -> bool,
}

impl GameFollow {
    pub fn new() -> Self {
        Self::with_liveness(crate::packets::game_connections::process_alive)
    }

    /// Inherit the active client when opening another adapter. Check liveness
    /// on the first different PID in case the old client has already exited.
    pub(super) fn following(pid: Option<u32>) -> Self {
        Self {
            followed: pid,
            ..Self::new()
        }
    }

    fn with_liveness(alive: fn(u32) -> bool) -> Self {
        Self {
            followed: None,
            checked_at: None,
            reported_ignored: None,
            alive,
        }
    }

    /// Whether traffic of `game` passes. `now` paces the liveness checks.
    pub fn admits(&mut self, game: GameProcess, now: Instant) -> bool {
        let Some(followed) = self.followed else {
            self.follow(game.pid, now);
            return true;
        };
        if followed == game.pid {
            return true;
        }
        let recheck_due = self
            .checked_at
            .is_none_or(|at| now.saturating_duration_since(at) >= ALIVE_RECHECK_INTERVAL);
        if !recheck_due || (self.alive)(followed) {
            if recheck_due {
                self.checked_at = Some(now);
            }
            if self.reported_ignored != Some(game.pid) {
                self.reported_ignored = Some(game.pid);
                info!(
                    target: "app::capture",
                    "following game process {followed}; ignoring game process {}",
                    game.pid
                );
            }
            return false;
        }
        info!(target: "app::capture", "followed game process {followed} exited");
        self.follow(game.pid, now);
        true
    }

    fn follow(&mut self, pid: u32, now: Instant) {
        info!(target: "app::capture", "following game process {pid}");
        self.followed = Some(pid);
        self.checked_at = Some(now);
        self.reported_ignored = None;
    }
}

impl Default for GameFollow {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::packets::game_connections::Distribution;
    use std::cell::Cell;

    thread_local! {
        /// The process the fake liveness check reports as exited.
        static EXITED: Cell<Option<u32>> = const { Cell::new(None) };
        static CHECKS: Cell<usize> = const { Cell::new(0) };
    }

    fn fake_alive(pid: u32) -> bool {
        CHECKS.with(|c| c.set(c.get() + 1));
        EXITED.with(Cell::get) != Some(pid)
    }

    fn game(pid: u32) -> GameProcess {
        GameProcess {
            pid,
            distribution: Distribution::Star,
        }
    }

    fn follow() -> GameFollow {
        EXITED.with(|e| e.set(None));
        CHECKS.with(|c| c.set(0));
        GameFollow::with_liveness(fake_alive)
    }

    #[test]
    fn new_adapter_follows_the_previous_client_until_it_exits() {
        EXITED.with(|e| e.set(None));
        let mut f = GameFollow::following(Some(1));
        f.alive = fake_alive;
        let now = Instant::now();
        assert!(!f.admits(game(2), now));
        assert!(f.admits(game(1), now));
        EXITED.with(|e| e.set(Some(1)));
        assert!(f.admits(game(2), now + ALIVE_RECHECK_INTERVAL));
    }

    #[test]
    fn first_process_is_followed_and_the_other_ignored_while_it_runs() {
        let mut f = follow();
        let start = Instant::now();
        assert!(f.admits(game(1), start));
        for i in 0..100 {
            let now = start + Duration::from_millis(i * 50);
            assert!(!f.admits(game(2), now));
            assert!(f.admits(game(1), now));
        }
        // Liveness is checked at most once per interval, not per packet.
        assert!(CHECKS.with(Cell::get) <= 5, "{}", CHECKS.with(Cell::get));
    }

    #[test]
    fn the_next_process_takes_over_once_the_followed_one_exited() {
        let mut f = follow();
        let start = Instant::now();
        assert!(f.admits(game(1), start));
        EXITED.with(|e| e.set(Some(1)));
        // Within the recheck interval the exit is not noticed yet.
        assert!(!f.admits(game(2), start + ALIVE_RECHECK_INTERVAL / 2));
        assert!(f.admits(game(2), start + ALIVE_RECHECK_INTERVAL));
        assert!(!f.admits(game(1), start + ALIVE_RECHECK_INTERVAL * 3));
    }
}
