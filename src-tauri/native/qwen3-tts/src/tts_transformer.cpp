#include "tts_transformer.h"
#include "ggml-cpp.h"
#ifdef GGML_USE_VULKAN
#include "ggml-vulkan.h"
#include "vulkan_validation.h"
#endif
#include "inference_math.h"
#include "gguf_loader.h"

#include <cmath>
#include <array>
#include <cstring>
#include <cstdio>
#include <fstream>
#include <algorithm>
#include <numeric>
#include <random>
#include <unordered_set>
#include <cstdlib>
#include <cctype>
#include <sys/stat.h>
#ifdef _WIN32
#include <filesystem>
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#endif

namespace qwen3_tts {

// Only plain F16 weights need promotion for accuracy. Quantized kernels
// already dequantize per block without materializing the entire matrix.
static struct ggml_tensor * ffn_down_mul_mat_weight(
    struct ggml_context * ctx0, struct ggml_tensor * ffn_down) {
    if (ggml_is_quantized(ffn_down->type)) {
        return ffn_down;
    }
    return ggml_cast(ctx0, ffn_down, GGML_TYPE_F32);
}

// A predictor head always sees the same prefix length and the same weights.
// Its graph and scheduler own all metadata and workspace, independently of
// the Talker, whose sequence length (and therefore graph) changes every step.
struct TTSTransformer::PredictorGraph {
    ggml_context_ptr context;
    ggml_backend_sched_ptr scheduler;
    ggml_cgraph * graph = nullptr;
    ggml_tensor * code = nullptr;
    ggml_tensor * hidden = nullptr;
    ggml_tensor * positions = nullptr;
    ggml_tensor * logits = nullptr;
};

#ifdef GGML_USE_VULKAN
struct TTSTransformer::StepWorkspace {
    ggml_gallocr_ptr allocator;
    std::vector<int32_t> codes;
    bool reported = false;
};

struct TTSTransformer::PredictorFrame {
    ggml_context_ptr context;
    ggml_gallocr_ptr allocator;
    ggml_cgraph * graph = nullptr;
    ggml_tensor * hidden = nullptr;
    ggml_tensor * draws = nullptr;
    ggml_tensor * codes[15]{};
    ggml_tensor * scores[15]{};
    ggml_tensor * result = nullptr;
    bool forced = false, capture = false;
};
#endif

// Most utterances touch only a few rows of this ~594 MiB table. Keep
// it file-backed and gather the requested rows before the projection.
struct TTSTransformer::TextMapping {
#ifdef _WIN32
    void * view = nullptr;
    ~TextMapping() { if (view) UnmapViewOfFile(view); }

