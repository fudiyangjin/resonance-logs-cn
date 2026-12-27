import assert from "node:assert/strict";
import test from "node:test";
import { addSessionTimings, workloadHash } from "./session.mjs";

test("attribute failed attempts and retries to the correct session batch", () => {
  const partial = { completed: 1, failed: 1, audioSec: 0.16 };
  const next = { completed: 1, failed: 0, audioSec: 0.4 };
  const lines = [];
  for (let n = 1; n <= 3; n++) {
    lines.push(
      "BENCH_ATTEMPT id=1-0 attempt=" + n,
      "BENCH_RESULT id=1-0 attempt=" +
        n +
        " frames=1 generate_ms=30 decode_ms=0",
    );
  }
  lines.push(
    "BENCH_ATTEMPT id=1-1 attempt=1",
    "BENCH_RESULT id=1-1 attempt=1 frames=2 generate_ms=50 decode_ms=10",
    "BENCH_ATTEMPT id=2-0 attempt=1",
    "BENCH_RESULT id=2-0 attempt=1 frames=5 generate_ms=95 decode_ms=5",
  );
  addSessionTimings([partial, next], lines.join("\r\n"));
  assert.equal(partial.retries, 2);
  assert.equal(partial.frames, 5);
  assert.equal(partial.successfulFrames, 2);
  assert.equal(partial.eligibleForComparison, false);
  assert.equal(partial.inferenceMsPerFrame, 75);
  assert.equal(partial.inferenceRtf, 150 / 160);
  assert.equal(next.retries, 0);
  assert.equal(next.successfulFrames, 5);
  assert.equal(next.eligibleForComparison, true);
  assert.equal(next.inferenceMsPerFrame, 20);
});

test("legacy timing keeps fractional generation and skips decoding on length limit", () => {
  const batch = { completed: 1, failed: 0, audioSec: 0.24 };
  addSessionTimings(
    [batch],
    [
      "BENCH_ATTEMPT id=1-0 attempt=1",
      "=== Detailed Generation Timing (4 frames) ===",
      "  Total generate: 110.5 ms",
      "item 1-0: Speech did not end within 4 frames (attempt 1/3)",
      "BENCH_ATTEMPT id=1-0 attempt=2",
      "=== Detailed Generation Timing (3 frames) ===",
      "  Total generate: 80.5 ms",
      "  Code generation: 81 ms",
      "  Vocoder decode: 19 ms",
    ].join("\n"),
  );
  assert.equal(batch.retries, 1);
  assert.equal(batch.frames, 7);
  assert.equal(batch.successfulFrames, 3);
  assert.equal(batch.eligibleForComparison, false);
  assert.equal(batch.generateMs, 191);
  assert.equal(batch.inferenceMsPerFrame, 70);
});

test("legacy Release infers frames only from a decoded summary", () => {
  const success = { completed: 1, failed: 0, audioSec: 1.28 };
  const failed = { completed: 0, failed: 1, audioSec: 0 };
  addSessionTimings(
    [success, failed],
    [
      "BENCH_ATTEMPT id=1-0 attempt=1",
      "  Code generation: 432 ms",
      "  Vocoder decode: 48 ms",
      "  Audio duration: 1.28 s",
      "BENCH_ATTEMPT id=2-0 attempt=1",
      "item 2-0: synthesis failed",
    ].join("\n"),
  );
  assert.equal(success.frames, 16);
  assert.equal(success.successfulFrames, 16);
  assert.equal(success.eligibleForComparison, true);
  assert.equal(success.inferenceMsPerFrame, 30);
  assert.equal(success.vulkan, undefined);
  assert.equal(failed.frames, null);
  assert.equal(failed.successfulFrames, 0);
  assert.equal(failed.eligibleForComparison, false);
  assert.equal(failed.inferenceMsPerFrame, null);
  assert.equal(failed.inferenceRtf, null);
});

