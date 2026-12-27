#include "audio_tokenizer_decoder.h"
#include "regression.h"

using namespace qwen3_tts;
using namespace regression;

static void test(const Fixtures & f) {
    const auto codes = f.ids("decoder.i32", 2048, 301 * 16);
    AudioTokenizerDecoder decoder;
    require(decoder.load_model(f.model), decoder);
    const auto & cfg = decoder.get_config();
    check(cfg.n_codebooks == 16 && cfg.sample_rate == 24000 && cfg.codebook_size == 2048,
          "expected Qwen3 12 Hz decoder");
    for (int frames : {1, 2, 10, 72, 73, 300, 301}) {
        const auto name = "decoded-" + std::to_string(frames);
        auto expected = f.read<float>(name + ".f32", frames * 1920);
        std::vector<float> audio;
        require(decoder.decode(codes.data(), frames, audio), decoder);
        f.match(name, "decoder", audio, expected);
        // A single bad boundary can disappear in the RMS of a long clip.
        if (frames == 73 || frames == 301) {
            f.match(name + " tail", "decoder", {audio.end() - 1920, audio.end()},
                    {expected.end() - 1920, expected.end()});
        }
    }
}

int QWEN_REGRESSION_MAIN(int argc, std::filesystem::path::value_type ** argv) {
    return run(argc, argv, test);
}
