// Exercise the same pipe boundaries as the desktop host. Waiting for EOF
// between batches would deadlock, so the next request waits only for batch.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  createReadStream,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

// The policy is decided once per process. A permitted path may still fall
// back at allocation time, or never run (e.g. non-default sampling).
function readVulkanPolicy(startup) {
  const line = startup.match(
    /^BENCH_VK_POLICY device=(\S+) identity=([\da-f]+) matrix=(\S+) sampling=([01]) talker=([01]) sample_cap=([01]) talker_cap=([01]) validation_us=(\d+)(?: graph_key=([\da-f]+))?/m,
  );
  if (!line) return null;
  const checks = Array.from(
    startup.matchAll(
      /^BENCH_VK_CHECK feature=(\S+) status=(\S+) cached=([01]) elapsed_us=(\d+)/gm,
    ),
    ([, feature, status, cached, elapsed]) => ({
      feature,
      status,
      cached: cached === "1",
      elapsedUs: Number(elapsed),
    }),
  );
  return {
    device: line[1],
    identity: line[2], // 64-bit identifier, preserve leading zeros.
    graphKey: line[9] ?? null,
    matrix: line[3],
    sampling: line[4] === "1",
    talker: line[5] === "1",
    sampleCap: line[6] === "1",
    talkerCap: line[7] === "1",
    skips: Array.from(
      startup.matchAll(/^BENCH_VK_SKIP feature=(\S+) reason=(\S+)/gm),
      ([, feature, reason]) => ({ feature, reason }),
    ),
    validationUs: Number(line[8]),
    checks,
  };
}

