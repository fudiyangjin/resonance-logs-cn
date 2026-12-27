import { render } from "svelte/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { VoiceModelStatus, VoiceStatus } from "$lib/bindings";
import { VOICE } from "$lib/stores/voice-store.svelte";
import ModelInstallCard from "./model-install-card.svelte";

vi.mock("$lib/stores/voice-store.svelte", () => ({
  VOICE: {},
  runVoiceOperation: vi.fn(),
  voiceErrorMessage: vi.fn(),
}));
vi.mock("$lib/settings-store", () => ({
  SETTINGS: { voice: { state: { modelDownloadSource: "auto" } } },
}));
vi.mock("$lib/i18n/index.svelte", () => ({ t: (key: string) => key }));

function card(large: VoiceModelStatus, manage = false) {
  Object.assign(VOICE, {
    status: {
      selectedModel: "base06b",
      models: [
        {
          size: "base06b",
          state: { kind: "ready", version: "small" },
          downloadAvailable: true,
        },
        large,
      ],
    } satisfies Pick<VoiceStatus, "selectedModel" | "models">,
  });
  return render(ModelInstallCard, { props: { manage, onerror: vi.fn() } }).body;
}

beforeEach(() => {
  VOICE.operation = { kind: "idle" };
});

it("keeps the optional size visible next to the installed default", () => {
  const html = card({
    size: "base17b",
    state: { kind: "notInstalled" },
    downloadAvailable: true,
  });
  expect(html).toContain("0.6B");
  expect(html).toContain("1.7B");
  expect(html).toMatch(
    /0\.6B.*voice\.model\.current.*1\.7B.*voice\.model\.install/s,
  );
  expect(html).not.toContain("voice.model.use");
  expect(html).not.toContain("voice.model.remove");
});

it("exposes only manual import when the signed download is unavailable", () => {
  const html = card(
    {
      size: "base17b",
      state: { kind: "notInstalled" },
      downloadAvailable: false,
    },
    true,
  );
  expect(html).toContain("voice.model.manualOnly");
  expect(html).not.toContain("voice.model.downloadSource");
  expect(html.match(/voice\.model\.import\.action/g)).toHaveLength(2);
});

it("requires a manual switch and locks both rows during generation", () => {
  VOICE.operation = { kind: "generating", cancelling: false };
  const html = card(
    {
      size: "base17b",
      state: { kind: "ready", version: "large" },
      downloadAvailable: true,
    },
    true,
  );
  expect(html).toMatch(
    /0\.6B.*voice\.model\.current.*1\.7B.*voice\.model\.use/s,
  );
  expect(html.match(/voice\.model\.current/g)).toHaveLength(1);
  expect(html.match(/voice\.model\.verifyIntegrity/g)).toHaveLength(2);
  expect(html.match(/voice\.model\.remove/g)).toHaveLength(2);
  for (const [button] of html.matchAll(/<button[^>]*>/g))
    expect(button).toContain("disabled");
});
