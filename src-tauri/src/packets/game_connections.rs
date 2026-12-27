use crate::packets::utils::Server;
use parking_lot::Mutex;
use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::{Duration, Instant};

/// Minimum spacing of the snapshots that re-check flows missing from an
/// earlier one. Such flows (stray packets of closed connections, rewritten
/// tuples) would otherwise force a snapshot on every packet; the spacing also
/// bounds how long a game connection stays ignored after a failed snapshot or
/// one taken before its row appeared.
const ABSENT_RECHECK_INTERVAL: Duration = Duration::from_secs(1);
/// Absent flows not re-checked for this long are forgotten.
const ABSENT_FLOW_TTL: Duration = Duration::from_secs(60);

const GAME_PROCESS_NAMES: &[&str] = &[
    "bpsr",
    "bpsr_steam",
    "bpsr_epic",
    "starsea",
    "starasia",
    "startw",
    "starsea_steam",
    "starasia_steam",
    "star",
];

/// Game distribution: the process name without its `_steam` / `_epic` launcher
/// suffix. Launchers of one distribution share servers, so teammates on
/// different launchers must land in the same team-share room.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[repr(u8)]
pub enum Distribution {
    Bpsr = 1,
    StarSea = 2,
    StarAsia = 3,
    StarTw = 4,
    Star = 5,
}

impl Distribution {
    const ALL: [Self; 5] = [
        Self::Bpsr,
        Self::StarSea,
        Self::StarAsia,
        Self::StarTw,
        Self::Star,
    ];

    /// `stem` is the lowercase process file name without `.exe`.
    #[must_use]
    pub fn from_process_stem(stem: &str) -> Option<Self> {
        let base = stem
            .strip_suffix("_steam")
            .or_else(|| stem.strip_suffix("_epic"))
            .unwrap_or(stem);
        Self::ALL.into_iter().find(|dist| dist.as_str() == base)
    }

