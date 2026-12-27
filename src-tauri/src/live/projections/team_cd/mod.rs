//! Team cooldown sharing.
//!
//! Local side: reads the local character's cooldown records from
//! [`EntityMonitorProjection`] by revision (like voice) and turns them into a
//! [`ShareSnapshot`] anchored in game-server time. Remote side: keeps the
//! teammates' shared samples and re-anchors them with this machine's
//! server-clock offset, so every client derives charges and ready times with
//! the same [`SkillCdRecord`] math as its own HUD. Teammates that do not
//! share get their duty-skill and fantasy cooldowns from observed casts
//! ([`observed`]), published through the same sample path.

mod observed;

use std::collections::{BTreeMap, HashMap};
use std::sync::Arc;

use crate::live::bootstrap_snapshot::TeammateCdRuntimeSnapshot;
use crate::live::duty_skills;
use crate::live::entity_id::{canonical_player_uuid, uid_from_uuid};
use crate::live::ipc::models::{
    LiveTeamPayload, SkillCdState, TeamLayoutKind, TeamLayoutPayload, TeamSlotPayload,
    TeammateCdPayload, TeammateCdSource, TeammateDetail,
};
use crate::live::projections::entity_monitor::{EntityMonitorProjection, SkillCdRecord};
use crate::live::projections::player_build;
use crate::live::runtime::entity_context::EntityContext;
use crate::live::runtime::events::{DomainEnvelope, EntityUuid, MonoTimeMs, TeamKind};
use crate::live::team_link::{
    CdSample, CdTable, CharId, ShareIdentity, ShareSnapshot, TeamId, TeamLinkEvent,
    TeammateProfile, TeammateSnapshot,
};

use observed::ObservedMember;

/// Packet-derived fields of a local record; the anchor is derived from these
/// once, so a later clock-offset update does not re-send unchanged skills.
#[derive(Debug, Clone, Copy, PartialEq)]
struct RecordKey {
    duration: i32,
    cd_type: i32,
    valid_cd_time: i32,
    calculated_duration: i32,
    accelerate_rate: f32,
    received_at: i64,
}

impl RecordKey {
    fn of(record: &SkillCdRecord) -> Self {
        let state = &record.state;
        Self {
            duration: state.duration,
            cd_type: state.skill_cd_type,
            valid_cd_time: state.valid_cd_time,
            calculated_duration: state.calculated_duration,
            accelerate_rate: state.cd_accelerate_rate,
            received_at: state.received_at,
        }
    }
}

#[derive(Debug, Clone, Default)]
struct Teammate {
    profile: Option<TeammateProfile>,
    /// `skill_level_id` → latest sample.
    samples: HashMap<i32, CdSample>,
}

#[derive(Debug, Default)]
pub struct TeamCdProjection {
    seen_skill_revision: Option<u64>,
    seen_roster_revision: u64,
    offset_known: bool,
    identity: Option<ShareIdentity>,
    table: CdTable,
    shared_keys: HashMap<i32, RecordKey>,
    next_version: u64,
    pending_share: Option<ShareSnapshot>,
    config: TeammateCdRuntimeSnapshot,
    teammates: BTreeMap<CharId, Teammate>,
    observed: observed::ObservedTeam,
    link_online: bool,
    revision: u64,
    reset_revision: u32,
}

impl TeamCdProjection {
    /// Returns whether the published teammate view changed.
    pub fn apply_config(&mut self, config: &TeammateCdRuntimeSnapshot) -> bool {
        if self.config == *config {
            return false;
        }
        self.config = config.clone();
        true
    }

    /// Re-derives what the local character shares. Returns whether the
    /// published teammate view changed (a roster change prunes teammates).
    pub fn sync_local(
        &mut self,
        monitor: &EntityMonitorProjection,
        entities: &EntityContext,
    ) -> bool {
        let offset = entities.server_clock_offset_ms();
        let mut share_changed = false;

        let skill_revision = monitor.revisions().skill_cds;
        if self.seen_skill_revision != Some(skill_revision) || self.offset_known != offset.is_some()
        {
            self.seen_skill_revision = Some(skill_revision);
            self.offset_known = offset.is_some();
            share_changed |= self.rebuild_table(monitor, offset);
        }

        let roster_revision = entities.team_roster().revision();
        let mut view_changed = roster_revision != self.seen_roster_revision
            || (self.config.enabled && self.reset_revision != entities.reset_revision());
        self.seen_roster_revision = roster_revision;
        self.reset_revision = entities.reset_revision();
        let identity = local_identity(entities);
        if identity != self.identity {
            let before = self.teammates.len();
            view_changed |= match &identity {
                Some(identity) => {
                    self.teammates
                        .retain(|char_id, _| is_teammate(identity, *char_id));
                    self.observed.sync_roster(identity, entities)
                }
                None => {
                    self.teammates.clear();
                    self.observed.clear()
                }
            };
            view_changed |= self.teammates.len() != before;
            self.identity = identity;
            share_changed = true;
        }

        if share_changed {
            self.pending_share = Some(ShareSnapshot {
                identity: self.identity.clone(),
                cds: Arc::new(self.table.clone()),
            });
        }
        view_changed
    }

    fn rebuild_table(&mut self, monitor: &EntityMonitorProjection, offset: Option<i64>) -> bool {
        let current: BTreeMap<i32, &SkillCdRecord> = match offset {
            Some(_) => monitor
                .skill_cooldowns()
                .map(|record| (record.state.skill_level_id, record))
                .collect(),
            None => BTreeMap::new(),
        };
        let removed = self
            .table
            .entries
            .keys()
            .any(|skill_level_id| !current.contains_key(skill_level_id));
        if removed {
            self.table.epoch = self.table.epoch.wrapping_add(1);
            self.table.entries.clear();
            self.shared_keys.clear();
        }
        let mut changed = removed;
        for (skill_level_id, record) in current {
            let key = RecordKey::of(record);
            if self.shared_keys.get(&skill_level_id) == Some(&key) {
                continue;
            }
            let Some(offset) = offset else { continue };
            self.next_version = self.next_version.wrapping_add(1);
            self.table
                .entries
                .insert(skill_level_id, (sample(record, offset), self.next_version));
            self.shared_keys.insert(skill_level_id, key);
            changed = true;
        }
        changed
    }

    /// The latest share state, if it changed since the last call.
    pub fn take_share(&mut self) -> Option<ShareSnapshot> {
        self.pending_share.take()
    }

    /// Feeds one domain event to the observed duty cooldowns. Tracking runs
    /// while the panel is off, so turning it on mid-fight shows earlier
    /// casts; only a visible change asks for a publication.
    pub fn observe(&mut self, envelope: &DomainEnvelope, entities: &EntityContext) -> bool {
        let Some(identity) = &self.identity else {
            return false;
        };
        self.observed.observe(envelope, entities, identity) && self.config.enabled
    }

    /// Applies one relay update. Always changes the published view.
    pub fn apply_event(&mut self, event: TeamLinkEvent) -> bool {
        let identity = self.identity.as_ref();
        let allowed = |char_id: CharId| identity.is_some_and(|id| is_teammate(id, char_id));
        match event {
            TeamLinkEvent::Snapshot(members) => {
                self.link_online = true;
                self.teammates = members
                    .into_iter()
                    .filter(|member| allowed(member.char_id))
                    .map(
                        |TeammateSnapshot {
                             char_id,
                             profile,
                             samples,
                         }| {
                            let samples = samples
                                .into_iter()
                                .map(|sample| (sample.skill_level_id, sample))
                                .collect();
                            (
                                char_id,
                                Teammate {
                                    profile: Some(profile),
                                    samples,
                                },
                            )
                        },
                    )
                    .collect();
            }
            TeamLinkEvent::Member { char_id, profile } => {
                if allowed(char_id) {
                    self.teammates.entry(char_id).or_default().profile = Some(profile);
                }
            }
            TeamLinkEvent::Cd { char_id, samples } => {
                if allowed(char_id) {
                    let teammate = self.teammates.entry(char_id).or_default();
                    for sample in samples {
                        teammate.samples.insert(sample.skill_level_id, sample);
                    }
                }
            }
            TeamLinkEvent::Clear { char_id } => {
                if let Some(teammate) = self.teammates.get_mut(&char_id) {
                    teammate.samples.clear();
                }
            }
            TeamLinkEvent::Left { char_id } => {
                self.teammates.remove(&char_id);
            }
            TeamLinkEvent::LinkDown => self.link_online = false,
        }
        true
    }

