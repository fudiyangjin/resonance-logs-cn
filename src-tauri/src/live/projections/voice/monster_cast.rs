//! The newest cast of each watched skill owns its countdown. Repeated casts
//! can move the deadline while keeping the phrase already handed to the player.
use super::{
    Lead, MonoTimeMs, RuleBook, SubjectKey, VoiceEvent, VoiceLeadSubject, VoiceProjection,
    VoiceRuleHandle, VoiceTimer, push_ticks,
};
use crate::live::runtime::scheduler::DeadlineScheduler;
use crate::voice::models::{CastPlayback, VoiceCueIntent};
use std::collections::HashMap;
use std::sync::Arc;

#[derive(Debug)]
pub(super) struct CastRound {
    pub(super) playback: Arc<CastPlayback>,
    /// The cast that requested this phrase. A pending delay follows the latest cast.
    phrase_cast_at: MonoTimeMs,
    emitted: bool,
}

impl CastRound {
    fn new(now: MonoTimeMs, expires: MonoTimeMs) -> Self {
        Self {
            playback: Arc::new(CastPlayback::new(expires)),
            phrase_cast_at: now,
            emitted: false,
        }
    }

    fn recast(&mut self, now: MonoTimeMs, expires: MonoTimeMs, cooldown_ms: u64) {
        if self.emitted && now >= self.phrase_cast_at.saturating_add(cooldown_ms) {
            *self = Self::new(now, expires);
        } else {
            self.playback.refresh(expires);
            if !self.emitted {
                self.phrase_cast_at = now;
            }
        }
    }
}

impl Drop for CastRound {
    fn drop(&mut self) {
        self.playback.invalidate();
    }
}

impl VoiceProjection {
    /// Handles are indices in the sorted rule set and may move after an edit.
    /// Move live casts and their remaining timers together into the new epoch.
    pub(super) fn replace_cast_rules(
        &mut self,
        next: &RuleBook,
        scheduler: &mut DeadlineScheduler,
    ) {
        let mut remap = HashMap::new();
        for (index, rule) in self.book.rules().iter().enumerate() {
            if !matches!(rule.trigger.event, VoiceEvent::MonsterSkillCast { .. }) {
                continue;
            }
            if let Ok(new) = next
                .rules()
                .binary_search_by(|candidate| candidate.id.cmp(&rule.id))
                && next.rules()[new] == *rule
            {
                remap.insert(VoiceRuleHandle(index as u32), VoiceRuleHandle(new as u32));
            }
        }
        self.monster_casts = self
            .monster_casts
            .drain()
            .filter_map(|(old, round)| Some((*remap.get(&old)?, round)))
            .collect();
        self.tracker.restart_with_casts(&remap, scheduler);
    }

    pub(super) fn schedule_monster_cast(
        &mut self,
        skill_id: i32,
        wall: i64,
        now: MonoTimeMs,
        scheduler: &mut DeadlineScheduler,
    ) {
        let subject = VoiceLeadSubject::MonsterSkill { skill_id };
        let mut handles = std::mem::take(&mut self.handles);
        handles.clear();
        handles.extend_from_slice(self.book.matching(SubjectKey::MonsterSkill(skill_id)));
        for &rule in &handles {
            let Some(spec) = self.book.get(rule) else {
                continue;
            };
            if spec.phrase_id.is_empty() {
                continue;
            }
            let VoiceEvent::MonsterSkillCast {
                delay_ms,
                countdown_window_ms,
            } = spec.trigger.event
            else {
                continue;
            };
            let phrase_due = now.saturating_add(u64::from(delay_ms));
            if countdown_window_ms == 0 {
                // Delay-only rules debounce when the phrase is due, even after the display ends.
                if delay_ms == 0 {
                    self.fire(rule, wall, None, None);
                } else {
                    self.tracker.replace_monster_cast(
                        rule,
                        subject,
                        &[Lead::cast_phrase(rule, subject, phrase_due)],
                        now,
                        scheduler,
                    );
                }
                continue;
            }
            let expires = phrase_due.saturating_add(u64::from(countdown_window_ms));
            let round = self
                .monster_casts
                .entry(rule)
                .and_modify(|round| round.recast(now, expires, spec.cooldown_ms))
                .or_insert_with(|| CastRound::new(now, expires));
            let needs_phrase = !round.emitted;
            self.leads.clear();
            if needs_phrase && delay_ms > 0 {
                self.leads
                    .push(Lead::cast_phrase(rule, subject, phrase_due));
            }
            push_ticks(rule, subject, expires, spec.countdown_from, &mut self.leads);
            self.tracker
                .replace_monster_cast(rule, subject, &self.leads, now, scheduler);
            if needs_phrase && delay_ms == 0 {
                self.emit_monster_phrase(rule, wall, now);
            }
        }
        self.handles = handles;
    }

    pub(super) fn emit_monster_phrase(
        &mut self,
        rule: VoiceRuleHandle,
        wall: i64,
        now: MonoTimeMs,
    ) {
        let Some(round) = self.monster_casts.get_mut(&rule) else {
            // Only delay-only rules arm a phrase timer without a countdown round.
            self.fire(rule, wall, None, None);
            return;
        };
        if !round.playback.is_live(now) || round.emitted {
            return;
        }
        let Some(spec) = self.book.get(rule) else {
            return;
        };
        round.emitted = true;
        self.pending_cues.push(VoiceCueIntent {
            rule_id: spec.id.clone(),
            phrase_id: spec.phrase_id.clone(),
            language: Some(spec.language),
            guard: self.book.playback_guard(rule),
            priority: spec.priority,
            triggered_at_ms: wall,
            countdown: Some(Arc::clone(&round.playback)),
            valid_for_ms: None,
        });
    }
}

impl Lead {
    fn cast_phrase(rule: VoiceRuleHandle, subject: VoiceLeadSubject, due: MonoTimeMs) -> Self {
        Self {
            timer: VoiceTimer::Lead { rule, subject },
            expires: due,
            lead_ms: 0,
            late_ms: None,
        }
    }
}
