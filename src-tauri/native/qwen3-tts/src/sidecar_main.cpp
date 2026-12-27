// --job processes one v4 batch. --session reuses the loaded weights across
// sequential v4 jobs until the host closes stdin or requests shutdown.
// Cancellation terminates the process. Only completed items emit success.
//
// Progress and results are reported as JSON Lines (one JSON object per
// line) on stdout so the host process can parse them incrementally.
// Human-readable diagnostics (including everything qwen3_tts itself
// prints) go to stderr.

#include "qwen3_tts.h"
#include "gguf_loader.h"
#ifdef GGML_USE_VULKAN
#include "ggml-vulkan.h"
#include "vulkan_validation.h"
#endif
#include "voice_profile.h"
#include "audio_validate.h"
#include "generation_budget.h"
#include "json_lite.h"
#include "sha256.h"
#include "fs_util.h"

#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <chrono>
#include <algorithm>
#include <string>
#include <vector>
#include <filesystem>
#include <future>
#include <thread>
#include <iostream>
#include <random>
#ifdef _WIN32
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#endif

#ifndef QWEN3_TTS_SOURCE_COMMIT
#define QWEN3_TTS_SOURCE_COMMIT "unknown"
#endif

#ifndef QWEN3_TTS_BUILD_TYPE
#define QWEN3_TTS_BUILD_TYPE "unknown"
#endif

#ifndef QWEN3_TTS_VARIANT
#define QWEN3_TTS_VARIANT "cpu"
#endif

using namespace qwen3_tts;

namespace {

constexpr int32_t SIDECAR_PROTOCOL_VERSION = 4;

// Sampling again usually ends a run that missed end-of-speech; each miss
// costs at most the item's frame budget and never reaches the vocoder.
constexpr int kMaxSynthAttempts = 3;

const char * device_type_name(enum ggml_backend_dev_type type) {
    switch (type) {
        case GGML_BACKEND_DEVICE_TYPE_CPU: return "cpu";
        case GGML_BACKEND_DEVICE_TYPE_GPU: return "discreteGpu";
        case GGML_BACKEND_DEVICE_TYPE_IGPU: return "integratedGpu";
        case GGML_BACKEND_DEVICE_TYPE_ACCEL: return "accelerator";
    }
    return "unknown";
}

bool parse_backend(const std::string & value, BackendKind & result) {
    if (value == "cpu") result = BackendKind::Cpu;
    else if (value == "vulkan") result = BackendKind::Vulkan;
    else return false;
    return true;
}

int64_t now_ms() {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now().time_since_epoch()).count();
}

// The command loop owns stdout. No other thread emits events.
std::string request_id;

void emit_line(std::string json_line) {
    if (!request_id.empty()) {
        json_line.pop_back();
        json_line += ",\"request_id\":\"" + request_id + "\"}";
    }
    fwrite(json_line.data(), 1, json_line.size(), stdout);
    fputc('\n', stdout);
    if (fflush(stdout) != 0 || ferror(stdout)) std::_Exit(1); // Parent disconnected.
}

void emit_fatal(const std::string & error) {
    emit_line("{\"type\":\"fatal\",\"error\":\"" + json_lite::escape(error) + "\"}");
}

void emit_probe() {
    const auto devices = enumerate_backend_devices();
    std::string compiled_backends = std::string("[\"cpu\"") +
                                    (std::string(QWEN3_TTS_VARIANT) == "cpu" ? "" :
                                     std::string(",\"") + QWEN3_TTS_VARIANT + "\"") + "]";
    std::string device_json = "[";
    for (const auto & device : devices) {
        if (device_json.size() > 1) device_json += ",";
        device_json += "{\"backend\":\"" + json_lite::escape(device.backend) +
                       "\",\"name\":\"" + json_lite::escape(device.name) +
                       "\",\"type\":\"" + device_type_name(device.type) + "\"}";
    }
    device_json += "]";
    emit_line("{\"engine\":\"qwen3-tts-sidecar\",\"protocolVersion\":" +
              std::to_string(SIDECAR_PROTOCOL_VERSION) +
              ",\"sessionProtocol\":1,\"sourceCommit\":\"" QWEN3_TTS_SOURCE_COMMIT
              "\",\"buildType\":\"" QWEN3_TTS_BUILD_TYPE
              "\",\"variant\":\"" QWEN3_TTS_VARIANT
              "\",\"stub\":false,\"compiledBackends\":" + compiled_backends +
              ",\"devices\":" + device_json +
              ",\"supportedLanguages\":[\"zhCn\",\"enUs\",\"jaJp\"]}");
}

