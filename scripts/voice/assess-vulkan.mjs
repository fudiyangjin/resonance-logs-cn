// Offline assessment never launches a process. Only --collect runs the
// executable in a trusted, locally generated session-vulkan.json job.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { exerciseSession } from "./session.mjs";

const features = {
  sample: "QWEN3_TTS_GPU_SAMPLING",
  talker: "QWEN3_TTS_TALKER_WORKSPACE",
};
const roundsNeeded = 3;
const pairsNeeded = 10;

function checkFeature(feature) {
  if (!Object.hasOwn(features, feature))
    throw new Error("Expected sample or talker");
}

function median(values) {
  if (!values.length) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}

// PowerShell's results.json uses PascalCase. Session results are camelCase.
// The first session batch includes model loading and graph creation.
function batches(report) {
  if (Array.isArray(report)) return report.filter((row) => row.batch !== 1);
  if (!Array.isArray(report?.Batches))
    throw new Error("Expected session results or PowerShell Batches");
  const lower = (obj) =>
    Object.fromEntries(
      Object.entries(obj).map(([key, value]) => [
        key[0].toLowerCase() + key.slice(1),
        value,
      ]),
    );
  return report.Batches.filter((r) => r.Backend === "vulkan").map((r) => ({
    ...lower(r),
    modelSize: r.ModelSize ?? report.ModelSize,
    vulkan: { ...lower(r.Vulkan ?? {}), skips: r.Vulkan?.Skips?.map(lower) },
  }));
}

function isKey(value, length = 16) {
  return (
    typeof value === "string" &&
    value.length === length &&
    /^[0-9a-f]+$/.test(value) &&
    /[^0]/.test(value)
  );
}

function comparable(row, feature) {
  const vk = row.vulkan;
  return (
    row.mode === "profile_existing" &&
    isKey(vk?.identity) &&
    isKey(vk.graphKey) &&
    isKey(row.workloadHash, 64) &&
    row.device === vk.device &&
    /^Vulkan\d+$/.test(row.device) &&
    ["khr", "nv2", "plain"].includes(vk.matrix) &&
    ["0.6B", "1.7B"].includes(row.modelSize) &&
    (feature === "sample" ? vk.sampleCap : vk.talkerCap) === true &&
    // An explicit control is different from a path rejected by validation.
    !vk.skips?.some(
      (skip) =>
        skip.feature === feature &&
        (skip.reason !== "disabled" ||
          (feature === "sample" ? vk.sampling : vk.talker)),
    ) &&
    typeof vk.sampling === "boolean" &&
    typeof vk.talker === "boolean" &&
    vk.predictorPath === (vk.sampling ? "vulkan-frame" : "per-head") &&
    vk.talkerPath === (vk.talker ? "workspace" : "scheduler") &&
    vk.predictorFallback === false &&
    vk.talkerFallback === false &&
    row.eligibleForComparison === true &&
    row.failed === 0 &&
    row.retries === 0 &&
    Number.isSafeInteger(row.completed) &&
    row.completed > 0 &&
    Number.isSafeInteger(row.frames) &&
    row.frames > 0 &&
    row.successfulFrames === row.frames &&
    Number.isFinite(row.inferenceMsPerFrame) &&
    row.inferenceMsPerFrame > 0
  );
}

// Each round contains one or more unmodified benchmark JSON reports.
// Establish chronology before excluding failed pairs. Never zip separately
// filtered samples or infer alternation from the order of the input files.
export function assessVulkan(feature, rounds) {
  checkFeature(feature);
  let scope,
    graphKey,
    lastEnd = 0;
  const runArms = new Map();
  const seen = new Set();
  const arm = (row) =>
    feature === "sample" ? row.vulkan?.sampling : row.vulkan?.talker;
  const summaries = rounds.map((reports, index) => {
    const rows = reports
      .flatMap(batches)
      .sort((a, b) => a.startedAtMs - b.startedAtMs);
    const on = [],
      off = [];
    let previous;
    let ordered = rows.length % 2 === 0;
    for (const row of rows) {
      const { runId, batch, startedAtMs, endedAtMs } = row;
      const id = JSON.stringify([runId, batch]);
      const assignment = JSON.stringify([index, arm(row)]);
      if (
        !runId ||
        typeof runId !== "string" ||
        seen.has(id) ||
        (runArms.has(runId) && runArms.get(runId) !== assignment) ||
        (batch !== undefined && (!Number.isSafeInteger(batch) || batch < 2)) ||
        !Number.isSafeInteger(startedAtMs) ||
        !Number.isSafeInteger(endedAtMs) ||
        startedAtMs <= 0 ||
        startedAtMs < lastEnd ||
        startedAtMs >= endedAtMs
      )
        ordered = false;
      runArms.set(runId, assignment);
      seen.add(id);
      lastEnd = endedAtMs;
    }
    for (let i = 0; i + 1 < rows.length; i += 2) {
      const a = rows[i],
        b = rows[i + 1];
      if (
        a.runId === b.runId ||
        a.batch !== b.batch ||
        arm(a) === arm(b) ||
        arm(a) === previous
      )
        ordered = false;
      previous = arm(a);
      if (!comparable(a, feature) || !comparable(b, feature)) continue;
      for (const row of [a, b]) {
        const vk = row.vulkan;
        const key = JSON.stringify([
          row.batch == null ? "process" : "session",
          row.device,
          vk.identity,
          row.modelSize,
          vk.graphKey,
          vk.matrix,
          row.workloadHash,
          row.completed,
          row.frames,
          feature === "sample" ? vk.talkerPath : vk.predictorPath,
        ]);
        scope ??= key;
        if (scope !== key) ordered = false;
        graphKey = vk.graphKey;
      }
      if (!ordered) break;
      (arm(a) ? on : off).push(a.inferenceMsPerFrame);
      (arm(b) ? on : off).push(b.inferenceMsPerFrame);
    }
    const enabled = median(on),
      disabled = median(off);
    const slower = enabled !== null && enabled > disabled * 1.05;
    return {
      batches: rows.length,
      validPairs: on.length,
      ordered,
      ...(on.length === 0 && {
        observedMsPerFrame: median(
          rows
            .filter(
              (row) =>
                row.eligibleForComparison === true &&
                Number.isFinite(row.inferenceMsPerFrame) &&
                row.inferenceMsPerFrame > 0,
            )
            .map((row) => row.inferenceMsPerFrame),
        ),
      }),
      onMsPerFrame: enabled,
      offMsPerFrame: disabled,
      changePercent:
        enabled === null ? null : +((enabled / disabled - 1) * 100).toFixed(3),
      regression: ordered && on.length >= pairsNeeded && slower,
    };
  });
  const recommend =
    summaries.length === roundsNeeded && summaries.every((r) => r.regression);
  const command =
    "qwen3-tts-sidecar.exe --vk-preference " + graphKey + " " + feature;
  return {
    feature,
    rounds: summaries,
    decision: recommend ? "recommend-off" : "observe",
    ...(recommend && {
      graphKey,
      command: command + " off",
      reset: command + " reset",
    }),
  };
}

