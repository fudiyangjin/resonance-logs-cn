import { beforeEach, describe, expect, it, vi } from "vitest";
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
  connectUpdates,
  observeUpdates,
  requestUpdate,
  setAutoUpdateEnabled,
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
    downloadedBytes: 0,
    totalBytes: null,
    error: null,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  UPDATE.status = null;
  UPDATE.requestPending = false;
  UPDATE.preferencePending = false;
  UPDATE.preferenceError = null;
  UPDATE.connectionError = null;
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
  it("coalesces clicks until the backend accepts the task", async () => {
    UPDATE.status = status(2, "available", "1.0.0");
    let accept!: (value: unknown) => void;
    mocks.startUpdate.mockReturnValue(
      new Promise((resolve) => {
        accept = resolve;
      }),
    );
    const first = requestUpdate();
    await requestUpdate();
    expect(mocks.startUpdate).toHaveBeenCalledOnce();
    accept({ status: "ok", data: status(3, "downloading", "1.0.0") });
    await first;
    await requestUpdate();
    expect(mocks.startUpdate).toHaveBeenCalledOnce();
    expect(UPDATE.requestPending).toBe(false);
  });

  it("rechecks a failed check and retries a failed download without automatic loops", async () => {
    UPDATE.status = { ...status(2, "failed"), error: "offline" };
    mocks.checkForUpdates.mockResolvedValue(status(3, "checking"));
    await requestUpdate();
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
    await requestUpdate();
    expect(mocks.startUpdate).toHaveBeenCalledOnce();
    expect(UPDATE.status?.error).toBeNull();
  });
});