void emit_hello(const std::string & backend, const std::string & device, bool session) {
    emit_line(
        "{\"type\":\"hello\",\"protocol_version\":" +
        std::to_string(SIDECAR_PROTOCOL_VERSION) +
        ",\"engine\":\"qwen3-tts-sidecar\",\"source_commit\":\""
        QWEN3_TTS_SOURCE_COMMIT "\",\"backend\":\"" + json_lite::escape(backend) +
        "\",\"device\":\"" + json_lite::escape(device) +
        (session ? "\",\"session_protocol\":1}" : "\"}"));
}

void emit_stage(const std::string & stage, const std::string & status, const std::string & extra_json_fields = "") {
    std::string line = "{\"type\":\"stage\",\"stage\":\"" + json_lite::escape(stage) +
                        "\",\"status\":\"" + json_lite::escape(status) + "\"";
    if (!extra_json_fields.empty()) {
        line += "," + extra_json_fields;
    }
    line += "}";
    emit_line(line);
}

void emit_item_ok(const std::string & id, const std::string & output_path,
                   double duration_sec, int32_t sample_rate, int64_t elapsed_ms) {
    char buf[64];
    snprintf(buf, sizeof(buf), "%.3f", duration_sec);
    emit_line("{\"type\":\"item\",\"id\":\"" + json_lite::escape(id) +
              "\",\"status\":\"ok\",\"output_path\":\"" + json_lite::escape(output_path) +
              "\",\"duration_sec\":" + buf +
              ",\"sample_rate\":" + std::to_string(sample_rate) +
              ",\"elapsed_ms\":" + std::to_string(elapsed_ms) + "}");
}

void emit_item_error(const std::string & id, const std::string & error) {
    emit_line("{\"type\":\"item\",\"id\":\"" + json_lite::escape(id) +
              "\",\"status\":\"error\",\"error\":\"" + json_lite::escape(error) + "\"}");
}

void emit_batch_done(int completed, int failed) {
    emit_line("{\"type\":\"batch\",\"status\":\"" + std::string(failed == 0 ? "ok" : "partial") +
              "\",\"completed\":" + std::to_string(completed) +
              ",\"failed\":" + std::to_string(failed) + "}");
}

struct SynthItem {
    std::string id;
    std::string text;
    std::string output_path;
    int32_t language_id = 2050;
    int32_t seed = -1;
    qwen3_tts::tts_params params;
    double min_duration_sec = 0.15;
    double max_duration_sec = 30.0;
};

enum class SourceMode {
    ProfileNew,
    ProfileExisting,
};

struct SourceSpec {
    SourceMode mode = SourceMode::ProfileExisting;
    std::string existing_q3sp_path;
    std::string reference_wav_path;
    std::string save_q3sp_path;
};

struct BatchJob {
    int32_t protocol_version = 0;
    std::string transformer_path;
    std::string tokenizer_path;
    SourceSpec source;
    std::vector<SynthItem> items;
};

