import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateStatus } from "$lib/bindings";

const mocks = vi.hoisted(() => ({
  listen: vi.fn(),
  getUpdateStatus: vi.fn(),
  checkForUpdates: vi.fn(),
  startUpdate: vi.fn(),
  setAutoUpdateEnabled: vi.fn(),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: mocks.listen }));
vi.mock("$lib/bindings", () => ({ commands: mocks }));

import {
  UPDATE,
  UpdateNotice,
  confirmUpdate,
  connectUpdates,
  observeUpdates,
  openOrRetryUpdate,
  setAutoUpdateEnabled,
  updateNotice,
} from "./update-store.svelte";

function status(
  revision: number,
  phase: UpdateStatus["phase"],
  version: string | null = null,
): UpdateStatus {
  return {
    revision,
    autoUpdateEnabled: false,
    phase,
    version,
    notes: null,
    highlights: [],
    downloadedBytes: 0,
    totalBytes: null,
    error: null,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  updateNotice.dismiss();
  UPDATE.status = null;
  UPDATE.requestPending = false;
  UPDATE.preferencePending = false;
  UPDATE.preferenceError = null;
  UPDATE.connectionError = null;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("update notices", () => {
  const available = status(1, "available", "0.4.2");
  const newer = status(2, "available", "0.4.3");

  it("reminds once per launch despite rechecks, and allows a manual reopen", () => {
    const notice = new UpdateNotice();
    notice.sync(available);
    expect(notice.current).toEqual({ version: "0.4.2", automatic: true });
    notice.defer("later");
    notice.sync(status(2, "checking"));
    notice.sync({ ...available, revision: 3 });
    expect(notice.current).toBeNull();
    notice.open("0.4.2");
    notice.sync({ ...available, revision: 4 });
    expect(notice.current).toEqual({ version: "0.4.2", automatic: false });
    const relaunched = new UpdateNotice();
    relaunched.sync(available);
    expect(relaunched.current?.automatic).toBe(true);
  });

  it("skips only the chosen version across launches, never a manual open", () => {
    const notice = new UpdateNotice();
    notice.sync(available);
    expect(notice.defer("skip")).toBe(true);
    expect(notice.current).toBeNull();
    const relaunched = new UpdateNotice();
    relaunched.sync(available);
    expect(relaunched.current).toBeNull();
    relaunched.open("0.4.2");
    expect(relaunched.current?.automatic).toBe(false);
    relaunched.sync(newer);
    expect(relaunched.current).toEqual({ version: "0.4.3", automatic: true });
  });

  it("lets the player change a skipped release to remind me later", () => {
    const notice = new UpdateNotice();
    notice.sync(available);
    notice.defer("skip");
    notice.open("0.4.2");
    expect(notice.defer("later")).toBe(true);
    notice.sync(available);
    expect(notice.current).toBeNull();
    const relaunched = new UpdateNotice();
    relaunched.sync(available);
    expect(relaunched.current?.automatic).toBe(true);
  });

  it("still dismisses for this run when storage is unavailable", () => {
    vi.stubGlobal("localStorage", undefined);
    const notice = new UpdateNotice();
    notice.sync(available);
    expect(notice.current?.automatic).toBe(true);
    expect(notice.defer("skip")).toBe(false);
    notice.sync(available);
    expect(notice.current).toBeNull();
  });

  it("stays silent on automatic updates and clears stale notices", () => {
    const notice = new UpdateNotice();
    notice.sync({ ...available, autoUpdateEnabled: true });
    expect(notice.current).toBeNull();
    notice.sync(available);
    expect(notice.current?.automatic).toBe(true);
    notice.sync(status(2, "downloading", "0.4.2"));
    expect(notice.current).toBeNull();
    notice.sync(status(3, "failed", "0.4.2"));
    expect(notice.current).toBeNull();
  });
});

describe("update status connection", () => {
  it("releases a late subscription when the main layout unmounts without starting work", async () => {
    const stop = vi.fn();
    mocks.listen.mockResolvedValue(stop);
    mocks.getUpdateStatus.mockResolvedValue({
      ...status(3, "available", "1.0.0"),
      autoUpdateEnabled: true,
    });
    const dispose = observeUpdates();
    dispose();
    await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());
    expect(UPDATE.status?.autoUpdateEnabled).toBe(true);
    expect(mocks.setAutoUpdateEnabled).not.toHaveBeenCalled();
    expect(mocks.startUpdate).not.toHaveBeenCalled();
  });

  it("keeps a newer event when the initial snapshot arrives late", async () => {
    let onStatus!: (event: { payload: UpdateStatus }) => void;
    let resolveSnapshot!: (value: UpdateStatus) => void;
    const stop = vi.fn();
    mocks.listen.mockImplementation(async (_event, callback) => {
      onStatus = callback;
      return stop;
    });
    mocks.getUpdateStatus.mockReturnValue(
      new Promise<UpdateStatus>((resolve) => {
        resolveSnapshot = resolve;
      }),
    );
    const connection = connectUpdates();
    await Promise.resolve();
    onStatus({
      payload: { ...status(5, "downloading", "1.0.0"), downloadedBytes: 300 },
    });
    resolveSnapshot(status(3, "available", "1.0.0"));
    const disconnect = await connection;
    expect(UPDATE.status?.phase).toBe("downloading");
    expect(UPDATE.status?.downloadedBytes).toBe(300);
    onStatus({ payload: status(4, "available", "1.0.0") });
    expect(UPDATE.status?.revision).toBe(5);
    expect(updateNotice.current).toBeNull();
    disconnect();
    expect(stop).toHaveBeenCalledOnce();
  });

  it("releases the event subscription when the snapshot request fails", async () => {
    const stop = vi.fn();
    mocks.listen.mockResolvedValue(stop);
    mocks.getUpdateStatus.mockRejectedValue(new Error("disconnected"));
    await expect(connectUpdates()).rejects.toThrow("disconnected");
    expect(stop).toHaveBeenCalledOnce();
  });

  it("restores background download progress when reconnecting", async () => {
    mocks.listen.mockResolvedValue(vi.fn());
    mocks.getUpdateStatus.mockResolvedValue({
      ...status(30, "downloading", "1.0.0"),
      downloadedBytes: 4096,
    });
    await connectUpdates();
    expect(UPDATE.status?.downloadedBytes).toBe(4096);
    expect(UPDATE.status?.totalBytes).toBeNull();
    expect(mocks.startUpdate).not.toHaveBeenCalled();
  });
});

describe("automatic update preference", () => {
  it("keeps the accepted preference and progress when an older command reply arrives", async () => {
    UPDATE.status = {
      ...status(5, "downloading", "1.0.0"),
      autoUpdateEnabled: true,
    };
    mocks.setAutoUpdateEnabled.mockResolvedValue({
      status: "ok",
      data: status(3, "checking"),
    });
    await Promise.all([setAutoUpdateEnabled(true), setAutoUpdateEnabled(true)]);
    expect(mocks.setAutoUpdateEnabled).toHaveBeenCalledOnce();
    expect(UPDATE.status.autoUpdateEnabled).toBe(true);
    expect(UPDATE.status.phase).toBe("downloading");
    expect(UPDATE.preferencePending).toBe(false);
  });

  it("shows a save failure by the switch and accepts a successful retry", async () => {
    UPDATE.status = status(1, "available", "1.0.0");
    mocks.setAutoUpdateEnabled.mockResolvedValueOnce({
      status: "error",
      error: "disk full",
    });
    await setAutoUpdateEnabled(true);
    expect(UPDATE.status.autoUpdateEnabled).toBe(false);
    expect(UPDATE.preferenceError).toBe("disk full");
    expect(UPDATE.connectionError).toBeNull();
    mocks.setAutoUpdateEnabled.mockResolvedValueOnce({
      status: "ok",
      data: { ...status(2, "downloading", "1.0.0"), autoUpdateEnabled: true },
    });
    await setAutoUpdateEnabled(true);
    expect(UPDATE.status.autoUpdateEnabled).toBe(true);
    expect(UPDATE.preferenceError).toBeNull();
  });
});

describe("update requests", () => {
  it("opens the notice without installing on a sidebar click or outdated confirmation", async () => {
    UPDATE.status = status(2, "available", "1.0.0");
    await openOrRetryUpdate();
    expect(updateNotice.current).toEqual({
      version: "1.0.0",
      automatic: false,
    });
    updateNotice.open("0.9.0");
    await confirmUpdate();
    expect(updateNotice.current?.version).toBe("1.0.0");
    expect(mocks.startUpdate).not.toHaveBeenCalled();
  });

  it("requires confirmation when reconnecting discovers a release", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.listen
      .mockRejectedValueOnce("disconnected")
      .mockResolvedValue(vi.fn());
    mocks.getUpdateStatus.mockResolvedValue(status(3, "available", "1.0.1"));
    const stop = observeUpdates();
    try {
      await vi.waitFor(() =>
        expect(UPDATE.connectionError).toBe("disconnected"),
      );
      await openOrRetryUpdate();
      expect(UPDATE.connectionError).toBeNull();
      expect(updateNotice.current?.version).toBe("1.0.1");
      expect(mocks.startUpdate).not.toHaveBeenCalled();
    } finally {
      stop();
      log.mockRestore();
    }
  });

  it("does not turn a stale confirmation into a retry or a version check", async () => {
    updateNotice.open("1.0.0");
    UPDATE.status = status(3, "failed", "1.0.0");
    await confirmUpdate();
    UPDATE.status = status(4, "idle");
    await confirmUpdate();
    expect(mocks.startUpdate).not.toHaveBeenCalled();
    expect(mocks.checkForUpdates).not.toHaveBeenCalled();
    expect(UPDATE.requestPending).toBe(false);
  });

  it("cancels a pending confirmation if the dialog closes during reconnect", async () => {
    const release = status(2, "available", "1.2.0");
    UPDATE.status = release;
    updateNotice.sync(release);
    UPDATE.connectionError = "disconnected";
    mocks.listen.mockResolvedValue(vi.fn());
    mocks.getUpdateStatus.mockResolvedValue({ ...release, revision: 3 });
    const stop = observeUpdates();
    try {
      const pending = confirmUpdate();
      expect(UPDATE.requestPending).toBe(true);
      updateNotice.defer("later");
      await pending;
      expect(UPDATE.status?.revision).toBe(3);
      expect(updateNotice.current).toBeNull();
      expect(mocks.startUpdate).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });

  it("coalesces clicks until the backend accepts the task", async () => {
    UPDATE.status = status(2, "available", "1.0.0");
    await openOrRetryUpdate();
    expect(updateNotice.current?.version).toBe("1.0.0");
    let accept!: (value: unknown) => void;
    mocks.startUpdate.mockReturnValue(
      new Promise((resolve) => {
        accept = resolve;
      }),
    );
    const first = confirmUpdate();
    expect(updateNotice.current).toBeNull();
    await confirmUpdate();
    await openOrRetryUpdate();
    expect(mocks.startUpdate).toHaveBeenCalledOnce();
    accept({ status: "ok", data: status(3, "downloading", "1.0.0") });
    await first;
    await openOrRetryUpdate();
    expect(mocks.startUpdate).toHaveBeenCalledOnce();
    expect(UPDATE.requestPending).toBe(false);
  });

  it("rechecks a failed check and retries a failed download without automatic loops", async () => {
    UPDATE.status = { ...status(2, "failed"), error: "offline" };
    mocks.checkForUpdates.mockResolvedValue(status(3, "checking"));
    await openOrRetryUpdate();
    expect(mocks.checkForUpdates).toHaveBeenCalledOnce();
    expect(mocks.startUpdate).not.toHaveBeenCalled();
    UPDATE.status = {
      ...status(5, "failed", "1.0.0"),
      error: "invalid signature",
    };
    mocks.startUpdate.mockResolvedValue({
      status: "ok",
      data: status(6, "downloading", "1.0.0"),
    });
    await openOrRetryUpdate();
    expect(mocks.startUpdate).toHaveBeenCalledOnce();
    expect(UPDATE.status?.error).toBeNull();
  });
});