    bool attach(const std::string & path, gguf_context * ctx, ggml_tensor * table) {
        if (table->type != GGML_TYPE_F16 || !ggml_is_contiguous(table)) return false;
        const auto id = gguf_find_tensor(ctx, ggml_get_name(table));
        if (id < 0) return false;
        const size_t start = gguf_get_data_offset(ctx);
        const size_t offset = start + gguf_get_tensor_offset(ctx, id);
        if (offset < start || offset % alignof(ggml_fp16_t) != 0) return false;
        const auto file = CreateFileW(std::filesystem::u8path(path).c_str(), GENERIC_READ, FILE_SHARE_READ,
                                      nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (file == INVALID_HANDLE_VALUE) return false;
        LARGE_INTEGER size{};
        const bool valid = GetFileSizeEx(file, &size) && size.QuadPart >= 0 &&
                           offset <= size_t(size.QuadPart) && ggml_nbytes(table) <= size_t(size.QuadPart) - offset;
        const auto mapping = valid ? CreateFileMappingW(file, nullptr, PAGE_READONLY, 0, 0, nullptr) : nullptr;
        CloseHandle(file);
        if (!mapping) return false;
        view = MapViewOfFile(mapping, FILE_MAP_READ, 0, 0, 0);
        CloseHandle(mapping);
        if (!view) return false;
        // Preallocated tensors are skipped by ggml_backend_alloc_ctx_tensors.
        table->data = static_cast<char *>(view) + offset;
        return true;
    }
#endif
};

TTSTransformer::TTSTransformer() = default;

TTSTransformer::~TTSTransformer() {
    unload_model();
}

void TTSTransformer::unload_model() {
    backend_failed_ = false;
#ifdef GGML_USE_VULKAN
    step_workspace_.reset();
    predictor_frame_.reset();
    device_sampling_ = false;
    direct_talker_ = false;
    vk_graph_key_ = 0;
#endif
    predictor_graphs_.reset();
    free_tts_kv_cache(state_.cache);
    free_tts_kv_cache(state_.code_pred_cache);
    free_transformer_model(model_);
    text_mapping_.reset();

    coreml_code_predictor_.unload();
    use_coreml_code_predictor_ = false;
    coreml_code_predictor_path_.clear();
    skip_ggml_code_pred_layers_ = false;

    if (state_.sched) {
        ggml_backend_sched_free(state_.sched);
        state_.sched = nullptr;
    }
    if (state_.backend) {
        release_preferred_backend(state_.backend);
        state_.backend = nullptr;
    }
    if (state_.backend_cpu) {
        ggml_backend_free(state_.backend_cpu);
        state_.backend_cpu = nullptr;
    }

    state_.compute_meta.clear();
    last_hidden_.clear();
    embd_row_fp16_scratch_.clear();
}

bool TTSTransformer::load_model(const std::string & model_path) {
    unload_model();

    skip_ggml_code_pred_layers_ = false;
#if defined(__APPLE__)
    const char * use_coreml_env = std::getenv("QWEN3_TTS_USE_COREML");
    bool coreml_disabled = false;
    if (use_coreml_env && use_coreml_env[0] != '\0') {
        std::string use_coreml = use_coreml_env;
        std::transform(use_coreml.begin(), use_coreml.end(), use_coreml.begin(),
                       [](unsigned char c) { return (char) std::tolower(c); });
        coreml_disabled = use_coreml == "0" || use_coreml == "false" ||
                          use_coreml == "off" || use_coreml == "no";
    }

    if (!coreml_disabled) {
        std::string coreml_path;
        const char * override_env = std::getenv("QWEN3_TTS_COREML_MODEL");
        if (override_env && override_env[0] != '\0') {
            coreml_path = override_env;
        } else {
            size_t slash = model_path.find_last_of("/\\");
            const std::string model_dir = (slash == std::string::npos) ? "." : model_path.substr(0, slash);
            coreml_path = model_dir + "/coreml/code_predictor.mlpackage";
        }

        struct stat st = {};
        if (stat(coreml_path.c_str(), &st) == 0) {
            // Skip GGML code-predictor weights when CoreML package is present.
            skip_ggml_code_pred_layers_ = true;
        } else if (use_coreml_env && use_coreml_env[0] != '\0') {
            // Explicit opt-in should remain strict to surface configuration errors.
            skip_ggml_code_pred_layers_ = true;
        }
    }
#endif

    GGUFLoader loader;
    if (!loader.open(model_path)) {
        error_msg_ = loader.get_error();
        return false;
    }
    auto * ctx = loader.get_ctx();
    if (!parse_config(ctx)) return false;
    // Legacy CoreML packages take 1024-wide tokens without an MTP projection.
    const bool projected = model_.config.hidden_size != model_.config.code_pred_hidden_size;
    if (projected) skip_ggml_code_pred_layers_ = false;
    if (!create_tensors(loader.get_meta_ctx(), loader.get_n_tensors())) {
        free_transformer_model(model_);
        return false;
    }
#ifdef _WIN32
    const char * mapped = std::getenv("QWEN3_TTS_MMAP_TEXT");
    if (!mapped || std::strcmp(mapped, "0") != 0) {
        auto mapping = std::make_unique<TextMapping>();
        if (mapping->attach(model_path, ctx, model_.text_embd)) {
            text_mapping_ = std::move(mapping);
            model_.tensors.erase(ggml_get_name(model_.text_embd));
            fprintf(stderr, "  Text embedding: read-only GGUF mapping\n");
        }
    }
#endif
    if (!load_tensor_data_from_file(model_path, ctx, model_.ctx, model_.tensors, model_.buffer, error_msg_)) {
        text_mapping_.reset();
        free_transformer_model(model_);
        return false;
    }

    state_.backend = init_preferred_backend("TTSTransformer", &error_msg_);
    if (!state_.backend) return false;
    ggml_backend_dev_t device = ggml_backend_get_device(state_.backend);
    const char * device_name = device ? ggml_backend_dev_name(device) : "Unknown";
    fprintf(stderr, "  TTSTransformer backend: %s\n", device_name);

    if (device && ggml_backend_dev_type(device) != GGML_BACKEND_DEVICE_TYPE_CPU) {
        state_.backend_cpu = ggml_backend_init_by_type(GGML_BACKEND_DEVICE_TYPE_CPU, nullptr);
        if (!state_.backend_cpu) {
            error_msg_ = "Failed to initialize CPU fallback backend for TTSTransformer";
            return false;
        }
        apply_default_cpu_threads(state_.backend_cpu);
    }

    std::vector<ggml_backend_t> backends;
    backends.push_back(state_.backend);
    if (state_.backend_cpu) {
        backends.push_back(state_.backend_cpu);
    }
    state_.sched = ggml_backend_sched_new(backends.data(), nullptr, (int)backends.size(), QWEN3_TTS_MAX_NODES, false, true);
    if (!state_.sched) {
        error_msg_ = "Failed to create backend scheduler";
        return false;
    }

    state_.compute_meta.resize(ggml_tensor_overhead() * QWEN3_TTS_MAX_NODES +
                               ggml_graph_overhead_custom(QWEN3_TTS_MAX_NODES, false));

    if (!projected && !try_init_coreml_code_predictor(model_path)) {
        return false;
    }

    return true;
}

bool TTSTransformer::try_init_coreml_code_predictor(const std::string & model_path) {
    use_coreml_code_predictor_ = false;
    coreml_code_predictor_path_.clear();

    const char * use_coreml_env = std::getenv("QWEN3_TTS_USE_COREML");
    bool coreml_disabled = false;
    if (use_coreml_env && use_coreml_env[0] != '\0') {
        std::string use_coreml = use_coreml_env;
        std::transform(use_coreml.begin(), use_coreml.end(), use_coreml.begin(),
                       [](unsigned char c) { return (char) std::tolower(c); });
        coreml_disabled = use_coreml == "0" || use_coreml == "false" ||
                          use_coreml == "off" || use_coreml == "no";
    }

    if (coreml_disabled) {
        return true;
    }

#if !defined(__APPLE__)
    if (use_coreml_env && use_coreml_env[0] != '\0') {
        fprintf(stderr, "  CoreML code predictor requested but this build is not on Apple platform\n");
    }
    return true;
#else
    std::string coreml_path;
    const char * override_env = std::getenv("QWEN3_TTS_COREML_MODEL");
    if (override_env && override_env[0] != '\0') {
        coreml_path = override_env;
    } else {
        size_t slash = model_path.find_last_of("/\\");
        const std::string model_dir = (slash == std::string::npos) ? "." : model_path.substr(0, slash);
        coreml_path = model_dir + "/coreml/code_predictor.mlpackage";
    }

    if (!coreml_code_predictor_.load(coreml_path, model_.config.n_codebooks - 1)) {
        if (skip_ggml_code_pred_layers_) {
            error_msg_ = "CoreML code predictor load failed in strict mode: " + coreml_code_predictor_.get_error();
            return false;
        } else {
            fprintf(stderr, "  CoreML code predictor load failed: %s\n",
                    coreml_code_predictor_.get_error().c_str());
            fprintf(stderr, "  Falling back to GGML code predictor\n");
            return true;
        }
    }

    use_coreml_code_predictor_ = true;
    coreml_code_predictor_path_ = coreml_path;
    fprintf(stderr, "  CoreML code predictor enabled: %s\n", coreml_code_predictor_path_.c_str());
    return true;
#endif
}

bool TTSTransformer::parse_config(struct gguf_context * ctx) {
    error_msg_.clear();
    auto typed = [&](const char * key, gguf_type type) -> int64_t {
        const auto idx = gguf_find_key(ctx, key);
        if (idx >= 0 && gguf_get_kv_type(ctx, idx) != type) {
            error_msg_ = std::string("Wrong GGUF metadata type for ") + key;
            return -1;
        }
        return idx;
    };
    auto get_u32_any = [&](std::initializer_list<const char *> keys, int32_t default_val) -> int32_t {
        for (const char * key : keys) {
            int64_t idx = typed(key, GGUF_TYPE_UINT32);
            if (idx >= 0) {
                return (int32_t)gguf_get_val_u32(ctx, idx);
            }
        }
        return default_val;
    };

    auto get_f32_any = [&](std::initializer_list<const char *> keys, float default_val) -> float {
        for (const char * key : keys) {
            int64_t idx = typed(key, GGUF_TYPE_FLOAT32);
            if (idx >= 0) {
                return gguf_get_val_f32(ctx, idx);
            }
        }
        return default_val;
    };

    auto & cfg = model_.config;
    cfg.text_vocab_size = get_u32_any({
        "qwen3-tts.text.vocab_size",
        "qwen3-tts.text_vocab_size",
    }, 151936);
    cfg.text_embd_dim = get_u32_any({
        "qwen3-tts.text.embedding_dim",
        "qwen3-tts.text_hidden_size",
    }, 2048);
    cfg.hidden_size = get_u32_any({
        "qwen3-tts.talker.embedding_length",
        "qwen3-tts.embedding_length",
    }, 1024);
    cfg.n_layers = get_u32_any({
        "qwen3-tts.talker.block_count",
        "qwen3-tts.block_count",
    }, 28);
    cfg.n_attention_heads = get_u32_any({
        "qwen3-tts.talker.attention.head_count",
        "qwen3-tts.attention.head_count",
    }, 16);
    cfg.n_key_value_heads = get_u32_any({
        "qwen3-tts.talker.attention.head_count_kv",
        "qwen3-tts.attention.head_count_kv",
    }, 8);
    cfg.intermediate_size = get_u32_any({
        "qwen3-tts.talker.feed_forward_length",
        "qwen3-tts.feed_forward_length",
    }, 3072);
    cfg.head_dim = get_u32_any({
        "qwen3-tts.talker.attention.key_length",
        "qwen3-tts.attention.key_length",
    }, 128);
    cfg.rms_norm_eps = get_f32_any({
        "qwen3-tts.talker.attention.layer_norm_rms_epsilon",
        "qwen3-tts.attention.layer_norm_rms_epsilon",
    }, 1e-6f);
    cfg.rope_theta = get_f32_any({
        "qwen3-tts.talker.rope.freq_base",
        "qwen3-tts.rope.freq_base",
    }, 1000000.0f);

    cfg.codec_vocab_size = get_u32_any({
        "qwen3-tts.talker.codec_vocab_size",
        "qwen3-tts.vocab_size",
    }, 3072);
    cfg.n_codebooks = get_u32_any({
        "qwen3-tts.talker.num_codebooks",
        "qwen3-tts.num_code_groups",
    }, 16);

    cfg.code_pred_layers = get_u32_any({
        "qwen3-tts.code_pred.layer_count",
        "qwen3-tts.code_predictor.layer_count",
    }, 5);
    cfg.code_pred_vocab_size = get_u32_any({
        "qwen3-tts.code_pred.vocab_size",
        "qwen3-tts.code_predictor.vocab_size",
    }, 2048);
    // The original 0.6B GGUF omits both widths. Its predictor is identical
    // in size to its Talker. Do not infer that for a wider Talker.
    cfg.code_pred_hidden_size = get_u32_any({
        "qwen3-tts.code_pred.embedding_length",
        "qwen3-tts.code_predictor.embedding_length",
    }, cfg.hidden_size);
    cfg.code_pred_intermediate_size = get_u32_any({
        "qwen3-tts.code_pred.feed_forward_length",
        "qwen3-tts.code_predictor.feed_forward_length",
    }, cfg.intermediate_size);

    cfg.codec_pad_id = get_u32_any({
        "qwen3-tts.codec.pad_id",
    }, 2148);
    cfg.codec_bos_id = get_u32_any({
        "qwen3-tts.codec.bos_id",
    }, 2149);
    cfg.codec_eos_id = get_u32_any({
        "qwen3-tts.codec.eos_id",
        "qwen3-tts.codec.eos_token_id",
    }, 2150);

    cfg.tts_bos_token_id = get_u32_any({
        "qwen3-tts.tts_bos_token_id",
        "qwen3-tts.tts.bos_token_id",
        "qwen3-tts.tts.bos_id",
    }, 151672);
    cfg.tts_eos_token_id = get_u32_any({
        "qwen3-tts.tts_eos_token_id",
        "qwen3-tts.tts.eos_token_id",
        "qwen3-tts.tts.eos_id",
    }, 151673);
    cfg.tts_pad_token_id = get_u32_any({
        "qwen3-tts.tts_pad_token_id",
        "qwen3-tts.tts.pad_token_id",
        "qwen3-tts.tts.pad_id",
    }, 151671);

    cfg.codec_think_id = get_u32_any({
        "qwen3-tts.codec.think_id",
        "qwen3-tts.codec_think_id",
    }, 2154);
    cfg.codec_nothink_id = get_u32_any({
        "qwen3-tts.codec.nothink_id",
        "qwen3-tts.codec_nothink_id",
    }, 2155);
    cfg.codec_think_bos_id = get_u32_any({
        "qwen3-tts.codec.think_bos_id",
        "qwen3-tts.codec_think_bos_id",
    }, 2156);
    cfg.codec_think_eos_id = get_u32_any({
        "qwen3-tts.codec.think_eos_id",
        "qwen3-tts.codec_think_eos_id",
    }, 2157);

    cfg.english_language_id = get_u32_any({
        "qwen3-tts.language.english_id",
        "qwen3-tts.codec.language.english_id",
        "qwen3-tts.language_id",
    }, 2050);

    const auto arch = typed("general.architecture", GGUF_TYPE_STRING);
    const auto type = typed("qwen3-tts.model_type", GGUF_TYPE_STRING);
    const auto size = typed("qwen3-tts.model_size", GGUF_TYPE_STRING);
    const auto speaker = get_u32_any({"qwen3-tts.speaker_encoder.embedding_length"}, 1024);
    const auto predictor_rope = get_f32_any({"qwen3-tts.code_predictor.rope.freq_base"}, 1000000.0f);
    if (!error_msg_.empty()) return false;
    if (arch < 0 || std::strcmp(gguf_get_val_str(ctx, arch), "qwen3-tts") != 0 ||
        (type >= 0 && std::strcmp(gguf_get_val_str(ctx, type), "base") != 0) ||
        (size >= 0 && std::strcmp(gguf_get_val_str(ctx, size), cfg.hidden_size == 2048 ? "1b7" : "0b6") != 0) ||
        (cfg.hidden_size != 1024 && cfg.hidden_size != 2048) || speaker != cfg.hidden_size ||
        cfg.intermediate_size != 3 * cfg.hidden_size || cfg.n_layers != 28 ||
        cfg.n_attention_heads != 16 || cfg.n_key_value_heads != 8 || cfg.head_dim != 128 ||
        cfg.text_vocab_size != 151936 || cfg.text_embd_dim != 2048 ||
        cfg.code_pred_hidden_size != 1024 || cfg.code_pred_intermediate_size != 3072 ||
        cfg.code_pred_layers != 5 || cfg.code_pred_vocab_size != 2048 ||
        cfg.rope_theta != 1000000.0f || predictor_rope != cfg.rope_theta ||
        cfg.rms_norm_eps != 1e-6f || cfg.n_codebooks != 16 ||
        cfg.codec_vocab_size != 3072 || cfg.codec_eos_id < 2048 || cfg.codec_eos_id >= cfg.codec_vocab_size) {
        error_msg_ = "Expected a compatible Qwen3-TTS 12Hz 0.6B or 1.7B Base GGUF";
        return false;
    }
    return true;
}

bool TTSTransformer::create_tensors(ggml_context * metadata, int64_t count) {
    const auto & cfg = model_.config;
    if (!metadata || count <= 0) {
        error_msg_ = "Missing Qwen3-TTS tensor metadata";
        return false;
    }

    model_.ctx = ggml_init({size_t(count) * ggml_tensor_overhead(), nullptr, true});
    if (!model_.ctx) {
        error_msg_ = "Failed to create GGML context";
        return false;
    }

    // Preserve GGUF order for sequential uploads.
    for (auto * tensor = ggml_get_first_tensor(metadata); tensor;
         tensor = ggml_get_next_tensor(metadata, tensor)) {
        const std::string name = ggml_get_name(tensor);
        if (name.rfind("talker.", 0) != 0 && name.rfind("code_pred.codec_embd.", 0) != 0 &&
            (skip_ggml_code_pred_layers_ || name.rfind("code_pred.", 0) != 0)) continue;
        auto * weight = ggml_dup_tensor(model_.ctx, tensor);
        ggml_set_name(weight, name.c_str());
        model_.tensors.emplace(name, weight);
    }

    // Bind only the tensors we use. Validate exact names and dimensions
    // before copying weights so incomplete GGUFs cannot reach graph execution.
    auto bind = [&](ggml_tensor * & dst, const std::string & name, int64_t rows, int64_t cols = 1) {
        const auto it = model_.tensors.find(name);
        auto * tensor = it == model_.tensors.end() ? nullptr : it->second;
        if (!tensor || tensor->ne[0] != rows || tensor->ne[1] != cols ||
            tensor->ne[2] != 1 || tensor->ne[3] != 1 ||
            (cols == 1 && tensor->type != GGML_TYPE_F32) ||
            (cols > 1 && tensor->type != GGML_TYPE_F16 && tensor->type != GGML_TYPE_F32 &&
             tensor->type != GGML_TYPE_Q8_0)) {
            error_msg_ = "Missing or incompatible transformer tensor: " + name;
            return false;
        }
        dst = tensor;
        return true;
    };

    const int h = cfg.hidden_size;
    const int text = cfg.text_embd_dim;
    const int64_t q = int64_t(cfg.n_attention_heads) * cfg.head_dim;
    const int64_t kv = int64_t(cfg.n_key_value_heads) * cfg.head_dim;
    auto bind_layers = [&](std::vector<transformer_layer> & layers, int n, const std::string & prefix,
                           int width, int intermediate) {
        layers.resize(n);
        for (int i = 0; i < n; ++i) {
            auto & layer = layers[i];
            const auto key = prefix + ".blk." + std::to_string(i) + ".";
            if (!bind(layer.attn_norm, key + "attn_norm.weight", width) ||
                !bind(layer.attn_q_norm, key + "attn_q_norm.weight", cfg.head_dim) ||
                !bind(layer.attn_k_norm, key + "attn_k_norm.weight", cfg.head_dim) ||
                !bind(layer.attn_q, key + "attn_q.weight", width, q) ||
                !bind(layer.attn_k, key + "attn_k.weight", width, kv) ||
                !bind(layer.attn_v, key + "attn_v.weight", width, kv) ||
                !bind(layer.attn_output, key + "attn_output.weight", q, width) ||
                !bind(layer.ffn_norm, key + "ffn_norm.weight", width) ||
                !bind(layer.ffn_gate, key + "ffn_gate.weight", width, intermediate) ||
                !bind(layer.ffn_up, key + "ffn_up.weight", width, intermediate) ||
                !bind(layer.ffn_down, key + "ffn_down.weight", intermediate, width)) {
                return false;
            }
        }
        return true;
    };
    if (!bind(model_.text_embd, "talker.text_embd.weight", text, cfg.text_vocab_size) ||
        !bind(model_.text_proj_fc1, "talker.text_proj.fc1.weight", text, text) ||
        !bind(model_.text_proj_fc1_bias, "talker.text_proj.fc1.bias", text) ||
        !bind(model_.text_proj_fc2, "talker.text_proj.fc2.weight", text, h) ||
        !bind(model_.text_proj_fc2_bias, "talker.text_proj.fc2.bias", h) ||
        !bind(model_.codec_embd, "talker.codec_embd.weight", h, cfg.codec_vocab_size) ||
        !bind(model_.codec_head, "talker.codec_head.weight", h, cfg.codec_vocab_size) ||
        !bind(model_.output_norm, "talker.output_norm.weight", h) ||
        !bind_layers(model_.layers, cfg.n_layers, "talker", h, cfg.intermediate_size)) return false;

    const int pred = cfg.code_pred_hidden_size;
    if (pred != h) {
        if (!bind(model_.mtp_proj, "code_pred.mtp_proj.weight", h, pred) ||
            !bind(model_.mtp_bias, "code_pred.mtp_proj.bias", pred)) return false;
    } else if (model_.tensors.count("code_pred.mtp_proj.weight") ||
               model_.tensors.count("code_pred.mtp_proj.bias")) {
        error_msg_ = "Unexpected predictor projection for 0.6B Base";
        return false;
    }
    model_.code_pred_embd.resize(cfg.n_codebooks - 1);
    model_.code_pred_head.resize(cfg.n_codebooks - 1);
    for (int i = 0; i < cfg.n_codebooks - 1; ++i) {
        const auto suffix = std::to_string(i) + ".weight";
        if (!bind(model_.code_pred_embd[i], "code_pred.codec_embd." + suffix, h, cfg.code_pred_vocab_size) ||
            (!skip_ggml_code_pred_layers_ &&
             !bind(model_.code_pred_head[i], "code_pred.lm_head." + suffix, pred, cfg.code_pred_vocab_size))) {
            return false;
        }
    }
    return skip_ggml_code_pred_layers_ ||
        (bind(model_.code_pred_output_norm, "code_pred.output_norm.weight", pred) &&
         bind_layers(model_.code_pred_layers, cfg.code_pred_layers, "code_pred",
                     pred, cfg.code_pred_intermediate_size));
}

bool TTSTransformer::allocate_cache(tts_kv_cache & cache, int32_t n_ctx, int layers) {
    const auto & cfg = model_.config;

    free_tts_kv_cache(cache);
    if (!state_.backend || n_ctx <= 0 || layers <= 0) {
        error_msg_ = "Invalid KV cache configuration";
        return false;
    }

    cache.n_used = 0;
    cache.head_dim = cfg.head_dim;
    cache.n_kv_heads = cfg.n_key_value_heads;
    cache.n_layers = layers;

    const size_t n_tensors = layers * 2;
    const size_t ctx_size = n_tensors * ggml_tensor_overhead();

    struct ggml_init_params params = {
        /*.mem_size   =*/ ctx_size,
        /*.mem_buffer =*/ nullptr,
        /*.no_alloc   =*/ true,
    };

    cache.ctx = ggml_init(params);
    if (!cache.ctx) {
        error_msg_ = "Failed to create KV cache context";
        return false;
    }

    cache.k_cache.resize(layers);
    cache.v_cache.resize(layers);

    for (int il = 0; il < layers; ++il) {
        cache.k_cache[il] = ggml_new_tensor_3d(
            cache.ctx, GGML_TYPE_F16,
            cfg.head_dim, cfg.n_key_value_heads, n_ctx);
        ggml_format_name(cache.k_cache[il], "k_cache_%d", il);

        cache.v_cache[il] = ggml_new_tensor_3d(
            cache.ctx, GGML_TYPE_F16,
            cfg.head_dim, cfg.n_key_value_heads, n_ctx);
        ggml_format_name(cache.v_cache[il], "v_cache_%d", il);
    }

    cache.buffer = ggml_backend_alloc_ctx_tensors(cache.ctx, state_.backend);
    if (!cache.buffer) {
        free_tts_kv_cache(cache);
        error_msg_ = "Failed to allocate KV cache buffer";
        return false;
    }

    cache.n_ctx = n_ctx;
    return true;
}

bool TTSTransformer::init_kv_cache(int32_t n_ctx) {
#ifdef GGML_USE_VULKAN
    step_workspace_.reset();
    if (direct_talker_) {
        auto step = std::make_unique<StepWorkspace>();
        const size_t stride = std::max<size_t>(1, ggml_backend_get_alignment(state_.backend) / sizeof(int32_t));
        step->codes.resize(stride * model_.config.n_codebooks);
        step->allocator.reset(ggml_gallocr_new(ggml_backend_get_default_buffer_type(state_.backend)));
        if (step->allocator) {
            step_workspace_ = std::move(step);
        } else {
            fprintf(stderr, "  Vulkan Talker workspace unavailable (allocator), using scheduler\n");
            direct_talker_ = false;
        }
    }
#endif
    return allocate_cache(state_.cache, n_ctx, model_.config.n_layers);
}

bool TTSTransformer::lookup_embedding_rows(struct ggml_tensor * embedding, const int32_t * token_ids,
                                           int32_t n_tokens, const char * input_name,
                                           const char * output_name, std::vector<float> & output) {
    if (!model_.ctx) {
        error_msg_ = "Model not loaded";
        return false;
    }
    if (!embedding) {
        error_msg_ = "Embedding tensor not found";
        return false;
    }
    if (n_tokens <= 0) {
        output.clear();
        return true;
    }

    const int32_t embd_dim = (int32_t) embedding->ne[0];
    if (n_tokens <= 32 &&
        (embedding->type == GGML_TYPE_F16 || embedding->type == GGML_TYPE_F32)) {
        output.resize((size_t) embd_dim * n_tokens);
        for (int32_t t = 0; t < n_tokens; ++t) {
            if (!lookup_single_embedding_row(embedding, token_ids[t],
                                             output.data() + (size_t) t * embd_dim)) {
                return false;
            }
        }
        return true;
    }

    struct ggml_init_params params = {
        /*.mem_size   =*/ state_.compute_meta.size(),
        /*.mem_buffer =*/ state_.compute_meta.data(),
        /*.no_alloc   =*/ true,
    };

    struct ggml_context * ctx0 = ggml_init(params);
    struct ggml_cgraph * gf = ggml_new_graph_custom(ctx0, QWEN3_TTS_MAX_NODES, false);

    struct ggml_tensor * inp_tokens = ggml_new_tensor_1d(ctx0, GGML_TYPE_I32, n_tokens);
    ggml_set_name(inp_tokens, input_name);
    ggml_set_input(inp_tokens);

    struct ggml_tensor * rows = ggml_get_rows(ctx0, embedding, inp_tokens);
    rows = ggml_cast(ctx0, rows, GGML_TYPE_F32);
    ggml_set_name(rows, output_name);
    ggml_set_output(rows);

    ggml_build_forward_expand(gf, rows);

    if (!ggml_backend_sched_alloc_graph(state_.sched, gf)) {
        error_msg_ = "Failed to allocate embedding lookup graph";
        ggml_free(ctx0);
        return false;
    }

    struct ggml_tensor * inp = ggml_graph_get_tensor(gf, input_name);
    ggml_backend_tensor_set(inp, token_ids, 0, n_tokens * sizeof(int32_t));

    if (ggml_backend_sched_graph_compute(state_.sched, gf) != GGML_STATUS_SUCCESS) {
        backend_failed_ = true;
        error_msg_ = "Failed to compute embedding lookup graph";
        ggml_backend_sched_reset(state_.sched);
        ggml_free(ctx0);
        return false;
    }

    struct ggml_tensor * out = ggml_graph_get_tensor(gf, output_name);
    if (!out) {
        error_msg_ = "Failed to find embedding lookup output tensor";
        ggml_backend_sched_reset(state_.sched);
        ggml_free(ctx0);
        return false;
    }

    output.resize((size_t)embedding->ne[0] * n_tokens);
    ggml_backend_tensor_get(out, output.data(), 0, output.size() * sizeof(float));

    ggml_backend_sched_reset(state_.sched);
    ggml_free(ctx0);
    return true;
}

bool TTSTransformer::lookup_single_embedding_row(struct ggml_tensor * embedding, int32_t token_id,
                                                 float * out_row) {
    if (!embedding) {
        error_msg_ = "Embedding tensor not found";
        return false;
    }
    if (!out_row) {
        error_msg_ = "Embedding output row is null";
        return false;
    }

    const int64_t embd_dim = embedding->ne[0];
    const int64_t vocab_size = embedding->ne[1];
    if (token_id < 0 || token_id >= vocab_size) {
        error_msg_ = "Embedding token ID out of range";
        return false;
    }

    const size_t row_offset = (size_t) token_id * embedding->nb[1];
    if (embedding->type == GGML_TYPE_F32) {
        ggml_backend_tensor_get(embedding, out_row, row_offset, (size_t) embd_dim * sizeof(float));
        return true;
    }
    if (embedding->type == GGML_TYPE_F16) {
        embd_row_fp16_scratch_.resize((size_t) embd_dim);
        ggml_backend_tensor_get(embedding, embd_row_fp16_scratch_.data(),
                                row_offset, (size_t) embd_dim * sizeof(ggml_fp16_t));
        for (int64_t i = 0; i < embd_dim; ++i) {
            out_row[i] = ggml_fp16_to_fp32(embd_row_fp16_scratch_[i]);
        }
        return true;
    }

    std::vector<int32_t> single_token = { token_id };
    std::vector<float> single_out;
    if (!lookup_embedding_rows(embedding, single_token.data(), 1,
                               "inp_compat_embed", "out_compat_embed", single_out)) {
        return false;
    }
    memcpy(out_row, single_out.data(), (size_t) embd_dim * sizeof(float));
    return true;
}

bool TTSTransformer::project_text_tokens(const int32_t * text_tokens, int32_t n_tokens,
                                         std::vector<float> & output) {
    if (!model_.ctx) {
        error_msg_ = "Model not loaded";
        return false;
    }
    if (n_tokens <= 0) {
        output.clear();
        return true;
    }

    const int width = model_.config.text_embd_dim;
    std::vector<float> rows;
    if (text_mapping_) rows.resize(size_t(n_tokens) * width);
    for (int i = 0; i < n_tokens; ++i) {
        const int id = text_tokens[i];
        if (id < 0 || id >= model_.config.text_vocab_size) {
            error_msg_ = "Text token outside embedding table";
            return false;
        }
        if (text_mapping_) {
            const auto * base = static_cast<const ggml_fp16_t *>(model_.text_embd->data);
            ggml_fp16_to_fp32_row(base + size_t(id) * width, rows.data() + size_t(i) * width, width);
        }
    }

    struct ggml_init_params params = {
        /*.mem_size   =*/ state_.compute_meta.size(),
        /*.mem_buffer =*/ state_.compute_meta.data(),
        /*.no_alloc   =*/ true,
    };

    struct ggml_context * ctx0 = ggml_init(params);
    struct ggml_cgraph * gf = ggml_new_graph_custom(ctx0, QWEN3_TTS_MAX_NODES, false);

    auto * inp_tokens = text_mapping_ ? ggml_new_tensor_2d(ctx0, GGML_TYPE_F32, width, n_tokens)
                                      : ggml_new_tensor_1d(ctx0, GGML_TYPE_I32, n_tokens);
    ggml_set_name(inp_tokens, "inp_text_tokens");
    ggml_set_input(inp_tokens);

    auto * cur = text_mapping_ ? inp_tokens : ggml_get_rows(ctx0, model_.text_embd, inp_tokens);
    cur = ggml_mul_mat(ctx0, model_.text_proj_fc1, cur);
    cur = ggml_add(ctx0, cur, model_.text_proj_fc1_bias);
    cur = ggml_silu(ctx0, cur);
    cur = ggml_mul_mat(ctx0, model_.text_proj_fc2, cur);
    cur = ggml_add(ctx0, cur, model_.text_proj_fc2_bias);

    ggml_set_name(cur, "text_proj_out");
    ggml_set_output(cur);
    ggml_build_forward_expand(gf, cur);

    if (!ggml_backend_sched_alloc_graph(state_.sched, gf)) {
        error_msg_ = "Failed to allocate text projection graph";
        ggml_free(ctx0);
        return false;
    }

    struct ggml_tensor * inp = ggml_graph_get_tensor(gf, "inp_text_tokens");
    if (text_mapping_) ggml_backend_tensor_set(inp, rows.data(), 0, rows.size() * sizeof(float));
    else ggml_backend_tensor_set(inp, text_tokens, 0, n_tokens * sizeof(int32_t));

    if (ggml_backend_sched_graph_compute(state_.sched, gf) != GGML_STATUS_SUCCESS) {
        backend_failed_ = true;
        error_msg_ = "Failed to compute text projection graph";
        ggml_backend_sched_reset(state_.sched);
        ggml_free(ctx0);
        return false;
    }

    struct ggml_tensor * out = ggml_graph_get_tensor(gf, "text_proj_out");
    if (!out) {
        error_msg_ = "Failed to find text projection output tensor";
        ggml_backend_sched_reset(state_.sched);
        ggml_free(ctx0);
        return false;
    }

    output.resize((size_t)model_.config.hidden_size * n_tokens);
    ggml_backend_tensor_get(out, output.data(), 0, output.size() * sizeof(float));

    ggml_backend_sched_reset(state_.sched);
    ggml_free(ctx0);
    return true;
}

bool TTSTransformer::build_prefill_graph(const int32_t * text_tokens, int32_t n_tokens,
                                         const float * speaker_embd, int32_t language_id,
                                         std::vector<float> & prefill_embd,
                                         std::vector<float> & trailing_text_hidden,
                                         std::vector<float> & tts_pad_embed) {
    if (!text_tokens) {
        error_msg_ = "text_tokens is null";
        return false;
    }
    if (n_tokens < 4) {
        error_msg_ = "Need at least 4 text tokens for prefill";
        return false;
    }

    const auto & cfg = model_.config;
    const int32_t hidden_size = cfg.hidden_size;

    int32_t special_tokens[3] = {
        cfg.tts_bos_token_id,
        cfg.tts_eos_token_id,
        cfg.tts_pad_token_id,
    };

    std::vector<float> special_proj;
    if (!project_text_tokens(special_tokens, 3, special_proj)) {
        return false;
    }

    std::vector<float> tts_bos_embed(hidden_size);
    std::vector<float> tts_eos_embed(hidden_size);
    tts_pad_embed.resize(hidden_size);
    memcpy(tts_bos_embed.data(), special_proj.data() + 0 * hidden_size, hidden_size * sizeof(float));
    memcpy(tts_eos_embed.data(), special_proj.data() + 1 * hidden_size, hidden_size * sizeof(float));
    memcpy(tts_pad_embed.data(), special_proj.data() + 2 * hidden_size, hidden_size * sizeof(float));

    std::vector<float> role_embed;
    if (!project_text_tokens(text_tokens, 3, role_embed)) {
        return false;
    }

    std::vector<int32_t> codec_prefill_tokens;
    if (language_id < 0) {
        codec_prefill_tokens = {
            cfg.codec_nothink_id,
            cfg.codec_think_bos_id,
            cfg.codec_think_eos_id,
        };
    } else {
        codec_prefill_tokens = {
            cfg.codec_think_id,
            cfg.codec_think_bos_id,
            language_id,
            cfg.codec_think_eos_id,
        };
    }

    std::vector<float> codec_prefill_embed;
    if (!lookup_embedding_rows(model_.codec_embd, codec_prefill_tokens.data(),
                               (int32_t)codec_prefill_tokens.size(),
                               "inp_codec_prefill_tokens", "codec_prefill_rows",
                               codec_prefill_embed)) {
        return false;
    }

    int32_t codec_tail_tokens[2] = { cfg.codec_pad_id, cfg.codec_bos_id };
    std::vector<float> codec_tail_embed;
    if (!lookup_embedding_rows(model_.codec_embd, codec_tail_tokens, 2,
                               "inp_codec_tail_tokens", "codec_tail_rows",
                               codec_tail_embed)) {
        return false;
    }

    const bool has_speaker = (speaker_embd != nullptr);
    const int32_t codec_input_len = (int32_t)codec_prefill_tokens.size() + (has_speaker ? 1 : 0) + 2;
    std::vector<float> codec_input_embedding((size_t)codec_input_len * hidden_size);

    int32_t dst_token = 0;
    memcpy(codec_input_embedding.data(), codec_prefill_embed.data(), codec_prefill_embed.size() * sizeof(float));
    dst_token += (int32_t)codec_prefill_tokens.size();

    if (has_speaker) {
        memcpy(codec_input_embedding.data() + (size_t)dst_token * hidden_size,
               speaker_embd, hidden_size * sizeof(float));
        ++dst_token;
    }

    memcpy(codec_input_embedding.data() + (size_t)dst_token * hidden_size,
           codec_tail_embed.data(), codec_tail_embed.size() * sizeof(float));

    const int32_t codec_plus_overlay_len = codec_input_len - 1;
    std::vector<float> codec_plus_overlay((size_t)codec_plus_overlay_len * hidden_size);
    for (int32_t t = 0; t < codec_plus_overlay_len; ++t) {
        const float * overlay = (t == codec_plus_overlay_len - 1)
            ? tts_bos_embed.data()
            : tts_pad_embed.data();
        const float * codec_row = codec_input_embedding.data() + (size_t)t * hidden_size;
        float * out_row = codec_plus_overlay.data() + (size_t)t * hidden_size;
        for (int32_t h = 0; h < hidden_size; ++h) {
            out_row[h] = overlay[h] + codec_row[h];
        }
    }

    std::vector<float> first_text_embed;
    if (!project_text_tokens(text_tokens + 3, 1, first_text_embed)) {
        return false;
    }

    std::vector<float> first_text_plus_codec_bos(hidden_size);
    const float * codec_bos_embed = codec_input_embedding.data() + (size_t)(codec_input_len - 1) * hidden_size;
    for (int32_t h = 0; h < hidden_size; ++h) {
        first_text_plus_codec_bos[h] = first_text_embed[h] + codec_bos_embed[h];
    }

    const int32_t prefill_len = 3 + codec_plus_overlay_len + 1;
    prefill_embd.resize((size_t)prefill_len * hidden_size);
    memcpy(prefill_embd.data(), role_embed.data(), role_embed.size() * sizeof(float));
    memcpy(prefill_embd.data() + (size_t)3 * hidden_size,
           codec_plus_overlay.data(), codec_plus_overlay.size() * sizeof(float));
    memcpy(prefill_embd.data() + (size_t)(prefill_len - 1) * hidden_size,
           first_text_plus_codec_bos.data(), hidden_size * sizeof(float));

    const int32_t trailing_token_count = std::max(0, n_tokens - 9);
    std::vector<float> trailing_text_proj;
    if (trailing_token_count > 0) {
        if (!project_text_tokens(text_tokens + 4, trailing_token_count, trailing_text_proj)) {
            return false;
        }
    }

    const int32_t trailing_len = trailing_token_count + 1;
    trailing_text_hidden.resize((size_t)trailing_len * hidden_size);
    if (trailing_token_count > 0) {
        memcpy(trailing_text_hidden.data(), trailing_text_proj.data(), trailing_text_proj.size() * sizeof(float));
    }
    memcpy(trailing_text_hidden.data() + (size_t)(trailing_len - 1) * hidden_size,
           tts_eos_embed.data(), hidden_size * sizeof(float));

    return true;
}

// Both networks have the same attention/MLP block, but independent weights
// and KV storage. The predictor prefill attends to its two F32 inputs
// directly while writing the F16 cache used by the following 14 steps.
static ggml_tensor * build_layers(ggml_context * ctx0, ggml_cgraph * gf,
                                  const tts_transformer_config & cfg,
                                  const std::vector<transformer_layer> & layers,
                                  const tts_kv_cache & cache, ggml_tensor * cur,
                                  ggml_tensor * inp_pos, int n_tokens, int n_past,
                                  bool direct_prefill = false, bool single_predictor = false) {
    const int n_head = cfg.n_attention_heads;
    const int n_kv_head = cfg.n_key_value_heads;
    const int head_dim = cfg.head_dim;
    const float eps = cfg.rms_norm_eps;
    const float rope_theta = cfg.rope_theta;
    struct ggml_tensor * inpL = cur;

    const float KQscale = 1.0f / sqrtf(float(head_dim));

    for (size_t il = 0; il < layers.size(); ++il) {
        const auto & layer = layers[il];

        cur = ggml_rms_norm(ctx0, inpL, eps);
        cur = ggml_mul(ctx0, cur, layer.attn_norm);

        struct ggml_tensor * Qcur = ggml_mul_mat(ctx0, layer.attn_q, cur);
        struct ggml_tensor * Kcur = ggml_mul_mat(ctx0, layer.attn_k, cur);
        struct ggml_tensor * Vcur = ggml_mul_mat(ctx0, layer.attn_v, cur);

        Qcur = ggml_reshape_3d(ctx0, Qcur, head_dim, n_head, n_tokens);
        Kcur = ggml_reshape_3d(ctx0, Kcur, head_dim, n_kv_head, n_tokens);
        Vcur = ggml_reshape_3d(ctx0, Vcur, head_dim, n_kv_head, n_tokens);

        if (layer.attn_q_norm) {
            Qcur = ggml_rms_norm(ctx0, Qcur, eps);
            Qcur = ggml_mul(ctx0, Qcur, layer.attn_q_norm);
        }

        if (layer.attn_k_norm) {
            Kcur = ggml_rms_norm(ctx0, Kcur, eps);
            Kcur = ggml_mul(ctx0, Kcur, layer.attn_k_norm);
        }

        Qcur = ggml_rope_ext(ctx0, Qcur, inp_pos, nullptr,
                             head_dim, GGML_ROPE_TYPE_NEOX, 0,
                             rope_theta, 1.0f, 0.0f, 1.0f, 0.0f, 0.0f);

        Kcur = ggml_rope_ext(ctx0, Kcur, inp_pos, nullptr,
                             head_dim, GGML_ROPE_TYPE_NEOX, 0,
                             rope_theta, 1.0f, 0.0f, 1.0f, 0.0f, 0.0f);

        struct ggml_tensor * k_cache = cache.k_cache[il];
        struct ggml_tensor * v_cache = cache.v_cache[il];

        struct ggml_tensor * k_cache_view = ggml_view_3d(ctx0, k_cache,
            head_dim, n_kv_head, n_tokens,
            k_cache->nb[1], k_cache->nb[2],
            n_past * k_cache->nb[2]);

        struct ggml_tensor * v_cache_view = ggml_view_3d(ctx0, v_cache,
            head_dim, n_kv_head, n_tokens,
            v_cache->nb[1], v_cache->nb[2],
            n_past * v_cache->nb[2]);

        ggml_build_forward_expand(gf, ggml_cpy(ctx0, Kcur, k_cache_view));
        ggml_build_forward_expand(gf, ggml_cpy(ctx0, Vcur, v_cache_view));

        int n_kv = n_past + n_tokens;

        struct ggml_tensor * K = direct_prefill ? Kcur : ggml_view_3d(ctx0, k_cache,
            head_dim, n_kv_head, n_kv,
            k_cache->nb[1], k_cache->nb[2], 0);

        struct ggml_tensor * V = direct_prefill ? Vcur : ggml_view_3d(ctx0, v_cache,
            head_dim, n_kv_head, n_kv,
            v_cache->nb[1], v_cache->nb[2], 0);

        struct ggml_tensor * Q = ggml_permute(ctx0, Qcur, 0, 2, 1, 3);
        K = ggml_permute(ctx0, K, 0, 2, 1, 3);
        V = ggml_permute(ctx0, V, 0, 2, 1, 3);

        struct ggml_tensor * KQ = ggml_mul_mat(ctx0, K, Q);
        if (single_predictor) {
            KQ = ggml_soft_max_ext(ctx0, KQ, nullptr, KQscale, 0);
        } else {
            KQ = ggml_scale(ctx0, KQ, KQscale);
            if (n_tokens > 1) KQ = ggml_diag_mask_inf(ctx0, KQ, n_past);
            KQ = ggml_soft_max(ctx0, KQ);
        }

        V = ggml_cont(ctx0, ggml_transpose(ctx0, V));

        struct ggml_tensor * KQV = ggml_mul_mat(ctx0, V, KQ);
        KQV = ggml_permute(ctx0, KQV, 0, 2, 1, 3);
        cur = ggml_cont_2d(ctx0, KQV, n_head * head_dim, n_tokens);

        cur = ggml_mul_mat(ctx0, layer.attn_output, cur);
        cur = ggml_add(ctx0, cur, inpL);
        struct ggml_tensor * inpFF = cur;

        cur = ggml_rms_norm(ctx0, inpFF, eps);
        cur = ggml_mul(ctx0, cur, layer.ffn_norm);

        auto * gate = ggml_mul_mat(ctx0, layer.ffn_gate, cur);
        auto * up = ggml_mul_mat(ctx0, layer.ffn_up, cur);
        cur = single_predictor ? ggml_swiglu_split(ctx0, gate, up) : ggml_mul(ctx0, ggml_silu(ctx0, gate), up);

        cur = ggml_mul_mat(ctx0, ffn_down_mul_mat_weight(ctx0, layer.ffn_down), cur);

        inpL = ggml_add(ctx0, cur, inpFF);
    }

    return inpL;
}

struct ggml_cgraph * TTSTransformer::build_prefill_forward_graph(int32_t n_tokens, int32_t n_past) {
    const auto & cfg = model_.config;
    const int hidden_size = cfg.hidden_size;
    const float eps = cfg.rms_norm_eps;

