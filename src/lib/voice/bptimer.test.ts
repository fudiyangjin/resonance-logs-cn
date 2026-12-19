import { describe, it, expect, vi } from "vitest";
import { createDefaultVoiceSettings } from "$lib/settings-store";
import { bptimerSpeech } from "./bptimer-speech";
import {
  CLOUD_CALM,
  CLOUD_PERSONAL,
  CLOUD_PRESET,
  isCloudGeneration,
  mergeCloudNotice,
  resolveBindingGenerationSource,
  resolveSavedGenerationSource,
} from "./generation-source";
import {
  createCloudQueue,
  emptyProgress,
  type CloudTask,
} from "./bptimer-queue";
import { createVoiceLookup } from "./voice-identity";

describe("BPTimer speech", () => {
  it("only mentions third-party processing when the API voice is used", () => {
    const api = mergeCloudNotice(undefined, CLOUD_CALM);
    const preset = mergeCloudNotice(undefined, CLOUD_PRESET);
    expect(api).toBe("voice.cloud.calmNotice");
    expect(preset).toBe("voice.cloud.sendNotice");
    expect(mergeCloudNotice(preset, CLOUD_PERSONAL)).toBe(preset);
    expect(mergeCloudNotice(api, CLOUD_CALM)).toBe(api);
    const mixed = mergeCloudNotice(api, CLOUD_PRESET);
    expect(mixed).toBe("voice.cloud.batchNotice");
    expect(mergeCloudNotice(preset, CLOUD_CALM)).toBe(mixed);
    expect(mergeCloudNotice(mixed, CLOUD_PERSONAL)).toBe(mixed);
  });

  it("can generate on a fresh install without a local model or provider setup", () => {
    const settings = createDefaultVoiceSettings();
    expect(settings.enabled).toBe(false);
    const context = {
      ...settings,
      locale: "zh-CN" as const,
      modelReady: false,
      fineTunedReady: false,
    };
    const saved = resolveSavedGenerationSource(context);
    expect(saved).toEqual({ mode: "http", providerId: CLOUD_CALM });
    const resolve = (
      binding: Parameters<typeof resolveBindingGenerationSource>[0],
    ) =>
      resolveBindingGenerationSource(binding, {
        saved,
        modelReady: false,
        httpProviderIds: [],
      });
    expect(isCloudGeneration(resolve({ source: "auto" }))).toBe(true);
    expect(
      isCloudGeneration(resolve({ source: "custom", text: "Ready" })),
    ).toBe(true);
    expect(
      resolve({
        source: "auto",
        generationSource: { mode: "preset", locale: "ja-JP" },
      }),
    ).toBeNull();
    expect(
      resolveSavedGenerationSource({ ...context, selectedSource: "preset" }),
    ).toBeNull();
    expect(
      isCloudGeneration({ mode: "http", providerId: "user-service" }),
    ).toBe(false);
  });

  it("offers all built-ins without a user HTTP config or a local model", () => {
    const lookup = createVoiceLookup(undefined, {
      cloneDraft: null,
      translate: (k) => k,
    });
    for (const providerId of [CLOUD_CALM, CLOUD_PRESET, CLOUD_PERSONAL]) {
      const source = { mode: "http" as const, providerId };
      expect(
        resolveSavedGenerationSource({
          modelReady: false,
          locale: "zh-CN",
          selectedSource: "http",
          selectedHttpProviderId: providerId,
          selectedProfileId: null,
          fineTunedReady: false,
        }),
      ).toEqual(source);
      expect(
        resolveBindingGenerationSource(
          { source: "auto", generationSource: source },
          { saved: null, modelReady: false, httpProviderIds: [] },
        ),
      ).toEqual(source);
      expect(lookup.label({ kind: "http", providerId })).toMatch(
        /^voice.cloud./,
      );
    }
  });
  const auto = (key: string, text: string) => ({
    name: "auto:voice:" + key + "~deadbeef",
    text,
    language: "zhCn" as const,
  });
  it("localizes verified game names by ID, keeping aliases and custom text intact", () => {
    expect(
      bptimerSpeech(auto("buff:2202740:gained", "救护已生效"), "en-US")
        .spokenText,
    ).toBe("Rescue active");
    expect(
      bptimerSpeech(
        auto("monsterBuff:any:2202740:lost", "目标救护已失效"),
        "ja-JP",
      ).spokenText,
    ).toBe("対象の救護が終了");
    expect(
      bptimerSpeech(auto("monsterSkill:1405:onCast", "疾风刺"), "ja-JP")
        .spokenText,
    ).toBe("烈風撃");
    expect(
      bptimerSpeech(
        auto("rosterSkill:1405:readyIn", "疾风刺还有2秒就绪"),
        "en-US",
      ).spokenText,
    ).toBe("Gale Thrust ready in two seconds");
    expect(
      bptimerSpeech(auto("monsterSkill:1405:onCast", "Watch left"), "en-US")
        .spokenText,
    ).toBe("Watch left");
    expect(
      bptimerSpeech(
        {
          name: "custom:voice:monsterSkill:1405:onCast",
          text: "疾风刺",
          language: "zhCn",
        },
        "en-US",
      ).spokenText,
    ).toBeNull();
  });
  it("normalizes only the count slot in automatic templates", () => {
    const original = auto(
      "buff:9:expiring:sourceabbacdfe",
      "T2护盾还有2秒失效",
    );
    expect(bptimerSpeech(original, "zh-CN")).toEqual({
      language: "zh",
      mode: "short",
      spokenText: "T2护盾还有两秒失效",
    });
    expect(original.text).toBe("T2护盾还有2秒失效");
    expect(
      bptimerSpeech(auto("buff:9:stacks", "狂暴已叠到2层"), "zh-CN").spokenText,
    ).toBe("狂暴已叠到两层");
    expect(
      bptimerSpeech(auto("buff:9:expiring", "护盾还有12秒失效"), "zh-CN")
        .spokenText,
    ).toBe("护盾还有十二秒失效");
    expect(
      bptimerSpeech(auto("buff:9:stacks", "狂暴已叠到102层"), "zh-CN")
        .spokenText,
    ).toBe("狂暴已叠到一百零二层");
  });
  it("sends translated templates with the matching language", () => {
    expect(
      bptimerSpeech(
        auto("monsterBuff:any:18:expiring", "目标弱体还有12秒失效"),
        "ja-JP",
      ),
    ).toEqual({
      language: "ja",
      spokenText: "対象の弱体、あと十二秒で終了",
      mode: "short",
    });
    expect(
      bptimerSpeech(
        auto("rosterSkill:91:readyIn", "Shield还有2秒就绪"),
        "en-US",
      ),
    ).toEqual({
      language: "en",
      spokenText: "Shield ready in two seconds",
      mode: "short",
    });
    expect(
      bptimerSpeech(auto("skill:25:cast", "斬撃已释放"), "ja-JP").spokenText,
    ).toBe("斬撃を発動");
    expect(
      bptimerSpeech(auto("monsterSkill:14:onCast", "Lightning Strike"), "en-US")
        .spokenText,
    ).toBe("Lightning Strike");
    expect(
      bptimerSpeech(auto("counter:11:1:expiring", "Hook还有1秒"), "en-US")
        .spokenText,
    ).toBe("Hook in one second");
    expect(
      bptimerSpeech(auto("entity:5:appeared", "Dragon已出现"), "en-US").mode,
    ).toBe("auto");
  });
  it("keeps library and custom text exact, routes long phrases through full synthesis", () => {
    for (const name of ["custom:voice:buff:101:expiring~deadbeef", "demo"]) {
      expect(
        bptimerSpeech(
          { name, text: "护盾还有2秒失效", language: "jaJp" },
          "zh-CN",
        ),
      ).toEqual({ mode: "auto", language: "ja", spokenText: null });
    }
    expect(
      bptimerSpeech(auto("buff:1:stacks", "第三层解除"), "en-US").spokenText,
    ).toBeNull();
    expect(
      bptimerSpeech(auto("monsterSkill:10:onCast", "A".repeat(33)), "en-US")
        .mode,
    ).toBe("auto");
  });
});

