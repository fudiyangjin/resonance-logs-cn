import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  createReadStream,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { exerciseSession } from "./session.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const usage =
  "npm run voice:regression -- [--model-size 0.6B|1.7B] --model-dir <GGUF> --ref-dir <fixtures> --backend cpu|vulkan [--bin-dir <prebuilt>] [--vulkan-paths]";
const protocol = 4;
const variants = new Map([
  [
    "0.6B",
    {
      width: 1024,
      revision: "5d83992436eae1d760afd27aff78a71d676296fc",
      weightsHash:
        "180b3b10eb1c9f1b4db7806d5475bae3071c0243c299d49926bab1da3b6946f6",
      q8Hash:
        "c6ed09d25e6ce06d5804233fcce3f0c62661cc12ab5549bc25edf3d61f0dd4f8",
    },
  ],
  [
    "1.7B",
    {
      width: 2048,
      revision: "fd4b254389122332181a7c3db7f27e918eec64e3",
      weightsHash:
        "38fc7fc51c5e776e840414b6fd443962e9411b9654888fd7913e4da643cb857c",
      q8Hash:
        "bc70c3b84b93fc44d57387e6c184ec928ce364539d58894fdf61d9de2aa01b8f",
    },
  ],
]);
const decoderHash =
  "d1ad9660bd99343f4851d5a4b17e31f65648feb3559f6ea062ae6575e5cd9d90";

async function verifyModel(path, expected) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path, {
    highWaterMark: 1024 * 1024,
  }))
    hash.update(chunk);
  check(hash.digest("hex") === expected, "Unexpected GGUF SHA-256 for " + path);
}

function check(ok, message) {
  if (!ok) throw new Error(message);
}