    struct ggml_init_params params = {
        /*.mem_size   =*/ state_.compute_meta.size(),
        /*.mem_buffer =*/ state_.compute_meta.data(),
        /*.no_alloc   =*/ true,
    };

    struct ggml_context * ctx0 = ggml_init(params);
    struct ggml_cgraph * gf = ggml_new_graph_custom(ctx0, QWEN3_TTS_MAX_NODES, false);

    struct ggml_tensor * inp_prefill_embd = ggml_new_tensor_2d(ctx0, GGML_TYPE_F32, hidden_size, n_tokens);
    ggml_set_name(inp_prefill_embd, "inp_prefill_embd");
    ggml_set_input(inp_prefill_embd);

    struct ggml_tensor * inp_pos = ggml_new_tensor_1d(ctx0, GGML_TYPE_I32, n_tokens);
    ggml_set_name(inp_pos, "inp_pos");
    ggml_set_input(inp_pos);

    struct ggml_tensor * cur = inp_prefill_embd;

    cur = build_layers(ctx0, gf, cfg, model_.layers, state_.cache,
                       cur, inp_pos, n_tokens, n_past);
    cur = ggml_rms_norm(ctx0, cur, eps);
    cur = ggml_mul(ctx0, cur, model_.output_norm);
    ggml_set_name(cur, "hidden_states");
    ggml_set_output(cur);