// stdout and stderr can reach the host in either order. Attribute attempts
// after process exit by their unique item ID, never by stdout arrival time.
export function addSessionTimings(results, log) {
  const batches = results.map(() => ({
    attempts: 0,
    frames: 0,
    generate: 0,
    decode: 0,
  }));
  const counts = new Map();
  const [startup, ...blocks] = log.split(/^BENCH_ATTEMPT /m);
  const policy = readVulkanPolicy(startup);
  for (const block of blocks) {
    const [, id, batch, item, attempt] =
      block.match(/^id=((\d+)-(\d+)) attempt=(\d+)/) ?? [];
    const totals = batches[Number(batch) - 1];
    const result = results[Number(batch) - 1];
    assert(
      result && Number(item) < result.completed + result.failed,
      "Unexpected benchmark item ID",
    );
    assert.equal(Number(attempt), (counts.get(id) ?? 0) + 1);
    counts.set(id, Number(attempt));
    totals.attempts++;
    totals.frame ||= block.includes("Predictor frame: Vulkan");
    totals.workspace ||= block.includes("BENCH_VK_PATH talker=workspace");
    totals.predictorFallback ||= block.includes("Predictor frame unavailable");
    totals.talkerFallback ||= block.includes(
      "Vulkan Talker workspace unavailable",
    );

    const record = block.match(
      /^BENCH_RESULT id=(\S+) attempt=(\d+) frames=(\d+) generate_ms=([\d.]+) decode_ms=([\d.]+)/m,
    );
    if (record) {
      assert.equal(record[1], id);
      assert.equal(record[2], attempt);
    }
    // Legacy timing builds report fractional generation time. Legacy Release
    // only has complete summaries for decoded audio (one frame per 80 ms).
    const seconds = block.match(/Audio duration:\s+([\d.]+) s/)?.[1];
    const frames =
      block.match(/Detailed Generation Timing \((\d+) frames\)/)?.[1] ??
      record?.[3] ??
      Math.round(Number(seconds) * 12.5);
    const generate =
      block.match(/Total generate:\s+([\d.]+) ms/)?.[1] ??
      record?.[4] ??
      block.match(/Code generation:\s+([\d.]+) ms/)?.[1];
    const decode =
      record?.[5] ??
      block.match(/Vocoder decode:\s+([\d.]+) ms/)?.[1] ??
      (/\(attempt \d+\/\d+\)/.test(block) ? 0 : undefined);
    totals.frames += Number(frames);
    totals.generate += Number(generate);
    totals.decode += Number(decode);
  }
  let predictorPath = policy?.sampling === false ? "per-head" : null;
  let talkerPath = policy?.talker === false ? "scheduler" : null;
  for (const [i, result] of results.entries()) {
    const { attempts, frames, generate, decode } = batches[i];
    const { frame, workspace, predictorFallback, talkerFallback } = batches[i];
    // Graph creation and fallback are logged only on transitions. Snapshot
    // the end of each batch so a later fallback never rewrites an earlier one.
    if (frame) predictorPath = "vulkan-frame";
    if (workspace) talkerPath = "workspace";
    if (predictorFallback) predictorPath = "per-head";
    if (talkerFallback) talkerPath = "scheduler";
    if (policy || predictorPath || talkerPath) {
      if (policy && result.device) assert.equal(policy.device, result.device);
      result.vulkan = {
        ...policy,
        device: policy?.device ?? result.device,
        validationUs: i === 0 ? (policy?.validationUs ?? null) : null,
        checks: i === 0 ? (policy?.checks ?? []) : [],
        predictorPath,
        talkerPath,
        predictorFallback,
        talkerFallback,
      };
    }
    const items = result.completed + result.failed;
    for (let item = 0; item < items; item++) {
      assert(counts.has(i + 1 + "-" + item), "Missing BENCH_ATTEMPT");
    }
    // A capped attempt consumes time, but contributes no playable audio.
    const retries = attempts - items;
    const successfulFrames =
      result.completed === 0
        ? 0
        : Number.isFinite(result.audioSec) && result.audioSec > 0
          ? Math.round(result.audioSec * 12.5)
          : null;
    const ms = generate + decode;
    const timed =
      successfulFrames > 0 && frames >= successfulFrames && Number.isFinite(ms);
    Object.assign(result, {
      retries,
      frames: Number.isFinite(frames) ? frames : null,
      successfulFrames,
      eligibleForComparison:
        timed &&
        result.failed === 0 &&
        retries === 0 &&
        frames === successfulFrames,
      generateMs: Number.isFinite(generate) ? generate : null,
      vocoderMs: Number.isFinite(decode) ? decode : null,
      inferenceMsPerFrame: timed ? ms / successfulFrames : null,
      inferenceRtf: timed ? ms / (1000 * result.audioSec) : null,
    });
  }
}