bool parse_job(const json_lite::Value & root, BatchJob & job, std::string & error_out) {
    job.protocol_version = int32_t(root.get_number("protocol_version", 0));
    if (job.protocol_version != SIDECAR_PROTOCOL_VERSION) {
        error_out = "job.protocol_version=" + std::to_string(job.protocol_version) +
                    " is incompatible with sidecar protocol " +
                    std::to_string(SIDECAR_PROTOCOL_VERSION);
        return false;
    }
    job.transformer_path = root.get_string("transformer_path");
    job.tokenizer_path = root.get_string("tokenizer_path");
    if (job.transformer_path.empty() || job.tokenizer_path.empty()) {
        error_out = "job.transformer_path and job.tokenizer_path are required";
        return false;
    }

    const json_lite::Value * source_v = root.find("source");
    if (!source_v || !source_v->is_object()) {
        error_out = "job.source is required";
        return false;
    }
    std::string mode = source_v->get_string("mode");
    if (mode == "profile_new") {
        job.source.mode = SourceMode::ProfileNew;
        job.source.reference_wav_path = source_v->get_string("reference_wav_path");
        job.source.save_q3sp_path = source_v->get_string("save_q3sp_path");
        if (job.source.reference_wav_path.empty() || job.source.save_q3sp_path.empty()) {
            error_out = "source.mode=profile_new requires reference_wav_path and save_q3sp_path";
            return false;
        }
    } else if (mode == "profile_existing") {
        job.source.mode = SourceMode::ProfileExisting;
        job.source.existing_q3sp_path = source_v->get_string("existing_q3sp_path");
        if (job.source.existing_q3sp_path.empty()) {
            error_out = "source.mode=profile_existing requires existing_q3sp_path";
            return false;
        }
    } else {
        error_out = "source.mode must be profile_new or profile_existing";
        return false;
    }

    const json_lite::Value * items_v = root.find("items");
    if (!items_v || !items_v->is_array() || items_v->as_array().empty()) {
        error_out = "job.items must be a non-empty array";
        return false;
    }

    for (const auto & item_v : items_v->as_array()) {
        if (!item_v.is_object()) {
            error_out = "each item in job.items must be an object";
            return false;
        }
        SynthItem item;
        item.id = item_v.get_string("id");
        item.text = item_v.get_string("text");
        item.output_path = item_v.get_string("output_path");
        if (item.id.empty() || item.text.empty() || item.output_path.empty()) {
            error_out = "item.id, item.text and item.output_path are required";
            return false;
        }
        item.language_id = int32_t(item_v.get_number("language_id", 2050));
        item.params.language_id = item.language_id;
        const double seed = item_v.get_number("seed", -1);
        if (!(seed >= -1 && seed <= INT32_MAX) || seed != int32_t(seed)) {
            error_out = "seed must be -1 or a non-negative 32-bit integer";
            return false;
        }
        item.seed = int32_t(seed);
        item.params.temperature = float(item_v.get_number("temperature", item.params.temperature));
        item.params.top_k = int32_t(item_v.get_number("top_k", item.params.top_k));
        item.params.repetition_penalty = float(item_v.get_number("repetition_penalty", item.params.repetition_penalty));
        item.min_duration_sec = item_v.get_number("min_duration_sec", 0.15);
        item.max_duration_sec = item_v.get_number("max_duration_sec", 30.0);
        // An explicit cap (benchmarks) wins; otherwise size it from the text
        // so a run that never ends stops within the duration limit.
        const double requested_tokens = item_v.get_number("max_audio_tokens", 0.0);
        item.params.max_audio_tokens = requested_tokens > 0.0
            ? int32_t(requested_tokens)
            : audio_token_budget(item.text, item.max_duration_sec);
        item.params.print_progress = false;
        // Stage-level timing (tokenize/encode/generate/decode + RTF) is
        // noisy on stderr and normally off. scripts/bench-voice-sidecar.ps1
        // opts in via this env var to get per-stage numbers without
        // changing the protocol or the default (production) behavior.
        item.params.print_timing = std::getenv("QWEN3_TTS_BENCH_TIMING") != nullptr;

        job.items.push_back(std::move(item));
    }

    return true;
}

void print_usage(const char * program) {
    fprintf(stderr, "Usage: %s --probe | (--job <path-to-job.json> | --session) --backend <cpu|vulkan>\n", program);
    fprintf(stderr, "\n");
    fprintf(stderr, "Loads the TTS models once, resolves a single speaker embedding,\n");
    fprintf(stderr, "synthesizes every item in the job with that embedding, and exits.\n");
    fprintf(stderr, "Progress/results are streamed as JSON Lines on stdout.\n");
}

bool read_job(const std::string & job_path, BatchJob & job) {
    std::string job_text;
    std::string io_error;
    if (!read_file_to_string(job_path, job_text, io_error)) {
        emit_fatal(io_error);
        return false;
    }

    try {
        json_lite::Value root = json_lite::parse(job_text);
        std::string parse_error;
        if (!parse_job(root, job, parse_error)) {
            emit_fatal("Invalid job file: " + parse_error);
            return false;
        }
    } catch (const json_lite::ParseError & e) {
        emit_fatal(std::string("Failed to parse job JSON: ") + e.what());
        return false;
    }

    return true;
}