    auto * last = ggml_view_2d(ctx0, cur, hidden_size, 1, cur->nb[1], (n_tokens - 1) * cur->nb[1]);
    auto * logits = ggml_mul_mat(ctx0, model_.codec_head, last);
    ggml_set_name(logits, "logits");
    ggml_set_output(logits);

    ggml_build_forward_expand(gf, logits);

    ggml_free(ctx0);

    return gf;
}

struct ggml_cgraph * TTSTransformer::build_step_graph(int32_t n_past) {
    const auto & cfg = model_.config;
    const int hidden_size = cfg.hidden_size;
    const float eps = cfg.rms_norm_eps;
    const int n_tokens = 1;

    struct ggml_init_params params = {
        /*.mem_size   =*/ state_.compute_meta.size(),
        /*.mem_buffer =*/ state_.compute_meta.data(),
        /*.no_alloc   =*/ true,
    };

    struct ggml_context * ctx0 = ggml_init(params);
    struct ggml_cgraph * gf = ggml_new_graph_custom(ctx0, QWEN3_TTS_MAX_NODES, false);

    // Assemble all codebook embeddings on device, including the trailing text.
    const int32_t n_codebooks = cfg.n_codebooks;
    // Vulkan GET_ROWS requires an aligned index descriptor. Avoid the
    // scheduler's extra copies of the unaligned 4-byte scalar views.
    size_t stride = 1;
#ifdef GGML_USE_VULKAN
    if (step_workspace_) stride = step_workspace_->codes.size() / n_codebooks;
#endif
    struct ggml_tensor * inp_codes = ggml_new_tensor_1d(ctx0, GGML_TYPE_I32, stride * n_codebooks);
    ggml_set_name(inp_codes, "inp_codes");
    ggml_set_input(inp_codes);

