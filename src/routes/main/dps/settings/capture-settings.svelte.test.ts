import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CapturePreference, CaptureStatus } from "$lib/bindings";
import { CaptureSettings } from "./capture-settings.svelte";

const mocks = vi.hoisted(() => ({
  listen: vi.fn(),
  getCaptureStatus: vi.fn(),
  applyCaptureSettings: vi.fn(),
  retryCapture: vi.fn(),
  getNetworkDevices: vi.fn(),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: mocks.listen }));
vi.mock("$lib/bindings", () => ({ commands: mocks }));

const npcAuto: CapturePreference = { mode: "npcap", device: null };
const fixed: CapturePreference = { mode: "npcap", device: "ethernet" };
const initial: CaptureStatus = {
  revision: 1,
  phase: "receiving",
  preference: { mode: "auto", device: null },
  active: { mode: "winDivert", device: null },
  pending: null,
  error: null,
  fallback: null,
};
let emit: (payload: CaptureStatus) => void;
let capture: CaptureSettings;
const stop = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  capture = new CaptureSettings();
  mocks.listen.mockImplementation(async (_name, handler) => {
    emit = (payload) => handler({ payload });
    return stop;
  });
  mocks.getCaptureStatus.mockResolvedValue(initial);
  mocks.getNetworkDevices.mockResolvedValue({
    status: "ok",
    data: [{ name: "ethernet", description: "LAN" }],
  });
});

describe("network settings", () => {
  it("subscribes before reading and keeps newer fallback events without changing the preference", async () => {
    const fallback = {
      ...initial,
      revision: 3,
      active: fixed,
      fallback: "windivertMissing",
    };
    mocks.getCaptureStatus.mockImplementation(async () => {
      emit(fallback);
      return initial;
    });
    await capture.connect();
    expect(mocks.listen).toHaveBeenCalledWith(
      "capture-status-changed",
      expect.any(Function),
    );
    emit({ ...initial, revision: 2 });
    expect(capture.status).toEqual(fallback);
    expect(capture.choice).toEqual(initial.preference);
    expect(capture.devices[0]?.description).toBe("LAN");
    expect(mocks.applyCaptureSettings).not.toHaveBeenCalled();
    expect(mocks.retryCapture).not.toHaveBeenCalled();
    capture.dispose();
    expect(stop).toHaveBeenCalledOnce();
  });

  it("releases a late subscription after leaving the network tab", async () => {
    const connecting = capture.connect();
    capture.dispose();
    await connecting;
    expect(stop).toHaveBeenCalledOnce();
    expect(mocks.getCaptureStatus).not.toHaveBeenCalled();
  });

  it("retains the working source then restores the old choice on an asynchronous failure", async () => {
    await capture.connect();
    mocks.applyCaptureSettings.mockResolvedValueOnce({
      status: "ok",
      data: { ...initial, revision: 2, pending: npcAuto, phase: "probing" },
    });
    await capture.apply(npcAuto);
    expect(mocks.applyCaptureSettings).toHaveBeenCalledWith(npcAuto);
    expect(capture.choice).toEqual(npcAuto);
    expect(capture.status?.active).toEqual(initial.active);
    emit({ ...initial, revision: 3, error: "saveFailed" });
    expect(capture.status?.error).toBe("saveFailed");
    expect(capture.choice).toEqual(initial.preference);
    expect(capture.status?.active).toEqual(initial.active);
  });

  it("can supersede a pending request and ignores an older acknowledgement", async () => {
    await capture.connect();
    emit({ ...initial, revision: 2, pending: npcAuto });
    mocks.applyCaptureSettings.mockImplementation(async () => {
      emit({ ...initial, revision: 4, preference: fixed, active: fixed });
      return {
        status: "ok",
        data: { ...initial, revision: 3, pending: fixed },
      };
    });
    await Promise.all([capture.apply(fixed), capture.apply(fixed)]);
    expect(mocks.applyCaptureSettings).toHaveBeenCalledOnce();
    expect(capture.choice).toEqual(fixed);
    expect(capture.status?.pending).toBeNull();
    expect(capture.submitting).toBe(false);
  });

  it("restores the confirmed device on command rejection and recovers on retry", async () => {
    const saved = { ...initial, preference: fixed, active: fixed };
    mocks.getCaptureStatus.mockResolvedValue(saved);
    await capture.connect();
    mocks.applyCaptureSettings.mockResolvedValueOnce({
      status: "error",
      error: "noDevices",
    });
    await capture.apply(npcAuto);
    expect(capture.requestError).toBe("noDevices");
    expect(capture.choice).toEqual(fixed);
    mocks.retryCapture.mockResolvedValueOnce({
      status: "ok",
      data: { ...saved, revision: 2 },
    });
    await capture.apply();
    expect(capture.requestError).toBeNull();
    expect(capture.choice).toEqual(fixed);
    expect(mocks.retryCapture).toHaveBeenCalledOnce();
    expect(mocks.getNetworkDevices).toHaveBeenCalledTimes(2);
  });

  it("reconnects on retry after an initial IPC failure and releases the first listener", async () => {
    mocks.getCaptureStatus.mockRejectedValueOnce(new Error("offline"));
    await capture.connect();
    expect(stop).toHaveBeenCalledOnce();
    expect(capture.disconnected).toBe(true);
    mocks.retryCapture.mockResolvedValueOnce({ status: "ok", data: initial });
    await capture.apply();
    expect(capture.disconnected).toBe(false);
    expect(capture.status).toEqual(initial);
    expect(mocks.listen).toHaveBeenCalledTimes(2);
    expect(mocks.retryCapture).toHaveBeenCalledOnce();
  });

  it("can refresh a failed device list without applying any preference", async () => {
    mocks.getNetworkDevices.mockResolvedValueOnce({
      status: "error",
      error: "native error",
    });
    await capture.refreshDevices();
    expect(capture.deviceError).toBe(true);
    await capture.refreshDevices();
    expect(capture.deviceError).toBe(false);
    expect(capture.devices[0]?.name).toBe("ethernet");
    expect(mocks.applyCaptureSettings).not.toHaveBeenCalled();
    expect(mocks.retryCapture).not.toHaveBeenCalled();
  });
});
