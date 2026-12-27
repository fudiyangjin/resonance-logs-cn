#include "text_tokenizer.h"

#include <memory>

#ifdef _WIN32
#include <windows.h>
#include <icu.h>
#else
#include <unicode/unorm2.h>
#include <unicode/uregex.h>
#include <unicode/ustring.h>
#endif

namespace qwen3_tts {
namespace {

// PRETOKENIZE_REGEX from Transformers' tokenization_qwen2.py. Match on NFC
// text so Unicode categories are evaluated before GPT-2 byte mapping.
constexpr UChar QWEN2_PATTERN[] =
    uR"((?i:'s|'t|'re|'ve|'m|'ll|'d)|[^\r\n\p{L}\p{N}]?\p{L}+|\p{N}| ?[^\s\p{L}\p{N}]+[\r\n]*|\s*[\r\n]+|\s+(?!\S)|\s+)";

#ifdef _WIN32
// Windows 10's separate icuuc and icuin libraries require COM on the caller.
struct ComScope {
    HRESULT status = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    ~ComScope() {
        if (SUCCEEDED(status)) CoUninitialize();
    }
};
#endif

// The reversible GPT-2 byte alphabet uses U+0100 and up for non-printable bytes.
const auto BYTE_ALPHABET = [] {
    std::array<std::string, 256> result;
    unsigned next = 256;
    for (unsigned byte = 0; byte < 256; ++byte) {
        const bool printable = (byte >= 33 && byte <= 126)
            || (byte >= 161 && byte <= 172) || byte >= 174;
        const unsigned cp = printable ? byte : next++;
        if (cp < 128) {
            result[byte] = static_cast<char>(cp);
        } else {
            result[byte] = {static_cast<char>(0xc0 | (cp >> 6)),
                            static_cast<char>(0x80 | (cp & 0x3f))};
        }
    }
    return result;
}();

uint64_t pair_key(int32_t left, int32_t right) {
    return (static_cast<uint64_t>(left) << 32) | static_cast<uint32_t>(right);
}

bool normalize_nfc(const std::string & text, std::vector<UChar> & normalized) {
    if (text.size() > INT32_MAX) return false;
    const int32_t size = static_cast<int32_t>(text.size());
    std::vector<UChar> input(size);
    int32_t length = 0;
    UErrorCode status = U_ZERO_ERROR;
    u_strFromUTF8(input.data(), size, &length, text.data(), size, &status);
    const UNormalizer2 * nfc = unorm2_getNFCInstance(&status);
    if (U_FAILURE(status)) return false;

    normalized.resize(size);
    int32_t written = unorm2_normalize(nfc, input.data(), length, normalized.data(), size, &status);
    if (status == U_BUFFER_OVERFLOW_ERROR) {
        status = U_ZERO_ERROR;
        normalized.resize(written);
        written = unorm2_normalize(nfc, input.data(), length, normalized.data(), written, &status);
    }
    if (U_FAILURE(status)) return false;
    normalized.resize(written);
    return true;
}

} // namespace

bool TextTokenizer::load_from_gguf(struct gguf_context * ctx) {
    loaded_ = false;
    error_msg_.clear();
    config_ = {};
    merges_.clear();
    if (!ctx) {
        error_msg_ = "GGUF context is null";
        return false;
    }

    auto string_array = [ctx](const char * name) -> int64_t {
        const auto key = gguf_find_key(ctx, name);
        if (key < 0 || gguf_get_kv_type(ctx, key) != GGUF_TYPE_ARRAY) return -1;
        return gguf_get_arr_type(ctx, key) == GGUF_TYPE_STRING ? key : -1;
    };
    const auto tokens_key = string_array("tokenizer.ggml.tokens");
    const auto merges_key = string_array("tokenizer.ggml.merges");
    if (tokens_key < 0 || merges_key < 0 || !gguf_get_arr_n(ctx, merges_key)) {
        error_msg_ = "Missing Qwen2 vocabulary or BPE merges";
        return false;
    }
    const size_t n_vocab = gguf_get_arr_n(ctx, tokens_key);
    if (!n_vocab || n_vocab > INT32_MAX) {
        error_msg_ = "Invalid vocabulary size";
        return false;
    }

    // Resolve symbols once. Only token IDs are needed for BPE at inference time.
    config_.vocab_size = static_cast<int32_t>(n_vocab);
    id_to_token_.resize(n_vocab);
    std::unordered_map<std::string_view, int32_t> vocab;
    vocab.reserve(n_vocab);
    for (size_t i = 0; i < n_vocab; ++i) {
        id_to_token_[i] = gguf_get_arr_str(ctx, tokens_key, i);
        vocab[id_to_token_[i]] = static_cast<int32_t>(i);
    }
    for (size_t byte = 0; byte < byte_ids_.size(); ++byte) {
        auto symbol = vocab.find(BYTE_ALPHABET[byte]);
        if (symbol == vocab.end()) {
            error_msg_ = "Incomplete Qwen2 byte alphabet";
            return false;
        }
        byte_ids_[byte] = symbol->second;
    }
    auto assistant = vocab.find("assistant");
    if (assistant == vocab.end()) {
        error_msg_ = "Missing Qwen2 assistant token";
        return false;
    }
    assistant_token_id_ = assistant->second;

    const size_t count = gguf_get_arr_n(ctx, merges_key);
    merges_.reserve(count);
    for (size_t i = 0; i < count; ++i) {
        std::string pair = gguf_get_arr_str(ctx, merges_key, i);
        const auto space = pair.find(' ');
        if (space == std::string::npos) {
            error_msg_ = "Malformed BPE merge " + std::to_string(i);
            return false;
        }
        const std::string_view view(pair);
        auto left = vocab.find(view.substr(0, space));
        auto right = vocab.find(view.substr(space + 1));
        pair.erase(space, 1);
        auto merged = vocab.find(pair);
        if (left == vocab.end() || right == vocab.end() || merged == vocab.end()) {
            error_msg_ = "Unknown symbol in BPE merge " + std::to_string(i);
            return false;
        }
        merges_[pair_key(left->second, right->second)] = {i, merged->second};
    }

    auto load_special = [&](const char * name, int32_t & id) {
        const auto key = gguf_find_key(ctx, name);
        if (key >= 0) {
            if (gguf_get_kv_type(ctx, key) != GGUF_TYPE_UINT32) return false;
            id = static_cast<int32_t>(gguf_get_val_u32(ctx, key));
        }
        return id >= 0 && id < config_.vocab_size;
    };
    if (!load_special("tokenizer.ggml.bos_token_id", config_.bos_token_id)
        || !load_special("tokenizer.ggml.eos_token_id", config_.eos_token_id)
        || !load_special("tokenizer.ggml.padding_token_id", config_.pad_token_id)) {
        error_msg_ = "Invalid Qwen2 special token ID";
        return false;
    }

    loaded_ = true;
    return true;
}

void TextTokenizer::append_bpe(std::string_view bytes, std::vector<int32_t> & tokens) const {
    const size_t start = tokens.size();
    for (unsigned char byte : bytes) tokens.push_back(byte_ids_[byte]);

    // Merge every non-overlapping occurrence of the best-ranked pair in
    // this pre-token only. Compact in place, keeping previous pieces intact.
    while (tokens.size() > start + 1) {
        auto best = merges_.end();
        for (size_t i = start; i + 1 < tokens.size(); ++i) {
            auto pair = merges_.find(pair_key(tokens[i], tokens[i + 1]));
            if (pair != merges_.end()
                && (best == merges_.end() || pair->second.rank < best->second.rank)) {
                best = pair;
            }
        }
        if (best == merges_.end()) break;

        size_t write = start;
        for (size_t read = start; read < tokens.size();) {
            if (read + 1 < tokens.size() && pair_key(tokens[read], tokens[read + 1]) == best->first) {
                tokens[write++] = best->second.token_id;
                read += 2;
            } else {
                tokens[write++] = tokens[read++];
            }
        }
        tokens.resize(write);
    }
}

std::vector<int32_t> TextTokenizer::encode(const std::string & text) const {
    if (!loaded_ || text.empty()) return {};

#ifdef _WIN32
    ComScope com;
    // RPC_E_CHANGED_MODE means the caller already initialized another apartment.
    if (FAILED(com.status) && com.status != RPC_E_CHANGED_MODE) return {};
#endif
    std::vector<UChar> normalized;
    if (!normalize_nfc(text, normalized)) return {};

    // Share only the compiled pattern. Each call owns its matching state
    // and releases the matcher before the normalized text goes out of scope.
    using Regex = std::unique_ptr<URegularExpression, decltype(&uregex_close)>;
    static const Regex pattern = [] {
        UErrorCode status = U_ZERO_ERROR;
        Regex compiled(uregex_open(QWEN2_PATTERN, -1, 0, nullptr, &status), uregex_close);
        if (U_FAILURE(status)) compiled.reset();
        return compiled;
    }();
    if (!pattern) return {};
    UErrorCode status = U_ZERO_ERROR;
    Regex matcher(uregex_clone(pattern.get(), &status), uregex_close);
    if (U_FAILURE(status)) return {};
    const auto length = static_cast<int32_t>(normalized.size());
    uregex_setText(matcher.get(), normalized.data(), length, &status);

    std::vector<int32_t> tokens;
    tokens.reserve(text.size());
    std::string bytes;
    int32_t start = 0;
    while (uregex_findNext(matcher.get(), &status)) {
        if (uregex_start(matcher.get(), 0, &status) != start) return {};
        const int32_t end = uregex_end(matcher.get(), 0, &status);
        if (U_FAILURE(status) || end <= start || end - start > INT32_MAX / 3) return {};
        const int32_t capacity = 3 * (end - start);
        bytes.resize(capacity);
        int32_t written = 0;
        u_strToUTF8(bytes.data(), capacity, &written, normalized.data() + start, end - start, &status);
        if (U_FAILURE(status)) return {};
        append_bpe(std::string_view(bytes.data(), written), tokens);
        start = end;
    }
    if (U_FAILURE(status) || start != length) return {};
    return tokens;
}

std::vector<int32_t> TextTokenizer::encode_for_tts(const std::string & text) const {
    // The prompt newline can share a token with leading whitespace in the text.
    const auto body = encode("\n" + text);
    if (body.empty()) return {};

    std::vector<int32_t> tokens;
    tokens.reserve(body.size() + 7);
    tokens.insert(tokens.end(), {config_.bos_token_id, assistant_token_id_});
    tokens.insert(tokens.end(), body.begin(), body.end());
    tokens.insert(tokens.end(), {config_.eos_token_id, byte_ids_['\n'],
                                 config_.bos_token_id, assistant_token_id_, byte_ids_['\n']});
    return tokens;
}

std::string TextTokenizer::decode(const std::vector<int32_t> & tokens) const {
    std::string result;
    for (int32_t token : tokens) result += decode_token(token);
    return result;
}

std::string TextTokenizer::decode_token(int32_t token_id) const {
    if (token_id < 0 || static_cast<size_t>(token_id) >= id_to_token_.size()) return {};
    static const auto inverse = [] {
        std::unordered_map<std::string_view, char> table;
        for (size_t i = 0; i < BYTE_ALPHABET.size(); ++i) {
            table[BYTE_ALPHABET[i]] = static_cast<char>(i);
        }
        return table;
    }();

    std::string result;
    std::string_view token = id_to_token_[token_id];
    while (!token.empty()) {
        auto symbol = token.substr(0, static_cast<unsigned char>(token.front()) < 128 ? 1 : 2);
        auto byte = inverse.find(symbol);
        if (byte == inverse.end()) result.append(symbol);
        else result += byte->second;
        token.remove_prefix(symbol.size());
    }
    return result;
}

} // namespace qwen3_tts
