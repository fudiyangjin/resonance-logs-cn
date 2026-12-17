//! Local diagnostics only. Keep the preceding notices even if the relay is offline.
use std::collections::VecDeque;
use std::hash::{BuildHasher, RandomState};

use super::events::{EventMeta, ObservedTeamMember, TeamRosterUpdate};
use super::team_roster::{TeamMembership, TeamRoster};

const TEAM_LIMIT: usize = 20;
const HISTORY: usize = 12;

#[derive(Debug, Default)]
pub(super) struct TeamDiagnostics {
    tags: RandomState,
    recent: VecDeque<String>,
    overflow: bool,
}

impl TeamDiagnostics {
    // Stable only within this game session. Never write actual character or team IDs.
    fn tag(&self, id: i64) -> String {
        if id == 0 {
            return "-".into();
        }
        format!("{:08x}", self.tags.hash_one(id) & 0xffff_ffff)
    }

    pub fn describe(&self, update: &TeamRosterUpdate, local: Option<i64>) -> Option<String> {
        use TeamRosterUpdate::*;
        let incoming = |members: &[ObservedTeamMember]| {
            let ids = members
                .iter()
                .take(TEAM_LIMIT + 1)
                .map(|m| {
                    format!(
                        "{}@{}",
                        self.tag(m.char_id),
                        m.enter_time.unwrap_or_default()
                    )
                })
                .collect::<Vec<_>>();
            format!("n={} [{}]", members.len(), ids.join(","))
        };
        Some(match update {
            Joined { members, .. } => format!("join {}", incoming(members)),
            MemberLeft { char_id } => format!("leave {}", self.tag(*char_id)),
            Matched { members, .. } => format!("match {}", incoming(members)),
            Snapshot {
                char_id,
                team_id,
                members,
                ..
            } if local == Some(*char_id) => {
                format!("social team={} {}", self.tag(*team_id), incoming(members))
            }
            BaseReplaced(_) => "base".into(),
            Dissolved => "dissolve".into(),
            // Other profiles, slot order and profile refreshes cannot change membership.
            Snapshot { .. } | GroupsReplaced(_) | MembersRefreshed(_) => return None,
        })
    }

    pub fn local_player(&mut self, meta: EventMeta, local: i64, team: &TeamRoster) {
        if team.team_id() != 0 {
            self.record(
                meta,
                "local_player".into(),
                Some(local),
                &team.membership(),
                team,
            );
        }
    }

    pub fn record(
        &mut self,
        meta: EventMeta,
        notice: String,
        local: Option<i64>,
        before: &TeamMembership,
        team: &TeamRoster,
    ) {
        let added: Vec<_> = team
            .member_ids()
            .filter(|id| before.members.binary_search(id).is_err())
            .take(TEAM_LIMIT + 1)
            .map(|id| self.tag(id))
            .collect();
        let removed: Vec<_> = before
            .members
            .iter()
            .copied()
            .filter(|id| !team.contains(*id))
            .take(TEAM_LIMIT + 1)
            .map(|id| self.tag(id))
            .collect();
        let members = team.member_ids().count();
        // Mirror the projection's positive, distinct IDs including the local character.
        let extra = local.filter(|&id| id > 0 && !team.contains(id) && team.team_id() != 0);
        let count = team.member_ids().filter(|&id| id > 0).count() + usize::from(extra.is_some());
        let event = format!(
            "seq={} ms={} {notice} team={}->{} members={}->{members} +[{}] -[{}] self={} effective={count}",
            meta.capture_sequence,
            meta.captured_wall_ms,
            self.tag(before.team_id),
            self.tag(team.team_id()),
            before.members.len(),
            added.join(","),
            removed.join(","),
            self.tag(local.unwrap_or_default()),
        );
        let overflow = count > TEAM_LIMIT;
        if !overflow && self.overflow {
            tracing::info!(target: "app::live", "team_roster_recovered count={count} event={event}");
        }
        if self.recent.len() == HISTORY {
            self.recent.pop_front();
        }
        self.recent.push_back(event);
        if overflow && !self.overflow {
            tracing::warn!(target: "app::live", "team_roster_overflow count={count} history={}",
                self.recent.make_contiguous().join(" | "));
        }
        self.overflow = overflow;
    }
}