    /// Wire code of the team-share protocol.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Bpsr => "bpsr",
            Self::StarSea => "starsea",
            Self::StarAsia => "starasia",
            Self::StarTw => "startw",
            Self::Star => "star",
        }
    }

    /// Distribution byte of the synthetic game-client envelope.
    #[must_use]
    pub const fn code(self) -> u8 {
        self as u8
    }

    #[must_use]
    pub fn from_code(code: u8) -> Option<Self> {
        Self::ALL.into_iter().find(|dist| dist.code() == code)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
struct Endpoint {
    addr: [u8; 4],
    port: u16,
}

impl Endpoint {
    fn new(addr: [u8; 4], port: u16) -> Self {
        Self { addr, port }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
struct FlowKey([u8; 12]);

impl FlowKey {
    fn from_server(server: Server) -> Self {
        Self::from_endpoints(
            Endpoint::new(server.source_addr(), server.source_port()),
            Endpoint::new(server.destination_addr(), server.destination_port()),
        )
    }

    fn from_endpoints(a: Endpoint, b: Endpoint) -> Self {
        let left = (a.addr, a.port);
        let right = (b.addr, b.port);
        let ((first_addr, first_port), (second_addr, second_port)) = if left <= right {
            (left, right)
        } else {
            (right, left)
        };

        let mut key = [0u8; 12];
        key[..4].copy_from_slice(&first_addr);
        key[4..6].copy_from_slice(&first_port.to_be_bytes());
        key[6..10].copy_from_slice(&second_addr);
        key[10..12].copy_from_slice(&second_port.to_be_bytes());
        Self(key)
    }
}

/// The game process that owns a connection.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct GameProcess {
    pub pid: u32,
    pub distribution: Distribution,
}

/// Game process used by capture pipeline tests.
#[cfg(test)]
pub(crate) const TEST_GAME_PID: u32 = 4242;

/// Whether process `pid` is still running.
#[must_use]
pub fn process_alive(pid: u32) -> bool {
    platform::process_alive(pid)
}

/// One management poll, including the pre-login state (true, []).
pub fn game_network_state() -> Result<(bool, Vec<[u8; 4]>), String> {
    let pids = platform::game_process_ids()?;
    if pids.is_empty() {
        return Ok((false, Vec::new()));
    }
    Ok((true, platform::local_addresses(&pids)?))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    Game(GameProcess),
    NonGame,
}

type PidCache = HashMap<u32, Option<Distribution>>;

#[derive(Clone, Default)]
struct TcpTableSnapshot {
    /// Windows reports the owning PID for a TCP connection, identified in either direction.
    game_flows: HashMap<FlowKey, GameProcess>,
    non_game_flows: HashSet<FlowKey>,
    pid_cache: PidCache,
}

type SnapshotFn = fn(&HashSet<&'static str>, &PidCache) -> Result<TcpTableSnapshot, String>;

/// Candidate readers often receive the same packets at almost the same time.
/// Share the expensive lookup across readers only; a reader rechecking a tuple
/// must never get the same snapshot again, especially after a SYN.
const SHARE_WINDOW: Duration = Duration::from_millis(50);

#[derive(Clone)]
struct TimedSnapshot {
    at: Instant,
    requested: Option<FlowKey>,
    result: Result<Arc<TcpTableSnapshot>, String>,
}

impl TimedSnapshot {
    /// An unrelated snapshot may predate the first packet of a new connection.
    /// Only share a negative lookup if the same flow triggered the read.
    fn covers(&self, flow: Option<FlowKey>) -> bool {
        flow.is_none_or(|key| {
            self.requested == Some(key)
                || self.result.as_ref().is_ok_and(|table| {
                    table.game_flows.contains_key(&key) || table.non_game_flows.contains(&key)
                })
        })
    }
}

#[derive(Clone, Default)]
pub struct SharedGameConnections {
    cache: Arc<Mutex<Option<TimedSnapshot>>>,
    #[cfg(test)]
    test_game: bool,
}

impl SharedGameConnections {
    #[cfg(test)]
    pub(super) fn with_test_game() -> Self {
        Self {
            test_game: true,
            ..Self::default()
        }
    }

    fn read(
        &self,
        now: Instant,
        previous: Option<Instant>,
        requested: Option<FlowKey>,
        load: impl FnOnce() -> Result<Arc<TcpTableSnapshot>, String>,
    ) -> TimedSnapshot {
        // Only a cache miss on a reader takes this lock. Holding it while
        // querying Windows collapses overlapping requests into one lookup.
        let mut shared = self.cache.lock();
        if let Some(snapshot) = &*shared
            && previous.is_none_or(|last| snapshot.at > last)
            && now.saturating_duration_since(snapshot.at) < SHARE_WINDOW
            && snapshot.covers(requested)
        {
            return snapshot.clone();
        }
        let snapshot = TimedSnapshot {
            at: now,
            requested,
            result: load(),
        };
        *shared = Some(snapshot.clone());
        snapshot
    }
}

pub struct GameConnectionFilter {
    table: Arc<TcpTableSnapshot>,
    shared: Option<SharedGameConnections>,
    /// Flows missing from the snapshot that last checked them, with when it
    /// did. Kept across refreshes, unlike `non_game_flows`, which each
    /// snapshot replaces.
    absent_flows: HashMap<FlowKey, Instant>,
    /// When the last snapshot was attempted, successful or not.
    last_snapshot: Option<Instant>,
    process_names: HashSet<&'static str>,
    snapshot: SnapshotFn,
}

impl GameConnectionFilter {
    pub fn new() -> Self {
        Self {
            table: Arc::default(),
            shared: None,
            absent_flows: HashMap::new(),
            last_snapshot: None,
            process_names: GAME_PROCESS_NAMES.iter().copied().collect(),
            snapshot: platform::snapshot_tcp_table,
        }
    }

    pub fn with_shared(shared: SharedGameConnections) -> Self {
        #[cfg(test)]
        if shared.test_game {
            return Self {
                shared: Some(shared),
                ..Self::with_test_game()
            };
        }
        Self {
            shared: Some(shared),
            ..Self::new()
        }
    }

    pub fn classify(&mut self, server: Server) -> Verdict {
        self.classify_at(server, Instant::now())
    }

    fn classify_at(&mut self, server: Server, now: Instant) -> Verdict {
        let flow = FlowKey::from_server(server);
        if let Some(&game) = self.table.game_flows.get(&flow) {
            return Verdict::Game(game);
        }

        if self.table.non_game_flows.contains(&flow) {
            return Verdict::NonGame;
        }
        if self.absent_flows.contains_key(&flow) && !self.recheck_due(now) {
            return Verdict::NonGame;
        }

        self.refresh(now, Some(flow));

        if let Some(&game) = self.table.game_flows.get(&flow) {
            self.absent_flows.remove(&flow);
            return Verdict::Game(game);
        }

        if self.table.non_game_flows.contains(&flow) {
            self.absent_flows.remove(&flow);
        } else {
            // Also after a failed snapshot: the verdict only stands until
            // the next re-check.
            self.absent_flows.insert(flow, now);
        }
        Verdict::NonGame
    }

    /// Absent flows share one re-check snapshot per interval.
    fn recheck_due(&self, now: Instant) -> bool {
        self.last_snapshot
            .is_none_or(|at| now.saturating_duration_since(at) >= ABSENT_RECHECK_INTERVAL)
    }

    /// Drops the cached PID and any negative verdict, so the next packet of this tuple
    /// is classified afresh (connection closed or a new one starting).
    pub fn forget_flow(&mut self, server: Server) {
        let flow = FlowKey::from_server(server);
        if self.table.game_flows.contains_key(&flow) || self.table.non_game_flows.contains(&flow) {
            // Never invalidate another candidate's view of its stream.
            let table = Arc::make_mut(&mut self.table);
            table.game_flows.remove(&flow);
            table.non_game_flows.remove(&flow);
        }
        self.absent_flows.remove(&flow);
    }

    #[cfg(test)]
    pub(super) fn with_test_game() -> Self {
        Self {
            snapshot: |_, _| {
                Ok(TcpTableSnapshot {
                    game_flows: HashMap::from([(
                        FlowKey::from_server(Server::new(
                            [10, 0, 0, 1],
                            40_000,
                            [20, 0, 0, 1],
                            5_003,
                        )),
                        GameProcess {
                            pid: TEST_GAME_PID,
                            distribution: Distribution::Star,
                        },
                    )]),
                    non_game_flows: HashSet::new(),
                    pid_cache: HashMap::new(),
                })
            },
            ..Self::new()
        }
    }

    fn refresh(&mut self, now: Instant, requested: Option<FlowKey>) {
        let read = || (self.snapshot)(&self.process_names, &self.table.pid_cache).map(Arc::new);
        let snapshot = match &self.shared {
            Some(shared) => shared.read(now, self.last_snapshot, requested, read),
            None => TimedSnapshot {
                at: now,
                requested,
                result: read(),
            },
        };
        self.last_snapshot = Some(snapshot.at);
        match snapshot.result {
            Ok(snapshot) => {
                self.table = snapshot;
                self.absent_flows.retain(|_, checked_at| {
                    now.saturating_duration_since(*checked_at) < ABSENT_FLOW_TTL
                });
            }
            Err(err) => {
                log::debug!(target: "app::capture", "failed to refresh game TCP connections: {err}");
            }
        }
    }
}

impl Default for GameConnectionFilter {
    fn default() -> Self {
        Self::new()
    }
}

/// Whether `pid` runs one of the game executables.
#[cfg(windows)]
pub(crate) fn is_game_process(pid: u32) -> bool {
    platform::process_name(pid).is_some_and(|name| GAME_PROCESS_NAMES.contains(&name.as_str()))
}

#[cfg(windows)]
mod platform {
    use super::{
        Distribution, Endpoint, FlowKey, GameProcess, HashMap, HashSet, PidCache, TcpTableSnapshot,
    };
    use std::ffi::OsString;
    use std::mem::size_of;
    use std::os::raw::c_void;
    use std::os::windows::ffi::OsStringExt;
    use std::ptr::null_mut;
    use windows::Win32::Foundation::ERROR_NO_MORE_FILES;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
        TH32CS_SNAPPROCESS,
    };
    use windows::core::Owned;

    const AF_INET: u32 = 2;
    const TCP_TABLE_OWNER_PID_ALL: u32 = 5;
    const NO_ERROR: u32 = 0;
    const ERROR_INSUFFICIENT_BUFFER: u32 = 122;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const STILL_ACTIVE: u32 = 259;
    const MIB_TCP_STATE_ESTAB: u32 = 5;

    type Handle = *mut c_void;

    #[repr(C)]
    struct TcpRowOwnerPid {
        state: u32,
        local_addr: [u8; 4],
        local_port: [u8; 4],
        remote_addr: [u8; 4],
        remote_port: [u8; 4],
        owning_pid: u32,
    }

    #[link(name = "iphlpapi")]
    unsafe extern "system" {
        fn GetExtendedTcpTable(
            tcp_table: *mut c_void,
            tcp_table_length: *mut u32,
            sort: i32,
            ip_version: u32,
            tcp_table_type: u32,
            reserved: u32,
        ) -> u32;
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn OpenProcess(desired_access: u32, inherit_handle: i32, process_id: u32) -> Handle;
        fn QueryFullProcessImageNameW(
            process: Handle,
            flags: u32,
            exe_name: *mut u16,
            size: *mut u32,
        ) -> i32;
        fn CloseHandle(handle: Handle) -> i32;
        fn GetExitCodeProcess(process: Handle, exit_code: *mut u32) -> i32;
    }

    pub fn process_alive(pid: u32) -> bool {
        let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
        if handle.is_null() {
            return false;
        }
        let mut code = 0u32;
        let ok = unsafe { GetExitCodeProcess(handle, &mut code) };
        unsafe {
            CloseHandle(handle);
        }
        ok != 0 && code == STILL_ACTIVE
    }

    fn is_game_executable(exe: &[u16]) -> bool {
        let name = exe.split(|ch| *ch == 0).next().unwrap_or_default();
        let name = String::from_utf16_lossy(name).to_ascii_lowercase();
        name.strip_suffix(".exe")
            .is_some_and(|stem| super::GAME_PROCESS_NAMES.contains(&stem))
    }

    /// One process snapshot avoids opening a handle to every process with a socket.
    pub fn game_process_ids() -> Result<Vec<u32>, String> {
        let mut pids = Vec::new();
        let mut entry = PROCESSENTRY32W {
            dwSize: size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        // SAFETY: successful snapshot creation transfers ownership to Owned.
        // Its handle and the sized, writable entry live throughout enumeration.
        unsafe {
            let snapshot = Owned::new(
                CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
                    .map_err(|err| format!("CreateToolhelp32Snapshot failed: {err}"))?,
            );
            let mut result = Process32FirstW(*snapshot, &mut entry);
            while result.is_ok() {
                if is_game_executable(&entry.szExeFile) {
                    pids.push(entry.th32ProcessID);
                }
                result = Process32NextW(*snapshot, &mut entry);
            }
            if let Err(err) = result
                && err.code() != ERROR_NO_MORE_FILES.to_hresult()
            {
                return Err(format!("Process enumeration failed: {err}"));
            }
        }
        Ok(pids)
    }

    pub fn local_addresses(pids: &[u32]) -> Result<Vec<[u8; 4]>, String> {
        Ok(connected_addresses(tcp_rows()?, pids))
    }

    fn connected_addresses(rows: Vec<TcpRowOwnerPid>, pids: &[u32]) -> Vec<[u8; 4]> {
        let mut addresses: Vec<_> = rows
            .into_iter()
            .filter(|row| {
                row.state == MIB_TCP_STATE_ESTAB
                    && row.local_addr != [0; 4]
                    && row.remote_addr != [0; 4]
                    && pids.contains(&row.owning_pid)
            })
            .map(|row| row.local_addr)
            .collect();
        addresses.sort_unstable();
        addresses.dedup();
        addresses
    }

    pub fn snapshot_tcp_table(
        process_names: &HashSet<&'static str>,
        previous_pid_cache: &PidCache,
    ) -> Result<TcpTableSnapshot, String> {
        let rows = tcp_rows()?;
        let mut game_flows = HashMap::new();
        let mut non_game_flows = HashSet::new();
        let mut pid_cache = HashMap::new();

        for row in rows {
            if row.remote_addr == [0, 0, 0, 0] {
                continue;
            }

            let target = match pid_cache.get(&row.owning_pid) {
                Some(target) => *target,
                None => {
                    let target = previous_pid_cache
                        .get(&row.owning_pid)
                        .copied()
                        .unwrap_or_else(|| {
                            process_name(row.owning_pid)
                                .filter(|name| process_names.contains(name.as_str()))
                                .and_then(|name| Distribution::from_process_stem(&name))
                        });
                    pid_cache.insert(row.owning_pid, target);
                    target
                }
            };

            let local = Endpoint::new(row.local_addr, port_from_bytes(row.local_port));
            let remote = Endpoint::new(row.remote_addr, port_from_bytes(row.remote_port));

            let flow = FlowKey::from_endpoints(local, remote);
            if let Some(distribution) = target {
                let game = GameProcess {
                    pid: row.owning_pid,
                    distribution,
                };
                game_flows.insert(flow, game);
            } else {
                non_game_flows.insert(flow);
            }
        }

        Ok(TcpTableSnapshot {
            game_flows,
            non_game_flows,
            pid_cache,
        })
    }

    /// Reads attempted before giving up on a table that keeps growing.
    const TABLE_READ_ATTEMPTS: usize = 3;
    /// Room for connections opened between sizing the table and reading it,
    /// which is common exactly when a game opens many connections at once.
    const TABLE_HEADROOM_ROWS: usize = 64;

    fn tcp_rows() -> Result<Vec<TcpRowOwnerPid>, String> {
        let mut table_len = 0u32;
        let first = unsafe {
            GetExtendedTcpTable(
                null_mut(),
                &mut table_len,
                0,
                AF_INET,
                TCP_TABLE_OWNER_PID_ALL,
                0,
            )
        };

        if first != ERROR_INSUFFICIENT_BUFFER && first != NO_ERROR {
            return Err(format!("GetExtendedTcpTable sizing failed with {first}"));
        }

        let mut table = Vec::new();
        let mut read = false;
        for _ in 0..TABLE_READ_ATTEMPTS {
            table.resize(
                table_len as usize + TABLE_HEADROOM_ROWS * size_of::<TcpRowOwnerPid>(),
                0u8,
            );
            let mut len = u32::try_from(table.len()).map_err(|e| format!("{e}"))?;
            let result = unsafe {
                GetExtendedTcpTable(
                    table.as_mut_ptr().cast(),
                    &mut len,
                    0,
                    AF_INET,
                    TCP_TABLE_OWNER_PID_ALL,
                    0,
                )
            };
            match result {
                NO_ERROR => {
                    read = true;
                    break;
                }
                // `len` now holds the size the grown table needs.
                ERROR_INSUFFICIENT_BUFFER => table_len = len,
                other => return Err(format!("GetExtendedTcpTable failed with {other}")),
            }
        }
        if !read {
            return Err("GetExtendedTcpTable kept outgrowing its buffer".to_string());
        }

        if table.len() < size_of::<u32>() {
            return Ok(Vec::new());
        }

        let count = u32::from_ne_bytes(table[0..4].try_into().map_err(|e| format!("{e}"))?);
        let rows_start = size_of::<u32>();
        let row_size = size_of::<TcpRowOwnerPid>();
        let mut rows = Vec::with_capacity(count as usize);

        for idx in 0..count as usize {
            let start = rows_start + idx * row_size;
            let end = start + row_size;
            if end > table.len() {
                break;
            }
            let row = unsafe { std::ptr::read_unaligned(table[start..end].as_ptr().cast()) };
            rows.push(row);
        }

        Ok(rows)
    }

    fn port_from_bytes(port: [u8; 4]) -> u16 {
        u16::from_be_bytes([port[0], port[1]])
    }

    pub(super) fn process_name(pid: u32) -> Option<String> {
        let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
        if handle.is_null() {
            return None;
        }

        let mut buffer = vec![0u16; 1024];
        let mut len = buffer.len() as u32;
        let ok = unsafe { QueryFullProcessImageNameW(handle, 0, buffer.as_mut_ptr(), &mut len) };
        unsafe {
            CloseHandle(handle);
        }

        if ok == 0 || len == 0 {
            return None;
        }

        let path = OsString::from_wide(&buffer[..len as usize]);
        let file_name = std::path::Path::new(&path)
            .file_name()
            .and_then(|name| name.to_str())?;
        Some(
            file_name
                .trim_end_matches(".exe")
                .trim_end_matches(".EXE")
                .to_ascii_lowercase(),
        )
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn process_snapshot_requires_an_exact_game_executable() {
            let matches = |name: &str| is_game_executable(&name.encode_utf16().collect::<Vec<_>>());
            assert!(matches("STAR.exe\0unused"));
            assert!(matches("Bpsr_Steam.EXE"));
            assert!(!matches("star.exe.bak"));
            assert!(!matches("StarLauncher.exe"));
            assert!(!matches("star"));
        }

        #[test]
        fn adapter_hints_keep_only_live_game_addresses_including_loopback() {
            let row = |owning_pid, state, local_addr| TcpRowOwnerPid {
                owning_pid,
                state,
                local_addr,
                local_port: [0; 4],
                remote_addr: [1; 4],
                remote_port: [0; 4],
            };
            let rows = vec![
                row(7, 5, [192, 168, 1, 9]),
                row(8, 5, [127, 0, 0, 1]),
                row(7, 5, [192, 168, 1, 9]),
                row(7, 5, [0; 4]),
                row(7, 11, [10, 0, 0, 1]),
                row(9, 5, [10, 0, 0, 2]),
            ];
            assert_eq!(
                connected_addresses(rows, &[7, 8]),
                vec![[127, 0, 0, 1], [192, 168, 1, 9]]
            );
        }
    }
}

#[cfg(not(windows))]
mod platform {
    use super::{HashMap, HashSet, PidCache, TcpTableSnapshot};

    pub fn snapshot_tcp_table(
        _process_names: &HashSet<&'static str>,
        _previous_pid_cache: &PidCache,
    ) -> Result<TcpTableSnapshot, String> {
        Ok(TcpTableSnapshot {
            game_flows: HashMap::new(),
            non_game_flows: HashSet::new(),
            pid_cache: HashMap::new(),
        })
    }

    pub fn process_alive(_pid: u32) -> bool {
        true
    }

    pub fn game_process_ids() -> Result<Vec<u32>, String> {
        Ok(Vec::new())
    }

    pub fn local_addresses(_pids: &[u32]) -> Result<Vec<[u8; 4]>, String> {
        Ok(Vec::new())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    thread_local! {
        static SNAPSHOT_CALLS: Cell<usize> = const { Cell::new(0) };
    }

    fn server() -> Server {
        Server::new([10, 0, 0, 1], 40000, [20, 0, 0, 1], 50000)
    }

    fn reversed_server() -> Server {
        Server::new([20, 0, 0, 1], 50000, [10, 0, 0, 1], 40000)
    }

    fn endpoint(addr: [u8; 4], port: u16) -> Endpoint {
        Endpoint::new(addr, port)
    }

    /// Counts a snapshot call and returns its 1-based number.
    fn count_snapshot() -> usize {
        SNAPSHOT_CALLS.with(|calls| {
            calls.set(calls.get() + 1);
            calls.get()
        })
    }

    fn star(pid: u32) -> GameProcess {
        GameProcess {
            pid,
            distribution: Distribution::Star,
        }
    }

    fn game_snapshot() -> TcpTableSnapshot {
        TcpTableSnapshot {
            game_flows: HashMap::from([(FlowKey::from_server(server()), star(123))]),
            non_game_flows: HashSet::from([FlowKey::from_endpoints(
                endpoint([1, 1, 1, 1], 1111),
                endpoint([2, 2, 2, 2], 2222),
            )]),
            pid_cache: HashMap::from([(123, Some(Distribution::Star)), (456, None)]),
        }
    }

    fn snapshot_with_game(
        _process_names: &HashSet<&'static str>,
        _previous_pid_cache: &PidCache,
    ) -> Result<TcpTableSnapshot, String> {
        count_snapshot();
        Ok(game_snapshot())
    }

    /// The first read fails, as when the table grows while it is read.
    fn failing_then_game_snapshot(
        _process_names: &HashSet<&'static str>,
        _previous_pid_cache: &PidCache,
    ) -> Result<TcpTableSnapshot, String> {
        if count_snapshot() == 1 {
            return Err("table grew while it was read".to_string());
        }
        Ok(game_snapshot())
    }

    fn empty_snapshot(
        _process_names: &HashSet<&'static str>,
        _previous_pid_cache: &PidCache,
    ) -> Result<TcpTableSnapshot, String> {
        count_snapshot();
        Ok(TcpTableSnapshot {
            game_flows: HashMap::new(),
            non_game_flows: HashSet::new(),
            pid_cache: HashMap::new(),
        })
    }

    fn filter_with_snapshot(snapshot: SnapshotFn) -> GameConnectionFilter {
        GameConnectionFilter {
            snapshot,
            ..GameConnectionFilter::new()
        }
    }

    fn reset_calls() {
        SNAPSHOT_CALLS.with(|calls| calls.set(0));
    }

    fn snapshot_calls() -> usize {
        SNAPSHOT_CALLS.with(Cell::get)
    }

    #[test]
    fn classify_returns_owner_of_cached_connection_in_either_direction() {
        let mut filter = filter_with_snapshot(empty_snapshot);
        let bpsr = GameProcess {
            pid: 7,
            distribution: Distribution::Bpsr,
        };
        Arc::make_mut(&mut filter.table)
            .game_flows
            .insert(FlowKey::from_server(server()), bpsr);

        assert_eq!(filter.classify(server()), Verdict::Game(bpsr));
        assert_eq!(filter.classify(reversed_server()), Verdict::Game(bpsr));
    }

    #[test]
    fn launcher_suffixes_share_a_distribution() {
        for name in GAME_PROCESS_NAMES {
            assert!(Distribution::from_process_stem(name).is_some(), "{name}");
        }
        assert_eq!(
            Distribution::from_process_stem("bpsr_steam"),
            Some(Distribution::Bpsr)
        );
        assert_eq!(
            Distribution::from_process_stem("bpsr_epic"),
            Some(Distribution::Bpsr)
        );
        assert_eq!(
            Distribution::from_process_stem("starasia_steam"),
            Some(Distribution::StarAsia)
        );
        assert_eq!(
            Distribution::from_process_stem("star"),
            Some(Distribution::Star)
        );
        assert_eq!(Distribution::from_process_stem("notepad"), None);
        for dist in Distribution::ALL {
            assert_eq!(Distribution::from_code(dist.code()), Some(dist));
        }
        assert_eq!(Distribution::from_code(0), None);
    }

    #[test]
    fn classify_returns_non_game_when_flow_cached() {
        let mut filter = filter_with_snapshot(empty_snapshot);
        Arc::make_mut(&mut filter.table)
            .non_game_flows
            .insert(FlowKey::from_server(server()));

        assert_eq!(filter.classify(server()), Verdict::NonGame);
        assert_eq!(filter.classify(reversed_server()), Verdict::NonGame);
    }

    #[test]
    fn classify_triggers_refresh_on_miss() {
        reset_calls();
        let mut filter = filter_with_snapshot(snapshot_with_game);

        assert_eq!(filter.classify(server()), Verdict::Game(star(123)));
        assert_eq!(snapshot_calls(), 1);
    }

    #[test]
    fn refresh_rebuilds_all_collections() {
        let mut filter = filter_with_snapshot(snapshot_with_game);
        let old_flow = FlowKey::from_server(Server::new([99; 4], 9999, [1; 4], 50000));
        let table = Arc::make_mut(&mut filter.table);
        table.game_flows.insert(old_flow, star(9));
        table.non_game_flows.insert(FlowKey::from_endpoints(
            endpoint([3, 3, 3, 3], 3333),
            endpoint([4, 4, 4, 4], 4444),
        ));
        table.pid_cache.insert(999, None);

        filter.refresh(Instant::now(), None);

        assert_eq!(
            filter.table.game_flows.get(&FlowKey::from_server(server())),
            Some(&star(123))
        );
        assert_eq!(filter.table.game_flows.get(&old_flow), None);
        assert_eq!(
            filter.table.pid_cache,
            HashMap::from([(123, Some(Distribution::Star)), (456, None)])
        );
        assert!(
            !filter
                .table
                .non_game_flows
                .contains(&FlowKey::from_endpoints(
                    endpoint([3, 3, 3, 3], 3333),
                    endpoint([4, 4, 4, 4], 4444),
                ))
        );
    }

    #[test]
    fn forget_flow_drops_negative_cache() {
        reset_calls();
        let mut filter = filter_with_snapshot(empty_snapshot);
        Arc::make_mut(&mut filter.table)
            .non_game_flows
            .insert(FlowKey::from_server(server()));

        filter.forget_flow(server());

        assert_eq!(filter.classify(server()), Verdict::NonGame);
        assert_eq!(snapshot_calls(), 1);
    }

    #[test]
    fn alternating_absent_flows_refresh_once_each() {
        reset_calls();
        let mut filter = filter_with_snapshot(empty_snapshot);

        for _ in 0..10 {
            assert_eq!(filter.classify(server()), Verdict::NonGame);
            assert_eq!(
                filter.classify(Server::new([30, 0, 0, 1], 1, [40, 0, 0, 1], 2)),
                Verdict::NonGame
            );
        }

        assert_eq!(snapshot_calls(), 2);
    }

    #[test]
    fn forget_flow_clears_absent_verdict() {
        reset_calls();
        let mut filter = filter_with_snapshot(empty_snapshot);
        assert_eq!(filter.classify(server()), Verdict::NonGame);

        filter.forget_flow(reversed_server());
        assert_eq!(filter.classify(server()), Verdict::NonGame);

        assert_eq!(snapshot_calls(), 2);
    }

    /// A failed snapshot (or one taken before the game's row appeared) holds
    /// a game connection back only until the next re-check, whatever other
    /// traffic does meanwhile.
    #[test]
    fn absent_flow_is_rechecked_after_interval() {
        reset_calls();
        let mut filter = filter_with_snapshot(failing_then_game_snapshot);
        let start = Instant::now();

        assert_eq!(filter.classify_at(server(), start), Verdict::NonGame);
        assert_eq!(
            filter.classify_at(server(), start + ABSENT_RECHECK_INTERVAL / 2),
            Verdict::NonGame
        );
        assert_eq!(snapshot_calls(), 1);

        assert_eq!(
            filter.classify_at(server(), start + ABSENT_RECHECK_INTERVAL),
            Verdict::Game(star(123))
        );
        assert_eq!(snapshot_calls(), 2);
        assert!(filter.absent_flows.is_empty());
    }

    #[test]
    fn absent_flows_share_one_recheck_per_interval() {
        reset_calls();
        let mut filter = filter_with_snapshot(empty_snapshot);
        let start = Instant::now();
        let flows: Vec<Server> = (1..=5)
            .map(|port| Server::new([30, 0, 0, 1], port, [40, 0, 0, 1], 2))
            .collect();
        for flow in &flows {
            assert_eq!(filter.classify_at(*flow, start), Verdict::NonGame);
        }
        assert_eq!(snapshot_calls(), 5);

        let later = start + ABSENT_RECHECK_INTERVAL;
        for _ in 0..3 {
            for flow in &flows {
                assert_eq!(filter.classify_at(*flow, later), Verdict::NonGame);
            }
        }
        assert_eq!(snapshot_calls(), 6);
    }

    #[test]
    fn a_new_connection_to_the_same_server_waits_for_its_own_pid() {
        let second = Server::new([20, 0, 0, 1], 50000, [10, 0, 0, 1], 40001);
        let mut filter = filter_with_snapshot(|_, _| {
            let mut snapshot = game_snapshot();
            if count_snapshot() > 1 {
                let second = Server::new([10, 0, 0, 1], 40001, [20, 0, 0, 1], 50000);
                snapshot
                    .game_flows
                    .insert(FlowKey::from_server(second), star(2));
            }
            Ok(snapshot)
        });
        reset_calls();
        let now = Instant::now();
        assert_eq!(filter.classify_at(second, now), Verdict::NonGame);
        assert_eq!(filter.classify_at(server(), now), Verdict::Game(star(123)));
        assert_eq!(
            filter.classify_at(second, now + ABSENT_RECHECK_INTERVAL),
            Verdict::Game(star(2))
        );
    }

    #[test]
    fn a_reopened_connection_rechecks_its_cached_owner() {
        let mut filter = filter_with_snapshot(snapshot_with_game);
        Arc::make_mut(&mut filter.table)
            .game_flows
            .insert(FlowKey::from_server(server()), star(1));
        filter.forget_flow(reversed_server());
        assert_eq!(filter.classify(server()), Verdict::Game(star(123)));
    }

    #[test]
    fn concurrent_readers_share_one_snapshot_and_its_expiry() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        let shared = SharedGameConnections::default();
        let calls = AtomicUsize::new(0);
        let load = || {
            calls.fetch_add(1, Ordering::Relaxed);
            Ok(Arc::new(game_snapshot()))
        };
        let now = Instant::now();
        std::thread::scope(|scope| {
            for _ in 0..4 {
                scope.spawn(|| {
                    assert!(shared.read(now, None, None, load).result.is_ok());
                });
            }
        });
        assert_eq!(calls.load(Ordering::Relaxed), 1);
        assert!(
            shared
                .read(now + SHARE_WINDOW, None, None, load)
                .result
                .is_ok()
        );
        assert_eq!(calls.load(Ordering::Relaxed), 2);
    }

    #[test]
    fn a_new_syn_rechecks_the_owner_without_mutating_other_readers() {
        reset_calls();
        let shared = SharedGameConnections::default();
        let mut first = GameConnectionFilter::with_shared(shared.clone());
        let mut second = GameConnectionFilter::with_shared(shared);
        first.snapshot = snapshot_with_game;
        second.snapshot = empty_snapshot;
        let now = Instant::now();
        assert_eq!(first.classify_at(server(), now), Verdict::Game(star(123)));
        assert_eq!(second.classify_at(server(), now), Verdict::Game(star(123)));
        assert!(Arc::ptr_eq(&first.table, &second.table));
        assert_eq!(snapshot_calls(), 1);
        second.forget_flow(server());
        assert_eq!(second.classify_at(server(), now), Verdict::NonGame);
        assert_eq!(first.classify_at(server(), now), Verdict::Game(star(123)));
        assert_eq!(snapshot_calls(), 2);
    }

    #[test]
    fn borrowed_snapshot_miss_does_not_delay_new_connection() {
        reset_calls();
        let shared = SharedGameConnections::default();
        let mut first = GameConnectionFilter::with_shared(shared.clone());
        let mut second = GameConnectionFilter::with_shared(shared);
        first.snapshot = empty_snapshot;
        second.snapshot = snapshot_with_game;
        let now = Instant::now();
        first.refresh(now, None);
        let next = now + Duration::from_millis(1);
        assert_eq!(second.classify_at(server(), next), Verdict::Game(star(123)));
        assert_eq!(snapshot_calls(), 2);
    }
}