// Hold read-only handles throughout the session. On Windows this prevents
// replacement between fingerprinting, lazy encoder loads and later batches.
struct ModelFiles {
#ifdef _WIN32
    HANDLE main = INVALID_HANDLE_VALUE;
    HANDLE decoder = INVALID_HANDLE_VALUE;
    ~ModelFiles() {
        if (main != INVALID_HANDLE_VALUE) CloseHandle(main);
        if (decoder != INVALID_HANDLE_VALUE) CloseHandle(decoder);
    }
    bool pin(const BatchJob & job) {
        auto open = [](const std::string & path) {
            return CreateFileW(std::filesystem::u8path(path).c_str(), GENERIC_READ, FILE_SHARE_READ,
                               nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
        };
        main = open(job.transformer_path);
        decoder = open(job.tokenizer_path);
        return main != INVALID_HANDLE_VALUE && decoder != INVALID_HANDLE_VALUE;
    }
#else
    bool pin(const BatchJob &) { return true; }
#endif
};

struct Engine {
    ModelFiles files;
#ifdef GGML_USE_VULKAN
    // Share the model's backend through the last batch and any pending workers.
    std::unique_ptr<ggml_backend, decltype(&release_preferred_backend)> device{nullptr, release_preferred_backend};
#endif
    Qwen3TTS tts;
    sha256_digest model_hash{};
    std::string transformer;
    std::string tokenizer;