async function fileHash(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

// Same encoding as Get-BenchWorkloadHash. Digest each text separately to
// preserve item boundaries, and encode temperature without locale rounding.
export async function workloadHash(profile, tokenizer, texts, options) {
  const temperature = Buffer.alloc(8);
  temperature.writeDoubleBE(options.temperature ?? 0.9);
  const fields = [
    await fileHash(profile),
    await fileHash(tokenizer),
    options.language_id ?? 2055,
    options.seed ?? 42,
    temperature.toString("hex"),
    options.max_audio_tokens ?? 0,
    ...texts.map((text) => createHash("sha256").update(text).digest("hex")),
  ];
  return createHash("sha256").update(fields.join("\n")).digest("hex");
}

export async function exerciseSession(
  sidecar,
  backend,
  transformer,
  tokenizer,
  reference,
  texts,
  runs = 2,
  regression = true,
  options = {},
  benchmark = {},
) {
  const model = await fileHash(transformer);
  const modelSize = (
    benchmark.modelSize ?? basename(transformer).match(/(0\.6|1\.7)b/i)?.[0]
  )?.toUpperCase();
  const runId = randomUUID();
  const dir = mkdtempSync(join(tmpdir(), "qwen-session-"));
  const profile = benchmark.existingQ3sp || join(dir, "测试.q3sp");
  const start = performance.now();
  const child = spawn(sidecar, ["--session", "--backend", backend], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
    env:
      regression && !benchmark.expectedVulkan
        ? process.env
        : { ...process.env, ...benchmark.env, QWEN3_TTS_BENCH_TIMING: "1" },
  });
  const closed = once(child, "close");
  let tail = "";
  const log = [];
  child.stderr.setEncoding("utf8").on("data", (data) => {
    if (!regression || benchmark.expectedVulkan) log.push(data);
    tail = (tail + data).slice(-3000);
    if (process.env.GGML_VK_PIPELINE_TIMING === "1") process.stderr.write(data);
  });
  child.stdin.on("error", (error) => {
    tail += error.message;
  });
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  const timer = setTimeout(
    () => child.kill(),
    Math.max(180000, runs * texts.length * 60000),
  );
  async function next() {
    const line = await lines.next();
    assert(!line.done, "unexpected sidecar exit\n" + tail);
    const event = JSON.parse(line.value);
    assert.notEqual(event.type, "fatal", event.error);
    return event;
  }
  const results = [];
  try {
    const hello = await next();
    assert.equal(hello.type, "hello");
    assert.equal(hello.engine, "qwen3-tts-sidecar");
    assert.equal(hello.protocol_version, 4);
    assert.equal(hello.session_protocol, 1);
    assert.equal(hello.backend, backend);
    assert(hello.device && /^cpu/i.test(hello.device) === (backend === "cpu"));
    if (benchmark.devices) assert(benchmark.devices.includes(hello.device));
    const firstDurations = [];
    for (let i = 1; i <= runs; ++i) {
      const id = String(i);
      const source =
        i === 1 && !benchmark.existingQ3sp
          ? {
              mode: "profile_new",
              reference_wav_path: reference,
              save_q3sp_path: profile,
            }
          : { mode: "profile_existing", existing_q3sp_path: profile };
      const items = texts.map((text, index) => ({
        id: regression ? String(index) : id + "-" + index,
        text,
        language_id: 2055,
        seed: 42,
        temperature: 0.9,
        output_path: join(dir, id + "-" + index + ".wav"),
        ...options,
      }));
      const limited = regression && i === 1;
      if (limited)
        items.unshift({
          ...items[0],
          id: "limit",
          output_path: join(dir, "limit.wav"),
          max_audio_tokens: 1,
        });
      const job = join(dir, id + ".json");
      writeFileSync(
        job,
        JSON.stringify({
          protocol_version: 4,
          transformer_path: transformer,
          tokenizer_path: tokenizer,
          source,
          items,
        }),
      );
      // A paired benchmark may wait here for the other Sidecar. Exclude
      // only that wait, retaining process startup in first-batch wall time.
      const waiting = performance.now();
      if (benchmark.beforeBatch) await benchmark.beforeBatch(i);
      const startedAtMs = Date.now();
      const t0 =
        i === 1 ? start + (performance.now() - waiting) : performance.now();
      child.stdin.write(
        JSON.stringify({
          type: "run",
          request_id: id,
          job_path: job,
          model_sha256: model,
        }) + "\n",
      );
      const pending = new Map(items.map((item) => [item.id, item.output_path]));
      const stages = [];
      let first = null;
      let duration = 0;
      let failed = 0;
      for (;;) {
        const event = await next();
        assert.equal(event.request_id, id);
        if (event.type === "stage" && event.status === "done")
          stages.push(event.stage);
        if (event.type === "item" && event.status !== "start") {
          const expected = pending.get(event.id);
          assert(pending.delete(event.id));
          if (event.status === "error") {
            if (regression) assert.equal(event.id, "limit", event.error);
            else console.error("Failed benchmark item", event.id, event.error);
            failed++;
            continue;
          }
          assert.equal(event.status, "ok", event.error);
          assert.notEqual(event.id, "limit");
          first ??= Math.round(performance.now() - t0);
          assert.equal(event.output_path, expected);
          const wav = readFileSync(expected);
          assert.equal(wav.toString("ascii", 0, 4), "RIFF");
          assert.equal(wav.readUInt32LE(24), 24000);
          assert(wav.length > 44 && event.duration_sec > 0);
          if (i === 1) firstDurations.push(event.duration_sec);
          else if (regression)
            assert.equal(event.duration_sec, firstDurations[Number(event.id)]);
          duration += event.duration_sec;
        }
        if (event.type === "batch") {
          if (regression) assert.equal(failed, Number(limited));
          assert.equal(event.status, failed ? "partial" : "ok");
          assert.equal(event.completed, items.length - failed);
          assert.equal(event.failed, failed);
          assert.equal(pending.size, 0);
          break;
        }
      }
      assert.deepEqual(
        stages,
        i === 1 ? ["load_model", "fingerprint", "source"] : ["source"],
      );
      const wallMs = Math.round(performance.now() - t0);
      const endedAtMs = Date.now();
      if (benchmark.afterBatch) await benchmark.afterBatch(i);
      results.push({
        pid: child.pid,
        batch: i,
        firstWavMs: first,
        wallMs,
        audioSec: duration,
        ...(!regression && {
          runId,
          modelSize,
          startedAtMs,
          endedAtMs,
          device: hello.device,
          mode: source.mode,
          completed: items.length - failed,
          failed,
          wallRtf: duration ? wallMs / (1000 * duration) : null,
        }),
      });
    }
    child.stdin.end('{"type":"shutdown"}\n');
    assert.equal((await closed)[0], 0, tail);
    if (benchmark.expectedVulkan) {
      const stderr = log.join("");
      const policy = readVulkanPolicy(stderr);
      assert.ok(policy, "Missing Vulkan policy for resident session");
      assert.equal(
        `device=${policy.device} identity=${policy.identity} matrix=${policy.matrix}`,
        benchmark.expectedVulkan,
        "Resident session selected a different device or matrix layout",
      );
      assert.equal(
        stderr.match(/^BENCH_VK_POLICY /gm)?.length,
        1,
        "Policy must be reused across resident batches",
      );
    }
    if (!regression) {
      const stderr = log.join("");
      if (benchmark.stderrPath) writeFileSync(benchmark.stderrPath, stderr);
      addSessionTimings(results, stderr);
      // Keep extra file reads outside measured startup and generation.
      const workload = results.some(
        (batch) => batch.mode === "profile_existing",
      )
        ? await workloadHash(profile, tokenizer, texts, options)
        : null;
      for (const batch of results) {
        batch.workloadHash =
          batch.mode === "profile_existing" ? workload : null;
      }
    }
    return results;
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null) child.kill();
    await closed.catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const path = process.argv[2];
  const job = JSON.parse(readFileSync(path, "utf8"));
  if (job.pipelineTiming) process.env.GGML_VK_PIPELINE_TIMING = "1";
  const results = await exerciseSession(
    job.executable,
    job.backend,
    job.transformer,
    job.tokenizer,
    job.reference,
    job.texts,
    job.runs,
    false,
    job.options,
    {
      existingQ3sp: job.existingQ3sp,
      modelSize: job.modelSize,
      devices: job.devices,
      stderrPath: path + ".stderr.log",
    },
  );
  writeFileSync(path + ".results.json", JSON.stringify(results, null, 2));
  console.table(results, [
    "pid",
    "batch",
    "firstWavMs",
    "wallMs",
    "audioSec",
    "frames",
    "successfulFrames",
    "inferenceMsPerFrame",
    "retries",
    "failed",
    "eligibleForComparison",
  ]);
  if (results.some((batch) => batch.vulkan)) {
    console.table(
      results.map(({ batch, vulkan }) => ({ batch, ...vulkan })),
      [
        "batch",
        "device",
        "identity",
        "matrix",
        "graphKey",
        "validationUs",
        "predictorPath",
        "talkerPath",
        "predictorFallback",
        "talkerFallback",
      ],
    );
  }
  if (results.some((batch) => batch.failed)) process.exitCode = 1;
}
