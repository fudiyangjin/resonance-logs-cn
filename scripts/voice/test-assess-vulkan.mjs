import assert from "node:assert/strict";
import test from "node:test";
import { assessVulkan, collectRound } from "./assess-vulkan.mjs";

function rounds(feature = "sample", pairs = 10) {
  return [1, 2, 3].map((round) => [
    Array.from({ length: pairs * 2 }, (_, i) => {
      const batch = 2 + Math.floor(i / 2);
      const enabled = (i + batch) % 2 === 1;
      const sampling = feature === "sample" ? enabled : true;
      const talker = feature === "talker" ? enabled : true;
      const start = round * 100000 + i * 1000;
      return {
        runId: round + "-" + enabled,
        batch,
        startedAtMs: start,
        endedAtMs: start + 500,
        device: "Vulkan0",
        mode: "profile_existing",
        modelSize: "0.6B",
        workloadHash: "2".repeat(64),
        completed: 2,
        failed: 0,
        retries: 0,
        frames: 33,
        successfulFrames: 33,
        eligibleForComparison: true,
        inferenceMsPerFrame: enabled ? 22 : 20,
        vulkan: {
          device: "Vulkan0",
          identity: "0123456789abcdef",
          graphKey: "0123456789abcde9",
          matrix: "khr",
          sampling,
          talker,
          sampleCap: true,
          talkerCap: true,
          predictorPath: sampling ? "vulkan-frame" : "per-head",
          talkerPath: talker ? "workspace" : "scheduler",
          predictorFallback: false,
          talkerFallback: false,
        },
      };
    }),
  ]);
}

function observe(data) {
  const result = assessVulkan("sample", data);
  assert.equal(result.decision, "observe");
  assert(!("command" in result));
  assert(!("reset" in result));
}

test("only recommend changing the isolated feature after three paired regressions", () => {
  for (const feature of ["sample", "talker"]) {
    const input = rounds(feature).map(([rows]) => [
      rows.filter((r) => r.runId.endsWith("true")),
      rows.filter((r) => r.runId.endsWith("false")),
    ]);
    const result = assessVulkan(feature, input);
    assert.equal(result.decision, "recommend-off");
    assert.equal(result.rounds[0].validPairs, 10);
    assert.equal(result.rounds[0].changePercent, 10);
    assert.equal(
      result.command,
      "qwen3-tts-sidecar.exe --vk-preference 0123456789abcde9 " +
        feature +
        " off",
    );
    assert.equal(result.reset, result.command.replace(/off$/, "reset"));
  }
  assert.throws(() => assessVulkan("both", rounds()));
});

test("require strictly over five percent in each round, using medians and excluding warmup", () => {
  const data = rounds();
  data[0][0].unshift({ ...data[0][0][0], batch: 1, inferenceMsPerFrame: 1 });
  data[2][0][1].inferenceMsPerFrame = 1;
  assert.equal(assessVulkan("sample", data).decision, "recommend-off");
  for (const row of data[1][0])
    if (row.vulkan.sampling) row.inferenceMsPerFrame = 21;
  observe(data);
  observe(rounds().slice(0, 2));
  observe(rounds("sample", 9));
  const unpaired = rounds().map(([rows]) => [
    rows.filter((row) => row.vulkan.sampling),
  ]);
  observe(unpaired);
  assert.equal(
    assessVulkan("sample", unpaired).rounds[0].observedMsPerFrame,
    22,
  );
});

test("reject missing or mismatched scope, mixed layouts and changing both paths", () => {
  for (const change of [
    { device: "Vulkan2" },
    { identity: "0000000000000000" },
    { identity: "b".repeat(16) },
    { graphKey: null },
    { graphKey: "abcdef123456;off" },
    { matrix: "nv2" },
    { sampling: false },
    { sampleCap: false },
    { talker: false, talkerPath: "scheduler" },
    { predictorPath: "per-head" },
    { talkerPath: null },
    { talkerFallback: true },
    { predictorFallback: true },
  ]) {
    const data = rounds();
    Object.assign(data[0][0][1].vulkan, change);
    observe(data);
  }
  for (const change of [
    { frames: 25, successfulFrames: 25 },
    { successfulFrames: 0 },
    { completed: 1 },
    { mode: "profile_new" },
    { modelSize: "1.7B" },
    { workloadHash: "9".repeat(64) },
    { workloadHash: null },
    { failed: 1 },
    { retries: 1 },
    { eligibleForComparison: false },
    { inferenceMsPerFrame: null },
    { inferenceMsPerFrame: Infinity },
  ]) {
    const data = rounds();
    Object.assign(data[1][0][1], change);
    observe(data);
  }
  const changed = rounds();
  for (const row of changed[2][0]) row.vulkan.graphKey = "b".repeat(16);
  observe(changed);
});

