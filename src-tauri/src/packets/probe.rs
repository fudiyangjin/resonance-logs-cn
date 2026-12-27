//! Validate an adapter without publishing candidate packets to the live meter.

use crate::live::runtime::events::{PacketKey, ProtocolBatch, ProtocolObservation};
use crate::packets::flow_admission::{RawBatch, RawSegment};
use crate::packets::opcodes::{Pkt, WORLD_NTF_SERVICE_ID};
use crate::packets::packet_process::CaptureEmitter;
use crate::packets::reassembler::MAX_FRAME_LEN;
use crate::packets::stream_processor::StreamProcessor;
use std::sync::mpsc;
use std::time::Duration;

/// A TCP match, a client announcement, or an unrelated chat/team notification
/// does not establish that this adapter can deliver gameplay data.
#[must_use]
pub fn is_game_message(key: PacketKey, batch: &ProtocolBatch) -> bool {
    key.service_id.map(u64::from) == Some(WORLD_NTF_SERVICE_ID)
        // Ready checks only need a method ID in the live decoder. They
        // provide no payload-level validation of a candidate.
        && Pkt::try_from(key.opcode).is_ok_and(|opcode| opcode != Pkt::NotifyAllMemberReady)
        && batch.observations.iter().any(|observation| {
            !matches!(
                observation,
                ProtocolObservation::GameClientIdentified { .. }
            )
        })
}

// Bound both payload and per-segment/flow bookkeeping. These budgets apply
// only while looking for a match. Exhausting one starts a fresh observation
// window; it never disqualifies an adapter or stops waiting for the game.
const MAX_PROBE_BYTES: usize = 2 * MAX_FRAME_LEN;
const MAX_PROBE_SEGMENTS: usize = 8192;
const MAX_PROBE_FLOWS: usize = 16;
const MAX_PROBE_AGE: Duration = Duration::from_secs(4);

pub struct GameProbe {
    stream: StreamProcessor,
    bytes: usize,
    replay: RawBatch,
    overflows: u64,
}

impl GameProbe {
    pub fn new() -> Self {
        // The receiver is deliberately dropped. An ignore verdict from a
        // candidate must never feed back into the active reader.
        let (control, _) = mpsc::channel();
        Self {
            stream: StreamProcessor::new(CaptureEmitter::probe(), control),
            bytes: 0,
            replay: Vec::new(),
            overflows: 0,
        }
    }

    /// Use the normal TCP, frame, decompression and protocol decoders, with
    /// separate per-candidate state. Reset the replay buffer and decoder
    /// together so a match always has its prerequisites in the same window.
    #[must_use]
    pub fn observe(&mut self, segment: &RawSegment) -> bool {
        let expired = self.replay.first().is_some_and(|first| {
            first.source_id != segment.source_id
                || first.game != segment.game
                || segment
                    .captured_at
                    .saturating_duration_since(first.captured_at)
                    >= MAX_PROBE_AGE
        });
        let overflow = self.bytes.saturating_add(segment.payload.len()) > MAX_PROBE_BYTES
            || self.replay.len() >= MAX_PROBE_SEGMENTS
            || self
                .stream
                .would_exceed_flow_limit(segment.server, MAX_PROBE_FLOWS);
        if expired || overflow {
            let overflows = self.overflows.saturating_add(u64::from(overflow));
            if overflow && overflows.is_power_of_two() {
                log::warn!(
                    target: "app::capture",
                    "probe_window_overflow source_id={} count={} segments={} bytes={}",
                    segment.source_id, overflows, self.replay.len(), self.bytes,
                );
            }
            *self = Self {
                overflows,
                ..Self::new()
            };
            if segment.payload.len() > MAX_PROBE_BYTES {
                return false;
            }
        }
        self.bytes += segment.payload.len();
        self.replay.push(segment.clone());
        self.stream.observe_probe(segment.clone())
    }

    /// The validating segment is included, in original capture order.
    pub fn into_replay(self) -> RawBatch {
        self.replay
    }
}

impl Default for GameProbe {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::packets::flow_admission::SegmentFlags;
    use crate::packets::game_connections::{Distribution, GameProcess};
    use crate::packets::opcodes::{FragmentType, SOCIAL_NTF_SERVICE_ID};
    use crate::packets::utils::Server;
    use blueprotobuf_lib::blueprotobuf;
    use bytes::Bytes;
    use prost::Message;
    use std::time::Instant;

    fn segment(sequence: u32, bytes: &[u8]) -> RawSegment {
        RawSegment {
            source_id: 8,
            server: Server::new([20, 0, 0, 1], 5003, [10, 0, 0, 1], 40000),
            sequence,
            flags: SegmentFlags::default(),
            payload: Bytes::copy_from_slice(bytes),
            game: GameProcess {
                pid: 42,
                distribution: Distribution::Star,
            },
            generation: 0,
            captured_at: Instant::now(),
        }
    }

