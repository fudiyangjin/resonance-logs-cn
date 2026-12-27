#include "regression.h"
#include "qwen3_tts.h"
#include "audio_tokenizer_encoder.h"

using namespace qwen3_tts;
using namespace regression;

static void test(const Fixtures & f) {
    int rate = 0;
    std::vector<float> samples, embedding;
    check(load_audio_file(f.dir + "/reference.wav", samples, rate) &&
          rate == 24000 && !samples.empty(), "invalid 24 kHz speaker reference");
    const auto expected = f.read<float>("speaker.f32", f.talker_width());
    AudioTokenizerEncoder encoder;
    require(encoder.load_model(f.model), encoder);
    check(encoder.get_config().embedding_dim == f.talker_width(), "speaker width mismatch");
    require(encoder.encode(samples.data(), static_cast<int32_t>(samples.size()), embedding), encoder);
    f.match("speaker", "speaker", embedding, expected);
}

int QWEN_REGRESSION_MAIN(int argc, std::filesystem::path::value_type ** argv) {
    return run(argc, argv, test);
}
