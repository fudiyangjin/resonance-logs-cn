//! Segment-scoped timeline projection: cast markers and the start /
//! completion edges of configured local casts ("记录持续技能").

use std::collections::HashSet;

use crate::database::history_codec::{HistoryCastKind, HistoryTrackedCast, TrackedCastEdge};
use crate::live::fantasy_skills::FantasySkill;
use crate::live::marker_skills::is_key_skill_marker;
use crate::live::runtime::entity_context::EntityContext;
use crate::live::runtime::events::{
    BatchId, DomainEnvelope, DomainEvent, EntityRef, EntityUuid, SkillPhase,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TimelineMarker {
    pub caster: EntityRef,
    pub skill_id: i64,
    pub kind: HistoryCastKind,
    /// Fantasy remodel tier when known. Boss / key-skill markers leave this empty.
    pub remodel_level: Option<i64>,
}

/// Everything one domain event contributes to the timeline. A configured
/// key skill can be both a marker and a tracked cast edge.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct TimelineFacts {
    pub marker: Option<TimelineMarker>,
    pub tracked: Option<HistoryTrackedCast>,
}

#[derive(Debug, Default)]
pub struct TimelineProjection {
    current_batch: Option<BatchId>,
    seen_boss_markers: HashSet<(EntityUuid, i64)>,
    /// Skill ids, normalized by `MonitorRuntimeSnapshot::normalize`: sorted
    /// and unique.
    tracked_casts: Box<[i32]>,
}

impl TimelineProjection {
    pub fn reset_runtime(&mut self) {
        self.current_batch = None;
        self.seen_boss_markers.clear();
    }

    pub fn set_tracked_casts(&mut self, skill_ids: &[i32]) {
        debug_assert!(skill_ids.windows(2).all(|pair| pair[0] < pair[1]));
        self.tracked_casts = skill_ids.into();
    }

    /// Whether the event feeds the timeline at all. Side-effect free, so the
    /// live core can use it to route (or buffer as a segment opener) only the
    /// events [`Self::classify`] will consume.
    pub fn routes(&self, envelope: &DomainEnvelope, entities: &EntityContext) -> bool {
        classify_marker(envelope, entities).is_some()
            || tracked_edge(envelope, entities, &self.tracked_casts).is_some()
    }

    pub fn classify(
        &mut self,
        envelope: &DomainEnvelope,
        entities: &EntityContext,
    ) -> TimelineFacts {
        if self.current_batch != Some(envelope.batch_id) {
            self.current_batch = Some(envelope.batch_id);
            self.seen_boss_markers.clear();
        }
        let marker = classify_marker(envelope, entities).filter(|marker| {
            marker.kind != HistoryCastKind::BossSkill
                || self
                    .seen_boss_markers
                    .insert((marker.caster.uuid, marker.skill_id))
        });
        let tracked = tracked_edge(envelope, entities, &self.tracked_casts).map(
            |(caster, skill_id, edge)| HistoryTrackedCast {
                caster_entity_id: caster.uuid.0,
                skill_id,
                edge,
            },
        );
        TimelineFacts { marker, tracked }
    }
}

/// A configured local cast's start or completion.
///
/// The full lifecycle is kept, queued waiting included: duration edges share
/// one active slot per caster and would not represent every cast.
fn tracked_edge(
    envelope: &DomainEnvelope,
    entities: &EntityContext,
    skill_ids: &[i32],
) -> Option<(EntityRef, i32, TrackedCastEdge)> {
    let DomainEvent::SkillLifecycleChanged {
        caster,
        skill_id,
        phase,
        ..
    } = &envelope.event
    else {
        return None;
    };
    let edge = match phase {
        SkillPhase::CastStarted => TrackedCastEdge::Started,
        SkillPhase::Completed => TrackedCastEdge::Completed,
        _ => return None,
    };
    if skill_ids.binary_search(skill_id).is_err() || entities.local_player() != Some(*caster) {
        return None;
    }
    Some((*caster, *skill_id, edge))
}

