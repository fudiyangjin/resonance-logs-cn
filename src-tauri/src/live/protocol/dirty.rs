//! Bounded readers for the length-delimited objects in character dirty updates.

use std::collections::HashMap;
use std::hash::Hash;

pub(super) const DIRTY_BEGIN: i32 = -2;
pub(super) const DIRTY_END: i32 = -3;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum DirtyParseError {
    UnexpectedEnd,
    InvalidMarker(i32),
    InvalidBlockSize(i32),
    InvalidFieldId(i32),
}

pub(super) type DirtyResult<T> = Result<T, DirtyParseError>;

pub(super) struct DirtyReader<'a> {
    data: &'a [u8],
    pub(super) offset: usize,
}

impl<'a> DirtyReader<'a> {
    pub(super) fn new(data: &'a [u8]) -> Self {
        Self { data, offset: 0 }
    }

    pub(super) fn i32(&mut self) -> DirtyResult<i32> {
        if self.offset + 4 > self.data.len() {
            return Err(DirtyParseError::UnexpectedEnd);
        }
        let value = i32::from_le_bytes([
            self.data[self.offset],
            self.data[self.offset + 1],
            self.data[self.offset + 2],
            self.data[self.offset + 3],
        ]);
        self.offset += 4;
        Ok(value)
    }

    pub(super) fn i64(&mut self) -> DirtyResult<i64> {
        if self.offset + 8 > self.data.len() {
            return Err(DirtyParseError::UnexpectedEnd);
        }
        let mut bytes = [0u8; 8];
        bytes.copy_from_slice(&self.data[self.offset..self.offset + 8]);
        self.offset += 8;
        Ok(i64::from_le_bytes(bytes))
    }

    pub(super) fn bool(&mut self) -> DirtyResult<bool> {
        if self.offset >= self.data.len() {
            return Err(DirtyParseError::UnexpectedEnd);
        }
        let value = self.data[self.offset] != 0;
        self.offset += 1;
        Ok(value)
    }

    pub(super) fn skip_to(&mut self, offset: usize) -> DirtyResult<()> {
        if offset > self.data.len() {
            return Err(DirtyParseError::UnexpectedEnd);
        }
        self.offset = offset;
        Ok(())
    }

    pub(super) fn remaining(&self) -> usize {
        self.data.len() - self.offset
    }

    /// A count of -4 leaves the previous list in place; zero clears it.
    pub(super) fn replace_i32s<T: TryFrom<i32> + Default>(
        &mut self,
        values: &mut Vec<T>,
    ) -> DirtyResult<()> {
        let count = self.i32()?;
        if count == -4 {
            return Ok(());
        }
        if count < 0 || count as usize > self.remaining() / 4 {
            return Err(DirtyParseError::InvalidBlockSize(count));
        }
        values.clear();
        values.reserve(count as usize);
        for _ in 0..count {
            values.push(T::try_from(self.i32()?).unwrap_or_default());
        }
        Ok(())
    }

    /// A bounded reader prevents a malformed nested update from consuming
    /// bytes belonging to a sibling section.
    pub(super) fn object(&mut self) -> DirtyResult<DirtyReader<'a>> {
        let Some(end) = read_object_header(self)? else {
            return Ok(Self::new(&[]));
        };
        let body = &self.data[self.offset..end];
        finish_object(self, end)?;
        Ok(Self::new(body))
    }

    /// Take an entire encoded object as a borrowed slice, including its markers.
    /// Used when independent consumers need different fields from the same patch.
    pub(super) fn encoded_object(&mut self) -> DirtyResult<&'a [u8]> {
        let start = self.offset;
        skip_object(self)?;
        Ok(&self.data[start..self.offset])
    }

    pub(super) fn peek_i32(&self) -> DirtyResult<i32> {
        if self.offset + 4 > self.data.len() {
            return Err(DirtyParseError::UnexpectedEnd);
        }
        Ok(i32::from_le_bytes([
            self.data[self.offset],
            self.data[self.offset + 1],
            self.data[self.offset + 2],
            self.data[self.offset + 3],
        ]))
    }
}

pub(super) fn read_object_header(reader: &mut DirtyReader<'_>) -> DirtyResult<Option<usize>> {
    let begin = reader.i32()?;
    if begin != DIRTY_BEGIN {
        return Err(DirtyParseError::InvalidMarker(begin));
    }
    let size = reader.i32()?;
    if size == DIRTY_END {
        return Ok(None);
    }
    if size < 0 {
        return Err(DirtyParseError::InvalidBlockSize(size));
    }
    let end = reader
        .offset
        .checked_add(usize::try_from(size).map_err(|_| DirtyParseError::InvalidBlockSize(size))?)
        .ok_or(DirtyParseError::UnexpectedEnd)?;
    if end.checked_add(4).is_none_or(|end| end > reader.data.len()) {
        return Err(DirtyParseError::UnexpectedEnd);
    }
    Ok(Some(end))
}