    /// Builds the HUD payload with cooldowns in the local time domain.
    pub fn payload(
        &mut self,
        entities: &EntityContext,
        now_wall_ms: i64,
        now_mono: MonoTimeMs,
    ) -> LiveTeamPayload {
        self.revision = self.revision.wrapping_add(1);
        let teammates = match &self.identity {
            Some(identity) if self.config.enabled => identity
                .roster
                .iter()
                .filter(|char_id| **char_id != identity.char_id)
                .filter_map(|char_id| self.teammate_row(*char_id, entities, now_wall_ms, now_mono))
                .collect(),
            _ => Vec::new(),
        };
        let layout = self
            .config
            .enabled
            .then(|| self.team_layout(entities))
            .flatten();
        LiveTeamPayload {
            revision: self.revision,
            link_online: self.link_online,
            teammates,
            layout,
        }
    }
}

impl TeamCdProjection {
    /// Use cached values only while the teammate is out of view.
    fn school_and_duty(
        &self,
        char_id: CharId,
        entities: &EntityContext,
    ) -> (Option<i32>, Option<i32>) {
        let uuid = EntityUuid(canonical_player_uuid(char_id.0));
        match entities.entity(uuid).filter(|state| state.is_present) {
            Some(state) => (state.identity.school_id, state.duty_id()),
            None => self
                .observed
                .member(char_id)
                .map(ObservedMember::school_and_duty)
                .unwrap_or_default(),
        }
    }

    /// One teammate's row: the shared samples when the teammate shares,
    /// otherwise the duty and fantasy cooldowns observed from its casts.
    /// `None` when no shown skill applies to the teammate.
    fn teammate_row(
        &self,
        char_id: CharId,
        entities: &EntityContext,
        now_wall_ms: i64,
        now_mono: MonoTimeMs,
    ) -> Option<TeammateCdPayload> {
        let uuid = canonical_player_uuid(char_id.0);
        let observed = self.observed.member(char_id);
        let shared = self
            .teammates
            .get(&char_id)
            .and_then(|teammate| Some((teammate, teammate.profile.as_ref()?)));
        let (source, name, class_id) = match (shared, observed) {
            (Some((_, profile)), _) => (
                TeammateCdSource::Shared,
                profile.name.clone(),
                profile.class_id,
            ),
            (None, Some(member)) => {
                let live = entities
                    .entity(EntityUuid(uuid))
                    .map(|state| &state.identity);
                let name = live
                    .and_then(|identity| identity.name.clone())
                    .unwrap_or_else(|| member.name().to_owned());
                let class_id = live
                    .and_then(|identity| identity.profession_id)
                    .filter(|id| *id > 0)
                    .unwrap_or(member.class_id());
                (TeammateCdSource::Observed, name, class_id)
            }
            (None, None) => return None,
        };

        // The equipped fantasies come first; observed rows leave out the
        // one whose cooldown is not time-driven.
        let fantasies = observed
            .filter(|_| self.config.show_fantasies)
            .map(ObservedMember::fantasies)
            .unwrap_or_default()
            .into_iter()
            .filter(|(skill, stage)| {
                source == TeammateCdSource::Shared || skill.cooldown_ms(*stage) > 0
            })
            .map(|(skill, _)| skill.id());
        // A duty skill the teammate is known not to have learned is never
        // drawn; observed rows have no class skills to show.
        let selected = self
            .config
            .skills_for(class_id)
            .iter()
            .copied()
            .filter(|skill_id| {
                let is_duty = duty_skills::get(*skill_id).is_some();
                match source {
                    TeammateCdSource::Shared => {
                        !is_duty
                            || observed.and_then(|member| member.learns(*skill_id)) != Some(false)
                    }
                    TeammateCdSource::Observed => {
                        is_duty && observed.is_some_and(|member| member.shows(*skill_id))
                    }
                }
            });
        let skill_ids: Vec<i32> = fantasies.chain(selected).collect();
        if skill_ids.is_empty() {
            return None;
        }

        let offset = entities.server_clock_offset_ms();
        let skill_cds = match (source, shared) {
            (TeammateCdSource::Shared, Some((teammate, _))) => local_states(
                teammate.samples.values(),
                &skill_ids,
                offset,
                now_wall_ms,
                now_mono,
            ),
            _ => local_states(
                observed.into_iter().flat_map(|member| member.samples()),
                &skill_ids,
                offset,
                now_wall_ms,
                now_mono,
            ),
        };
        let (school_id, duty_id) = self.school_and_duty(char_id, entities);
        Some(TeammateCdPayload {
            uuid: uuid.to_string(),
            name,
            class_id,
            school_id,
            duty_id,
            skill_ids,
            source,
            skill_cds,
        })
    }
}

/// The samples of `skill_ids` in the local time domain, oldest first; none
/// until the server clock is known.
fn local_states<'a>(
    samples: impl Iterator<Item = &'a CdSample>,
    skill_ids: &[i32],
    offset: Option<i64>,
    now_wall_ms: i64,
    now_mono: MonoTimeMs,
) -> Vec<SkillCdState> {
    let Some(offset) = offset else {
        return Vec::new();
    };
    let mut states: Vec<SkillCdState> = samples
        .filter(|sample| skill_ids.contains(&sample.skill_id()))
        .map(|sample| local_state(sample, offset, now_wall_ms, now_mono))
        .collect();
    states.sort_by_key(|state| state.received_at);
    states
}

impl TeamCdProjection {
    /// Where the game's team panel draws each member, with the member's
    /// spec: from the entity in view, else the last one seen.
    fn team_layout(&self, entities: &EntityContext) -> Option<TeamLayoutPayload> {
        let layout = entities.team_roster().layout();
        if layout.slots.is_empty() {
            return None;
        }
        let local = entities.local_player().map(|local| local.uuid.0);
        Some(TeamLayoutPayload {
            reset_revision: self.reset_revision,
            kind: match layout.kind {
                TeamKind::Five => TeamLayoutKind::Five,
                TeamKind::Twenty => TeamLayoutKind::Twenty,
            },
            slots: layout
                .slots
                .into_iter()
                .map(|slot| {
                    let uuid = canonical_player_uuid(slot.char_id);
                    let (school_id, duty_id) = self.school_and_duty(CharId(slot.char_id), entities);
                    TeamSlotPayload {
                        uuid: uuid.to_string(),
                        group: slot.group,
                        row: slot.row,
                        is_self: local == Some(uuid),
                        school_id,
                        duty_id,
                    }
                })
                .collect(),
        })
    }
}

