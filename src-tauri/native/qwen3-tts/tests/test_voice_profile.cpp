#include "voice_profile.h"
#include "fs_util.h"
#include "test_require.h"

#include <cstdio>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <limits>
#ifdef _WIN32
#include <process.h>
#else
#include <unistd.h>
#endif

using namespace qwen3_tts;

int main() {
    printf("=== Voice Profile (Q3SP) Test ===\n\n");

    // temp_directory_path() uses the native wide Windows path. Exercise
    // Unicode even with an ASCII TEMP and isolate concurrent CTest runs.
#ifdef _WIN32
    const auto pid = _getpid();
#else
    const auto pid = getpid();
#endif
    const auto native_path = std::filesystem::temp_directory_path() /
        std::filesystem::u8path(u8"q3-音色-" + std::to_string(pid) + ".q3sp");
    const std::string path = native_path.u8string();

    // Test 1: round-trip save/load preserves all fields.
    printf("Test 1: Round-trip save/load\n");
    VoiceProfile original;
    original.embedding_dim = 8;
    original.embedding = {0.1f, -0.2f, 0.3f, 0.0f, 1.5f, -1.5f, 0.001f, -0.001f};
    original.model_sha256.fill(0xAB);
    original.ref_audio_sha256.fill(0xCD);

    std::string err;
    REQUIRE(voice_profile_save(path, original, err));

    // A file fingerprint must be identical to the portable buffer digest.
    {
        std::ifstream file(native_path, std::ios::binary);
        const std::vector<char> bytes{std::istreambuf_iterator<char>(file), {}};
        REQUIRE(!bytes.empty());
        sha256_digest digest{};
        REQUIRE(sha256_file(path, digest));
        REQUIRE(digest == sha256_buffer(bytes.data(), bytes.size()));
    }

    VoiceProfile loaded;
    REQUIRE(voice_profile_load(path, loaded, err));
    REQUIRE(loaded.embedding_dim == original.embedding_dim);
    REQUIRE(loaded.embedding.size() == original.embedding.size());
    for (size_t i = 0; i < original.embedding.size(); ++i) {
        REQUIRE(loaded.embedding[i] == original.embedding[i]);
    }
    REQUIRE(loaded.model_sha256 == original.model_sha256);
    REQUIRE(loaded.ref_audio_sha256 == original.ref_audio_sha256);
    printf("  PASS\n\n");

    // Test 2: hidden-size validation.
    printf("Test 2: hidden size validation\n");
    REQUIRE(voice_profile_matches_hidden_size(loaded, 8));
    REQUIRE(!voice_profile_matches_hidden_size(loaded, 1024));
    REQUIRE(voice_profile_matches_model(loaded, 8, original.model_sha256));
    sha256_digest other_model{};
    other_model.fill(0xEF);
    REQUIRE(!voice_profile_matches_model(loaded, 8, other_model));
    for (uint32_t width : {1024u, 2048u}) {
        auto profile = original;
        profile.embedding_dim = width;
        profile.embedding.resize(width, 0.1f);
        REQUIRE(voice_profile_save(path, profile, err));
        REQUIRE(voice_profile_load(path, loaded, err));
        REQUIRE(voice_profile_matches_model(loaded, width, profile.model_sha256));
        REQUIRE(!voice_profile_matches_model(loaded, width == 1024 ? 2048 : 1024, profile.model_sha256));
        REQUIRE(!voice_profile_matches_model(loaded, width, other_model));
        profile.embedding[0] = std::numeric_limits<float>::infinity();
        REQUIRE(!voice_profile_save(path, profile, err));
        profile.embedding.clear();
        REQUIRE(!voice_profile_save(path, profile, err));
        REQUIRE(voice_profile_load(path, loaded, err));
        REQUIRE(voice_profile_matches_model(loaded, width, original.model_sha256));
    }
    printf("  PASS\n\n");

    // Test 3: corrupted file is rejected via checksum.
    printf("Test 3: corrupted profile is rejected\n");
    {
        FILE * f = open_file(path, "r+b");
        REQUIRE(f != nullptr);
        fseek(f, 20, SEEK_SET);
        uint8_t garbage = 0xFF;
        fwrite(&garbage, 1, 1, f);
        fclose(f);
    }
    VoiceProfile corrupted;
    std::string load_err;
    REQUIRE(!voice_profile_load(path, corrupted, load_err));
    REQUIRE(!load_err.empty());
    printf("  PASS (rejected: %s)\n\n", load_err.c_str());

    // Test 4: missing file surfaces a clear error, not a crash.
    printf("Test 4: missing file is rejected\n");
    std::string missing_err;
    VoiceProfile missing;
    remove_staging_file(path);
    REQUIRE(!std::filesystem::exists(native_path));
    REQUIRE(!voice_profile_load(path, missing, missing_err));
    REQUIRE(!missing_err.empty());
    printf("  PASS\n\n");

    printf("=== All voice profile tests passed! ===\n");
    return 0;
}
