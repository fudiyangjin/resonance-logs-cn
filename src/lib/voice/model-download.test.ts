import { afterEach, beforeAll, expect, it, vi } from "vitest";
import type { VoiceModelDownloadProgressPayload } from "$lib/api";
import {
  ensureVoiceListeners,
  runVoiceOperation,
  VOICE,
  voiceOperationActive,
} from "$lib/stores/voice-store.svelte";

type Progress = (event: { payload: VoiceModelDownloadProgressPayload }) => void;
const mocks = vi.hoisted(() => ({
  off: vi.fn(),
  listen: vi.fn<(handler: Progress) => Promise<() => void>>(),
  status: vi.fn(async () => ({
    status: "ok",
    data: {
      catalog: { profiles: [], httpProviders: [] },
      operation: { kind: "idle" },
    },
  })),
}));
vi.mock("$lib/api", () => ({
  onVoiceModelDownloadProgress: mocks.listen,
  onVoiceGenerationProgress: vi.fn(),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));
vi.mock("$lib/bindings", () => ({
  commands: { voiceGetStatus: mocks.status },
}));
vi.mock("$lib/settings-store", () => ({
  SETTINGS: { voice: { state: { selectedSource: "preset" } } },
}));

const install = { kind: "installingModel", cancelling: false } as const;
const success = { status: "ok", data: null } as const;
const failure = (code: string) => ({
  status: "error" as const,
  error: { code, message: "could not commit", retriable: false },
});
const start = (name: string) =>
  ({
    payload: { kind: "fileStart", name, totalBytes: 123, source: "hfMirror" },
  }) as const;
function currentListener() {
  return mocks.listen.mock.calls.at(-1)![0];
}
mocks.listen.mockResolvedValue(mocks.off);
beforeAll(ensureVoiceListeners);
afterEach(() => {
  vi.clearAllMocks();
});

it.each(["io", "cancelled"])(
  "unlocks offline import after %s without a terminal event",
  async (code) => {
    const result = await runVoiceOperation(install, async () => {
      currentListener()(start("main.gguf"));
      expect(VOICE.downloadActive).toBe(true);
      return failure(code);
    });
    expect(result.status).toBe("error");
    expect(VOICE.downloadActive).toBe(false);
    expect(VOICE.downloadSource).toBeNull();
    expect(VOICE.downloadPhase).toBe(
      code === "cancelled" ? "cancelled" : "error",
    );
    expect(voiceOperationActive()).toBe(false);
    expect(mocks.off).toHaveBeenCalledOnce();
    expect(
      await runVoiceOperation({ kind: "importingModel" }, async () => success),
    ).toEqual(success);
  },
);

it("handles rejected IPC and ignores old callbacks during a retry", async () => {
  await expect(
    runVoiceOperation(install, async () => {
      currentListener()(start("old.gguf"));
      throw new Error("IPC failed");
    }),
  ).rejects.toThrow("IPC failed");
  const late = currentListener();
  late(start("late.gguf"));
  expect(VOICE.downloadActive).toBe(false);
  expect(VOICE.downloadError).toBe("IPC failed");
  await runVoiceOperation(install, async () => {
    currentListener()(start("new.gguf"));
    late(start("old.gguf"));
    late({ payload: { kind: "cancelled" } });
    expect(VOICE.downloadFileName).toBe("new.gguf");
    expect(VOICE.downloadActive).toBe(true);
    return success;
  });
  expect(VOICE.downloadActive).toBe(false);
  expect(VOICE.downloadPhase).toBe("done");
  expect(VOICE.downloadError).toBeNull();
});

it("keeps the owner active until the command commits, even on early allDone and overlapping calls", async () => {
  await runVoiceOperation(install, async () => {
    currentListener()(start("main.gguf"));
    const other = vi.fn(async () => success);
    expect((await runVoiceOperation(install, other)).status).toBe("error");
    expect(other).not.toHaveBeenCalled();
    currentListener()({ payload: { kind: "allDone", modelVersion: "v1" } });
    expect(mocks.status).not.toHaveBeenCalled();
    expect(VOICE.operation.kind).toBe("installingModel");
    return failure("io");
  });
  expect(VOICE.downloadActive).toBe(false);
  expect(VOICE.downloadPhase).toBe("error");
  expect(mocks.status).toHaveBeenCalledOnce();
});

it("keeps a concurrent catalog failure from clearing download progress", async () => {
  await runVoiceOperation(install, async () => {
    currentListener()(start("main.gguf"));
    await runVoiceOperation({ kind: "updatingCatalog" }, async () =>
      failure("conflict"),
    );
    expect(VOICE.downloadActive).toBe(true);
    expect(VOICE.operation.kind).toBe("installingModel");
    expect(mocks.off).not.toHaveBeenCalled();
    return success;
  });
  expect(VOICE.operation.kind).toBe("idle");
  expect(VOICE.downloadPhase).toBe("done");
});

it("does not mask an installation result when the listener cannot detach", async () => {
  mocks.off.mockRejectedValueOnce(new Error("already detached"));
  expect(await runVoiceOperation(install, async () => success)).toEqual(
    success,
  );
  expect(voiceOperationActive()).toBe(false);
  expect(VOICE.downloadActive).toBe(false);
});