    struct ggml_tensor * inp_trailing = ggml_new_tensor_2d(ctx0, GGML_TYPE_F32, hidden_size, 1);
    ggml_set_name(inp_trailing, "inp_trailing");
    ggml_set_input(inp_trailing);

    auto embed_row_f32 = [&](struct ggml_tensor * table, int32_t codebook_idx) {
        struct ggml_tensor * id = ggml_view_1d(ctx0, inp_codes, 1, codebook_idx * stride * sizeof(int32_t));
        struct ggml_tensor * row = ggml_get_rows(ctx0, table, id);
        if (row->type != GGML_TYPE_F32) {
            row = ggml_cast(ctx0, row, GGML_TYPE_F32);
        }
        return row;
    };

    struct ggml_tensor * sum = embed_row_f32(model_.codec_embd, 0);
    for (int32_t cb = 1; cb < n_codebooks; ++cb) {
        sum = ggml_add(ctx0, sum, embed_row_f32(model_.code_pred_embd[cb - 1], cb));
    }
    auto * cur = ggml_add(ctx0, sum, inp_trailing);

    struct ggml_tensor * inp_pos = ggml_new_tensor_1d(ctx0, GGML_TYPE_I32, 1);
    ggml_set_name(inp_pos, "inp_pos");
    ggml_set_input(inp_pos);

    cur = build_layers(ctx0, gf, cfg, model_.layers, state_.cache,
                       cur, inp_pos, n_tokens, n_past);
    cur = ggml_rms_norm(ctx0, cur, eps);
    cur = ggml_mul(ctx0, cur, model_.output_norm);
    ggml_set_name(cur, "hidden_states");
    ggml_set_output(cur);

    struct ggml_tensor * logits = ggml_mul_mat(ctx0, model_.codec_head, cur);
    ggml_set_name(logits, "logits");
    ggml_set_output(logits);

    ggml_build_forward_expand(gf, logits);

    ggml_free(ctx0);