pub(super) fn finish_object(reader: &mut DirtyReader<'_>, end: usize) -> DirtyResult<()> {
    reader.skip_to(end)?;
    let marker = reader.i32()?;
    if marker != DIRTY_END {
        return Err(DirtyParseError::InvalidMarker(marker));
    }
    Ok(())
}

pub(super) fn skip_object(reader: &mut DirtyReader<'_>) -> DirtyResult<()> {
    let Some(end) = read_object_header(reader)? else {
        return Ok(());
    };
    finish_object(reader, end)
}

pub(super) fn fields(
    r: &mut DirtyReader<'_>,
    mut apply: impl FnMut(i32, &mut DirtyReader<'_>) -> DirtyResult<()>,
) -> DirtyResult<()> {
    let mut body = r.object()?;
    while body.remaining() != 0 {
        let id = body.i32()?;
        apply(id, &mut body)?;
    }
    Ok(())
}

// Compact maps send additions, removals, then partial updates. Additions
// start with a fresh value even if the key already existed locally.
fn counts(r: &mut DirtyReader<'_>) -> DirtyResult<[i32; 3]> {
    let counts = match r.i32()? {
        -4 => [0; 3],
        -1 => [r.i32()?, 0, 0],
        n => [n, r.i32()?, r.i32()?],
    };
    for n in counts {
        if n < 0 || n as usize > r.remaining() / 4 {
            return Err(DirtyParseError::InvalidBlockSize(n));
        }
    }
    Ok(counts)
}

/// A partial slot update without the original instance cannot prove its
/// identity. Ordinary character maps, on the other hand, can start mid-stream.
enum MissingUpdate {
    Reject,
    Create,
}

pub(super) fn patch_map<K: Eq + Hash, V: Default>(
    r: &mut DirtyReader<'_>,
    map: &mut HashMap<K, V>,
    key: impl Fn(&mut DirtyReader<'_>) -> DirtyResult<K>,
    patch: impl Fn(&mut DirtyReader<'_>, &mut V) -> DirtyResult<()>,
) -> DirtyResult<()> {
    merge_map(r, map, key, patch, MissingUpdate::Reject)
}

pub(super) fn merge_i32_map<T: Default>(
    r: &mut DirtyReader<'_>,
    map: &mut HashMap<i32, T>,
    patch: impl Fn(&mut DirtyReader<'_>, &mut T) -> DirtyResult<()>,
) -> DirtyResult<()> {
    merge_map(r, map, |r| r.i32(), patch, MissingUpdate::Create)
}

fn merge_map<K: Eq + Hash, V: Default>(
    r: &mut DirtyReader<'_>,
    map: &mut HashMap<K, V>,
    key: impl Fn(&mut DirtyReader<'_>) -> DirtyResult<K>,
    patch: impl Fn(&mut DirtyReader<'_>, &mut V) -> DirtyResult<()>,
    missing: MissingUpdate,
) -> DirtyResult<()> {
    let [add, remove, update] = counts(r)?;
    for _ in 0..add {
        let k = key(r)?;
        let mut v = V::default();
        patch(r, &mut v)?;
        map.insert(k, v);
    }
    for _ in 0..remove {
        map.remove(&key(r)?);
    }
    for _ in 0..update {
        let k = key(r)?;
        let value = match missing {
            MissingUpdate::Reject => map.get_mut(&k).ok_or(DirtyParseError::UnexpectedEnd)?,
            MissingUpdate::Create => map.entry(k).or_default(),
        };
        patch(r, value)?;
    }
    Ok(())
}

pub(super) fn skip_map(r: &mut DirtyReader<'_>, wide_key: bool, scalar: bool) -> DirtyResult<()> {
    for (index, count) in counts(r)?.into_iter().enumerate() {
        for _ in 0..count {
            if wide_key {
                r.i64()?;
            } else {
                r.i32()?;
            }
            if index != 1 {
                if scalar {
                    r.i32()?;
                } else {
                    r.object()?;
                }
            }
        }
    }
    Ok(())
}

// Several containers consist solely of a single map tagged #1.
pub(super) fn map_object<K: Eq + Hash, V: Default>(
    r: &mut DirtyReader<'_>,
    map: &mut HashMap<K, V>,
    key: impl Fn(&mut DirtyReader<'_>) -> DirtyResult<K>,
    patch: impl Fn(&mut DirtyReader<'_>, &mut V) -> DirtyResult<()>,
) -> DirtyResult<()> {
    fields(r, |id, r| match id {
        1 => patch_map(r, map, &key, &patch),
        _ => Err(DirtyParseError::InvalidFieldId(id)),
    })
}