let selectedVulkan;
function run(program, args, expectedExit, vkOptions) {
  const capture = expectedExit !== undefined;
  const result = spawnSync(program, args, {
    windowsHide: true,
    encoding: "utf8",
    stdio: [
      "ignore",
      capture ? "pipe" : "inherit",
      vkOptions ? "pipe" : "inherit",
    ],
    env: vkOptions
      ? { ...process.env, QWEN3_TTS_BENCH_TIMING: "1", ...vkOptions }
      : process.env,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (capture) process.stdout.write(result.stdout);
  if (vkOptions) process.stderr.write(result.stderr);
  check(
    result.status === (expectedExit ?? 0),
    program + " failed (exit " + result.status + ")",
  );
  if (vkOptions) {
    const selection = (result.stderr + "\n" + result.stdout).match(
      /^(?:BENCH_VK_POLICY|backend=vulkan) (device=\S+ identity=[\da-f]{16} matrix=\S+)/m,
    )?.[1];
    check(
      selection && !selection.includes("identity=0000000000000000"),
      "Vulkan hardware identity unavailable in " + program,
    );
    selectedVulkan ??= selection;
    check(
      selection === selectedVulkan,
      "Vulkan device or layout changed in " + program + ": " + selection,
    );
    if (args[0] === "--job") {
      const fast = process.env.QWEN3_TTS_VK_FAST === "1";
      if (fast && process.env.QWEN3_TTS_GPU_SAMPLING !== "0")
        check(
          /Predictor frame: Vulkan/.test(result.stderr) &&
            !/Predictor frame unavailable/.test(result.stderr),
          "Requested Vulkan Predictor did not execute",
        );
      if (fast && process.env.QWEN3_TTS_TALKER_WORKSPACE !== "0")
        check(
          /BENCH_VK_PATH talker=workspace/.test(result.stderr) &&
            !/workspace unavailable/.test(result.stderr),
          "Requested Vulkan Talker did not execute",
        );
    }
  }
  return result.stdout;
}

function validateReferences(dir, modelSize) {
  const { width, revision, weightsHash } = variants.get(modelSize);
  const model = "Qwen/Qwen3-TTS-12Hz-" + modelSize + "-Base";
  const spec = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  check(
    spec.version === 1 && spec.model === model && spec.revision === revision,
    "Expected v1 references from " + model + " at " + revision,
  );
  check(
    spec.weights?.["model.safetensors"] === weightsHash &&
      spec.weights?.["speech_tokenizer/model.safetensors"] ===
        "836b7b357f5ea43e889936a3709af68dfe3751881acefe4ecf0dbd30ba571258",
    "Unexpected reference weights. See scripts/voice/README.md for the pinned snapshot.",
  );
  check(
    spec.packages?.["qwen-tts"] === "0.1.1" &&
      spec.packages?.transformers === "4.57.3" &&
      spec.packages?.torch?.split("+")[0] === "2.10.0",
    "Expected the pinned reference packages documented in scripts/voice/README.md",
  );
  function verify(name, dtype, shape) {
    const file = spec.files?.[name];
    check(
      file?.dtype === dtype && Array.isArray(file.shape),
      "Missing or invalid " + name,
    );
    check(
      shape.length === file.shape.length &&
        shape.every((size, i) => {
          const n = file.shape[i];
          return (
            Number.isSafeInteger(n) && n > 0 && (size === null || size === n)
          );
        }),
      "Invalid shape for " + name,
    );
    const count = file.shape.reduce((a, b) => a * b, 1);
    const bytes = readFileSync(join(dir, name));
    const expected = dtype === "pcm16" ? 44 + 2 * count : 4 * count;
    check(bytes.length === expected, "Wrong byte length for " + name);
    check(
      createHash("sha256").update(bytes).digest("hex") === file.sha256,
      "SHA-256 mismatch for " + name,
    );
    return count;
  }

  verify("reference.wav", "pcm16", [null]);
  const zh = verify("zh.ids", "<i4", [null]);
  for (const key of ["en", "ja", "mixed", "unicode"]) {
    verify(key + ".ids", "<i4", [null]);
  }
  verify("speaker.f32", "<f4", [width]);
  verify("prefill.f32", "<f4", [10, width]);
  verify("trailing.f32", "<f4", [zh - 8, width]);
  verify("pad.f32", "<f4", [width]);
  verify("hidden.f32", "<f4", [width]);
  verify("prefill_logits.f32", "<f4", [3072]);
  verify("step_logits.f32", "<f4", [3072]);
  verify("frame.i32", "<i4", [16]);
  verify("predictor.f32", "<f4", [15, 2048]);
  if (width === 2048) {
    verify("mtp_input.f32", "<f4", [16, width]);
    verify("mtp_output.f32", "<f4", [16, 1024]);
  }
  verify("decoder.i32", "<i4", [301, 16]);
  for (const frames of [1, 2, 10, 72, 73, 300, 301]) {
    verify("decoded-" + frames + ".f32", "<f4", [frames * 1920]);
  }
  return spec;
}

function verifyProfile(path, refDir, spec, { width, q8Hash }) {
  const profile = readFileSync(path);
  check(
    profile.length === 80 + width * 4 + 4 &&
      profile.toString("ascii", 0, 4) === "Q3SP" &&
      profile.readUInt32LE(4) === 2 &&
      profile.readUInt32LE(8) === width &&
      profile.readUInt32LE(76) === 1 &&
      profile.toString("hex", 12, 44) === q8Hash &&
      profile.toString("hex", 44, 76) === spec.files["reference.wav"].sha256,
    "Invalid Q3SP header or fingerprint",
  );
  const expected = readFileSync(join(refDir, "speaker.f32"));
  let error = 0,
    energy = 0;
  for (let i = 0; i < expected.length; i += 4) {
    const ref = expected.readFloatLE(i);
    error += (profile.readFloatLE(80 + i) - ref) ** 2;
    energy += ref ** 2;
  }
  const rms = Math.sqrt(error / energy);
  console.log("Q3SP relative_rms=" + rms);
  check(
    rms <= spec.tolerances.speaker.max_relative_rms,
    "Incorrect Q3SP embedding",
  );
}

function smoke(
  sidecar,
  backend,
  transformer,
  tokenizer,
  refDir,
  spec,
  variant,
) {
  const dir = mkdtempSync(join(tmpdir(), "qwen-regression-"));
  try {
    const profile = join(dir, "speaker.q3sp");
    const path = join(dir, "job.json");
    const limited = join(dir, "limit.wav");
    const sources = [
      {
        mode: "profile_new",
        reference_wav_path: join(refDir, "reference.wav"),
        save_q3sp_path: profile,
      },
      { mode: "profile_existing", existing_q3sp_path: profile },
    ];
    for (const source of sources) {
      const id = source.mode;
      const reuse = id === "profile_existing";
      const wav = join(dir, id + ".wav");
      const job = {
        protocol_version: protocol,
        transformer_path: transformer,
        tokenizer_path: tokenizer,
        source,
        items: [
          {
            id,
            text: spec.texts.zh,
            output_path: wav,
            language_id: 2055,
            temperature: 0.9,
            seed: 42,
          },
        ],
      };
      if (reuse)
        job.items.unshift({
          ...job.items[0],
          id: "limit",
          output_path: limited,
          max_audio_tokens: 1,
        });
      writeFileSync(path, JSON.stringify(job));
      const lines = run(
        sidecar,
        ["--job", path, "--backend", backend],
        reuse ? 2 : 0,
        backend === "vulkan" ? {} : undefined,
      )
        .trim()
        .split(/\r?\n/)
        .map((line) => JSON.parse(line));
      const hello = lines[0];
      check(
        hello.type === "hello" &&
          hello.protocol_version === protocol &&
          hello.backend === backend &&
          hello.engine === "qwen3-tts-sidecar" &&
          Boolean(hello.device) &&
          (backend === "cpu" || !/^cpu/i.test(hello.device)),
        "Unexpected sidecar handshake",
      );
      const sourceDone = lines.find(
        (line) =>
          line.type === "stage" &&
          line.stage === "source" &&
          line.status === "done",
      );
      check(
        sourceDone?.embedding_dim === variant.width,
        "Incorrect source embedding width",
      );
      const item = lines.find(
        (line) => line.type === "item" && line.status === "ok",
      );
      const batch = lines.at(-1);
      if (reuse) {
        const rejected = lines.find(
          (line) =>
            line.type === "item" &&
            line.id === "limit" &&
            line.status === "error",
        );
        check(
          rejected?.error.includes("after 3 attempts") &&
            lines.indexOf(rejected) < lines.indexOf(item) &&
            !existsSync(limited) &&
            !existsSync(limited + ".tmp"),
          "Expected three failed attempts without a WAV before the valid item",
        );
      }
      check(
        item?.id === id &&
          item.sample_rate === 24000 &&
          item.duration_sec > 0 &&
          batch.type === "batch" &&
          batch.status === (reuse ? "partial" : "ok") &&
          batch.completed === 1 &&
          batch.failed === (reuse ? 1 : 0),
        "Failed sidecar job " + id,
      );
      const audio = readFileSync(wav);
      check(
        audio.length > 44 &&
          audio.toString("ascii", 0, 4) === "RIFF" &&
          audio.toString("ascii", 8, 12) === "WAVE" &&
          audio.readUInt32LE(4) === audio.length - 8 &&
          audio.readUInt16LE(20) === 1 &&
          audio.readUInt16LE(22) === 1 &&
          audio.readUInt32LE(24) === 24000 &&
          audio.readUInt16LE(34) === 16 &&
          audio.readUInt32LE(40) === audio.length - 44 &&
          (audio.length - 44) % (1920 * 2) === 0 &&
          Math.abs((audio.length - 44) / 48000 - item.duration_sec) < 0.0005 &&
          audio.subarray(44).some((v) => v !== 0),
        "Invalid output WAV for " + id,
      );
      verifyProfile(profile, refDir, spec, variant);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      "model-size": { type: "string", default: "0.6B" },
      "model-dir": { type: "string" },
      "ref-dir": { type: "string" },
      "bin-dir": { type: "string" },
      backend: { type: "string" },
      "vulkan-paths": { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help) return console.log(usage);
  const { backend } = values;
  check(
    !values["vulkan-paths"] || backend === "vulkan",
    "--vulkan-paths requires Vulkan",
  );
  const modelSize = values["model-size"].toUpperCase();
  const variant = variants.get(modelSize);
  check(variant, "Expected --model-size 0.6B or 1.7B");
  check(
    values["model-dir"] &&
      values["ref-dir"] &&
      ["cpu", "vulkan"].includes(backend),
    usage,
  );
  const models = resolve(values["model-dir"]);
  const refs = resolve(values["ref-dir"]);
  const transformer = join(
    models,
    "qwen3-tts-" + modelSize.toLowerCase() + "-q8_0.gguf",
  );
  const tokenizer = join(models, "qwen3-tts-tokenizer-f16.gguf");
  const spec = validateReferences(refs, modelSize);
  await verifyModel(transformer, variant.q8Hash);
  await verifyModel(tokenizer, decoderHash);
  console.log({
    modelSize,
    backend,
    transformer,
    tokenizer,
    referencePackages: spec.packages,
  });
  const bin = values["bin-dir"]
    ? resolve(values["bin-dir"])
    : join(root, "src-tauri", "target", "native", "q3-" + backend + "-release");
  if (!values["bin-dir"]) {
    run("powershell.exe", [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      join(root, "scripts", "build-voice-sidecar.ps1"),
      "-Variant",
      backend,
      "-Regression",
    ]);
  }
  const exe = (name) =>
    join(bin, name + (process.platform === "win32" ? ".exe" : ""));
  if (backend === "vulkan") {
    console.log("\nTesting Vulkan Predictor sampling");
    run(exe("test_vk_tts_sample"), [], 0, {});
  }
  for (const stage of ["tokenizer", "encoder", "transformer", "decoder"]) {
    console.log("\nTesting " + stage);
    const program = exe("test_" + stage);
    const args = [stage === "decoder" ? tokenizer : transformer, refs, backend];
    if (stage !== "transformer" || backend !== "vulkan") run(program, args);
    else {
      run(program, args, 0, {});
      if (values["vulkan-paths"]) {
        for (const [sample, talker] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ]) {
          console.log("Forced paths", { sample, talker });
          const output = run(program, args, 0, {
            QWEN3_TTS_VK_FAST: String(sample || talker),
            QWEN3_TTS_GPU_SAMPLING: String(sample),
            QWEN3_TTS_TALKER_WORKSPACE: String(talker),
          });
          check(
            output.includes(
              "predictor_path=" + (sample ? "vulkan-frame" : "per-head"),
            ) &&
              output.includes(
                "talker_path=" + (talker ? "workspace" : "scheduler"),
              ),
            "Forced paths did not run",
          );
        }
      }
    }
  }
  smoke(
    exe("qwen3-tts-sidecar"),
    backend,
    transformer,
    tokenizer,
    refs,
    spec,
    variant,
  );
  console.log(
    "Session batches",
    await exerciseSession(
      exe("qwen3-tts-sidecar"),
      backend,
      transformer,
      tokenizer,
      join(refs, "reference.wav"),
      [spec.texts.zh],
      2,
      true,
      {},
      { expectedVulkan: selectedVulkan },
    ),
  );
  console.log("Qwen3-TTS regression passed on " + backend);
}

try {
  await main();
} catch (error) {
  console.error("voice:regression failed:", error.message);
  process.exitCode = 1;
}