    return gf;
}

ggml_tensor * TTSTransformer::project_predictor_input(ggml_context * ctx, ggml_tensor * input) const {
    if (!model_.mtp_proj) return input;
    return ggml_add(ctx, ggml_mul_mat(ctx, model_.mtp_proj, input), model_.mtp_bias);
}

ggml_tensor * TTSTransformer::build_predictor_head(ggml_context * ctx, ggml_cgraph * graph, int step,
                                                   ggml_tensor * code, ggml_tensor * hidden, ggml_tensor * positions,
                                                   bool fused) {
    const auto & cfg = model_.config;
    const bool prefill = step == 0;
    auto * table = prefill ? model_.codec_embd : model_.code_pred_embd[step - 1];
    auto * cur = ggml_get_rows(ctx, table, code);
    if (prefill) cur = ggml_concat(ctx, hidden, cur, 1);
    cur = project_predictor_input(ctx, cur);
    cur = build_layers(ctx, graph, cfg, model_.code_pred_layers, state_.code_pred_cache,
                       cur, positions, prefill ? 2 : 1, prefill ? 0 : step + 1, prefill, !prefill && fused);
    if (prefill) {
        cur = ggml_view_2d(ctx, cur, cfg.code_pred_hidden_size, 1, cur->nb[1], cur->nb[1]);
    }
    cur = ggml_rms_norm(ctx, cur, cfg.rms_norm_eps);
    cur = ggml_mul(ctx, cur, model_.code_pred_output_norm);
    return ggml_mul_mat(ctx, model_.code_pred_head[step], cur);
}

bool TTSTransformer::prepare_predictor_graph(int step, PredictorGraph & head) {
#ifdef QWEN3_TTS_TIMING
    using clock = std::chrono::steady_clock;
    const auto start = clock::now();
#endif
    const auto & cfg = model_.config;
    const bool prefill = step == 0;
    const int count = prefill ? 2 : 1;
    const int past = prefill ? 0 : step + 1;
    const int nodes = 128 + 128 * cfg.code_pred_layers;
    const size_t bytes = ggml_tensor_overhead() * nodes + ggml_graph_overhead_custom(nodes, false);
    head.context.reset(ggml_init({bytes, nullptr, true}));
    auto * ctx = head.context.get();
    if (!ctx) {
        error_msg_ = "Failed to create predictor graph context";
        return false;
    }
    head.graph = ggml_new_graph_custom(ctx, nodes, false);
    head.code = ggml_new_tensor_1d(ctx, GGML_TYPE_I32, 1);
    head.positions = ggml_new_tensor_1d(ctx, GGML_TYPE_I32, count);
    ggml_set_input(head.code);
    ggml_set_input(head.positions);
    ggml_set_output(head.positions); // Keep this fixed input live across graph executions.

    if (prefill) {
        head.hidden = ggml_new_tensor_2d(ctx, GGML_TYPE_F32, cfg.hidden_size, 1);
        ggml_set_input(head.hidden);
    }
    head.logits = build_predictor_head(ctx, head.graph, step, head.code, head.hidden, head.positions);
    ggml_set_name(head.logits, "tts.predictor");
    ggml_set_output(head.logits);
    ggml_build_forward_expand(head.graph, head.logits);
#ifdef QWEN3_TTS_TIMING
    const auto alloc_start = clock::now();
    if (timing_) timing_->t_code_pred_graph_build_ms +=
        std::chrono::duration<double, std::milli>(alloc_start - start).count();
#endif
    ggml_backend_t backends[] = {state_.backend, state_.backend_cpu};
    head.scheduler.reset(ggml_backend_sched_new(backends, nullptr, state_.backend_cpu ? 2 : 1,
                                                 nodes, false, true));
    if (!head.scheduler || !ggml_backend_sched_alloc_graph(head.scheduler.get(), head.graph)) {
        error_msg_ = "Failed to allocate predictor graph";
        return false;
    }
    const int32_t positions[2] = {past, 1};
    ggml_backend_tensor_set(head.positions, positions, 0, count * sizeof(int32_t));
#ifdef QWEN3_TTS_TIMING
    if (timing_) timing_->t_code_pred_graph_alloc_ms +=
        std::chrono::duration<double, std::milli>(clock::now() - alloc_start).count();
#endif
    return true;
}

#ifdef GGML_USE_VULKAN
// A frame remains autoregressive. After uploading the hidden state, CB0 and
// draws, the host only needs the final codes and their validity flags.
bool TTSTransformer::prepare_predictor_frame(PredictorFrame & f, bool forced, bool capture) {
#ifdef QWEN3_TTS_TIMING
    using clock = std::chrono::steady_clock;
    const auto start = clock::now();
#endif
    const auto & cfg = model_.config;
    const int nodes = 15 * (128 + 128 * cfg.code_pred_layers);
    const size_t bytes = ggml_tensor_overhead() * nodes + ggml_graph_overhead_custom(nodes, false);
    f.context.reset(ggml_init({bytes, nullptr, true}));
    auto * ctx = f.context.get();
    if (!ctx) return false;
    f.graph = ggml_new_graph_custom(ctx, nodes, false);
    f.forced = forced;
    f.capture = capture;
    f.hidden = ggml_new_tensor_2d(ctx, GGML_TYPE_F32, cfg.hidden_size, 1);
    f.draws = ggml_new_tensor_1d(ctx, GGML_TYPE_F32, 15);
    ggml_set_input(f.hidden);
    ggml_set_input(f.draws);
    ggml_tensor * pos[15]{};
    ggml_tensor * last = nullptr;
    for (int i = 0; i < 15; ++i) {
        pos[i] = ggml_new_tensor_1d(ctx, GGML_TYPE_I32, i ? 1 : 2);
        ggml_set_input(pos[i]);
        ggml_set_output(pos[i]);
        if (i == 0 || forced) {
            f.codes[i] = ggml_new_tensor_1d(ctx, GGML_TYPE_I32, 1);
            ggml_set_input(f.codes[i]);
        } else {
            // The second integer is an error flag. Even on failure the first
            // integer is safe to pass to get_rows until the host can check it.
            f.codes[i] = ggml_view_1d(ctx, last, 1, 0);
        }
        f.scores[i] = build_predictor_head(ctx, f.graph, i, f.codes[i], f.hidden, pos[i], true);
        if (capture) ggml_set_output(f.scores[i]);
        last = ggml_backend_vk_tts_sample(ctx, f.scores[i], f.draws, i);
        if (!last) return false;
        ggml_build_forward_expand(f.graph, last);
        f.result = i ? ggml_concat(ctx, f.result, last, 0) : last;
    }
    ggml_set_output(f.result);
    ggml_set_name(f.result, "tts.frame");
    ggml_build_forward_expand(f.graph, f.result);
    // Never let the scheduler split a sampling chain across CPU and Vulkan.
    for (int i = 0; i < ggml_graph_n_nodes(f.graph); ++i) {
        auto * node = ggml_graph_node(f.graph, i);
        if (!ggml_backend_supports_op(state_.backend, node)) {
            fprintf(stderr, "  Predictor frame: unsupported %s\n", ggml_op_desc(node));
            if (!forced && !capture) disable_vk_frame(vk_graph_key_, "frame");
            return false;
        }
    }
#ifdef QWEN3_TTS_TIMING
    const auto alloc_start = clock::now();
    if (timing_) timing_->t_code_pred_graph_build_ms +=
        std::chrono::duration<double, std::milli>(alloc_start - start).count();
#endif
    f.allocator.reset(ggml_gallocr_new(ggml_backend_get_default_buffer_type(state_.backend)));
    if (!f.allocator || !ggml_gallocr_alloc_graph(f.allocator.get(), f.graph)) return false;
    for (int i = 0; i < 15; ++i) {
        const int32_t positions[2] = {i ? i + 1 : 0, 1};
        ggml_backend_tensor_set(pos[i], positions, 0, ggml_nbytes(pos[i]));
    }
#ifdef QWEN3_TTS_TIMING
    if (timing_) timing_->t_code_pred_graph_alloc_ms +=
        std::chrono::duration<double, std::milli>(clock::now() - alloc_start).count();
#endif
    fprintf(stderr, "  Predictor frame: Vulkan, %d nodes, %zu bytes\n", ggml_graph_n_nodes(f.graph),
            ggml_gallocr_get_buffer_size(f.allocator.get(), 0));
    return true;
}

TTSTransformer::FrameResult TTSTransformer::run_predictor_frame(
        const float * hidden, int32_t cb0, std::vector<int32_t> & output,
        const int32_t * forced, std::vector<float> * scores) {
    if (!predictor_frame_ || predictor_frame_->forced != bool(forced) || predictor_frame_->capture != bool(scores)) {
        auto frame = std::make_unique<PredictorFrame>();
        if (!prepare_predictor_frame(*frame, forced != nullptr, scores != nullptr)) return FrameResult::Fallback;
        predictor_frame_ = std::move(frame);
    }
    const auto & f = *predictor_frame_;
#ifdef QWEN3_TTS_TIMING
    using clock = std::chrono::steady_clock;
    const auto start = clock::now();
#endif
    auto next_rng = rng_;
    std::array<float, 15> draws{};
    if (!forced) {
        for (float & u : draws) {
            u = std::min(float(std::generate_canonical<double, 53>(next_rng)), std::nextafter(1.0f, 0.0f));
        }
    }
    ggml_backend_tensor_set(f.hidden, hidden, 0, ggml_nbytes(f.hidden));
    ggml_backend_tensor_set(f.draws, draws.data(), 0, sizeof(draws));
    ggml_backend_tensor_set(f.codes[0], &cb0, 0, sizeof(cb0));
    if (forced) {
        for (int i = 1; i < 15; ++i) ggml_backend_tensor_set(f.codes[i], forced+i-1, 0, sizeof(int32_t));
    }
#ifdef QWEN3_TTS_TIMING
    const auto ready = clock::now();
#endif
    const auto status = ggml_backend_graph_compute_async(state_.backend, f.graph);
#ifdef QWEN3_TTS_TIMING
    const auto submitted = clock::now();
#endif
    ggml_backend_synchronize(state_.backend);
    if (status != GGML_STATUS_SUCCESS) {
        // A failed submission may leave the device unusable. Do not replay it.
        backend_failed_ = true;
        error_msg_ = std::string("Predictor frame computation failed: ") + ggml_status_to_string(status);
        return FrameResult::BackendError;
    }
#ifdef QWEN3_TTS_TIMING
    const auto done = clock::now();
#endif
    std::array<int32_t, 30> result;
    ggml_backend_tensor_get(f.result, result.data(), 0, sizeof(result));
    for (int i = 0; i < 15; ++i) {
        if (result[2*i+1] || result[2*i] < 0 || result[2*i] >= model_.config.code_pred_vocab_size) {
            // Recheck on independent data. A bad input or a transient fault
            // must not turn a previously healthy device into a persistent veto.
            if (!forced && !scores) {
                const auto check = recheck_vk_sampling(state_.backend, vk_graph_key_);
                if (check == VulkanCheck::BackendError) {
                    backend_failed_ = true;
                    error_msg_ = "Vulkan submission failed while checking predictor output";
                    return FrameResult::BackendError;
                }
            }
            return FrameResult::Fallback;
        }
    }
    if (scores) scores->resize(15 * model_.config.code_pred_vocab_size);
    for (int i = 0; i < 15; ++i) {
        output[i] = forced ? forced[i] : result[2*i];
        if (scores) ggml_backend_tensor_get(f.scores[i], scores->data() + i * model_.config.code_pred_vocab_size,
                                            0, ggml_nbytes(f.scores[i]));
    }
    rng_ = next_rng;
#ifdef QWEN3_TTS_TIMING
    if (timing_) {
        using ms = std::chrono::duration<double, std::milli>;
        timing_->t_frame_submit_ms += ms(submitted - ready).count();
        timing_->t_frame_wait_ms += ms(done - submitted).count();
        timing_->t_code_pred_compute_ms += ms(done - ready).count();
        timing_->t_code_pred_data_ms += ms(ready - start).count() + ms(clock::now() - done).count();
    }
#endif
    return FrameResult::Success;
}
#endif

bool TTSTransformer::forward_prefill(const float * prefill_embd, int32_t n_tokens,
                                     int32_t n_past, std::vector<float> & output,
                                     std::vector<float> * logits_out, bool last_only) {
    if (!model_.ctx) {
        error_msg_ = "Model not loaded";
        return false;
    }
    if (!prefill_embd) {
        error_msg_ = "prefill_embd is null";
        return false;
    }
    if (n_tokens <= 0) {
        error_msg_ = "n_tokens must be > 0";
        return false;
    }

    if (state_.cache.n_ctx == 0) {
        const int32_t min_ctx = std::max<int32_t>(256, n_past + n_tokens + 16);
        if (!init_kv_cache(min_ctx)) {
            return false;
        }
    }

    if (n_past + n_tokens > state_.cache.n_ctx) {
        error_msg_ = "Context length exceeded";
        return false;
    }

#ifdef QWEN3_TTS_TIMING
    using clk = std::chrono::high_resolution_clock;
    auto t0 = clk::now(), t1 = t0;
#endif

#ifdef QWEN3_TTS_TIMING
    t0 = clk::now();
#endif
    struct ggml_cgraph * gf = build_prefill_forward_graph(n_tokens, n_past);
#ifdef QWEN3_TTS_TIMING
    t1 = clk::now();
    if (timing_) timing_->t_prefill_graph_build_ms += std::chrono::duration<double, std::milli>(t1 - t0).count();
#endif

#ifdef QWEN3_TTS_TIMING
    t0 = clk::now();
#endif
    if (!ggml_backend_sched_alloc_graph(state_.sched, gf)) {
        error_msg_ = "Failed to allocate graph";
        return false;
    }
#ifdef QWEN3_TTS_TIMING
    t1 = clk::now();
    if (timing_) timing_->t_prefill_graph_alloc_ms += std::chrono::duration<double, std::milli>(t1 - t0).count();
#endif

#ifdef QWEN3_TTS_TIMING
    t0 = clk::now();
#endif
    struct ggml_tensor * inp_prefill = ggml_graph_get_tensor(gf, "inp_prefill_embd");
    auto * inp_pos = ggml_graph_get_tensor(gf, "inp_pos");
    if (!inp_prefill || !inp_pos) {
        error_msg_ = "Missing Talker prefill input";
        ggml_backend_sched_reset(state_.sched);
        return false;
    }
    ggml_backend_tensor_set(inp_prefill, prefill_embd, 0,
                            size_t(n_tokens) * model_.config.hidden_size * sizeof(float));
    std::vector<int32_t> positions(n_tokens);
    std::iota(positions.begin(), positions.end(), n_past);
    ggml_backend_tensor_set(inp_pos, positions.data(), 0, n_tokens * sizeof(int32_t));
#ifdef QWEN3_TTS_TIMING
    t1 = clk::now();
    if (timing_) timing_->t_prefill_data_ms += std::chrono::duration<double, std::milli>(t1 - t0).count();
#endif

#ifdef QWEN3_TTS_TIMING
    t0 = clk::now();
#endif
    if (ggml_backend_sched_graph_compute(state_.sched, gf) != GGML_STATUS_SUCCESS) {
        backend_failed_ = true;
        error_msg_ = "Failed to compute graph";
        ggml_backend_sched_reset(state_.sched);
        return false;
    }
#ifdef QWEN3_TTS_TIMING
    t1 = clk::now();
    if (timing_) timing_->t_prefill_compute_ms += std::chrono::duration<double, std::milli>(t1 - t0).count();
#endif

    struct ggml_tensor * hidden = ggml_graph_get_tensor(gf, "hidden_states");
    if (!hidden) {
        error_msg_ = "Failed to find hidden_states tensor";
        ggml_backend_sched_reset(state_.sched);
        return false;
    }

#ifdef QWEN3_TTS_TIMING
    t0 = clk::now();
#endif
    const size_t width = model_.config.hidden_size;
    const size_t first = last_only ? n_tokens - 1 : 0;
    output.resize((n_tokens - first) * width);
    ggml_backend_tensor_get(hidden, output.data(), first * width * sizeof(float), output.size() * sizeof(float));
    if (&output != &last_hidden_) {
        last_hidden_.assign(output.end() - width, output.end());
    }

    if (logits_out) {
        struct ggml_tensor * logits = ggml_graph_get_tensor(gf, "logits");
        if (!logits) {
            error_msg_ = "Failed to find logits tensor";
            ggml_backend_sched_reset(state_.sched);
            return false;
        }

        logits_out->resize(model_.config.codec_vocab_size);
        ggml_backend_tensor_get(logits, logits_out->data(),
                                0,
                                model_.config.codec_vocab_size * sizeof(float));
    }

    state_.cache.n_used = n_past + n_tokens;

    ggml_backend_sched_reset(state_.sched);
#ifdef QWEN3_TTS_TIMING
    t1 = clk::now();
    if (timing_) timing_->t_prefill_data_ms += std::chrono::duration<double, std::milli>(t1 - t0).count();
#endif

    return true;
}

bool TTSTransformer::forward_step_fused(const int32_t * frame_codes, const float * trailing_row,
                                        int32_t n_past, std::vector<float> & output) {
    if (!model_.ctx) {
        error_msg_ = "Model not loaded";
        return false;
    }
    if (!frame_codes || !trailing_row) {
        error_msg_ = "frame_codes/trailing_row is null";
        return false;
    }

    if (state_.cache.n_ctx == 0) {
        const int32_t min_ctx = std::max<int32_t>(256, n_past + 1 + 16);
        if (!init_kv_cache(min_ctx)) {
            return false;
        }
    }

    if (n_past + 1 > state_.cache.n_ctx) {
        error_msg_ = "Context length exceeded";
        return false;
    }

#ifdef QWEN3_TTS_TIMING
    using clk = std::chrono::high_resolution_clock;
    auto t0 = clk::now(), t1 = t0;
    t0 = clk::now();
#endif
    struct ggml_cgraph * gf = build_step_graph(n_past);
#ifdef QWEN3_TTS_TIMING
    t1 = clk::now();
    if (timing_) timing_->t_talker_graph_build_ms += std::chrono::duration<double, std::milli>(t1 - t0).count();
    t0 = clk::now();
#endif
    // The KV offsets and lengths vary per position. Reuse the allocation
    // plan, but keep exact tensor views rather than padding or caching KV.
    bool direct = false;
#ifdef GGML_USE_VULKAN
    if (step_workspace_) {
        direct = true;
        for (int i = 0; i < ggml_graph_n_nodes(gf); ++i) {
            if (!ggml_backend_supports_op(state_.backend, ggml_graph_node(gf, i))) {
                direct = false;
                break;
            }
        }
        if (!direct || !ggml_gallocr_alloc_graph(step_workspace_->allocator.get(), gf)) {
            if (!direct) disable_vk_frame(vk_graph_key_, "step");
            fprintf(stderr, "  Vulkan Talker workspace unavailable (%s), using scheduler\n",
                    direct ? "allocation" : "unsupported node");
            direct_talker_ = false;
            step_workspace_.reset();
            gf = build_step_graph(n_past);
            direct = false;
        }
    }
#endif
    if (!direct && !ggml_backend_sched_alloc_graph(state_.sched, gf)) {
        error_msg_ = "Failed to allocate graph";
        return false;
    }
#ifdef QWEN3_TTS_TIMING
    t1 = clk::now();
    if (timing_) timing_->t_talker_graph_alloc_ms += std::chrono::duration<double, std::milli>(t1 - t0).count();
    t0 = clk::now();
#endif

    auto * inp_codes = ggml_graph_get_tensor(gf, "inp_codes");
    auto * inp_trailing = ggml_graph_get_tensor(gf, "inp_trailing");
    auto * inp_pos = ggml_graph_get_tensor(gf, "inp_pos");
    if (!inp_codes || !inp_trailing || !inp_pos) {
        error_msg_ = "Missing Talker step input";
        ggml_backend_sched_reset(state_.sched);
        return false;
    }
#ifdef GGML_USE_VULKAN
    if (step_workspace_) {
        auto & padded = step_workspace_->codes;
        const size_t stride = padded.size() / model_.config.n_codebooks;
        for (int i = 0; i < model_.config.n_codebooks; ++i) padded[i * stride] = frame_codes[i];
        frame_codes = padded.data();
    }
#endif
    ggml_backend_tensor_set(inp_codes, frame_codes, 0, ggml_nbytes(inp_codes));
    ggml_backend_tensor_set(inp_trailing, trailing_row, 0, model_.config.hidden_size * sizeof(float));
    ggml_backend_tensor_set(inp_pos, &n_past, 0, sizeof(n_past));
#ifdef QWEN3_TTS_TIMING
    t1 = clk::now();
    if (timing_) timing_->t_talker_data_ms += std::chrono::duration<double, std::milli>(t1 - t0).count();
    t0 = clk::now();
#endif

    const auto status = direct ? ggml_backend_graph_compute(state_.backend, gf)
                               : ggml_backend_sched_graph_compute(state_.sched, gf);
    if (status != GGML_STATUS_SUCCESS) {
        backend_failed_ = true;
        error_msg_ = "Failed to compute graph";
        ggml_backend_sched_reset(state_.sched);
        return false;
    }
#ifdef QWEN3_TTS_TIMING
    t1 = clk::now();
    if (timing_) timing_->t_talker_compute_ms += std::chrono::duration<double, std::milli>(t1 - t0).count();
    t0 = clk::now();
#endif
#ifdef GGML_USE_VULKAN
    if (direct && !step_workspace_->reported) {
        step_workspace_->reported = true;
        if (std::getenv("QWEN3_TTS_BENCH_TIMING")) fprintf(stderr, "BENCH_VK_PATH talker=workspace\n");
    }
#endif

    struct ggml_tensor * hidden = ggml_graph_get_tensor(gf, "hidden_states");
    auto * logits = ggml_graph_get_tensor(gf, "logits");
    if (!hidden || !logits) {
        error_msg_ = "Missing Talker step output";
        ggml_backend_sched_reset(state_.sched);
        return false;
    }
    last_hidden_.resize(model_.config.hidden_size);
    ggml_backend_tensor_get(hidden, last_hidden_.data(), 0, last_hidden_.size() * sizeof(float));

    output.resize(model_.config.codec_vocab_size);
    ggml_backend_tensor_get(logits, output.data(), 0, output.size() * sizeof(float));

    state_.cache.n_used = n_past + 1;

    ggml_backend_sched_reset(state_.sched);
#ifdef QWEN3_TTS_TIMING
    t1 = clk::now();
    if (timing_) timing_->t_talker_data_ms += std::chrono::duration<double, std::milli>(t1 - t0).count();
#endif

    return true;
}

bool TTSTransformer::get_hidden_states(std::vector<float> & hidden) const {
    if (last_hidden_.empty()) {
        return false;
    }
    hidden = last_hidden_;
    return true;
}

bool TTSTransformer::predict_codes_autoregressive_coreml(const float * hidden,
                                                         int32_t codebook_0_token,
                                                         std::vector<int32_t> & output,
                                                         float temperature,
                                                         int32_t top_k) {
    if (!use_coreml_code_predictor_ || !coreml_code_predictor_.is_loaded()) {
        error_msg_ = "CoreML code predictor is not loaded";
        return false;
    }

    const auto & cfg = model_.config;
    const int32_t n_steps = cfg.n_codebooks - 1;

    output.resize(n_steps);
    std::vector<float> logits_data(cfg.code_pred_vocab_size);
    std::vector<float> seq_embd((size_t)16 * cfg.hidden_size, 0.0f);

#ifdef QWEN3_TTS_TIMING
    using clk = std::chrono::high_resolution_clock;
    auto t0 = clk::now(), t1 = t0;
#endif

    memcpy(seq_embd.data(), hidden, (size_t)cfg.hidden_size * sizeof(float));
    if (!lookup_single_embedding_row(model_.codec_embd, codebook_0_token,
                                     seq_embd.data() + cfg.hidden_size)) {
        return false;
    }

#ifdef QWEN3_TTS_TIMING
    t1 = clk::now();
    if (timing_) timing_->t_code_pred_init_ms += std::chrono::duration<double, std::milli>(t1 - t0).count();
#endif

    for (int32_t step = 0; step < n_steps; ++step) {
        if (step > 0) {
            float * dst = seq_embd.data() + (size_t)(step + 1) * cfg.hidden_size;
            if (!lookup_single_embedding_row(model_.code_pred_embd[step - 1], output[step - 1], dst)) {
                return false;
            }
        }

#ifdef QWEN3_TTS_TIMING
        t0 = clk::now();
#endif
        if (!coreml_code_predictor_.predict_step(step, seq_embd.data(), step + 2, cfg.hidden_size, logits_data)) {
            error_msg_ = "CoreML predictor step failed: " + coreml_code_predictor_.get_error();
            return false;
        }
#ifdef QWEN3_TTS_TIMING
        t1 = clk::now();
        const double dt_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
        if (timing_) timing_->t_code_pred_compute_ms += dt_ms;
        if (timing_) timing_->t_code_pred_coreml_ms += dt_ms;
#endif

        if ((int32_t)logits_data.size() != cfg.code_pred_vocab_size) {
            error_msg_ = "CoreML predictor returned unexpected logits size";
            return false;
        }
        output[step] = sample_logits(logits_data, temperature, top_k, sampling_scratch_, rng_);

#ifdef QWEN3_TTS_TIMING
        if (timing_) {
            if (step == 0) {
                timing_->t_code_pred_prefill_ms += dt_ms;
            } else {
                timing_->t_code_pred_steps_ms += dt_ms;
            }
        }
#endif
    }

    return true;
}

bool TTSTransformer::predict_codes_autoregressive(const float * hidden, int32_t codebook_0_token,
                                                   std::vector<int32_t> & output,
                                                   float temperature, int32_t top_k,
                                                   const int32_t * forced_codes,
                                                   std::vector<float> * step_logits) {
    if (!model_.ctx) {
        error_msg_ = "Model not loaded";
        return false;
    }

    const auto & cfg = model_.config;

#ifdef QWEN3_TTS_TIMING
    using clk = std::chrono::high_resolution_clock;
    auto t0 = clk::now(), t1 = t0;
#endif

    if (!hidden || codebook_0_token < 0 || codebook_0_token >= cfg.code_pred_vocab_size ||
        cfg.n_codebooks != 16 || cfg.code_pred_vocab_size != 2048) {
        error_msg_ = "Invalid predictor input";
        return false;
    }
    if (forced_codes || step_logits) {
        if (skip_ggml_code_pred_layers_ || (forced_codes &&
            std::any_of(forced_codes, forced_codes + 15, [&](int32_t id) {
                return id < 0 || id >= cfg.code_pred_vocab_size;
            }))) {
            error_msg_ = "Invalid predictor prefix or missing GGML predictor weights";
            return false;
        }
        if (step_logits) step_logits->clear();
    } else if (use_coreml_code_predictor_ && coreml_code_predictor_.is_loaded()) {
        if (predict_codes_autoregressive_coreml(hidden, codebook_0_token, output, temperature, top_k)) {
            return true;
        }
        if (skip_ggml_code_pred_layers_) {
            return false;
        }
        fprintf(stderr, "  CoreML code predictor failed, falling back to GGML: %s\n", error_msg_.c_str());
        use_coreml_code_predictor_ = false;
    }

    if (state_.code_pred_cache.n_ctx < 16) {
        predictor_graphs_.reset();
#ifdef GGML_USE_VULKAN
        predictor_frame_.reset();
#endif
        if (!allocate_cache(state_.code_pred_cache, 16, cfg.code_pred_layers)) {
            return false;
        }
    }
    state_.code_pred_cache.n_used = 0;
    output.resize(15);
#ifdef GGML_USE_VULKAN
    if (device_sampling_ && (forced_codes || is_default_sampling(temperature, top_k))) {
        const auto result = run_predictor_frame(hidden, codebook_0_token, output, forced_codes, step_logits);
        if (result != FrameResult::Fallback) return result == FrameResult::Success;
        // The predictor always starts by overwriting positions 0 and 1.
        // Each subsequent position is written before it is read.
        predictor_frame_.reset();
        device_sampling_ = false;
        fprintf(stderr, "  Predictor frame unavailable, using per-head sampling\n");
    }
#endif
    if (!predictor_graphs_) predictor_graphs_ = std::make_unique<PredictorGraph[]>(15);
    predictor_logits_.resize(cfg.code_pred_vocab_size);
    if (step_logits) step_logits->reserve(15 * predictor_logits_.size());
#ifdef QWEN3_TTS_TIMING
    if (timing_) timing_->t_code_pred_init_ms += std::chrono::duration<double, std::milli>(clk::now() - t0).count();
#endif

    // The first head consumes [talker hidden, CB0]. The remaining heads
    // each append one code to this frame's KV cache, never to the Talker.
    for (int step = 0; step < 15; ++step) {
#ifdef QWEN3_TTS_TIMING
        const auto start = clk::now();
        t0 = start;
        auto account = [&](double tts_timing::* field, double tts_timing::Head::* phase) {
            t1 = clk::now();
            if (timing_) {
                auto elapsed = std::chrono::duration<double, std::milli>(t1 - t0).count();
                timing_->*field += elapsed;
                timing_->heads[step].*phase += elapsed;
            }
            t0 = t1;
        };
#endif
        auto & head = predictor_graphs_[step];
        if (!head.graph && !prepare_predictor_graph(step, head)) {
            predictor_graphs_.reset();
            return false;
        }
#ifdef QWEN3_TTS_TIMING
        t0 = clk::now();
#endif
        const int32_t code = step == 0 ? codebook_0_token : output[step - 1];
        ggml_backend_tensor_set(head.code, &code, 0, sizeof(code));
        if (step == 0) {
            ggml_backend_tensor_set(head.hidden, hidden, 0, cfg.hidden_size * sizeof(float));
        }
#ifdef QWEN3_TTS_TIMING
        account(&tts_timing::t_code_pred_data_ms, &tts_timing::Head::input);
#endif
        auto * scheduler = head.scheduler.get();
        if (ggml_backend_sched_graph_compute_async(scheduler, head.graph) != GGML_STATUS_SUCCESS) {
            backend_failed_ = true;
            ggml_backend_sched_synchronize(scheduler);
            error_msg_ = "Failed to compute code predictor graph";
            predictor_graphs_.reset();
            return false;
        }
#ifdef QWEN3_TTS_TIMING
        account(&tts_timing::t_code_pred_compute_ms, &tts_timing::Head::submit);
#endif
        ggml_backend_sched_synchronize(scheduler);
#ifdef QWEN3_TTS_TIMING
        account(&tts_timing::t_code_pred_compute_ms, &tts_timing::Head::wait);
#endif
        ggml_backend_tensor_get(head.logits, predictor_logits_.data(), 0, ggml_nbytes(head.logits));
        if (!std::all_of(predictor_logits_.begin(), predictor_logits_.end(), [](float v) { return std::isfinite(v); })) {
            error_msg_ = "Non-finite predictor scores";
            return false;
        }
#ifdef QWEN3_TTS_TIMING
        account(&tts_timing::t_code_pred_data_ms, &tts_timing::Head::read);
#endif
        if (step_logits) {
            step_logits->insert(step_logits->end(), predictor_logits_.begin(), predictor_logits_.end());
        }
        output[step] = forced_codes ? forced_codes[step] :
            sample_logits(predictor_logits_, temperature, top_k, sampling_scratch_, rng_);
#ifdef QWEN3_TTS_TIMING
        account(&tts_timing::t_code_pred_data_ms, &tts_timing::Head::sample);
        if (timing_) {
            auto & elapsed = step == 0 ? timing_->t_code_pred_prefill_ms : timing_->t_code_pred_steps_ms;
            elapsed += std::chrono::duration<double, std::milli>(t1 - start).count();
        }
#endif
    }
    return true;
}

bool TTSTransformer::generate(const int32_t * text_tokens, int32_t n_tokens,
                               const float * speaker_embd, int32_t max_len,
                               std::vector<int32_t> & output,
                               int32_t language_id,
                               float repetition_penalty,
                               float temperature,
                               int32_t top_k,
                               const std::function<void(int, int)> & progress) {
#ifdef QWEN3_TTS_TIMING
    using clk = std::chrono::high_resolution_clock;
    tts_timing timing = {};
    auto t_gen_start = clk::now();
    auto t0 = t_gen_start, t1 = t_gen_start;
    timing_ = &timing;
    struct ResetTiming {
        tts_timing * & active;
        ~ResetTiming() { active = nullptr; }
    } reset_timing{timing_};
#endif

    if (!model_.ctx) {
        error_msg_ = "Model not loaded";
        return false;
    }
    if (!text_tokens) {
        error_msg_ = "text_tokens is null";
        return false;
    }
    if (n_tokens < 4) {
        error_msg_ = "Need at least 4 text tokens for generation";
        return false;
    }
    if (max_len <= 0) {
        output.clear();
        return true;
    }

    const auto & cfg = model_.config;

    std::vector<float> prefill_embd;
    std::vector<float> trailing_text_hidden;
    std::vector<float> tts_pad_embed;

#ifdef QWEN3_TTS_TIMING
    t0 = clk::now();
#endif
    if (!build_prefill_graph(text_tokens, n_tokens, speaker_embd, language_id,
                             prefill_embd, trailing_text_hidden, tts_pad_embed)) {
        return false;
    }
#ifdef QWEN3_TTS_TIMING
    t1 = clk::now();
    timing.t_prefill_build_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
#endif

    const int32_t prefill_len = (int32_t)(prefill_embd.size() / cfg.hidden_size);
    const int32_t trailing_len = (int32_t)(trailing_text_hidden.size() / cfg.hidden_size);

    const int32_t required_ctx = prefill_len + max_len + 8;
    if (state_.cache.n_ctx < required_ctx || state_.cache.n_ctx > std::max<int32_t>(required_ctx * 2, 512)) {
        if (!init_kv_cache(required_ctx)) {
            return false;
        }
    }
    state_.cache.n_used = 0;

    std::vector<float> logits;

#ifdef QWEN3_TTS_TIMING
    t0 = clk::now();
#endif
    if (!forward_prefill(prefill_embd.data(), prefill_len, 0, last_hidden_, &logits, true)) {
        return false;
    }
#ifdef QWEN3_TTS_TIMING
    t1 = clk::now();
    timing.t_prefill_forward_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
#endif

    output.clear();
    output.reserve(max_len * cfg.n_codebooks);

    int32_t n_past = prefill_len;
    std::vector<int32_t> frame_codes(cfg.n_codebooks);
    std::unordered_set<int32_t> generated_cb0_tokens;

    std::vector<int32_t> codes_1_15;

    for (int frame = 0; frame < max_len; ++frame) {
        suppress_special_tokens(logits, cfg.codec_eos_id, frame);

        // Repetition penalty (HuggingFace style) on previously generated CB0 tokens
        if (repetition_penalty != 1.0f) {
            for (int32_t tok : generated_cb0_tokens) {
                if (tok >= 0 && tok < cfg.codec_vocab_size) {
                    if (logits[tok] > 0.0f) {
                        logits[tok] /= repetition_penalty;
                    } else {
                        logits[tok] *= repetition_penalty;
                    }
                }
            }
        }

        const int32_t next_token = sample_logits(logits, temperature, top_k, sampling_scratch_, rng_);
        if (next_token == cfg.codec_eos_id) {
            break;
        }

        frame_codes[0] = next_token;
        generated_cb0_tokens.insert(next_token);

#ifdef QWEN3_TTS_TIMING
        t0 = clk::now();
#endif
        if (!predict_codes_autoregressive(last_hidden_.data(), frame_codes[0], codes_1_15, temperature, top_k)) {
            return false;
        }
#ifdef QWEN3_TTS_TIMING
        t1 = clk::now();
        timing.t_code_pred_ms += std::chrono::duration<double, std::milli>(t1 - t0).count();
#endif

        std::copy(codes_1_15.begin(), codes_1_15.end(), frame_codes.begin() + 1);
        output.insert(output.end(), frame_codes.begin(), frame_codes.end());
        if (progress) progress(frame + 1, max_len);

#ifdef QWEN3_TTS_TIMING
        timing.n_frames = frame + 1;
#endif

        if (frame + 1 >= max_len) {
            break;
        }

        // frame_codes[0..n_codebooks-1] + the trailing row are summed
        // on-device by forward_step_fused's fused_embed graph (get_rows +
        // add), instead of doing n_codebooks separate embedding-table
        // reads back to the host and summing them here.
        const float * trailing_row = (frame < trailing_len)
            ? trailing_text_hidden.data() + (size_t)frame * cfg.hidden_size
            : tts_pad_embed.data();

#ifdef QWEN3_TTS_TIMING
        t0 = clk::now();
#endif
        if (!forward_step_fused(frame_codes.data(), trailing_row, n_past, logits)) {
            return false;
        }
#ifdef QWEN3_TTS_TIMING
        t1 = clk::now();
        timing.t_talker_forward_ms += std::chrono::duration<double, std::milli>(t1 - t0).count();
#endif

        n_past++;
    }

#ifdef QWEN3_TTS_TIMING
    timing.t_generate_total_ms = std::chrono::duration<double, std::milli>(clk::now() - t_gen_start).count();
    const auto & t = timing;
    int nf = t.n_frames;
    fprintf(stderr, "\n=== Detailed Generation Timing (%d frames) ===\n", nf);
    fprintf(stderr, "\n  Prefill:\n");
    fprintf(stderr, "    Build graph:      %8.1f ms\n", t.t_prefill_build_ms);
    fprintf(stderr, "    Forward total:    %8.1f ms\n", t.t_prefill_forward_ms);
    fprintf(stderr, "      Graph build:    %8.1f ms\n", t.t_prefill_graph_build_ms);
    fprintf(stderr, "      Graph alloc:    %8.1f ms\n", t.t_prefill_graph_alloc_ms);
    fprintf(stderr, "      Compute:        %8.1f ms\n", t.t_prefill_compute_ms);
    fprintf(stderr, "      Data I/O:       %8.1f ms\n", t.t_prefill_data_ms);
    fprintf(stderr, "\n  Talker forward_step (total / per-frame):\n");
    fprintf(stderr, "    Total:            %8.1f ms   (%.1f ms/frame)\n", t.t_talker_forward_ms, nf > 0 ? t.t_talker_forward_ms / nf : 0.0);
    fprintf(stderr, "      Graph build:    %8.1f ms   (%.1f ms/frame)\n", t.t_talker_graph_build_ms, nf > 0 ? t.t_talker_graph_build_ms / nf : 0.0);
    fprintf(stderr, "      Graph alloc:    %8.1f ms   (%.1f ms/frame)\n", t.t_talker_graph_alloc_ms, nf > 0 ? t.t_talker_graph_alloc_ms / nf : 0.0);
    fprintf(stderr, "      Compute:        %8.1f ms   (%.1f ms/frame)\n", t.t_talker_compute_ms, nf > 0 ? t.t_talker_compute_ms / nf : 0.0);
    fprintf(stderr, "      Data I/O:       %8.1f ms   (%.1f ms/frame)\n", t.t_talker_data_ms, nf > 0 ? t.t_talker_data_ms / nf : 0.0);
    fprintf(stderr, "\n  Code predictor (total / per-frame):\n");
    fprintf(stderr, "    Backend:          %s\n", use_coreml_code_predictor_ ? "CoreML (CPU+NE)" : "GGML");
    if (use_coreml_code_predictor_ && !coreml_code_predictor_path_.empty()) {
        fprintf(stderr, "    CoreML model:     %s\n", coreml_code_predictor_path_.c_str());
    }
    fprintf(stderr, "    Total:            %8.1f ms   (%.1f ms/frame)\n", t.t_code_pred_ms, nf > 0 ? t.t_code_pred_ms / nf : 0.0);
    fprintf(stderr, "      Init/KV/embed:  %8.1f ms   (%.1f ms/frame)\n", t.t_code_pred_init_ms, nf > 0 ? t.t_code_pred_init_ms / nf : 0.0);
    if (t.t_frame_submit_ms || t.t_frame_wait_ms) {
        fprintf(stderr, "      Vulkan frame:   submit %.2f ms, wait %.2f ms\n", t.t_frame_submit_ms, t.t_frame_wait_ms);
    } else {
        fprintf(stderr, "      Prefill (2tok): %8.1f ms   (%.1f ms/frame)\n", t.t_code_pred_prefill_ms, nf > 0 ? t.t_code_pred_prefill_ms / nf : 0.0);
        fprintf(stderr, "      Steps (14):     %8.1f ms   (%.1f ms/frame)\n", t.t_code_pred_steps_ms, nf > 0 ? t.t_code_pred_steps_ms / nf : 0.0);
    }
    fprintf(stderr, "      Graph build:    %8.1f ms   (%.1f ms/frame)\n", t.t_code_pred_graph_build_ms, nf > 0 ? t.t_code_pred_graph_build_ms / nf : 0.0);
    fprintf(stderr, "      Graph alloc:    %8.1f ms   (%.1f ms/frame)\n", t.t_code_pred_graph_alloc_ms, nf > 0 ? t.t_code_pred_graph_alloc_ms / nf : 0.0);
    fprintf(stderr, "      Compute:        %8.1f ms   (%.1f ms/frame)\n", t.t_code_pred_compute_ms, nf > 0 ? t.t_code_pred_compute_ms / nf : 0.0);
    fprintf(stderr, "      Data I/O:       %8.1f ms   (%.1f ms/frame)\n", t.t_code_pred_data_ms, nf > 0 ? t.t_code_pred_data_ms / nf : 0.0);
    fprintf(stderr, "      CoreML total:   %8.1f ms   (%.1f ms/frame)\n", t.t_code_pred_coreml_ms, nf > 0 ? t.t_code_pred_coreml_ms / nf : 0.0);
    if (nf > 0 && predictor_graphs_) {
        for (int i = 0; i < 15; ++i) {
            const auto & h = t.heads[i];
            fprintf(stderr, "BENCH_HEAD head=%d input=%.4f submit=%.4f wait=%.4f read=%.4f sample=%.4f ms/frame\n",
                    i+1, h.input/nf, h.submit/nf, h.wait/nf, h.read/nf, h.sample/nf);
        }
    }
    fprintf(stderr, "\n  Embed lookups:      %8.1f ms   (%.1f ms/frame)\n", t.t_embed_lookup_ms, nf > 0 ? t.t_embed_lookup_ms / nf : 0.0);
    double accounted = t.t_prefill_build_ms + t.t_prefill_forward_ms + t.t_talker_forward_ms + t.t_code_pred_ms + t.t_embed_lookup_ms;
    fprintf(stderr, "  Other/overhead:     %8.1f ms\n", t.t_generate_total_ms - accounted);
    fprintf(stderr, "  ─────────────────────────────────────────\n");
    fprintf(stderr, "  Total generate:     %8.1f ms\n", t.t_generate_total_ms);
    if (nf > 0) {
        fprintf(stderr, "  Throughput:         %8.1f ms/frame (%.1f frames/s)\n",
                t.t_generate_total_ms / nf, 1000.0 * nf / t.t_generate_total_ms);
    }
#endif

    return true;
}

void free_transformer_model(tts_transformer_model & model) {
    free_ggml_resources(model.ctx, model.buffer);
    model = {};
}

void free_tts_kv_cache(tts_kv_cache & cache) {
    free_ggml_resources(cache.ctx, cache.buffer);
    cache = {};
}

} // namespace qwen3_tts