    bool prepare(const BatchJob & job, const std::string & expected_hash) {
        if (!transformer.empty()) {
            if (job.transformer_path != transformer || job.tokenizer_path != tokenizer ||
                expected_hash != sha256_to_hex(model_hash)) {
                emit_fatal("Session model identity changed");
                return false;
            }
            return true;
        }

        if (!files.pin(job)) {
            emit_fatal("Cannot open model files for reading");
            return false;
        }
        const auto start = now_ms();
        emit_stage("load_model", "start");
        emit_stage("fingerprint", "start");
        // CNG hashing and GGUF loading use independent file handles. Join before
        // accepting any profile, even when there is no expected hash (--job).
        int64_t hash_ms = 0;
        auto fingerprint = std::async(std::launch::async, [&] {
            const auto hash_start = now_ms();
            const bool ok = sha256_file(job.transformer_path, model_hash);
            hash_ms = now_ms() - hash_start;
            return ok;
        });
#ifdef GGML_USE_VULKAN
        std::vector<std::future<bool>> pipelines;
        const auto * warmup = std::getenv("QWEN3_TTS_PRECOMPILE");
        if (configured_backend_kind() == BackendKind::Vulkan) {
            device.reset(init_preferred_backend("pipeline preparation", nullptr));
            ggml_vk_tts_caps caps{};
            if (!device || !ggml_backend_vk_tts_caps(device.get(), &caps)) {
                emit_fatal("Cannot initialize selected Vulkan backend");
                return false;
            }
            if (caps.precompile &&
                (!warmup || std::strcmp(warmup, "0") != 0)) {
                // Reserve host capacity for the two model readers. Never
                // dispatch a self-test concurrently with weight uploads.
                const unsigned cores = std::thread::hardware_concurrency();
                const unsigned workers = std::min<unsigned>(GGML_VK_TTS_PREPARE_GROUPS, cores > 2 ? cores - 2 : 0);
                for (unsigned i = 0; i < workers; ++i) {
                    pipelines.emplace_back(std::async(std::launch::async | std::launch::deferred, [this, i, workers] {
                        for (unsigned group = i; group < GGML_VK_TTS_PREPARE_GROUPS; group += workers)
                            if (!ggml_backend_vk_prepare_tts(device.get(), group)) return false;
                        return true;
                    }));
                }
            }
            if (std::getenv("QWEN3_TTS_BENCH_TIMING")) {
                fprintf(stderr, "BENCH_VK_PREPARE matrix=%s supported=%d workers=%zu\n",
                        caps.matrix, caps.precompile, pipelines.size());
            }
        }
#endif
        if (!tts.load_models(job.transformer_path, job.tokenizer_path)) {
            emit_fatal("Failed to load models: " + tts.get_error());
            return false;
        }
        emit_stage("load_model", "done", "\"elapsed_ms\":" + std::to_string(now_ms() - start));
#ifdef GGML_USE_VULKAN
        bool prepared = true;
        for (auto & worker : pipelines) {
            try {
                if (!worker.get()) prepared = false;
            } catch (const std::exception & e) {
                fprintf(stderr, "Vulkan pipeline preparation failed: %s\n", e.what());
                prepared = false;
            }
        }
        if (!prepared) {
            emit_fatal("Failed to prepare Vulkan pipelines");
            return false;
        }
#endif
        if (!fingerprint.get() || (!expected_hash.empty() && sha256_to_hex(model_hash) != expected_hash)) {
            emit_fatal("Cannot verify transformer GGUF fingerprint");
            return false;
        }
        emit_stage("fingerprint", "done", "\"elapsed_ms\":" + std::to_string(hash_ms) +
                   ",\"load_and_hash_ms\":" + std::to_string(now_ms() - start));
#ifdef GGML_USE_VULKAN
        if (device && !tts.validate_vulkan(sha256_to_hex(model_hash))) {
            emit_fatal(tts.get_error());
            return false;
        }
#endif
        transformer = job.transformer_path;
        tokenizer = job.tokenizer_path;
        return true;
    }
};

int synthesize(Engine & engine, const BatchJob & job) {
    auto & tts = engine.tts;
    const auto & model_hash = engine.model_hash;
    std::vector<float> speaker_embedding;
    int32_t hidden_size = 0;

    const bool is_new_profile = job.source.mode == SourceMode::ProfileNew;
    const char * source_mode = is_new_profile ? "profile_new" : "profile_existing";
    emit_stage("source", "start", std::string("\"mode\":\"") + source_mode + "\"");
    int64_t t_profile_start = now_ms();

    if (is_new_profile) {
        std::vector<float> ref_samples;
        if (!load_reference_audio(job.source.reference_wav_path, ref_samples)) {
            emit_fatal("Failed to load reference audio: " + job.source.reference_wav_path);
            return 1;
        }
        sha256_digest ref_audio_hash{};
        if (!sha256_file(job.source.reference_wav_path, ref_audio_hash)) {
            emit_fatal("Failed to fingerprint reference audio");
            return 1;
        }
        if (!tts.extract_speaker_embedding(ref_samples.data(), int32_t(ref_samples.size()), speaker_embedding)) {
            emit_fatal("Failed to extract speaker embedding: " + tts.get_error());
            return 1;
        }

        VoiceProfile new_profile;
        new_profile.embedding_dim = uint32_t(speaker_embedding.size());
        new_profile.model_sha256 = model_hash;
        new_profile.ref_audio_sha256 = ref_audio_hash;
        new_profile.embedding = speaker_embedding;

        std::string save_error;
        if (!voice_profile_save(job.source.save_q3sp_path, new_profile, save_error)) {
            emit_fatal("Failed to save Q3SP profile: " + save_error);
            return 1;
        }

        hidden_size = int32_t(speaker_embedding.size());
        emit_stage("source", "done",
                   "\"embedding_dim\":" + std::to_string(hidden_size) +
                   ",\"model_sha256\":\"" + sha256_to_hex(model_hash) + "\"" +
                   ",\"ref_audio_sha256\":\"" + sha256_to_hex(ref_audio_hash) + "\"" +
                   ",\"elapsed_ms\":" + std::to_string(now_ms() - t_profile_start));
    } else {
        VoiceProfile loaded_profile;
        std::string load_error;
        if (!voice_profile_load(job.source.existing_q3sp_path, loaded_profile, load_error)) {
            emit_fatal("Failed to load Q3SP profile: " + load_error);
            return 1;
        }
        if (!voice_profile_matches_model(loaded_profile, tts.get_hidden_size(), model_hash)) {
            emit_fatal("Q3SP profile is incompatible with the loaded model fingerprint or hidden size");
            return 1;
        }
        speaker_embedding = loaded_profile.embedding;
        hidden_size = int32_t(speaker_embedding.size());
        emit_stage("source", "done",
                   "\"embedding_dim\":" + std::to_string(hidden_size) +
                   ",\"elapsed_ms\":" + std::to_string(now_ms() - t_profile_start));
    }

    if (speaker_embedding.empty()) {
        emit_fatal("Resolved speaker embedding is empty");
        return 1;
    }

    if (!request_id.empty()) tts.set_seed(std::random_device{}());
    int completed = 0;
    int failed = 0;

    for (const auto & item : job.items) {
        emit_line("{\"type\":\"item\",\"id\":\"" + json_lite::escape(item.id) + "\",\"status\":\"start\"}");
        int64_t t_item_start = now_ms();

        qwen3_tts::tts_result result;
        // Seed once per item. A retry must advance the random stream.
        if (item.seed >= 0) tts.set_seed(uint32_t(item.seed));
        for (int attempt = 1; attempt <= kMaxSynthAttempts; ++attempt) {
            if (item.params.print_timing) {
                fprintf(stderr, "BENCH_ATTEMPT id=%s attempt=%d\n", item.id.c_str(), attempt);
            }
            result = tts.synthesize_with_embedding(item.text, speaker_embedding.data(),
                                                int32_t(speaker_embedding.size()), item.params);
            if (tts.backend_failed()) {
                emit_fatal(result.error_msg);
                return 1;
            }
            if (item.params.print_timing) {
                fprintf(stderr, "BENCH_RESULT id=%s attempt=%d frames=%d generate_ms=%lld decode_ms=%lld\n",
                        item.id.c_str(), attempt, result.generated_frames,
                        (long long)result.t_generate_ms, (long long)result.t_decode_ms);
            }
            if (!result.hit_length_limit) {
                break;
            }
            fprintf(stderr, "item %s: %s (attempt %d/%d)\n", item.id.c_str(),
                    result.error_msg.c_str(), attempt, kMaxSynthAttempts);
        }

        if (result.hit_length_limit) {
            char seconds[32];
            std::snprintf(seconds, sizeof(seconds), "%.1f",
                          item.params.max_audio_tokens / kCodecFramesPerSecond);
            emit_item_error(item.id, std::string("Speech did not end within ") + seconds +
                                         "s after " + std::to_string(kMaxSynthAttempts) +
                                         " attempts; try a longer phrase");
            ++failed;
            continue;
        }
        if (!result.success) {
            emit_item_error(item.id, result.error_msg);
            ++failed;
            continue;
        }

        audio_validate_params validate_params;
        validate_params.expected_sample_rate = result.sample_rate;
        validate_params.min_duration_sec = item.min_duration_sec;
        validate_params.max_duration_sec = item.max_duration_sec;
        audio_validate_result validation = validate_synthesized_audio(result.audio, result.sample_rate, validate_params);
        if (!validation.ok) {
            emit_item_error(item.id, "Output validation failed: " + validation.error_msg);
            ++failed;
            continue;
        }

        const int64_t write_start = now_ms();
        std::string tmp_path = item.output_path + ".tmp";
        if (!qwen3_tts::save_audio_file(tmp_path, result.audio, result.sample_rate)) {
            remove_staging_file(tmp_path);
            emit_item_error(item.id, "Failed to write staging WAV: " + tmp_path);
            ++failed;
            continue;
        }
        std::string replace_error;
        if (!atomic_replace_file(tmp_path, item.output_path, replace_error)) {
            remove_staging_file(tmp_path);
            emit_item_error(item.id, replace_error);
            ++failed;
            continue;
        }

        if (item.params.print_timing) {
            fprintf(stderr, "BENCH_WRITE id=%s elapsed_ms=%lld\n", item.id.c_str(),
                    (long long)(now_ms() - write_start));
        }
        emit_item_ok(item.id, item.output_path, validation.duration_sec, result.sample_rate, now_ms() - t_item_start);
        ++completed;
    }

    emit_batch_done(completed, failed);
#ifdef GGML_USE_VULKAN
    // Publish the snapshot after replying. A persistent host can cancel a
    // later request without losing the last completed batch's pipelines.
    if (completed && engine.device) ggml_backend_vk_flush_pipeline_cache(engine.device.get());
#endif
    return failed == 0 ? 0 : 2;
}

int serve(Engine & engine) {
    engine.tts.set_progress_callback([](int frames, int) {
        if (frames % 16 == 0) emit_stage("synthesis", "progress", "\"frames\":" + std::to_string(frames));
    });
    std::string line;
    uint64_t previous = 0;
    while (std::getline(std::cin, line)) {
        request_id.clear();
        if (line.size() > 256 * 1024) {
            emit_fatal("Oversized session request");
            return 1;
        }
        try {
            const auto command = json_lite::parse(line);
            const auto type = command.get_string("type");
            if (type == "shutdown") return 0;
            const auto id = command.get_string("request_id");
            if (type != "run" || id.empty() || id.size() > 19 || id.front() == '0' ||
                id.find_first_not_of("0123456789") != std::string::npos || std::stoull(id) <= previous) {
                emit_fatal("Expected run with increasing numeric request_id");
                return 1;
            }
            previous = std::stoull(id);
            request_id = id;
            const auto hash = command.get_string("model_sha256");
            if (hash.size() != 64 || hash.find_first_not_of("0123456789abcdef") != std::string::npos) {
                emit_fatal("Invalid model_sha256");
                return 1;
            }
            BatchJob job;
            if (!read_job(command.get_string("job_path"), job) || !engine.prepare(job, hash)) return 1;
            if (synthesize(engine, job) == 1) return 1;
        } catch (const json_lite::ParseError & e) {
            emit_fatal(std::string("Invalid session JSON: ") + e.what());
            return 1;
        }
    }
    return 0;
}

} // namespace