    fn notify(service: u64, method: u32, payload: &[u8]) -> Vec<u8> {
        let mut frame = ((22 + payload.len()) as u32).to_be_bytes().to_vec();
        frame.extend_from_slice(&(FragmentType::Notify as u16).to_be_bytes());
        frame.extend_from_slice(&service.to_be_bytes());
        frame.extend_from_slice(&0u32.to_be_bytes());
        frame.extend_from_slice(&method.to_be_bytes());
        frame.extend_from_slice(payload);
        frame
    }

    fn skill_end() -> Vec<u8> {
        let message = blueprotobuf::SyncServerSkillEnd {
            skill_uuid: Some(1714),
        };
        notify(
            WORLD_NTF_SERVICE_ID,
            Pkt::SyncServerSkillEnd as u32,
            &message.encode_to_vec(),
        )
    }

    #[test]
    fn client_identification_and_undecoded_traffic_are_not_matches() {
        let mut probe = GameProbe::new();
        let mut start = segment(99, &[]);
        start.flags.syn = true;
        assert!(!probe.observe(&start));
        let mut seq = 100;
        for frame in [
            notify(SOCIAL_NTF_SERVICE_ID, 1, &[]),
            notify(WORLD_NTF_SERVICE_ID, 0xABCD, &[1]),
            notify(WORLD_NTF_SERVICE_ID, Pkt::NotifyAllMemberReady as u32, &[]),
            notify(
                WORLD_NTF_SERVICE_ID,
                Pkt::SyncServerSkillEnd as u32,
                &[0xff],
            ),
            notify(WORLD_NTF_SERVICE_ID, Pkt::SyncServerSkillEnd as u32, &[]),
        ] {
            assert!(!probe.observe(&segment(seq, &frame)));
            seq += frame.len() as u32;
        }
        assert!(probe.observe(&segment(seq, &skill_end())));
    }

    #[test]
    fn compressed_nested_notification_uses_the_normal_frame_decoder() {
        let compressed = zstd::encode_all(skill_end().as_slice(), 1).unwrap();
        let mut frame = ((10 + compressed.len()) as u32).to_be_bytes().to_vec();
        frame.extend_from_slice(&(FragmentType::FrameDown as u16 | 0x8000).to_be_bytes());
        frame.extend_from_slice(&0u32.to_be_bytes());
        frame.extend_from_slice(&compressed);

        let mut probe = GameProbe::new();
        assert!(!probe.observe(&segment(100, &frame[..20])));
        assert!(probe.observe(&segment(120, &frame[20..])));
        assert_eq!(probe.into_replay().len(), 2);
    }

    #[test]
    fn validates_split_and_reordered_messages_even_when_joining_midstream() {
        let mut probe = GameProbe::new();
        assert!(!probe.observe(&segment(96, &[0xff; 4])));
        let frame = skill_end();
        assert!(!probe.observe(&segment(100, &frame[..3])));
        assert!(!probe.observe(&segment(110, &frame[10..])));
        assert!(probe.observe(&segment(103, &frame[3..10])));
        assert!(!probe.observe(&segment(100, &frame)));
    }

    #[test]
    fn recovers_a_notification_after_a_partial_previous_frame_in_the_same_segment() {
        let mut probe = GameProbe::new();
        let frame = skill_end();
        let bytes = [&[0xff; 7][..], &frame[..15]].concat();
        assert!(!probe.observe(&segment(100, &bytes)));
        assert!(probe.observe(&segment(100 + bytes.len() as u32, &frame[15..])));
    }

    #[test]
    fn observation_budget_renews_after_an_incomplete_frame() {
        let mut probe = GameProbe::new();
        assert!(!probe.observe(&segment(10, &skill_end()[..5])));
        probe.replay.resize(MAX_PROBE_SEGMENTS, segment(10, &[]));
        assert!(probe.observe(&segment(500, &skill_end())));
        assert_eq!(probe.overflows, 1);
        let replay = probe.into_replay();
        assert_eq!(replay.len(), 1);
        assert_eq!(replay[0].sequence, 500);
    }

    #[test]
    fn late_game_traffic_replays_the_current_window_through_the_match() {
        let mut probe = GameProbe::new();
        let frame = skill_end();
        let previous = segment(10, &frame[..5]);
        assert!(!probe.observe(&previous));
        let mut start = segment(700, &frame[..5]);
        start.captured_at = previous.captured_at + Duration::from_secs(300);
        let mut tail = segment(705, &frame[5..]);
        tail.captured_at = start.captured_at + Duration::from_millis(10);
        assert!(!probe.observe(&start));
        assert!(probe.observe(&tail));
        assert_eq!(probe.overflows, 0);
        let replay = probe.into_replay();
        assert_eq!(replay.len(), 2);
        assert_eq!(replay[0].payload, start.payload);
        assert_eq!(replay[1].payload, tail.payload);
    }
}
