//! Q3SP v2 identity checks. A profile ID belongs to a voice, while an
//! embedding belongs to one exact transformer and one reference recording.

use std::io::Read;
use std::path::{Path, PathBuf};

use super::catalog;
use super::models::VoiceProfileMeta;
use super::types::ProfileId;

pub(super) fn valid(path: &Path, hash: &str, reference: &str, dimension: u32) -> bool {
    if !matches!(dimension, 1024 | 2048) {
        return false;
    }
    let size = 84 + 4 * dimension as usize;
    let mut data = Vec::with_capacity(size + 1);
    if std::fs::File::open(path)
        .and_then(|f| f.take((size + 1) as u64).read_to_end(&mut data))
        .ok()
        != Some(size)
    {
        return false;
    }
    let end = size - 4;
    data[..4] == *b"Q3SP"
        && data[4..8] == 2u32.to_le_bytes()
        && data[8..12] == dimension.to_le_bytes()
        && hex::encode(&data[12..44]) == hash
        && hex::encode(&data[44..76]) == reference
        && data[76..80] == 1u32.to_le_bytes()
        && data[end..] == crc32fast::hash(&data[..end]).to_le_bytes()
        && data[80..end]
            .chunks_exact(4)
            .all(|v| f32::from_le_bytes(v.try_into().unwrap()).is_finite())
}

pub(super) fn embedding(root: &Path, profile: &VoiceProfileMeta, hash: &str) -> Option<PathBuf> {
    if let Some(entry) = profile.embeddings.get(hash) {
        let id = ProfileId::parse(entry.id.clone()).ok()?;
        let path = catalog::profile_dir(root, &profile.id).join(format!("{id}.q3sp"));
        if valid(&path, hash, &entry.ref_audio_sha256, entry.embedding_dim) {
            return Some(path);
        }
    }
    if profile.model_sha256 != hash {
        return None;
    }
    let original = catalog::profile_q3sp_path(root, &profile.id);
    valid(
        &original,
        hash,
        &profile.ref_audio_sha256,
        profile.embedding_dim,
    )
    .then_some(original)
}

/// Only annotate the status snapshot. A missing disk file must never cause a
/// persisted profile or an existing recording to disappear.
pub(super) fn annotate(root: &Path, profiles: &mut [VoiceProfileMeta]) {
    for profile in profiles {
        let mut hashes = Vec::new();
        for hash in std::iter::once(&profile.model_sha256).chain(profile.embeddings.keys()) {
            if !hashes.contains(hash) && embedding(root, profile, hash).is_some() {
                hashes.push(hash.clone());
            }
        }
        profile.cached_model_sha256 = Some(hashes);
        profile.ref_audio_retained &= catalog::profile_dir(root, &profile.id)
            .join("reference.wav")
            .is_file();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::voice::models::{ProfileEmbedding, VoiceCatalog};

    fn fixture(dim: u32, model: u8, reference: u8) -> Vec<u8> {
        let mut bytes = b"Q3SP".to_vec();
        bytes.extend(2u32.to_le_bytes());
        bytes.extend(dim.to_le_bytes());
        bytes.extend([model; 32]);
        bytes.extend([reference; 32]);
        bytes.extend(1u32.to_le_bytes());
        bytes.resize(80 + dim as usize * 4, 0);
        bytes.extend(crc32fast::hash(&bytes).to_le_bytes());
        bytes
    }

    #[test]
    fn legacy_and_new_embeddings_are_checked_independently() {
        let root = tempfile::tempdir().unwrap();
        let first = "aa".repeat(32);
        let second = "bb".repeat(32);
        let mut catalog = VoiceCatalog::default();
        let mut profile = VoiceProfileMeta {
            id: "voice_a".into(),
            model_sha256: first.clone(),
            ref_audio_sha256: "11".repeat(32),
            embedding_dim: 1024,
            ref_audio_retained: true,
            ..Default::default()
        };
        let dir = catalog::profile_dir(root.path(), &profile.id);
        std::fs::create_dir_all(&dir).unwrap();
        let original = dir.join("speaker.q3sp");
        std::fs::write(&original, fixture(1024, 0xaa, 0x11)).unwrap();
        assert_eq!(
            embedding(root.path(), &profile, &first),
            Some(original.clone())
        );
        assert!(embedding(root.path(), &profile, &second).is_none());
        profile.embeddings.insert(
            second.clone(),
            ProfileEmbedding {
                id: "embedding_b".into(),
                ref_audio_sha256: "22".repeat(32),
                embedding_dim: 2048,
            },
        );
        let file = dir.join("embedding_b.q3sp");
        std::fs::write(&file, fixture(2048, 0xbb, 0x22)).unwrap();
        assert_eq!(
            embedding(root.path(), &profile, &second),
            Some(file.clone())
        );
        assert!(!valid(&file, &second, &"11".repeat(32), 2048));
        assert!(!valid(&file, &second, &"22".repeat(32), 1024));
        catalog.profiles.push(profile);
        annotate(root.path(), &mut catalog.profiles);
        assert_eq!(
            catalog.profiles[0].cached_model_sha256,
            Some(vec![first.clone(), second])
        );
        assert!(!catalog.profiles[0].ref_audio_retained);
        let mut corrupt = fixture(2048, 0xbb, 0x22);
        corrupt[83] ^= 1;
        std::fs::write(file, corrupt).unwrap();
        annotate(root.path(), &mut catalog.profiles);
        assert_eq!(catalog.profiles[0].cached_model_sha256, Some(vec![first]));
        assert!(original.exists());
    }
}