/// Only inspect the current appearance. The CD projection can retain a
/// member's spec and skills after departure, so read the entity directly.
pub(crate) fn teammate_detail(
    entities: &EntityContext,
    uuid: EntityUuid,
    now: MonoTimeMs,
) -> Option<TeammateDetail> {
    let roles = entities.roles(uuid);
    if roles.is_local_player || !roles.is_team_member {
        return None;
    }
    let state = entities.entity(uuid).filter(|entity| entity.is_present)?;
    let detail = player_build::read_detail(entities, state, now);
    if detail.name.is_none()
        && detail.class_id.is_none()
        && detail.school_id.is_none()
        && detail.ability_score.is_none()
        && detail.season_strength.is_none()
        && detail.equipment.is_empty()
        && detail.fantasies.is_empty()
        && detail.self_buff_ids.is_empty()
        && detail.imprints.is_none()
    {
        return None;
    }
    Some(detail)
}

fn is_teammate(identity: &ShareIdentity, char_id: CharId) -> bool {
    char_id != identity.char_id && identity.roster.binary_search(&char_id).is_ok()
}

/// The local character's room identity, or `None` while any part is unknown.
fn local_identity(entities: &EntityContext) -> Option<ShareIdentity> {
    let distribution = entities.game_client()?;
    let team_id = entities.team_id();
    if team_id == 0 {
        return None;
    }
    entities.server_clock_offset_ms()?;
    let local = entities.local_player()?;
    let char_id = CharId(uid_from_uuid(local.uuid.0));
    if char_id.0 <= 0 {
        return None;
    }
    let mut roster: Vec<CharId> = entities
        .team_roster()
        .member_ids()
        .map(CharId)
        .chain([char_id])
        .filter(|id| id.0 > 0)
        .collect();
    roster.sort_unstable();
    roster.dedup();
    let state = entities.entity(local.uuid);
    let name = state
        .and_then(|state| state.identity.name.clone())
        .unwrap_or_default();
    let class_id = state
        .and_then(|state| state.identity.profession_id)
        .or(entities.local_talent().profession_id)
        .unwrap_or_default();
    Some(ShareIdentity {
        distribution,
        team_id: TeamId(team_id),
        char_id,
        roster,
        name,
        class_id,
    })
}

fn sample(record: &SkillCdRecord, offset_ms: i64) -> CdSample {
    let state = &record.state;
    CdSample {
        skill_level_id: state.skill_level_id,
        duration: state.duration,
        cd_type: state.skill_cd_type,
        valid_cd_time: state.valid_cd_time,
        calculated_duration: state.calculated_duration,
        accelerate_rate: state.cd_accelerate_rate,
        anchor_server_ms: state.received_at.saturating_sub(offset_ms),
    }
}