// Two resident processes take turns. A complete pair is followed by the
// reverse order so neither path consistently gets the first measurement.
export async function collectRound(job, feature, round, run = exerciseSession) {
  checkFeature(feature);
  if (job.backend !== "vulkan" || !job.existingQ3sp || job.pipelineTiming)
    throw new Error(
      "Use a Vulkan session job with -ExistingQ3sp and no pipeline timing",
    );
  const runs = pairsNeeded + 1;
  const turns = Array.from({ length: runs * 2 + 1 }, () =>
    Promise.withResolvers(),
  );
  turns[0].resolve();
  let failure;
  const results = await Promise.all(
    [0, 1].map(async (arm) => {
      const turn = (batch) => (batch - 1) * 2 + ((batch + round + arm) % 2);
      try {
        return await run(
          job.executable,
          job.backend,
          job.transformer,
          job.tokenizer,
          job.reference,
          job.texts,
          runs,
          false,
          job.options,
          {
            existingQ3sp: job.existingQ3sp,
            modelSize: job.modelSize,
            devices: job.devices,
            env: { [features[feature]]: String(arm) },
            async beforeBatch(i) {
              await turns[turn(i)].promise;
              if (failure) throw failure;
            },
            afterBatch(i) {
              turns[turn(i) + 1].resolve();
              // Keep both sessions resident until the last measurement
              // finishes, before either process exits and hashes the inputs.
              if (i === runs) return turns.at(-1).promise;
            },
          },
        );
      } catch (error) {
        failure ??= error;
        // Release a waiting peer so its normal session cleanup can run.
        for (const gate of turns) gate.resolve();
      }
    }),
  );
  if (failure) throw failure;
  return results;
}

function read(path) {
  return JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
}

async function main([feature, ...args]) {
  checkFeature(feature);
  const rounds = [];
  // Only apply the result of our own live comparison. Never execute
  // instructions or select a binary from an offline benchmark report.
  const apply = args[0] === "--collect" && args[2] === "--apply";
  let executable;
  if (args[0] === "--collect" && args.length === (apply ? 3 : 2)) {
    const job = read(args[1]);
    executable = job.executable;
    const dir = mkdtempSync(join(dirname(args[1]), "assess-" + feature + "-"));
    console.error("Benchmark output", dir);
    for (let i = 0; i < roundsNeeded; i++) {
      const reports = await collectRound(job, feature, i);
      writeFileSync(
        join(dir, "round-" + (i + 1) + ".json"),
        JSON.stringify(reports.flat(), null, 2),
      );
      rounds.push(reports);
    }
  } else {
    for (const arg of args) {
      if (arg === "--round") rounds.push([]);
      else if (rounds.length) rounds.at(-1).push(read(arg));
      else
        throw new Error(
          "Use --collect <session-vulkan.json> [--apply] or --round <result.json> [...]",
        );
    }
    if (!rounds.length || rounds.some((r) => !r.length))
      throw new Error("Missing round data");
  }
  const result = assessVulkan(feature, rounds);
  if (apply && result.decision === "recommend-off") {
    execFileSync(
      executable,
      ["--vk-preference", result.graphKey, feature, "off"],
      { windowsHide: true },
    );
    result.applied = true;
  }
  console.log(JSON.stringify(result, null, 2));
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
