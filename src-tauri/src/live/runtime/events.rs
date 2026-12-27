//! Protocol-neutral inputs and canonical live-domain events.
//!
//! The packet decoder constructs [`ProtocolBatch`] values. [`EntityContext`]
//! (in the sibling module) is the only reducer that turns those observations
//! into [`DomainEnvelope`] values.

use std::collections::HashMap;
use std::sync::{Arc, OnceLock};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use bytes::Bytes;

pub use crate::packets::game_connections::Distribution;

/// Sentinel UUID used by protocol observations that address the local player
/// before the real entity id is known (e.g. SyncToMeDeltaInfo without uuid).
/// [`EntityContext`] resolves it to the current local player on reduce.
pub const LOCAL_PLAYER: EntityUuid = EntityUuid(0);

static MONOTONIC_EPOCH: OnceLock<Instant> = OnceLock::new();

#[must_use]
pub fn monotonic_now_ns() -> u64 {
    let epoch = MONOTONIC_EPOCH.get_or_init(Instant::now);
    u64::try_from(epoch.elapsed().as_nanos()).unwrap_or(u64::MAX)
}

/// Current monotonic clock in milliseconds.
#[must_use]
pub fn monotonic_now_ms() -> MonoTimeMs {
    MonoTimeMs(monotonic_now_ns() / 1_000_000)
}

#[must_use]
pub fn wall_now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| i64::try_from(duration.as_millis()).unwrap_or(i64::MAX))
        .unwrap_or_default()
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[repr(transparent)]
pub struct MonoTimeMs(pub u64);

impl MonoTimeMs {
    #[must_use]
    pub const fn saturating_add(self, duration_ms: u64) -> Self {
        Self(self.0.saturating_add(duration_ms))
    }