#ifdef _WIN32
int wmain(int argc, wchar_t ** native_args) {
    std::vector<std::string> argv;
    argv.reserve(argc);
    for (int i = 0; i < argc; ++i) argv.push_back(std::filesystem::path(native_args[i]).u8string());
#else
int main(int argc, char ** native_args) {
    std::vector<std::string> argv(native_args, native_args + argc);
#endif
#ifdef GGML_USE_VULKAN
    if (argc == 5 && argv[1] == "--vk-preference") {
        if (set_vk_preference(argv[2], argv[3], argv[4])) return 0;
        fprintf(stderr, "Invalid Vulkan preference or unwritable validation cache\n");
        return 1;
    }
#endif
    std::string job_path;
    std::string backend_name;
    bool session = false;
    bool probe = false;
    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--probe") {
            probe = true;
        } else if (arg == "--session") {
            session = true;
        } else if (arg == "--job") {
            if (++i >= argc) {
                emit_fatal("missing value for --job");
                return 1;
            }
            job_path = argv[i];
        } else if (arg == "--backend") {
            if (++i >= argc) {
                emit_fatal("missing value for --backend");
                return 1;
            }
            backend_name = argv[i];
        } else if (arg == "-h" || arg == "--help") {
            print_usage(argv[0].c_str());
            return 0;
        } else {
            emit_fatal("unknown argument: " + arg);
            return 1;
        }
    }

    if (probe) {
        if (session || !job_path.empty() || !backend_name.empty()) {
            emit_fatal("--probe cannot be combined with other modes");
            return 1;
        }
        emit_probe();
        return 0;
    }

    if (job_path.empty() != session) {
        print_usage(argv[0].c_str());
        emit_fatal("Specify either --job <path> or --session");
        return 1;
    }
    if (backend_name.empty()) {
        emit_fatal("--backend <cpu|vulkan> is required");
        return 1;
    }
    BackendKind backend_kind;
    if (!parse_backend(backend_name, backend_kind)) {
        emit_fatal("unsupported backend: " + backend_name);
        return 1;
    }

    BatchJob job;
    if (!session && !read_job(job_path, job)) return 1;
    const auto device_start = now_ms();
    std::string selected_device;
    std::string backend_error;
    if (!configure_backend(backend_kind, selected_device, backend_error)) {
        emit_fatal(backend_error);
        return 1;
    }

    emit_hello(backend_name, selected_device, session);
    if (std::getenv("QWEN3_TTS_BENCH_TIMING")) {
        fprintf(stderr, "BENCH_DEVICE elapsed_ms=%lld\n", (long long)(now_ms() - device_start));
    }

    Engine engine;
    if (session) return serve(engine);
    if (!engine.prepare(job, "")) return 1;
    return synthesize(engine, job);
}