test("invalid attempts exclude their whole pair, preserving the experimental order", () => {
  const input = rounds("sample", 11);
  input[0][0][2].retries = 1;
  const result = assessVulkan("sample", input);
  assert.equal(result.rounds[0].validPairs, 10);
  assert.equal(result.decision, "recommend-off");
});

test("never treat a graph rejected by validation as a disabled control", () => {
  const input = rounds();
  const control = input[0][0][0].vulkan;
  control.skips = [{ feature: "sample", reason: "disabled" }];
  assert.equal(assessVulkan("sample", input).decision, "recommend-off");
  control.skips[0].reason = "unsupported_graph";
  observe(input);
});

test("reject reused, overlapping, unpaired and nonalternating measurements", () => {
  const data = rounds();
  observe([data[0], data[0], data[2]]);
  const overlap = rounds();
  overlap[0][0][0].endedAtMs += 1000;
  observe(overlap);
  const swapped = rounds();
  const [a, b] = swapped[1][0];
  [a.runId, b.runId] = [b.runId, a.runId];
  observe(swapped);
  const partial = rounds("sample", 11);
  partial[0][0].pop();
  observe(partial);
  const sameOrder = rounds();
  for (const [rows] of sameOrder) {
    const times = rows.map(({ startedAtMs, endedAtMs }) => ({
      startedAtMs,
      endedAtMs,
    }));
    rows.sort(
      (a, b) =>
        a.batch - b.batch ||
        Number(a.vulkan.sampling) - Number(b.vulkan.sampling),
    );
    rows.forEach((r, i) => Object.assign(r, times[i]));
  }
  observe(sameOrder);
});

test("PowerShell single-process reports use the same metric and cannot mix with warm sessions", () => {
  const upper = (obj) =>
    Object.fromEntries(
      Object.entries(obj).map(([k, v]) => [k[0].toUpperCase() + k.slice(1), v]),
    );
  const ps = rounds().map(([rows]) => [
    {
      Batches: rows.map(({ batch, vulkan, ...r }, i) => ({
        ...upper(r),
        Trial: batch,
        Backend: "vulkan",
        RunId: r.runId + "-" + i,
        Vulkan: upper(vulkan),
      })),
    },
  ]);
  assert.equal(assessVulkan("sample", ps).decision, "recommend-off");
  ps[0] = rounds()[0];
  observe(ps);
});

test("collect alternates two resident sessions and releases a waiting peer on failure", async () => {
  const job = { backend: "vulkan", existingQ3sp: "speaker.q3sp" };
  const sequence = [];
  const fake = async (...args) => {
    const options = args.at(-1);
    const id = options.env.QWEN3_TTS_GPU_SAMPLING;
    for (let i = 1; i <= args[6]; i++) {
      await options.beforeBatch(i);
      sequence.push(id);
      await options.afterBatch(i);
    }
    assert.equal(sequence.length, 22);
    return id;
  };
  assert.deepEqual(await collectRound(job, "sample", 0, fake), ["0", "1"]);
  assert.equal(sequence.join(""), "10" + "0110".repeat(5));
  await assert.rejects(
    collectRound({ ...job, existingQ3sp: null }, "sample", 0, fake),
    /ExistingQ3sp/,
  );
  await assert.rejects(
    collectRound(job, "sample", 0, (...args) => {
      if (args.at(-1).env.QWEN3_TTS_GPU_SAMPLING === "1")
        throw new Error("failed startup");
      return fake(...args);
    }),
    /failed startup/,
  );
});