    #[must_use]
    pub const fn saturating_sub(self, duration_ms: u64) -> Self {
        Self(self.0.saturating_sub(duration_ms))
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[repr(transparent)]
pub struct BatchId(pub u64);

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[repr(transparent)]
pub struct SegmentId(pub u64);

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[repr(transparent)]
pub struct EntityUuid(pub i64);

/// In-game line (channel) of a scene; never zero.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[repr(transparent)]
pub struct LineId(pub u32);

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct EntityRef {
    pub uuid: EntityUuid,
    /// Increments when a UUID disappears and later appears again.
    pub generation: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PacketDirection {
    ClientToServer,
    ServerToClient,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash)]
pub struct PacketKey {
    pub opcode: u32,
    pub service_id: Option<u32>,
    pub method_id: Option<u32>,
}

/// Raw packet captured at ingress. The monotonic timestamp is assigned before
/// decode queueing, so decoder backlog cannot move event-time deadlines.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CaptureEnvelope {
    /// Reader that supplied this frame. Only used for capture health feedback.
    pub source_id: u64,
    pub capture_sequence: u64,
    pub stream_id: u64,
    pub stream_epoch: u64,
    pub captured_wall_ms: i64,
    /// Monotonic ingress timestamp in nanoseconds. It is kept at capture
    /// precision and converted to scheduler milliseconds only on demand.
    pub captured_mono_ns: u64,
    pub direction: PacketDirection,
    pub key: PacketKey,
    pub payload: Bytes,
}

impl CaptureEnvelope {
    #[must_use]
    pub const fn event_meta(&self, batch_id: BatchId, source_time_ms: Option<i64>) -> EventMeta {
        EventMeta {
            batch_id,
            capture_sequence: self.capture_sequence,
            stream_id: self.stream_id,
            stream_epoch: self.stream_epoch,
            captured_wall_ms: self.captured_wall_ms,
            captured_mono_ns: self.captured_mono_ns,
            source_time_ms,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EventMeta {
    pub batch_id: BatchId,
    pub capture_sequence: u64,
    pub stream_id: u64,
    pub stream_epoch: u64,
    pub captured_wall_ms: i64,
    pub captured_mono_ns: u64,
    /// Optional timestamp supplied by the game/server. It is diagnostic and
    /// presentation data; runtime deadline ordering uses [`EventMeta::mono_ms`].
    pub source_time_ms: Option<i64>,
}

impl EventMeta {
    #[must_use]
    pub const fn mono_ms(self) -> MonoTimeMs {
        MonoTimeMs(self.captured_mono_ns / 1_000_000)
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum ObservationOrigin {
    Snapshot,
    #[default]
    Delta,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ProtocolBatch {
    pub meta: EventMeta,
    pub observations: Vec<ProtocolObservation>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum EntityKind {
    #[default]
    Unknown,
    Character,
    Monster,
    Dummy,
    Bullet,
    SceneObject,
    Other(i32),
}

#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Position {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

impl Position {
    /// Ground-plane (x/z) distance in meters; height is ignored.
    #[must_use]
    pub fn planar_distance_to(self, other: Self) -> f32 {
        let dx = other.x - self.x;
        let dz = other.z - self.z;
        dx.mul_add(dx, dz * dz).sqrt()
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum AttributeValue {
    Int(i64),
    Text(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum FieldPatch<T> {
    #[default]
    Unchanged,
    Set(T),
    Clear,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct EntityIdentityPatch {
    pub kind: FieldPatch<EntityKind>,
    pub name: FieldPatch<String>,
    pub monster_id: FieldPatch<i32>,
    pub profession_id: FieldPatch<i32>,
    pub school_id: FieldPatch<i32>,
    pub owner_uuid: FieldPatch<EntityUuid>,
    pub remodel_level: FieldPatch<u8>,
    pub is_boss: FieldPatch<bool>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct EntityIdentity {
    pub kind: EntityKind,
    pub name: Option<String>,
    pub monster_id: Option<i32>,
    pub profession_id: Option<i32>,
    /// The character's current spec as the server reports it, in
    /// `TalentStageTable` ids: `AttrCurSchoolId` for others, the
    /// `ProfessionList` talent stage for the local player.
    pub school_id: Option<i32>,
    pub owner_uuid: Option<EntityUuid>,
    /// `AttrSkillRemodelLevel`. On a fantasy summon it is that fantasy's
    /// remodel stage; on a character, the stage of whatever skill it last cast.
    pub remodel_level: Option<u8>,
    pub is_boss: bool,
}

impl EntityIdentity {
    #[must_use]
    pub const fn is_boss_monster(&self) -> bool {
        self.is_boss && matches!(self.kind, EntityKind::Monster)
    }
}

/// Both fields are required to distinguish imprint buffs from other uses of the same id.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ImprintOrigin {
    pub source_type: u8,
    pub level: u8,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ObservedBuff {
    pub instance_id: i64,
    pub base_id: i32,
    pub layer: i32,
    pub source_uuid: Option<EntityUuid>,
    pub source_config_id: Option<i32>,
    pub imprint_origin: Option<ImprintOrigin>,
    pub duration_ms: Option<u64>,
    pub started_wall_ms: Option<i64>,
    pub expires_wall_ms: Option<i64>,
    pub started_mono_ms: Option<MonoTimeMs>,
    pub expires_mono_ms: Option<MonoTimeMs>,
    pub effect_ids: Arc<[i32]>,
    /// `BuffEffectEnergyDisplay` effect id: the `FightResIconTable` row of the
    /// main-HUD profession counter this buff drives.
    pub energy_display_id: Option<i32>,
}

/// Wire-level buff delta. The decoder emits raw observations; [`EntityContext`]
/// owns the authoritative buff table and merges `Delta` onto existing instances.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ObservedBuffChange {
    Applied {
        buff: ObservedBuff,
    },
    Delta {
        instance_id: i64,
        layer: Option<i32>,
        duration_ms: Option<u64>,
        create_time: Option<i64>,
        effect_ids: Option<Arc<[i32]>>,
        energy_display_id: Option<i32>,
    },
    Remove {
        instance_id: i64,
    },
    /// `BuffEventCustomize` effect commands for an existing instance.
    Customized {
        instance_id: i64,
        commands: Arc<[BuffEffectCommand]>,
    },
}

/// One effect command of a `BuffEventCustomize`, in wire order. The client
/// keeps a looping effect running until it is stopped, so these commands are
/// the instance's own display state, not a derived one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BuffEffectCommand {
    Play { effect_id: i32, looping: bool },
    Stop { effect_id: i32 },
    StopAll,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HitKind {
    Damage,
    Healing,
}

/// Which packet channel carried a hit. Taken-damage counters only trust
/// `ToMe` (old pipeline parity: near deltas never fed `DamageTaken`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HitChannel {
    ToMe,
    Near,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ObservedHit {
    pub channel: HitChannel,
    pub source_uuid: Option<EntityUuid>,
    pub source_owner_uuid: Option<EntityUuid>,
    pub target_uuid: EntityUuid,
    pub skill_key: i64,
    pub skill_id: Option<i32>,
    pub type_flags: i32,
    pub kind: HitKind,
    pub amount: u128,
    /// Whether the packet supplied an authoritative HP/shield split.
    pub has_loss_breakdown: bool,
    pub hp_loss: u128,
    pub shield_loss: u128,
    /// True when `amount` is only the bonus component from a lucky hit.
    pub is_lucky_bonus_only: bool,
    pub property: Option<i32>,
    pub damage_mode: Option<i32>,
    /// Filled by a combat projection with target HP shadow state. Decoders
    /// should leave this as `None`, especially for healing.
    pub effective_amount: Option<u128>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SkillPhase {
    CastStarted,
    DurationStarted,
    DurationEnded,
    Completed,
    Observed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SkillCooldownState {
    pub skill_level_id: i32,
    pub begin_time: Option<i64>,
    pub duration: Option<i32>,
    pub cooldown_type: Option<i32>,
    pub valid_time: Option<i32>,
}

/// (Slot, equipped item ID) in display order. A slot can arrive without an item.
pub type Equipment = Box<[(i32, Option<i32>)]>;

/// One `SkillLevelInfo` of a character's learned-skill list
/// (`AttrSkillLevelIdList`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SkillLevel {
    pub skill_id: i32,
    /// Combat level (`SkillFightLevelTable` row `skill_id * 100 + level`).
    pub level: u8,
    /// Fantasy remodel stage; 0 for every other skill.
    pub remodel_level: u8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ShieldDetail {
    pub buff_instance_id: i64,
    pub display_type: i32,
    pub current: i64,
    pub initial: i64,
    pub max: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ResolvedShieldDetail {
    pub detail: ShieldDetail,
    pub base_id: Option<i32>,
    pub expires_wall_ms: Option<i64>,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PassiveSkillObservation {
    pub entity_uuid: EntityUuid,
    pub passive_instance_id: i32,
    pub skill_id: i32,
    pub target_position: Option<Position>,
    pub ended: bool,
}

/// Complete scene-scoped marker state, normalized at the protocol boundary.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct SceneMarkSnapshot {
    /// Ground mark type (1..=10) to world position. Ordered for stable publication.
    pub ground: std::collections::BTreeMap<u8, Position>,
    /// Character UUID to icon type (1..=6), independent of entity visibility.
    pub teammates: std::collections::BTreeMap<EntityUuid, u8>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BossMechanicObservation {
    pub base_skill_id: i32,
    pub skill_effect_id: i32,
    pub insertion: i32,
    pub server_timestamp_ms: Option<i64>,
    pub duration_ms: u64,
    pub expires_mono_ms: MonoTimeMs,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum SegmentReason {
    FirstCombat,
    AutomaticObjective,
    Wipe,
    Manual,
    ContainerResync,
    TrainingStarted,
    TrainingElapsed,
    MaxDurationElapsed,
    Shutdown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct GameTimerKey {
    pub cfg_id: i32,
    pub timer_type: i32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GameTimerState {
    pub key: GameTimerKey,
    pub execution_type: i32,
    pub start_timestamp: Option<i64>,
    pub end_timestamp: Option<i64>,
    pub last_timestamp: Option<i64>,
    pub last_end_timestamp: Option<i64>,
    pub next_timestamp: Option<i64>,
    pub next_end_timestamp: Option<i64>,
    pub offsets: Vec<i32>,
    pub duration_ms: Option<i32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum TimerKind {
    CounterFreeze,
    BuffTick,
    SkillTick,
    VoiceExpiry,
    BossDbmExpiry,
    GameTimer,
    SegmentBoundary,
    SegmentMaxDuration,
    TrainingWindow,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum TimerKey {
    CounterFreeze {
        rule_set: u64,
        rule_id: i32,
        slot_id: i32,
    },
    BuffTick {
        rule_set: u64,
        rule_id: i32,
        source_id: u32,
    },
    SkillTick {
        rule_set: u64,
        rule_id: i32,
        source_id: u32,
        caster: EntityRef,
        cast_sequence: u64,
    },
    VoiceExpiry {
        rule_set: u64,
        timer: VoiceTimer,
    },
    BossDbmExpiry {
        base_skill_id: i32,
    },
    GameTimer(GameTimerKey),
    SegmentBoundary,
    SegmentMaxDuration {
        segment_id: SegmentId,
    },
    TrainingWindow {
        segment_id: SegmentId,
    },
}

impl TimerKey {
    #[must_use]
    pub const fn kind(self) -> TimerKind {
        match self {
            Self::CounterFreeze { .. } => TimerKind::CounterFreeze,
            Self::BuffTick { .. } => TimerKind::BuffTick,
            Self::SkillTick { .. } => TimerKind::SkillTick,
            Self::VoiceExpiry { .. } => TimerKind::VoiceExpiry,
            Self::BossDbmExpiry { .. } => TimerKind::BossDbmExpiry,
            Self::GameTimer(_) => TimerKind::GameTimer,
            Self::SegmentBoundary => TimerKind::SegmentBoundary,
            Self::SegmentMaxDuration { .. } => TimerKind::SegmentMaxDuration,
            Self::TrainingWindow { .. } => TimerKind::TrainingWindow,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum TimerScope {
    Runtime,
    RuleSet(u64),
    Voice(u64),
    Segment(SegmentId),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum VoiceBuffScope {
    LocalPlayer,
    MonsterAnySource,
    MonsterLocalPlayerSource,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct VoiceRuleHandle(pub u32);

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum VoiceLeadSubject {
    Buff { scope: VoiceBuffScope, base_id: i32 },
    BossDbm { base_skill_id: i32 },
    CounterFreeze { rule_id: i32, slot_id: i32 },
    SkillReady { skill_id: i32 },
    MonsterSkill { skill_id: i32 },
    Entity { entity: EntityUuid },
    RosterSkill { entity: EntityUuid, skill_id: i32 },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum VoiceTimer {
    Lead {
        rule: VoiceRuleHandle,
        subject: VoiceLeadSubject,
    },
    /// Digit `n` of a countdown: due `n` seconds before the subject expires.
    Tick {
        rule: VoiceRuleHandle,
        subject: VoiceLeadSubject,
        n: u8,
    },
    SkillRefill {
        skill_id: i32,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HateEntry {
    pub entity_uuid: EntityUuid,
    pub value: u32,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct LocalTalent {
    pub profession_id: Option<i32>,
    pub talent_stage_cfg_id: Option<i32>,
}

/// The complete selection from the current season's cultivation line.
/// Both lists are sets, kept in a stable order for comparisons and replay.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct SeasonCultivation {
    pub active_template_ids: Vec<i32>,
    pub active_item_ids: Vec<i32>,
}

impl SeasonCultivation {
    pub fn new(active_template_ids: Vec<i32>, active_item_ids: Vec<i32>) -> Self {
        fn normalize(mut ids: Vec<i32>) -> Vec<i32> {
            ids.retain(|id| *id > 0);
            ids.sort_unstable();
            ids.dedup();
            ids
        }
        Self {
            active_template_ids: normalize(active_template_ids),
            active_item_ids: normalize(active_item_ids),
        }
    }
}

/// `ETeamMemberType`: which team panel the game draws.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum TeamKind {
    #[default]
    Five,
    Twenty,
}

/// The `TeamBaseInfo` fields the team panel order depends on. Notices always
/// carry the whole base info, so an absent `teamMemberType` means `Five`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ObservedTeamBase {
    pub team_id: i64,
    /// `0` when absent.
    pub leader_id: i64,
    pub kind: TeamKind,
    pub create_time_ms: i64,
    /// `groupId` → slot char ids in slot order, ascending by group id. Empty
    /// slots stay as `0` because a slot's index is its position.
    pub groups: Vec<(i32, Vec<i64>)>,
}

/// The `TeamMemData` fields the team panel order depends on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ObservedTeamMember {
    pub char_id: i64,
    /// Unix seconds.
    pub enter_time: Option<u32>,
    pub group_id: Option<i32>,
}

/// One team notice as the game's `team_data.TeamInfo` applies it, or the
/// team a character's social profile repeats.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TeamRosterUpdate {
    /// `NoticeUpdateTeamInfo`.
    BaseReplaced(ObservedTeamBase),
    /// `NotifyJoinTeam`: every member when joining, else only the newcomers.
    Joined {
        base: Option<ObservedTeamBase>,
        members: Vec<ObservedTeamMember>,
    },
    /// `NoticeUpdateTeamMemberInfo.teamMemberSocialDatas`.
    MembersRefreshed(Vec<ObservedTeamMember>),
    /// `NotifyLeaveTeam`.
    MemberLeft { char_id: i64 },
    /// `NoticeTeamDissolve`.
    Dissolved,
    /// Successful `NotifyCharMatchResult`: the whole team.
    Matched {
        base: ObservedTeamBase,
        members: Vec<ObservedTeamMember>,
    },
    /// Successful `NotifyTeamGroupUpdate`.
    GroupsReplaced(Vec<(i32, Vec<i64>)>),
    /// `SocialNtf.NotifySocialData.teamData` of `char_id`: that character's
    /// whole team, repeated on every scene entry and team change. It may lag
    /// the team notices.
    Snapshot {
        char_id: i64,
        /// Never `0`: a profile outside a team yields no snapshot.
        team_id: i64,
        /// `0` when absent.
        leader_id: i64,
        members: Vec<ObservedTeamMember>,
    },
}

#[derive(Debug, Clone, PartialEq)]
pub enum ProtocolObservation {
    ContainerReset,
    EntityAppeared {
        uuid: EntityUuid,
        kind: EntityKind,
    },
    EntityDisappeared {
        uuid: EntityUuid,
    },
    IdentityUpdated {
        uuid: EntityUuid,
        patch: EntityIdentityPatch,
    },
    AttributeUpdated {
        uuid: EntityUuid,
        attr_id: i32,
        value: AttributeValue,
        origin: ObservationOrigin,
    },
    HateListUpdated {
        entity_uuid: EntityUuid,
        entries: Vec<HateEntry>,
    },
    PositionUpdated {
        uuid: EntityUuid,
        attr_id: i32,
        position: Position,
        origin: ObservationOrigin,
    },
    BuffSnapshot {
        target_uuid: EntityUuid,
        buffs: Vec<ObservedBuff>,
    },
    BuffChanged {
        target_uuid: EntityUuid,
        change: ObservedBuffChange,
    },
    LocalPlayerChanged {
        uuid: Option<EntityUuid>,
    },
    /// Local player requested a skill cast via client→server UseSkillParam.
    LocalSkillRequested {
        skill_id: i32,
        target_uuid: Option<EntityUuid>,
    },
    /// Server acknowledged local skill completion (SyncServerSkillEnd).
    LocalSkillCompleted {
        skill_id: i32,
    },
    /// The capture layer identified which game process owns the stream. The
    /// capture follows one process at a time, so a different `pid` means a new
    /// game session.
    GameClientIdentified {
        distribution: Distribution,
        pid: u32,
    },
    /// `SocialNtf.NotifySocialData`: the scene and line a character is in.
    /// The game sends a burst of these on every scene entry; `EntityContext`
    /// only keeps the ones that name the known local character.
    SceneLineObserved {
        char_id: i64,
        map_id: i32,
        line: LineId,
    },
    /// A team notice or social team snapshot, applied to the team as the
    /// game client does.
    TeamRoster(TeamRosterUpdate),
    MatchmakingPopped,
    ReadyCheckStarted,
    TeamVoteStarted {
        creator_uuid: Option<EntityUuid>,
    },
    AttackTargetChanged {
        actor_uuid: EntityUuid,
        target_uuid: Option<EntityUuid>,
    },
    HitResolved(ObservedHit),
    SkillLifecycleChanged {
        caster_uuid: EntityUuid,
        skill_id: i32,
        phase: SkillPhase,
        target_uuid: Option<EntityUuid>,
    },
    SkillCooldownUpdated {
        entity_uuid: EntityUuid,
        cooldowns: Vec<SkillCooldownState>,
    },
    ShieldDetailsUpdated {
        entity_uuid: EntityUuid,
        entries: Vec<ShieldDetail>,
    },
    TempAttributeUpdated {
        entity_uuid: EntityUuid,
        attr_id: i32,
        value: i32,
        origin: ObservationOrigin,
    },
    FightResourceLayout {
        entity_uuid: EntityUuid,
        resource_ids: Vec<i32>,
    },
    EquipmentObserved {
        entity_uuid: EntityUuid,
        equipment: Equipment,
    },
    /// A character's full learned-skill list; an empty list clears it.
    SkillLevelsObserved {
        entity_uuid: EntityUuid,
        levels: Arc<[SkillLevel]>,
    },
    /// Raw fight-resource values from ATTR_FIGHT_RESOURCES. Zipped against the
    /// entity's known layout by [`EntityContext`].
    FightResourceValues {
        entity_uuid: EntityUuid,
        values: Vec<i64>,
        origin: ObservationOrigin,
    },
    SceneChanged {
        scene_id: i32,
        difficulty: Option<i32>,
    },
    DungeonDifficultyChanged {
        difficulty: i32,
    },
    DungeonFlowChanged {
        state: i32,
    },
    DungeonObjectiveChanged {
        target_id: i32,
        count: i32,
        complete: bool,
    },
    DungeonProgressStateChanged {
        value: i32,
    },
    /// The resolved season can be known before its cultivation line is available.
    /// A missing line differs from a confirmed selection with empty lists.
    SeasonState {
        season_id: i32,
        cultivation: Option<SeasonCultivation>,
        is_baseline: bool,
    },
    /// A complete set of occupied slots for the current season or a loss of synchronization.
    LocalImprints {
        entry_ids: Option<Vec<i32>>,
    },

    LocalTalentChanged {
        talent: LocalTalent,
        node_ids: Option<Vec<i32>>,
    },
    PassiveSkillObserved(PassiveSkillObservation),
    SceneMarkSnapshot(SceneMarkSnapshot),
    BossMechanicStarted(BossMechanicObservation),
    GameTimerSnapshot {
        timers: Vec<GameTimerState>,
    },
    GameTimerUpserted {
        timer: GameTimerState,
    },
    PauseChanged {
        is_paused: bool,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EntityRoles {
    pub is_local_player: bool,
    pub is_team_member: bool,
    pub is_current_target: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BuffState {
    pub target: EntityRef,
    pub instance_id: i64,
    pub base_id: i32,
    pub layer: i32,
    pub source: Option<EntityRef>,
    pub resolved_owner: Option<EntityRef>,
    pub source_config_id: Option<i32>,
    pub imprint_origin: Option<ImprintOrigin>,
    pub duration_ms: Option<u64>,
    pub started_wall_ms: Option<i64>,
    pub expires_wall_ms: Option<i64>,
    pub started_mono_ms: Option<MonoTimeMs>,
    pub expires_mono_ms: Option<MonoTimeMs>,
    pub effect_ids: Arc<[i32]>,
    /// See [`ObservedBuff::energy_display_id`].
    pub energy_display_id: Option<i32>,
}

/// Point-in-time active buffs captured before a death event can be followed by
/// removals or entity disappearance in the same reduced batch.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct DeathBuffCheckpoint(Arc<HashMap<EntityRef, Vec<BuffState>>>);

impl DeathBuffCheckpoint {
    pub(crate) fn new(buffs: HashMap<EntityRef, Vec<BuffState>>) -> Self {
        Self(Arc::new(buffs))
    }

    #[must_use]
    pub(crate) fn buffs(&self, entity: EntityRef) -> &[BuffState] {
        self.0.get(&entity).map_or(&[], Vec::as_slice)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BuffTransition {
    /// Establishes state from a full snapshot without producing gained/spent edges.
    Baseline,
    Applied,
    Refreshed,
    LayerChanged,
    Removed,
}

/// The raw wire message kind a buff event originated from. Unlike
/// [`BuffTransition`] (a merged view), this preserves the old pipeline's
/// Added/Changed/Removed distinction that counters dispatch on — notably an
/// Add landing on an existing instance stays `Add` even though the merged
/// transition becomes `Refreshed`/`LayerChanged`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BuffWireKind {
    Add,
    Change,
    Remove,
    /// Established from an authoritative snapshot; counters ignore it.
    Snapshot,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BuffEvent {
    pub transition: BuffTransition,
    pub wire_kind: BuffWireKind,
    /// True when a wire `Change` carried a new duration. Buff-tick counters
    /// refresh the expiry only then (old parity: duration-less changes keep
    /// the existing expiry).
    pub duration_updated: bool,
    pub previous_layer: Option<i32>,
    pub state: BuffState,
    pub target_roles: EntityRoles,
}

/// Effect commands sent to a known buff instance (see [`BuffEffectCommand`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BuffCustomizeEvent {
    pub target: EntityRef,
    pub instance_id: i64,
    pub base_id: i32,
    pub commands: Arc<[BuffEffectCommand]>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DomainHit {
    pub channel: HitChannel,
    pub source: Option<EntityRef>,
    /// Raw packet-level owner (`top_summoner_id`) without registry-chain
    /// resolution. Counters attribute summon damage with
    /// `packet_owner.or(source)` exactly like the old pipeline.
    pub packet_owner: Option<EntityRef>,
    pub resolved_owner: Option<EntityRef>,
    pub target: EntityRef,
    pub source_kind: Option<EntityKind>,
    pub target_kind: EntityKind,
    pub source_monster_id: Option<i32>,
    pub target_monster_id: Option<i32>,
    pub target_is_boss: bool,
    pub source_is_player: bool,
    pub source_is_local_player: bool,
    pub skill_key: i64,
    pub skill_id: Option<i32>,
    pub type_flags: i32,
    pub kind: HitKind,
    pub amount: u128,
    pub has_loss_breakdown: bool,
    pub hp_loss: u128,
    pub shield_loss: u128,
    pub is_lucky_bonus_only: bool,
    pub property: Option<i32>,
    pub damage_mode: Option<i32>,
    pub effective_amount: Option<u128>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum DomainEvent {
    ContainerReset,
    EntityAppeared {
        entity: EntityRef,
        kind: EntityKind,
    },
    EntityDisappeared {
        entity: EntityRef,
    },
    IdentityChanged {
        entity: EntityRef,
        previous: EntityIdentity,
        current: EntityIdentity,
    },
    AttributeChanged {
        entity: EntityRef,
        attr_id: i32,
        previous: Option<AttributeValue>,
        current: AttributeValue,
        is_baseline: bool,
    },
    HateListUpdated {
        entity: EntityRef,
        entries: Vec<HateEntry>,
    },
    PositionChanged {
        entity: EntityRef,
        attr_id: i32,
        previous: Option<Position>,
        current: Position,
        is_baseline: bool,
    },
    BuffChanged(BuffEvent),
    BuffCustomized(BuffCustomizeEvent),
    LocalPlayerChanged {
        previous: Option<EntityRef>,
        current: Option<EntityRef>,
    },
    TeamMembershipChanged {
        entity: EntityRef,
        is_member: bool,
    },
    TeamChanged {
        team_id: i64,
        leader: Option<EntityRef>,
        members: Vec<EntityRef>,
    },
    MatchmakingPopped,
    ReadyCheckStarted,
    TeamVoteStarted,
    AttackTargetChanged {
        actor: EntityRef,
        previous: Option<EntityRef>,
        current: Option<EntityRef>,
        target_epoch: u64,
    },
    HitResolved(DomainHit),
    /// A segment policy accepted this hit for combat/counter/history projections.
    CombatHitAccepted(DomainHit),
    DeathOccurred {
        victim: EntityRef,
        killer: Option<EntityRef>,
        skill_key: Option<i64>,
        buff_checkpoint: DeathBuffCheckpoint,
    },
    /// A previously dead entity returned to life (ActorState flipped back).
    /// The dual of `DeathOccurred`; carries no replay payload.
    Revived {
        entity: EntityRef,
    },
    WipeDetected {
        entity: Option<EntityRef>,
        buff_instance_id: Option<i64>,
    },
    SkillLifecycleChanged {
        caster: EntityRef,
        skill_id: i32,
        phase: SkillPhase,
        target: Option<EntityRef>,
    },
    SkillCooldownUpdated {
        entity: EntityRef,
        cooldowns: Vec<SkillCooldownState>,
    },
    ShieldDetailsUpdated {
        entity: EntityRef,
        entries: Vec<ResolvedShieldDetail>,
    },
    TempAttributeChanged {
        entity: EntityRef,
        attr_id: i32,
        previous: Option<i32>,
        current: i32,
        is_baseline: bool,
    },
    FightResourceLayoutChanged {
        entity: EntityRef,
        previous: Vec<i32>,
        current: Vec<i32>,
    },
    /// The learned-skill list of a character changed (see
    /// [`ProtocolObservation::SkillLevelsObserved`]).
    SkillLevelsChanged {
        entity: EntityRef,
        levels: Arc<[SkillLevel]>,
    },
    FightResourceChanged {
        entity: EntityRef,
        resource_id: i32,
        previous: Option<i64>,
        current: i64,
        is_baseline: bool,
    },
    SceneChanged {
        previous_scene_id: Option<i32>,
        scene_id: i32,
        difficulty: Option<i32>,
    },
    /// Same-scene difficulty update. Projections must not treat this as a scene change.
    DungeonDifficultyChanged {
        difficulty: i32,
    },
    DungeonFlowChanged {
        previous: Option<i32>,
        current: i32,
    },
    DungeonObjectiveChanged {
        target_id: i32,
        count: i32,
        complete: bool,
    },
    DungeonProgressStateChanged {
        previous: Option<i32>,
        current: i32,
    },
    SeasonCultivateChanged {
        season_id: i32,
        active_template_ids: Vec<i32>,
        active_item_ids: Vec<i32>,
        is_baseline: bool,
    },

    LocalTalentChanged {
        previous: LocalTalent,
        current: LocalTalent,
    },
    PassiveSkillObserved {
        entity: EntityRef,
        passive_instance_id: i32,
        skill_id: i32,
        target_position: Option<Position>,
        ended: bool,
    },
    SceneMarkSnapshot(SceneMarkSnapshot),
    BossMechanicStarted(BossMechanicObservation),
    GameTimerSnapshot {
        timers: Vec<GameTimerState>,
    },
    GameTimerChanged(GameTimerState),
    PauseChanged {
        is_paused: bool,
    },
    SegmentStarted {
        segment_id: SegmentId,
        reason: SegmentReason,
        started_at_mono_ms: MonoTimeMs,
        started_at_wall_ms: i64,
    },
    SegmentEnded {
        segment_id: SegmentId,
        reason: SegmentReason,
        ended_at_mono_ms: MonoTimeMs,
        ended_at_wall_ms: i64,
    },
    DeadlineReached {
        key: TimerKey,
        kind: TimerKind,
        scope: TimerScope,
        scheduled_for: MonoTimeMs,
        fired_at: MonoTimeMs,
        generation: u64,
    },
}

#[derive(Debug, Clone, PartialEq)]
pub struct DomainEnvelope {
    /// Strict runtime-domain sequence, independent from capture stream sequence.
    pub sequence: u64,
    pub batch_id: BatchId,
    pub occurred_at_ms: i64,
    pub meta: EventMeta,
    /// Wire/reducer order within `meta.batch_id`.
    pub event_index: u32,
    /// Filled by the segment controller for segment-scoped projections.
    pub segment_id: Option<SegmentId>,
    pub event: DomainEvent,
}