/// Re-anchors a teammate sample: `anchor + offset` is when this machine
/// would have captured the packet, mapped onto the monotonic clock as well.
fn local_state(
    sample: &CdSample,
    offset_ms: i64,
    now_wall_ms: i64,
    now_mono: MonoTimeMs,
) -> SkillCdState {
    let received_at = sample.anchor_server_ms.saturating_add(offset_ms);
    let age_ms = now_wall_ms.saturating_sub(received_at);
    let received_mono = if age_ms >= 0 {
        now_mono.0.saturating_sub(age_ms.unsigned_abs())
    } else {
        now_mono.0.saturating_add(age_ms.unsigned_abs())
    };
    let mut record = SkillCdRecord {
        state: SkillCdState {
            skill_level_id: sample.skill_level_id,
            begin_time: 0,
            duration: sample.duration,
            skill_cd_type: sample.cd_type,
            valid_cd_time: sample.valid_cd_time,
            received_at,
            calculated_duration: sample.calculated_duration,
            cd_accelerate_rate: sample.accelerate_rate,
            ready_at_ms: None,
            max_charges: None,
            max_valid_cd_time: None,
        },
        received_mono_ms: MonoTimeMs(received_mono),
    };
    record.refresh_derived();
    record.state
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::live::bootstrap_snapshot::TeammateCdClassSkills;
    use crate::live::team_link::Distribution;

    fn cd(skill_level_id: i32, anchor: i64) -> CdSample {
        CdSample {
            skill_level_id,
            duration: 30_000,
            cd_type: 0,
            valid_cd_time: 0,
            calculated_duration: 30_000,
            accelerate_rate: 0.0,
            anchor_server_ms: anchor,
        }
    }

    fn identity(roster: &[i64]) -> ShareIdentity {
        ShareIdentity {
            distribution: Distribution::Star,
            team_id: TeamId(7),
            char_id: CharId(1),
            roster: roster.iter().copied().map(CharId).collect(),
            name: "me".into(),
            class_id: 4,
        }
    }

    fn profile(class_id: i32) -> TeammateProfile {
        TeammateProfile {
            name: "mate".into(),
            class_id,
        }
    }

    #[test]
    fn remote_anchor_maps_into_local_time() {
        // Game server says the packet was captured at 1_000_000; this machine
        // runs 250 ms ahead of the server, so it would have seen it at 1_000_250.
        let state = local_state(&cd(142_001, 1_000_000), 250, 1_010_250, MonoTimeMs(50_000));
        assert_eq!(state.received_at, 1_000_250);
        // 10 s already elapsed of a 30 s cooldown: ready 20 s from now.
        assert_eq!(state.ready_at_ms, Some(1_030_250));
    }

    #[test]
    fn events_only_keep_listed_teammates_and_filter_by_class() {
        let mut projection = TeamCdProjection {
            identity: Some(identity(&[1, 2, 3])),
            config: TeammateCdRuntimeSnapshot {
                enabled: true,
                classes: vec![TeammateCdClassSkills {
                    class_id: 4,
                    skill_ids: vec![1420],
                }],
                show_fantasies: false,
            },
            ..TeamCdProjection::default()
        };
        projection.apply_event(TeamLinkEvent::Snapshot(vec![
            TeammateSnapshot {
                char_id: CharId(2),
                profile: profile(4),
                samples: vec![cd(142_001, 1), cd(150_101, 1)],
            },
            TeammateSnapshot {
                char_id: CharId(9),
                profile: profile(4),
                samples: vec![cd(142_001, 1)],
            },
        ]));
        projection.apply_event(TeamLinkEvent::Cd {
            char_id: CharId(3),
            samples: vec![cd(142_001, 1)],
        });

        let no_clock = EntityContext::new();
        let payload = projection.payload(&no_clock, 0, MonoTimeMs(0));
        assert_eq!(
            payload.teammates.len(),
            1,
            "unknown profile and outsiders are hidden"
        );
        assert!(
            payload.teammates[0].skill_cds.is_empty(),
            "no server clock yet"
        );
        assert!(payload.link_online);

        let entities = with_server_clock(0);
        let payload = projection.payload(&entities, 10, MonoTimeMs(10));
        let skills: Vec<i32> = payload.teammates[0]
            .skill_cds
            .iter()
            .map(|state| state.skill_level_id)
            .collect();
        assert_eq!(
            skills,
            vec![142_001],
            "only the class selection is published"
        );
        assert_eq!(
            payload.teammates[0].uuid,
            canonical_player_uuid(2).to_string()
        );

        projection.apply_event(TeamLinkEvent::LinkDown);
        projection.apply_event(TeamLinkEvent::Left { char_id: CharId(2) });
        let payload = projection.payload(&entities, 10, MonoTimeMs(10));
        assert!(!payload.link_online);
        assert!(payload.teammates.is_empty());
    }

    fn with_server_clock(offset_ms: i64) -> EntityContext {
        use crate::live::runtime::events::{BatchId, EventMeta, ProtocolBatch};
        let mut entities = EntityContext::new();
        entities.apply_batch(ProtocolBatch {
            meta: EventMeta {
                batch_id: BatchId(1),
                capture_sequence: 1,
                stream_id: 1,
                stream_epoch: 1,
                captured_wall_ms: 1_000 + offset_ms,
                captured_mono_ns: 0,
                source_time_ms: Some(1_000),
            },
            observations: Vec::new(),
        });
        entities
    }

    #[test]
    fn payload_publishes_the_team_panel_layout() {
        use crate::live::runtime::events::{
            BatchId, EntityKind, EntityUuid, EventMeta, ObservedTeamBase, ObservedTeamMember,
            ProtocolBatch, ProtocolObservation, TeamRosterUpdate,
        };
        let meta = EventMeta {
            batch_id: BatchId(1),
            capture_sequence: 1,
            stream_id: 1,
            stream_epoch: 1,
            captured_wall_ms: 5_000,
            captured_mono_ns: 0,
            source_time_ms: None,
        };
        let local = EntityUuid(canonical_player_uuid(11));
        let mut entities = EntityContext::new();
        entities.apply_batch(ProtocolBatch {
            meta,
            observations: vec![
                ProtocolObservation::EntityAppeared {
                    uuid: local,
                    kind: EntityKind::Character,
                },
                ProtocolObservation::LocalPlayerChanged { uuid: Some(local) },
            ],
        });
        let monitor = EntityMonitorProjection::default();
        let mut projection = TeamCdProjection {
            config: TeammateCdRuntimeSnapshot {
                enabled: true,
                classes: Vec::new(),
                show_fantasies: false,
            },
            ..TeamCdProjection::default()
        };
        projection.sync_local(&monitor, &entities);
        assert!(
            projection
                .payload(&entities, 0, MonoTimeMs(0))
                .layout
                .is_none()
        );

        entities.apply_batch(ProtocolBatch {
            meta,
            observations: vec![ProtocolObservation::TeamRoster(TeamRosterUpdate::Joined {
                base: Some(ObservedTeamBase {
                    team_id: 7,
                    leader_id: 11,
                    kind: TeamKind::Five,
                    create_time_ms: 0,
                    groups: vec![(1, vec![22, 11])],
                }),
                members: vec![
                    ObservedTeamMember {
                        char_id: 11,
                        enter_time: Some(1),
                        group_id: Some(1),
                    },
                    ObservedTeamMember {
                        char_id: 22,
                        enter_time: Some(2),
                        group_id: Some(1),
                    },
                ],
            })],
        });
        assert!(
            projection.sync_local(&monitor, &entities),
            "a layout change republishes"
        );
        assert!(!projection.sync_local(&monitor, &entities));

        let layout = projection
            .payload(&entities, 0, MonoTimeMs(0))
            .layout
            .expect("layout");
        assert_eq!(layout.kind, TeamLayoutKind::Five);
        assert_eq!(
            layout.slots,
            vec![
                TeamSlotPayload {
                    uuid: canonical_player_uuid(11).to_string(),
                    group: 1,
                    row: 1,
                    is_self: true,
                    school_id: None,
                    duty_id: None,
                },
                TeamSlotPayload {
                    uuid: canonical_player_uuid(22).to_string(),
                    group: 1,
                    row: 2,
                    is_self: false,
                    school_id: None,
                    duty_id: None,
                },
            ]
        );

        projection.apply_config(&TeammateCdRuntimeSnapshot::default());
        assert!(
            projection
                .payload(&entities, 0, MonoTimeMs(0))
                .layout
                .is_none(),
            "disabled sharing publishes nothing"
        );
    }

    #[test]
    fn local_identity_needs_client_team_player_and_clock() {
        use crate::live::runtime::events::{
            BatchId, EntityKind, EntityUuid, EventMeta, ProtocolBatch, ProtocolObservation,
            TeamRosterUpdate,
        };
        use crate::live::runtime::team_roster::test_support::joined_team;
        let meta = EventMeta {
            batch_id: BatchId(1),
            capture_sequence: 1,
            stream_id: 1,
            stream_epoch: 1,
            captured_wall_ms: 5_000,
            captured_mono_ns: 0,
            source_time_ms: Some(4_000),
        };
        let local = EntityUuid(canonical_player_uuid(11));
        let mate = EntityUuid(canonical_player_uuid(22));
        let mut entities = EntityContext::new();
        entities.apply_batch(ProtocolBatch {
            meta,
            observations: vec![
                ProtocolObservation::EntityAppeared {
                    uuid: local,
                    kind: EntityKind::Character,
                },
                ProtocolObservation::LocalPlayerChanged { uuid: Some(local) },
                joined_team(77, &[mate, local]),
            ],
        });
        assert_eq!(
            local_identity(&entities),
            None,
            "game client not identified yet"
        );

        entities.apply_batch(ProtocolBatch {
            meta,
            observations: vec![ProtocolObservation::GameClientIdentified {
                distribution: Distribution::Bpsr,
                pid: 1,
            }],
        });
        let identity = local_identity(&entities).expect("identity");
        assert_eq!(identity.distribution, Distribution::Bpsr);
        assert_eq!(identity.team_id, TeamId(77));
        assert_eq!(identity.char_id, CharId(11));
        assert_eq!(identity.roster, vec![CharId(11), CharId(22)]);

        entities.apply_batch(ProtocolBatch {
            meta,
            observations: vec![ProtocolObservation::TeamRoster(TeamRosterUpdate::Dissolved)],
        });
        assert_eq!(local_identity(&entities), None, "left the team");
    }

    /// Duty and fantasy cooldowns of a teammate that does not share, fed
    /// batch by batch the way the runtime does: every envelope to `observe`,
    /// then the batch end.
    mod observed_casts {
        use super::*;
        use crate::live::ipc::models::{EquippedFantasy, TeammateEquipment};
        use crate::live::protocol::attrs as attr_type;
        use crate::live::runtime::events::{
            AttributeValue, BatchId, BuffEvent, BuffState, BuffTransition, BuffWireKind,
            DomainEvent, EntityIdentityPatch, EntityKind, EntityRoles, EventMeta, FieldPatch,
            ObservationOrigin, ProtocolBatch, ProtocolObservation, SeasonCultivation, SkillLevel,
            SkillPhase,
        };
        use crate::live::runtime::team_roster::test_support::joined_team;
        use crate::live::team_link::{TeammateProfile, TeammateSnapshot};

        const LOCAL: i64 = 11;
        const MATE: i64 = 22;
        const HEALER: i32 = 5;
        /// The local wall clock runs this far ahead of the game server.
        const OFFSET: i64 = 1_000;

        fn uuid(char_id: i64) -> EntityUuid {
            EntityUuid(canonical_player_uuid(char_id))
        }

        fn wall(batch: u64) -> i64 {
            100_000 + batch as i64 * 1_000
        }

        fn server(batch: u64) -> i64 {
            wall(batch) - OFFSET
        }

        fn meta(batch: u64) -> EventMeta {
            EventMeta {
                batch_id: BatchId(batch),
                capture_sequence: batch,
                stream_id: 1,
                stream_epoch: 1,
                captured_wall_ms: wall(batch),
                captured_mono_ns: batch * 1_000_000_000,
                source_time_ms: Some(server(batch)),
            }
        }

        fn int(attr_id: i32, value: i64) -> ProtocolObservation {
            ProtocolObservation::AttributeUpdated {
                uuid: uuid(MATE),
                attr_id,
                value: AttributeValue::Int(value),
                origin: ObservationOrigin::Delta,
            }
        }

        struct Fixture {
            entities: EntityContext,
            projection: TeamCdProjection,
            batch: u64,
        }

        impl Fixture {
            /// The local player and a healer teammate in view, not yet in a
            /// team, with `selection` picked for healers.
            fn new(selection: &[i32]) -> Self {
                let mut fixture = Self {
                    entities: EntityContext::new(),
                    projection: TeamCdProjection {
                        config: TeammateCdRuntimeSnapshot {
                            enabled: true,
                            classes: vec![TeammateCdClassSkills {
                                class_id: HEALER,
                                skill_ids: selection.to_vec(),
                            }],
                            show_fantasies: false,
                        },
                        ..TeamCdProjection::default()
                    },
                    batch: 0,
                };
                fixture.apply(vec![
                    ProtocolObservation::EntityAppeared {
                        uuid: uuid(LOCAL),
                        kind: EntityKind::Character,
                    },
                    ProtocolObservation::LocalPlayerChanged {
                        uuid: Some(uuid(LOCAL)),
                    },
                    ProtocolObservation::GameClientIdentified {
                        distribution: Distribution::Bpsr,
                        pid: 1,
                    },
                    ProtocolObservation::EntityAppeared {
                        uuid: uuid(MATE),
                        kind: EntityKind::Character,
                    },
                    ProtocolObservation::IdentityUpdated {
                        uuid: uuid(MATE),
                        patch: EntityIdentityPatch {
                            name: FieldPatch::Set("mate".into()),
                            profession_id: FieldPatch::Set(HEALER),
                            ..EntityIdentityPatch::default()
                        },
                    },
                ]);
                fixture
            }

            fn apply(&mut self, observations: Vec<ProtocolObservation>) -> bool {
                self.batch += 1;
                let events = self.entities.apply_batch(ProtocolBatch {
                    meta: meta(self.batch),
                    observations,
                });
                let mut changed = false;
                for envelope in &events {
                    changed |= self.projection.observe(envelope, &self.entities);
                }
                let roster_changed = self
                    .projection
                    .sync_local(&EntityMonitorProjection::default(), &self.entities);
                changed | roster_changed
            }

            fn join(&mut self) -> bool {
                self.apply(vec![joined_team(77, &[uuid(LOCAL), uuid(MATE)])])
            }

            fn learn(&mut self, skills: &[(i32, u8)]) -> bool {
                self.learn_with_stages(
                    &skills
                        .iter()
                        .map(|&(skill_id, level)| (skill_id, level, 0))
                        .collect::<Vec<_>>(),
                )
            }

            /// `(skill_id, level, remodel stage)`: the stage is a fantasy's.
            fn learn_with_stages(&mut self, skills: &[(i32, u8, u8)]) -> bool {
                let levels: Vec<SkillLevel> = skills
                    .iter()
                    .map(|&(skill_id, level, remodel_level)| SkillLevel {
                        skill_id,
                        level,
                        remodel_level,
                    })
                    .collect();
                self.apply(vec![ProtocolObservation::SkillLevelsObserved {
                    entity_uuid: uuid(MATE),
                    levels: levels.into(),
                }])
            }

            /// A cast in the next batch, begun `begin_delay_ms` after that
            /// batch's server time; level 0 is the value-less attribute.
            fn cast(
                &mut self,
                skill_id: i32,
                cast_uuid: i64,
                level: i64,
                begin_delay_ms: i64,
            ) -> bool {
                let begin = server(self.batch + 1) + begin_delay_ms;
                self.apply(vec![
                    int(attr_type::ATTR_SKILL_UUID, cast_uuid),
                    int(attr_type::ATTR_SKILL_LEVEL, level),
                    int(attr_type::ATTR_SKILL_BEGIN_TIME, begin),
                    ProtocolObservation::SkillLifecycleChanged {
                        caster_uuid: uuid(MATE),
                        skill_id,
                        phase: SkillPhase::Observed,
                        target_uuid: None,
                    },
                ])
            }

            /// A buff applied to the teammate in the current batch.
            fn buff(&mut self, base_id: i32) -> bool {
                self.buff_event(BuffTransition::Applied, 1, base_id)
            }

            /// A buff event on the teammate in the current batch.
            fn buff_event(
                &mut self,
                transition: BuffTransition,
                instance_id: i64,
                base_id: i32,
            ) -> bool {
                let target = self.entities.entity(uuid(MATE)).expect("mate").entity;
                let envelope = DomainEnvelope {
                    sequence: 0,
                    batch_id: BatchId(self.batch),
                    occurred_at_ms: wall(self.batch),
                    meta: meta(self.batch),
                    event_index: 0,
                    segment_id: None,
                    event: DomainEvent::BuffChanged(BuffEvent {
                        transition,
                        wire_kind: BuffWireKind::Add,
                        duration_updated: false,
                        previous_layer: None,
                        state: BuffState {
                            target,
                            instance_id,
                            base_id,
                            layer: 1,
                            source: None,
                            resolved_owner: None,
                            source_config_id: None,
                            imprint_origin: None,
                            duration_ms: None,
                            started_wall_ms: None,
                            expires_wall_ms: None,
                            started_mono_ms: None,
                            expires_mono_ms: None,
                            effect_ids: Arc::from([]),
                            energy_display_id: None,
                        },
                        target_roles: EntityRoles {
                            is_local_player: false,
                            is_team_member: true,
                            is_current_target: false,
                        },
                    }),
                };
                self.projection.observe(&envelope, &self.entities)
            }

            fn mate_row(&mut self) -> Option<TeammateCdPayload> {
                let now = wall(self.batch);
                let mate = uuid(MATE).0.to_string();
                self.projection
                    .payload(&self.entities, now, MonoTimeMs(now as u64))
                    .teammates
                    .into_iter()
                    .find(|row| row.uuid == mate)
            }
        }

        #[test]
        fn a_cast_publishes_the_cooldown_of_its_level() {
            let mut fixture = Fixture::new(&[3313, 3021, 1234]);
            fixture.join();
            assert!(fixture.learn(&[(3313, 1), (3021, 4)]));

            let row = fixture.mate_row().expect("row before any cast");
            assert_eq!(row.source, TeammateCdSource::Observed);
            assert_eq!(row.name, "mate");
            assert_eq!(
                row.skill_ids,
                vec![3313, 3021],
                "learned duty skills only; class skills have no source"
            );
            assert!(row.skill_cds.is_empty(), "drawn as ready");

            assert!(fixture.cast(3021, 900, 4, -200));
            let begin = server(fixture.batch) - 200;
            let row = fixture.mate_row().expect("row");
            let [cd] = row.skill_cds.as_slice() else {
                panic!("one cooldown expected: {:?}", row.skill_cds);
            };
            assert_eq!(cd.skill_level_id, 302_104);
            assert_eq!(cd.duration, 90_000);
            assert_eq!(cd.received_at, begin + OFFSET);
            assert_eq!(cd.ready_at_ms, Some(begin + OFFSET + 90_000));

            assert!(
                !fixture.cast(3021, 900, 4, 0),
                "the same cast instance is counted once"
            );
            assert!(fixture.cast(3021, 901, 0, 0), "a value-less level");
            let row = fixture.mate_row().expect("row");
            assert_eq!(
                row.skill_cds[0].duration, 90_000,
                "falls back to the learned level"
            );
        }

        #[test]
        fn casts_of_other_skills_and_before_joining_are_ignored() {
            let mut fixture = Fixture::new(&[3313]);
            assert!(!fixture.cast(3313, 1, 1, 0), "not in a team yet");
            fixture.join();
            assert!(!fixture.cast(1901, 2, 1, 0), "not a duty skill");
            assert!(fixture.cast(3313, 3, 1, 0));
        }

        /// The teammate's spec on their card of the team layout.
        fn mate_school(fixture: &mut Fixture) -> Option<i32> {
            let mate = canonical_player_uuid(MATE).to_string();
            fixture
                .projection
                .payload(&fixture.entities, 0, MonoTimeMs(0))
                .layout
                .expect("layout")
                .slots
                .into_iter()
                .find(|slot| slot.uuid == mate)
                .and_then(|slot| slot.school_id)
        }

        fn set_school(school_id: i32) -> ProtocolObservation {
            ProtocolObservation::IdentityUpdated {
                uuid: uuid(MATE),
                patch: EntityIdentityPatch {
                    school_id: FieldPatch::Set(school_id),
                    ..EntityIdentityPatch::default()
                },
            }
        }

        #[test]
        fn teammate_duty_follows_attribute_changes_without_changing_cd_selection() {
            let mut f = Fixture::new(&[3021]);
            f.join();
            f.learn(&[(3021, 1)]);
            let duty = |value| int(attr_type::ATTR_CUR_DUTY_ID, value);
            assert!(f.apply(vec![duty(1), set_school(110)]));
            let row = f.mate_row().unwrap();
            assert_eq!((row.school_id, row.duty_id), (Some(110), Some(1)));
            assert_eq!(
                teammate_detail(&f.entities, uuid(MATE), MonoTimeMs(0))
                    .unwrap()
                    .duty_id,
                Some(1)
            );
            assert!(f.apply(vec![duty(2)]));
            let support = f.mate_row().unwrap();
            assert_eq!(support.duty_id, Some(2));
            assert_eq!(row.skill_ids, support.skill_ids);
            assert!(!f.apply(vec![duty(2)]));
            assert!(f.apply(vec![duty(0)]));
            assert_eq!(f.mate_row().unwrap().duty_id, Some(0));
            assert!(f.apply(vec![duty(1)]));
            f.apply(vec![ProtocolObservation::EntityDisappeared {
                uuid: uuid(MATE),
            }]);
            assert_eq!(f.mate_row().unwrap().duty_id, Some(1));
            f.apply(vec![
                ProtocolObservation::EntityAppeared {
                    uuid: uuid(MATE),
                    kind: EntityKind::Character,
                },
                set_school(110),
            ]);
            assert_eq!(f.mate_row().unwrap().duty_id, None);
        }

        #[test]
        fn teammate_detail_uses_current_appearance_and_replaces_equipment_as_a_list() {
            let mut f = Fixture::new(&[]);
            let mate = uuid(MATE);
            let read = |f: &Fixture| teammate_detail(&f.entities, mate, MonoTimeMs(0));
            assert!(read(&f).is_none(), "nearby but not in the team");
            f.join();
            assert!(teammate_detail(&f.entities, uuid(LOCAL), MonoTimeMs(0)).is_none());
            f.learn_with_stages(&[(3925, 1, 3)]);
            f.apply(vec![
                set_school(111),
                int(attr_type::ATTR_FIGHT_POINT, 123456),
                int(attr_type::ATTR_SEASON_STRENGTH, 2400),
                ProtocolObservation::SeasonState {
                    season_id: 4,
                    cultivation: Some(SeasonCultivation::default()),
                    is_baseline: true,
                },
                ProtocolObservation::EquipmentObserved {
                    entity_uuid: mate,
                    equipment: Box::new([(200, Some(2_002_018)), (201, Some(2_011_940))]),
                },
            ]);
            let snapshot = read(&f).unwrap();
            assert_eq!(snapshot.uuid, mate.0.to_string());
            assert_eq!(snapshot.name.as_deref(), Some("mate"));
            assert_eq!(snapshot.class_id, Some(HEALER));
            assert_eq!(snapshot.school_id, Some(111));
            assert_eq!(snapshot.ability_score, Some(123456));
            assert_eq!(snapshot.season_strength, Some(2400));
            assert_eq!(snapshot.season_id, Some(4));
            assert_eq!(
                snapshot.fantasies,
                vec![EquippedFantasy {
                    skill_id: 3925,
                    remodel_level: 3
                }]
            );

            assert!(
                !f.apply(vec![ProtocolObservation::EquipmentObserved {
                    entity_uuid: mate,
                    equipment: Box::new([(200, None)]),
                }]),
                "equipment changes do not republish CDs"
            );
            assert_eq!(
                snapshot.equipment.len(),
                2,
                "a previous snapshot stays unchanged"
            );
            f.apply(vec![set_school(110)]);
            assert_eq!(
                read(&f).unwrap().equipment,
                vec![TeammateEquipment {
                    slot: 200,
                    equip_id: None
                }]
            );

            f.apply(vec![ProtocolObservation::EntityDisappeared { uuid: mate }]);
            assert!(read(&f).is_none());
            f.apply(vec![ProtocolObservation::EntityAppeared {
                uuid: mate,
                kind: EntityKind::Character,
            }]);
            assert!(read(&f).is_none(), "no data in this appearance yet");
            f.apply(vec![set_school(111)]);
            let partial = read(&f).unwrap();
            assert!(partial.equipment.is_empty());
            assert!(partial.fantasies.is_empty());
            assert_eq!(partial.ability_score, None);
            f.learn_with_stages(&[(3925, 1, 3)]);
            assert_eq!(read(&f).unwrap().fantasies, snapshot.fantasies);
        }

        fn imprint_buff(
            instance_id: i64,
            base_id: i32,
            level: u8,
            source_type: u8,
        ) -> crate::live::runtime::events::ObservedBuff {
            use crate::live::runtime::events::{ImprintOrigin, ObservedBuff};
            ObservedBuff {
                instance_id,
                base_id,
                layer: 1,
                source_uuid: Some(uuid(MATE)),
                source_config_id: Some(0),
                imprint_origin: Some(ImprintOrigin { source_type, level }),
                duration_ms: None,
                started_wall_ms: None,
                expires_wall_ms: None,
                started_mono_ms: None,
                expires_mono_ms: None,
                effect_ids: Arc::from([]),
                energy_display_id: None,
            }
        }

        #[test]
        fn s5_direct_slots_and_observed_instances_stay_separate() {
            use crate::live::ipc::models::PlayerImprints;
            let mut f = Fixture::new(&[]);
            f.join();
            // Same loadout seen through the container and the six visible buffs.
            let slots = vec![
                1030907, 1000608, 1000808, 1001506, 1001008, 1031806, 1031905, 1031009, 1001305,
                1000107,
            ];
            let buffs: Vec<_> = [
                (75, 3058050, 8),
                (73, 3060618, 5),
                (76, 3060617, 6),
                (81, 3060608, 7),
                (74, 3060609, 9),
                (77, 3058070, 8),
            ]
            .into_iter()
            .map(|(instance, id, level)| imprint_buff(instance, id, level, 10))
            .collect();
            f.apply(vec![
                ProtocolObservation::SeasonState {
                    season_id: 5,
                    cultivation: None,
                    is_baseline: true,
                },
                ProtocolObservation::LocalImprints {
                    entry_ids: Some(slots),
                },
                ProtocolObservation::BuffSnapshot {
                    target_uuid: uuid(LOCAL),
                    buffs: buffs
                        .iter()
                        .cloned()
                        .map(|mut b| {
                            b.source_uuid = Some(uuid(LOCAL));
                            b
                        })
                        .collect(),
                },
                ProtocolObservation::BuffSnapshot {
                    target_uuid: uuid(MATE),
                    buffs,
                },
            ]);
            let now = meta(f.batch).mono_ms();
            let local = || {
                player_build::capture(&f.entities, f.entities.entity(uuid(LOCAL)).unwrap(), 0, now)
                    .unwrap()
                    .snapshot
                    .detail
            };
            let Some(PlayerImprints::Direct(own)) = local().imprints else {
                panic!("expected direct slots")
            };
            let Some(PlayerImprints::Observed(observed)) =
                teammate_detail(&f.entities, uuid(MATE), now)
                    .unwrap()
                    .imprints
            else {
                panic!("expected visible effects")
            };
            assert_eq!(own.len(), 10);
            assert_eq!(own.iter().filter(|v| v.quality == 3).count(), 6);
            assert_eq!(own.iter().filter(|v| v.quality == 4).count(), 4);
            assert_eq!(observed.len(), 6);
            assert_eq!(observed.iter().filter(|v| v.quality == 3).count(), 3);
            assert!(observed.iter().all(|v| v.count == 1 && own.contains(v)));
            // Invalidation must not present leftover buffs as a complete local set.
            f.apply(vec![ProtocolObservation::LocalImprints { entry_ids: None }]);
            assert!(
                player_build::read_detail(
                    &f.entities,
                    f.entities.entity(uuid(LOCAL)).unwrap(),
                    now
                )
                .imprints
                .is_none()
            );
        }

        #[test]
        fn current_season_excludes_previous_cultivation_data_from_the_snapshot() {
            let mut f = Fixture::new(&[]);
            f.apply(vec![
                ProtocolObservation::SeasonState {
                    season_id: 4,
                    cultivation: Some(SeasonCultivation::new(vec![15], vec![20030003])),
                    is_baseline: true,
                },
                ProtocolObservation::SeasonState {
                    season_id: 5,
                    cultivation: None,
                    is_baseline: true,
                },
                ProtocolObservation::LocalImprints {
                    entry_ids: Some(vec![1000107]),
                },
            ]);
            let build = player_build::capture(
                &f.entities,
                f.entities.entity(uuid(LOCAL)).unwrap(),
                0,
                meta(f.batch).mono_ms(),
            )
            .unwrap();
            assert_eq!(build.snapshot.detail.season_id, Some(5));
            assert!(build.snapshot.detail.imprints.is_some());
            assert_eq!(build.snapshot.factor_item_ids, None);
            assert_eq!(build.snapshot.template_ids, None);
            assert!(!build.can_group);
        }

        #[test]
        fn s4_imprints_count_instances_across_levels_but_ignore_refreshes_and_other_sources() {
            use crate::live::ipc::models::{ImprintCount, PlayerImprints};
            use crate::live::runtime::events::ObservedBuffChange;
            let mut f = Fixture::new(&[]);
            f.join();
            let mate = uuid(MATE);
            let mut buffs: Vec<_> = (1..=10)
                .map(|i| imprint_buff(i, 3051608, if i <= 5 { 9 } else { 10 }, 13))
                .collect();
            buffs.push(imprint_buff(11, 3051608, 9, 10)); // another season
            buffs.push(imprint_buff(12, 3051608, 99, 13)); // unknown level
            buffs.push(imprint_buff(13, 3059290, 1, 13)); // unrelated factor
            let mut external = imprint_buff(14, 3051608, 10, 13);
            external.source_uuid = Some(uuid(LOCAL));
            buffs.push(external);
            let mut refresh = buffs[0].clone();
            refresh.layer = 8;
            refresh.duration_ms = Some(500);
            f.apply(vec![
                ProtocolObservation::SeasonState {
                    season_id: 4,
                    cultivation: None,
                    is_baseline: true,
                },
                ProtocolObservation::BuffSnapshot {
                    target_uuid: mate,
                    buffs,
                },
                ProtocolObservation::BuffChanged {
                    target_uuid: mate,
                    change: ObservedBuffChange::Applied { buff: refresh },
                },
            ]);
            let expected = |count| {
                Some(PlayerImprints::Observed(vec![ImprintCount {
                    group_id: 409,
                    quality: 4,
                    count,
                }]))
            };
            let now = meta(f.batch).mono_ms();
            assert_eq!(
                teammate_detail(&f.entities, mate, now).unwrap().imprints,
                expected(10)
            );
            assert_eq!(
                teammate_detail(&f.entities, mate, now.saturating_add(500))
                    .unwrap()
                    .imprints,
                expected(9)
            );
            f.apply(vec![ProtocolObservation::BuffChanged {
                target_uuid: mate,
                change: ObservedBuffChange::Remove { instance_id: 2 },
            }]);
            assert_eq!(
                teammate_detail(&f.entities, mate, meta(f.batch).mono_ms())
                    .unwrap()
                    .imprints,
                expected(8)
            );
        }

        #[test]
        fn teammate_detail_keeps_only_live_self_applied_buff_ids() {
            use crate::live::runtime::events::ObservedBuff;
            let mut f = Fixture::new(&[]);
            f.join();
            let applied = |instance_id, base_id, source, duration_ms| ObservedBuff {
                instance_id,
                base_id,
                layer: 1,
                source_uuid: Some(uuid(source)),
                source_config_id: None,
                imprint_origin: None,
                duration_ms,
                started_wall_ms: None,
                expires_wall_ms: None,
                started_mono_ms: None,
                expires_mono_ms: None,
                effect_ids: Arc::from([]),
                energy_display_id: None,
            };
            f.apply(vec![ProtocolObservation::BuffSnapshot {
                target_uuid: uuid(MATE),
                buffs: vec![
                    applied(1, 3100, MATE, None),
                    applied(2, 3100, MATE, None),
                    applied(3, 3200, LOCAL, None),
                    applied(4, 3300, MATE, Some(500)),
                ],
            }]);
            let now = meta(f.batch).mono_ms();
            let ids = |time| {
                teammate_detail(&f.entities, uuid(MATE), time)
                    .unwrap()
                    .self_buff_ids
            };
            assert_eq!(ids(now), vec![3100, 3300]);
            assert_eq!(ids(now.saturating_add(500)), vec![3100]);
        }

        #[test]
        fn layout_invalidates_inspection_on_scene_entry_and_container_reset_only() {
            let mut f = Fixture::new(&[]);
            f.join();
            let revision = |f: &Fixture| {
                f.projection
                    .team_layout(&f.entities)
                    .unwrap()
                    .reset_revision
            };
            let start = revision(&f);
            f.apply(vec![set_school(110)]);
            assert_eq!(revision(&f), start);
            let enter = ProtocolObservation::SceneChanged {
                scene_id: 32,
                difficulty: None,
            };
            assert!(f.apply(vec![enter.clone()]));
            assert_eq!(revision(&f), start + 1);
            assert!(teammate_detail(&f.entities, uuid(MATE), MonoTimeMs(0)).is_none());
            f.apply(vec![ProtocolObservation::DungeonDifficultyChanged {
                difficulty: 9,
            }]);
            assert_eq!(revision(&f), start + 1);
            assert!(
                f.apply(vec![enter]),
                "same scene, same roster, new entities"
            );
            assert_eq!(revision(&f), start + 2);
            assert!(f.apply(vec![ProtocolObservation::ContainerReset]));
            assert_eq!(revision(&f), start + 3);
        }

        #[test]
        fn a_teammates_spec_rides_on_their_card_and_outlives_the_entity() {
            let mut fixture = Fixture::new(&[3313]);
            fixture.join();
            assert_eq!(mate_school(&mut fixture), None, "not seen yet");

            assert!(
                fixture.apply(vec![set_school(111)]),
                "a new spec republishes"
            );
            assert_eq!(mate_school(&mut fixture), Some(111));
            assert!(
                !fixture.apply(vec![set_school(111)]),
                "an unchanged one does not"
            );
            assert!(fixture.apply(vec![set_school(110)]), "a respec republishes");

            // A scene change drops every entity; the local player comes back
            // in the same batch, the teammate only once in view again.
            fixture.apply(vec![
                ProtocolObservation::ContainerReset,
                ProtocolObservation::EntityAppeared {
                    uuid: uuid(LOCAL),
                    kind: EntityKind::Character,
                },
                ProtocolObservation::LocalPlayerChanged {
                    uuid: Some(uuid(LOCAL)),
                },
            ]);
            assert!(fixture.entities.entity(uuid(MATE)).is_none());
            assert_eq!(mate_school(&mut fixture), Some(110), "the last one seen");
        }

        #[test]
        fn duty_cells_follow_the_learned_list_and_a_sharing_teammate_wins() {
            let mut fixture = Fixture::new(&[3313, 3021, 1234]);
            fixture.join();
            fixture.learn(&[(3313, 1)]);
            assert_eq!(fixture.mate_row().expect("row").skill_ids, vec![3313]);

            fixture
                .projection
                .apply_event(TeamLinkEvent::Snapshot(vec![TeammateSnapshot {
                    char_id: CharId(MATE),
                    profile: TeammateProfile {
                        name: "shared".into(),
                        class_id: HEALER,
                    },
                    samples: Vec::new(),
                }]));
            let row = fixture.mate_row().expect("row");
            assert_eq!(row.source, TeammateCdSource::Shared);
            assert_eq!(row.name, "shared");
            assert_eq!(
                row.skill_ids,
                vec![3313, 1234],
                "an unlearned duty skill stays hidden for sharing teammates too"
            );
        }

        #[test]
        fn a_list_seen_before_joining_seeds_the_teammate() {
            let mut fixture = Fixture::new(&[3313]);
            assert!(!fixture.learn(&[(3313, 1)]), "no team yet");
            assert!(fixture.join());
            assert_eq!(fixture.mate_row().expect("row").skill_ids, vec![3313]);
        }

        #[test]
        fn a_reset_buff_clears_cooldowns_and_drops_casts_before_the_clear() {
            let mut fixture = Fixture::new(&[3313]);
            fixture.join();
            fixture.learn(&[(3313, 1)]);
            fixture.cast(3313, 1, 1, 0);
            assert!(fixture.buff(510_072));
            assert!(fixture.mate_row().expect("row").skill_cds.is_empty());

            // The game clears 3.5 s after the buff: a cast before that is
            // wiped by the clear, one after it counts.
            assert!(!fixture.cast(3313, 2, 1, 0));
            fixture.apply(Vec::new());
            fixture.apply(Vec::new());
            assert!(fixture.cast(3313, 3, 1, 0));
            assert_eq!(fixture.mate_row().expect("row").skill_cds.len(), 1);
            assert!(!fixture.buff(1_234), "other buffs keep cooldowns");
        }

        #[test]
        fn unyielding_spirit_spends_and_refills_charges() {
            let mut fixture = Fixture::new(&[3612]);
            fixture.join();
            fixture.learn(&[(3612, 1)]);
            fixture.cast(3612, 1, 1, 0);
            let row = fixture.mate_row().expect("row");
            assert_eq!(row.skill_cds[0].max_charges, Some(2));
            assert_eq!(row.skill_cds[0].ready_at_ms, None, "one charge left");

            fixture.cast(3612, 2, 1, 0);
            let begin = server(fixture.batch);
            let row = fixture.mate_row().expect("row");
            assert_eq!(
                row.skill_cds[0].ready_at_ms,
                Some(begin + OFFSET + 79_000),
                "both spent; 1 s of the next charge had refilled"
            );
        }

        const DECREE: i32 = 3921;
        const SUPERCONDUCT: i32 = 3971;
        /// Cooldown not time-driven: never derived.
        const WATER_BULLET: i32 = 3999;
        const ACCELERATE_BUFF: i32 = 2_110_034;

        /// A healer with 3313 learned and three fantasies at stage 5 equipped
        /// (two in the game; three cover the untimed one), fantasies on.
        fn fantasy_fixture() -> Fixture {
            let mut fixture = Fixture::new(&[3313]);
            fixture.projection.config.show_fantasies = true;
            fixture.join();
            fixture.learn_with_stages(&[
                (3313, 1, 0),
                (SUPERCONDUCT, 1, 5),
                (DECREE, 1, 5),
                (WATER_BULLET, 1, 5),
            ]);
            fixture
        }

        fn ready_at(row: &TeammateCdPayload, skill_id: i32) -> Option<i64> {
            row.skill_cds
                .iter()
                .find(|cd| cd.skill_level_id / 100 == skill_id)
                .expect("cooldown")
                .ready_at_ms
        }

        #[test]
        fn equipped_fantasies_come_before_the_selection() {
            let mut fixture = fantasy_fixture();
            assert_eq!(
                fixture.mate_row().expect("row").skill_ids,
                vec![DECREE, SUPERCONDUCT, 3313],
                "by skill id; the untimed fantasy is not derived"
            );

            fixture.learn_with_stages(&[(3313, 1, 0), (3903, 1, 5)]);
            assert_eq!(
                fixture.mate_row().expect("row").skill_ids,
                vec![3903, 3313],
                "a fantasy swap follows the list"
            );

            fixture.projection.config.show_fantasies = false;
            assert_eq!(fixture.mate_row().expect("row").skill_ids, vec![3313]);
        }

        #[test]
        fn a_fantasy_cast_uses_the_cooldown_of_its_stage() {
            let mut fixture = fantasy_fixture();
            assert!(fixture.cast(SUPERCONDUCT, 1, 1, 0));
            let begin = server(fixture.batch);
            let row = fixture.mate_row().expect("row");
            let [cd] = row.skill_cds.as_slice() else {
                panic!("one cooldown expected: {:?}", row.skill_cds);
            };
            assert_eq!(cd.skill_level_id, 397_101);
            assert_eq!(cd.duration, 80_000, "120 s less 40 s at stage 5");
            assert_eq!(cd.ready_at_ms, Some(begin + OFFSET + 80_000));
            assert!(!fixture.cast(WATER_BULLET, 2, 1, 0), "untimed");
        }

        #[test]
        fn time_decree_speeds_up_fantasies_but_not_duty_skills() {
            let mut fixture = fantasy_fixture();
            fixture.cast(SUPERCONDUCT, 1, 1, 0);
            fixture.cast(3313, 2, 1, 0);
            let duty_ready = ready_at(&fixture.mate_row().expect("row"), 3313);

            fixture.apply(Vec::new());
            assert!(fixture.buff_event(BuffTransition::Applied, 7, ACCELERATE_BUFF));
            // 2 s done, 78 s left at double speed.
            let applied = wall(fixture.batch);
            let row = fixture.mate_row().expect("row");
            assert_eq!(ready_at(&row, SUPERCONDUCT), Some(applied + 39_000));
            assert_eq!(ready_at(&row, 3313), duty_ready);

            fixture.apply(Vec::new());
            assert!(
                !fixture.buff_event(BuffTransition::Removed, 8, ACCELERATE_BUFF),
                "another instance"
            );
            assert!(fixture.buff_event(BuffTransition::Removed, 7, ACCELERATE_BUFF));
            // 2 + 1×2 s done, 76 s left at normal speed.
            let removed = wall(fixture.batch);
            let row = fixture.mate_row().expect("row");
            assert_eq!(ready_at(&row, SUPERCONDUCT), Some(removed + 76_000));
            assert_eq!(ready_at(&row, 3313), duty_ready);
        }

        #[test]
        fn a_sharing_teammate_shows_its_equipped_fantasies() {
            let mut fixture = fantasy_fixture();
            fixture
                .projection
                .apply_event(TeamLinkEvent::Snapshot(vec![TeammateSnapshot {
                    char_id: CharId(MATE),
                    profile: TeammateProfile {
                        name: "shared".into(),
                        class_id: HEALER,
                    },
                    samples: Vec::new(),
                }]));
            let row = fixture.mate_row().expect("row");
            assert_eq!(row.source, TeammateCdSource::Shared);
            assert_eq!(
                row.skill_ids,
                vec![DECREE, SUPERCONDUCT, WATER_BULLET, 3313],
                "shared cooldowns need no derivation"
            );
        }
    }
}