function deferred() {
  let release!: () => void;
  const wait = new Promise<void>((r) => {
    release = r;
  });
  return { wait, release };
}

function setup() {
  const seen: string[] = [];
  const finish = vi.fn(async () => {});
  const cancel = vi.fn(async () => {});
  let state = emptyProgress();
  const queue = createCloudQueue({
    update: (value) => {
      state = value;
    },
    finish,
    cancel,
    message: String,
  });
  function clip(
    key: string,
    run: () => Promise<void> = async () => {},
  ): CloudTask {
    return {
      key,
      run: async (priority, cancelled) => {
        seen.push(key + "-" + priority);
        await run();
        return cancelled() ? null : key;
      },
    };
  }
  return { queue, clip, seen, finish, cancel, progress: () => state };
}

describe("BPTimer client queue", () => {
  it("deduplicates a batch, promotes a pending single and waits for only one final refresh", async () => {
    const { queue, clip, seen, finish } = setup();
    const first = deferred();
    const batch = queue.enqueue(
      [clip("a", () => first.wait), clip("b"), clip("b"), clip("c")],
      "batch",
    );
    const single = queue.enqueue([clip("c")], "interactive");
    const duplicate = queue.enqueue([clip("a")], "interactive");
    expect(seen).toEqual(["a-batch"]);
    first.release();
    expect(await single).toEqual([{ status: "done", assetId: "c" }]);
    expect(await duplicate).toEqual([{ status: "done", assetId: "a" }]);
    expect(await batch).toHaveLength(3);
    expect(seen).toEqual(["a-batch", "c-interactive", "b-batch"]);
    expect(finish).toHaveBeenCalledTimes(1);
  });
  it("allows single requests during a paused batch, resumes remaining work", async () => {
    const { queue, clip, seen } = setup();
    const first = deferred();
    const batch = queue.enqueue(
      [clip("a", () => first.wait), clip("b")],
      "batch",
    );
    queue.pause(true);
    first.release();
    await queue.enqueue([clip("c")], "interactive");
    expect(seen).toEqual(["a-batch", "c-interactive"]);
    queue.pause(false);
    await batch;
    expect(seen.at(-1)).toBe("b-batch");
  });
  it("cancels the current and waiting clips and preserves completed clips", async () => {
    const { queue, clip, seen, cancel } = setup();
    const wait = deferred();
    const start = deferred();
    const batch = queue.enqueue(
      [
        clip("a"),
        clip("b", () => {
          start.release();
          return wait.wait;
        }),
        clip("c"),
      ],
      "batch",
    );
    await start.wait;
    const stopping = queue.cancel();
    wait.release();
    await stopping;
    expect((await batch).map((r) => r.status)).toEqual([
      "done",
      "cancelled",
      "cancelled",
    ]);
    expect(seen).toHaveLength(2);
    expect(cancel).toHaveBeenCalledTimes(1);
  });
  it("keeps going after 422, does not double up on Rust retries before resume", async () => {
    vi.useFakeTimers();
    try {
      const { queue, clip, progress, seen } = setup();
      let failures = 0;
      const batch = queue.enqueue(
        [
          clip("a", async () => {
            throw { code: "invalid_request" };
          }),
          clip("b", async () => {
            if (++failures <= 1) throw { code: "unavailable" };
          }),
          clip("c"),
        ],
        "batch",
      );
      await vi.advanceTimersByTimeAsync(60000);
      expect(failures).toBe(1);
      expect(progress()).toMatchObject({ failed: 1, pending: 2, paused: true });
      queue.pause(false);
      expect((await batch).map((r) => r.status)).toEqual([
        "error",
        "done",
        "done",
      ]);
      expect(seen).toEqual(["a-batch", "b-batch", "b-batch", "c-batch"]);
    } finally {
      vi.useRealTimers();
    }
  });
  it("releases the queue if the final catalog refresh rejects", async () => {
    const { queue, clip, finish, progress } = setup();
    finish.mockRejectedValueOnce(new Error("refresh failed"));
    expect((await queue.enqueue([clip("a")], "batch"))[0]?.status).toBe("done");
    expect(progress().active).toBe(false);
    expect(progress().error).toContain("refresh failed");
    expect((await queue.enqueue([clip("b")], "batch"))[0]?.status).toBe("done");
  });
  it("handles a 1000-item list serially with no server-side manifest", async () => {
    const { queue, clip, finish } = setup();
    let active = 0,
      max = 0;
    const results = await queue.enqueue(
      Array.from({ length: 1000 }, (_, i) =>
        clip(String(i), async () => {
          active++;
          max = Math.max(max, active);
          await Promise.resolve();
          active--;
        }),
      ),
      "batch",
    );
    expect(results.filter((r) => r.status === "done")).toHaveLength(1000);
    expect(max).toBe(1);
    expect(finish).toHaveBeenCalledTimes(1);
  });
});