test("no rates without playable audio or complete attempt timings", () => {
  const failed = { completed: 0, failed: 1, audioSec: 0 };
  const incomplete = { completed: 1, failed: 0, audioSec: 0.24 };
  addSessionTimings(
    [failed, incomplete],
    [
      "BENCH_ATTEMPT id=1-0 attempt=1",
      "BENCH_RESULT id=1-0 attempt=1 frames=3 generate_ms=40 decode_ms=0",
      "BENCH_ATTEMPT id=2-0 attempt=1",
      "=== Detailed Generation Timing (3 frames) ===",
      "  Total generate: 80.5 ms",
    ].join("\n"),
  );
  assert.equal(failed.successfulFrames, 0);
  assert.equal(incomplete.successfulFrames, 3);
  assert.equal(incomplete.vocoderMs, null);
  for (const batch of [failed, incomplete]) {
    assert.equal(batch.frames, 3);
    assert.equal(batch.inferenceMsPerFrame, null);
    assert.equal(batch.inferenceRtf, null);
    assert.equal(batch.eligibleForComparison, false);
  }
});

test("reject missing, unknown, repeated or mismatched attempt markers", () => {
  const marker = "BENCH_ATTEMPT id=1-0 attempt=1\n";
  for (const log of [
    "",
    marker + "BENCH_ATTEMPT id=1-1 attempt=1",
    marker + marker,
    marker +
      "BENCH_RESULT id=2-0 attempt=1 frames=1 generate_ms=10 decode_ms=0",
  ]) {
    assert.throws(
      () =>
        addSessionTimings([{ completed: 1, failed: 0, audioSec: 0.16 }], log),
      assert.AssertionError,
    );
  }
});

const policy =
  "BENCH_VK_POLICY device=Vulkan1 identity=00123456789abcde matrix=khr sampling=1 talker=1 sample_cap=1 talker_cap=1 validation_us=1944 graph_key=fedcba9876543000";
const frame = "  Predictor frame: Vulkan, 3035 nodes, 74048 bytes";
const workspace = "BENCH_VK_PATH talker=workspace";

function replayVulkan(startup, ...markers) {
  const batches = markers.map(() => ({
    device: "Vulkan1",
    completed: 1,
    failed: 0,
    audioSec: 0.16,
  }));
  const log = markers.flatMap((lines, i) => [
    "BENCH_ATTEMPT id=" + (i + 1) + "-0 attempt=1",
    ...lines,
    "BENCH_RESULT id=" +
      (i + 1) +
      "-0 attempt=1 frames=2 generate_ms=50 decode_ms=10",
  ]);
  addSessionTimings(batches, [...startup, ...log].join("\r\n"));
  return batches;
}

test("attribute Vulkan checks once and track the paths actually used across batches", () => {
  const [cold, warm, fallback, later] = replayVulkan(
    [
      "BENCH_VK_CHECK feature=khr status=pass cached=1 elapsed_us=0",
      "BENCH_VK_CHECK feature=sample status=pass cached=0 elapsed_us=1350",
      "BENCH_VK_CHECK feature=talker status=pass cached=1 elapsed_us=30",
      policy,
    ],
    [frame, workspace],
    [],
    [
      "  Predictor frame unavailable, using per-head sampling",
      "  Vulkan Talker workspace unavailable (allocation), using scheduler",
    ],
    [],
  );
  assert.equal(cold.inferenceMsPerFrame, 30);
  assert.equal(cold.vulkan.validationUs, 1944);
  assert.deepEqual(cold.vulkan.checks, [
    { feature: "khr", status: "pass", cached: true, elapsedUs: 0 },
    { feature: "sample", status: "pass", cached: false, elapsedUs: 1350 },
    { feature: "talker", status: "pass", cached: true, elapsedUs: 30 },
  ]);
  for (const { vulkan } of [warm, fallback, later]) {
    assert.equal(vulkan.device, "Vulkan1");
    assert.equal(vulkan.identity, "00123456789abcde");
    assert.equal(vulkan.graphKey, "fedcba9876543000");
    assert.equal(vulkan.matrix, "khr");
    assert.equal(vulkan.validationUs, null);
    assert.deepEqual(vulkan.checks, []);
  }
  for (const { vulkan } of [cold, warm]) {
    assert.equal(vulkan.predictorPath, "vulkan-frame");
    assert.equal(vulkan.talkerPath, "workspace");
  }
  for (const { vulkan } of [fallback, later]) {
    assert.equal(vulkan.predictorPath, "per-head");
    assert.equal(vulkan.talkerPath, "scheduler");
    assert.equal(vulkan.predictorFallback, vulkan === fallback.vulkan);
    assert.equal(vulkan.talkerFallback, vulkan === fallback.vulkan);
  }
});