/// Classify only facts with a real timeline consumer. Unknown casters are not
/// searched globally: fantasies and configured key skills are classified by
/// id, while boss classification uses one UUID lookup in EntityContext.
pub fn classify_marker(
    envelope: &DomainEnvelope,
    entities: &EntityContext,
) -> Option<TimelineMarker> {
    match &envelope.event {
        DomainEvent::SkillLifecycleChanged {
            caster,
            skill_id,
            phase,
            ..
        } if matches!(phase, SkillPhase::CastStarted | SkillPhase::Observed) => {
            if let Some(skill) = FantasySkill::new(*skill_id) {
                return Some(TimelineMarker {
                    caster: *caster,
                    skill_id: i64::from(*skill_id),
                    kind: HistoryCastKind::Fantasy,
                    remodel_level: entities
                        .entity(caster.uuid)
                        .and_then(|state| state.fantasy_remodel(skill))
                        .map(i64::from),
                });
            }
            let key_skill = is_key_skill_marker(*skill_id);
            let boss_skill = entities
                .entity(caster.uuid)
                .is_some_and(|entity| entity.identity.is_boss_monster());
            let kind = if boss_skill {
                HistoryCastKind::BossSkill
            } else if key_skill {
                HistoryCastKind::KeySkill
            } else {
                return None;
            };
            Some(TimelineMarker {
                caster: *caster,
                skill_id: i64::from(*skill_id),
                kind,
                remodel_level: None,
            })
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::live::runtime::events::{
        EntityIdentityPatch, EntityKind, EntityRef, EventMeta, FieldPatch, MonoTimeMs,
        ProtocolBatch, ProtocolObservation, SkillLevel,
    };

    fn event_meta(batch_id: u64) -> EventMeta {
        EventMeta {
            batch_id: BatchId(batch_id),
            capture_sequence: batch_id,
            stream_id: 0,
            stream_epoch: 0,
            captured_wall_ms: 1_000,
            captured_mono_ns: MonoTimeMs(1_000).0 * 1_000_000,
            source_time_ms: None,
        }
    }

    fn boss_marker(batch_id: u64, sequence: u64, boss: EntityRef) -> DomainEnvelope {
        DomainEnvelope {
            sequence,
            batch_id: BatchId(batch_id),
            occurred_at_ms: 1_000,
            meta: event_meta(batch_id),
            event_index: 0,
            segment_id: None,
            event: DomainEvent::SkillLifecycleChanged {
                caster: boss,
                skill_id: 77,
                phase: SkillPhase::CastStarted,
                target: None,
            },
        }
    }

    #[test]
    fn duplicate_boss_skill_is_suppressed_only_within_the_same_batch() {
        let mut entities = EntityContext::new();
        entities.apply_batch(ProtocolBatch {
            meta: event_meta(0),
            observations: vec![
                ProtocolObservation::EntityAppeared {
                    uuid: EntityUuid(9),
                    kind: EntityKind::Monster,
                },
                ProtocolObservation::IdentityUpdated {
                    uuid: EntityUuid(9),
                    patch: EntityIdentityPatch {
                        is_boss: FieldPatch::Set(true),
                        ..Default::default()
                    },
                },
            ],
        });
        let boss = entities.entity_ref(EntityUuid(9)).expect("boss entity");
        let mut projection = TimelineProjection::default();

        assert!(
            projection
                .classify(&boss_marker(1, 1, boss), &entities)
                .marker
                .is_some()
        );
        assert!(
            projection
                .classify(&boss_marker(1, 2, boss), &entities)
                .marker
                .is_none()
        );
        assert!(
            projection
                .classify(&boss_marker(2, 3, boss), &entities)
                .marker
                .is_some()
        );
        let classified = projection
            .classify(&boss_marker(3, 4, boss), &entities)
            .marker
            .expect("boss marker");
        assert_eq!(classified.kind, HistoryCastKind::BossSkill);
        assert_eq!(classified.remodel_level, None);
    }

    fn key_skill_cast(caster: EntityRef) -> DomainEnvelope {
        DomainEnvelope {
            sequence: 1,
            batch_id: BatchId(1),
            occurred_at_ms: 1_000,
            meta: event_meta(1),
            event_index: 0,
            segment_id: None,
            event: DomainEvent::SkillLifecycleChanged {
                caster,
                skill_id: 2316,
                phase: SkillPhase::CastStarted,
                target: None,
            },
        }
    }

    #[test]
    fn fantasy_cast_marker_carries_the_equipped_remodel_level() {
        let mut entities = EntityContext::new();
        entities.apply_batch(ProtocolBatch {
            meta: event_meta(0),
            observations: vec![
                ProtocolObservation::EntityAppeared {
                    uuid: EntityUuid(10),
                    kind: EntityKind::Character,
                },
                ProtocolObservation::SkillLevelsObserved {
                    entity_uuid: EntityUuid(10),
                    levels: vec![SkillLevel {
                        skill_id: 3925,
                        level: 1,
                        remodel_level: 5,
                    }]
                    .into(),
                },
            ],
        });
        let teammate = entities.entity_ref(EntityUuid(10)).expect("teammate");

        let marker = classify_marker(&lifecycle(teammate, 3925, SkillPhase::Observed), &entities)
            .expect("fantasy marker");
        assert_eq!(marker.kind, HistoryCastKind::Fantasy);
        assert_eq!(marker.skill_id, 3925);
        assert_eq!(marker.caster, teammate);
        assert_eq!(marker.remodel_level, Some(5));

        // A fantasy outside the known loadout still marks the cast.
        let unknown = EntityRef {
            uuid: EntityUuid(11),
            generation: 1,
        };
        let marker = classify_marker(
            &lifecycle(unknown, 3903, SkillPhase::CastStarted),
            &entities,
        )
        .expect("fantasy marker");
        assert_eq!(marker.kind, HistoryCastKind::Fantasy);
        assert_eq!(marker.remodel_level, None);
    }

    fn lifecycle(caster: EntityRef, skill_id: i32, phase: SkillPhase) -> DomainEnvelope {
        DomainEnvelope {
            event: DomainEvent::SkillLifecycleChanged {
                caster,
                skill_id,
                phase,
                target: None,
            },
            ..key_skill_cast(caster)
        }
    }

    fn with_local_player(uuid: i64) -> (EntityContext, EntityRef) {
        let mut entities = EntityContext::new();
        entities.apply_batch(ProtocolBatch {
            meta: event_meta(0),
            observations: vec![ProtocolObservation::LocalPlayerChanged {
                uuid: Some(EntityUuid(uuid)),
            }],
        });
        let local = entities.local_player().expect("local player");
        (entities, local)
    }

    #[test]
    fn tracked_casts_keep_only_local_starts_and_completions_of_configured_skills() {
        let (entities, local) = with_local_player(10);
        let mut projection = TimelineProjection::default();
        projection.set_tracked_casts(&[1241]);

        let started =
            projection.classify(&lifecycle(local, 1241, SkillPhase::CastStarted), &entities);
        assert_eq!(started.marker, None);
        assert_eq!(
            started.tracked,
            Some(HistoryTrackedCast {
                caster_entity_id: 10,
                skill_id: 1241,
                edge: TrackedCastEdge::Started,
            })
        );
        let completed =
            projection.classify(&lifecycle(local, 1241, SkillPhase::Completed), &entities);
        assert_eq!(
            completed.tracked.map(|cast| cast.edge),
            Some(TrackedCastEdge::Completed)
        );

        let teammate = EntityRef {
            uuid: EntityUuid(20),
            generation: 1,
        };
        for ignored in [
            lifecycle(local, 1241, SkillPhase::Observed),
            lifecycle(local, 1241, SkillPhase::DurationStarted),
            lifecycle(local, 999, SkillPhase::CastStarted),
            lifecycle(teammate, 1241, SkillPhase::Completed),
        ] {
            assert!(!projection.routes(&ignored, &entities));
            assert_eq!(
                projection.classify(&ignored, &entities),
                TimelineFacts::default()
            );
        }
    }

    #[test]
    fn a_tracked_key_skill_is_both_a_marker_and_a_cast_edge() {
        let (entities, local) = with_local_player(10);
        let mut projection = TimelineProjection::default();
        let envelope = key_skill_cast(local);
        assert!(projection.routes(&envelope, &entities));
        assert!(projection.classify(&envelope, &entities).tracked.is_none());

        projection.set_tracked_casts(&[2316]);
        let facts = projection.classify(&envelope, &entities);
        assert_eq!(
            facts.marker.map(|marker| marker.kind),
            Some(HistoryCastKind::KeySkill)
        );
        assert!(facts.tracked.is_some());
    }

    #[test]
    fn key_skill_marker_has_no_remodel_level() {
        let entities = EntityContext::new();
        let caster = EntityRef {
            uuid: EntityUuid(10),
            generation: 1,
        };
        let marker = classify_marker(&key_skill_cast(caster), &entities).expect("key skill");
        assert_eq!(marker.kind, HistoryCastKind::KeySkill);
        assert_eq!(marker.remodel_level, None);
    }
}
