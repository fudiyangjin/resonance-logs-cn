#include "regression.h"
#include "text_tokenizer.h"

using namespace qwen3_tts;
using namespace regression;

static void test(const Fixtures & f) {
    GGUFLoader loader;
    require(loader.open(f.model), loader);
    TextTokenizer tokenizer;
    require(tokenizer.load_from_gguf(loader.get_ctx()), tokenizer);
    auto * texts = f.manifest.find("texts");
    check(texts && texts->is_object(), "missing texts");
    for (std::string key : {"zh", "en", "ja", "mixed", "unicode"}) {
        const auto text = texts->get_string(key);
        check(!text.empty(), "empty text " + key);
        auto expected = f.ids(key + ".ids", tokenizer.get_config().vocab_size);
        auto actual = tokenizer.encode_for_tts(text);
        check(actual.size() == expected.size(), key + " token count " +
              std::to_string(actual.size()) + ", expected " + std::to_string(expected.size()));
        for (size_t i = 0; i < expected.size(); ++i) {
            check(actual[i] == expected[i], key + " token " + std::to_string(i) + " is " +
                  std::to_string(actual[i]) + ", expected " + std::to_string(expected[i]));
        }
        std::printf("%s matched %zu tokens\n", key.c_str(), actual.size());
    }
}

int QWEN_REGRESSION_MAIN(int argc, std::filesystem::path::value_type ** argv) {
    return run(argc, argv, test);
}