test("distinguish support, enabled policy and observed paths, including legacy logs", () => {
  const [unconfirmed] = replayVulkan([policy], []);
  assert.equal(unconfirmed.vulkan.predictorPath, null);
  assert.equal(unconfirmed.vulkan.talkerPath, null);
  const [partial] = replayVulkan(
    [
      "BENCH_VK_CHECK feature=sample status=mismatch cached=1 elapsed_us=20",
      policy.replace("sampling=1", "sampling=0").split(" graph_key")[0],
    ],
    [workspace],
  );
  assert.equal(partial.vulkan.checks[0].status, "mismatch");
  assert.equal(partial.vulkan.sampleCap, true);
  assert.equal(partial.vulkan.sampling, false);
  assert.equal(partial.vulkan.predictorPath, "per-head");
  assert.equal(partial.vulkan.predictorFallback, false);
  assert.equal(partial.vulkan.talkerPath, "workspace");
  assert.equal(partial.vulkan.graphKey, null);
  const [, skipped] = replayVulkan(
    [
      "BENCH_VK_SKIP feature=talker reason=unsupported_graph",
      policy.replace("talker=1", "talker=0"),
    ],
    [frame],
    [],
  );
  assert.deepEqual(skipped.vulkan.skips, [
    { feature: "talker", reason: "unsupported_graph" },
  ]);
  assert.equal(skipped.vulkan.talkerPath, "scheduler");
  assert.equal(skipped.vulkan.predictorPath, "vulkan-frame");
  assert.equal(skipped.vulkan.talkerFallback, false);
  const [legacy] = replayVulkan([], [frame]);
  assert.equal(legacy.vulkan.predictorPath, "vulkan-frame");
  assert.equal(legacy.vulkan.talkerPath, null);
  assert.equal(legacy.vulkan.validationUs, null);
  assert.throws(
    () => replayVulkan([policy.replace("Vulkan1", "Vulkan0")], []),
    assert.AssertionError,
  );
});

test("workload comparison covers input files, phrase boundaries and sampling settings", async () => {
  const profile = new URL(import.meta.url);
  const tokenizer = new URL("./session.mjs", import.meta.url);
  const texts = ["甲", "乙\n丙"];
  const options = {
    language_id: 2055,
    temperature: 0.9,
    seed: 42,
    max_audio_tokens: 100,
  };
  const baseline = await workloadHash(profile, tokenizer, texts, options);
  assert.match(baseline, /^[a-f0-9]{64}$/);
  assert.equal(
    await workloadHash(profile, tokenizer, texts, { max_audio_tokens: 100 }),
    baseline,
  );
  assert.notEqual(
    await workloadHash(tokenizer, profile, texts, options),
    baseline,
  );
  assert.notEqual(
    await workloadHash(profile, tokenizer, ["甲\n乙", "丙"], options),
    baseline,
  );
  for (const key of Object.keys(options)) {
    const modified = { ...options, [key]: options[key] + 1 };
    assert.notEqual(
      await workloadHash(profile, tokenizer, texts, modified),
      baseline,
    );
  }
});
