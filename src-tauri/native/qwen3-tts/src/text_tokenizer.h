#pragma once

#include "gguf.h"

#include <array>
#include <cstdint>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

namespace qwen3_tts {

struct tokenizer_config {
    int32_t vocab_size = 151936;
    int32_t pad_token_id = 151643;
    int32_t eos_token_id = 151645;  // <|im_end|>
    int32_t bos_token_id = 151644;  // <|im_start|>
};

// Qwen2 NFC normalization, pre-tokenization and byte-level BPE.
class TextTokenizer {
public:
    bool load_from_gguf(struct gguf_context * ctx);

    std::vector<int32_t> encode(const std::string & text) const;

    // <|im_start|>assistant\n{text}<|im_end|>\n<|im_start|>assistant\n
    std::vector<int32_t> encode_for_tts(const std::string & text) const;

    std::string decode(const std::vector<int32_t> & tokens) const;
    std::string decode_token(int32_t token_id) const;

    const tokenizer_config & get_config() const { return config_; }
    const std::string & get_error() const { return error_msg_; }
    bool is_loaded() const { return loaded_; }

    int32_t bos_token_id() const { return config_.bos_token_id; }
    int32_t eos_token_id() const { return config_.eos_token_id; }
    int32_t pad_token_id() const { return config_.pad_token_id; }

private:
    struct Merge {
        size_t rank;
        int32_t token_id;
    };

    tokenizer_config config_;
    std::string error_msg_;
    bool loaded_ = false;

    std::vector<std::string> id_to_token_;
    std::array<int32_t, 256> byte_ids_{};
    std::unordered_map<uint64_t, Merge> merges_;
    int32_t assistant_token_id_ = -1;

    void append_bpe(std::string_view bytes, std::vector<int32_t> & tokens) const;
};

} // namespace qwen3_tts
