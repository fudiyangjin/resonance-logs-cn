#pragma once

#include "gguf_loader.h"
#include "json_lite.h"
#include "regression_checks.h"

#include <cstdint>
#include <filesystem>
#include <fstream>

// The native path character type is wchar_t on Windows. Receive the
// original command line there, before the CRT converts it to the ANSI page.
#ifdef _WIN32
#define QWEN_REGRESSION_MAIN wmain
#else
#define QWEN_REGRESSION_MAIN main
#endif

namespace regression {

template<class Model>
void require(bool ok, const Model & model) {
    if (!ok) throw std::runtime_error(model.get_error());
}

struct Fixtures {
    std::string model;
    std::string dir;
    qwen3_tts::json_lite::Value manifest;

    int talker_width() const {
        const auto id = manifest.get_string("model");
        if (id == "Qwen/Qwen3-TTS-12Hz-0.6B-Base") return 1024;
        if (id == "Qwen/Qwen3-TTS-12Hz-1.7B-Base") return 2048;
        throw std::runtime_error("unknown Base reference model");
    }

    template<typename T>
    std::vector<T> read(const std::string & file, size_t count = 0) const {
        std::ifstream stream(std::filesystem::u8path(dir) / file, std::ios::binary | std::ios::ate);
        check(stream.good(), "missing " + file);
        const std::streamoff bytes = stream.tellg();
        check(bytes > 0 && bytes <= 4 * 1024 * 1024 && bytes % sizeof(T) == 0,
              "invalid byte length for " + file);
        size_t n = static_cast<size_t>(bytes) / sizeof(T);
        check(!count || count == n, "unexpected size for " + file);
        std::vector<T> data(n);
        stream.seekg(0);
        stream.read(reinterpret_cast<char *>(data.data()), bytes);
        check(stream.good(), "short read for " + file);
        return data;
    }

    std::vector<int32_t> ids(const std::string & file, int32_t vocab, size_t count = 0) const {
        auto data = read<int32_t>(file, count);
        for (int32_t id : data) check(id >= 0 && id < vocab, "invalid token in " + file);
        return data;
    }

    void match(const std::string & name, const std::string & stage,
               const std::vector<float> & actual, const std::vector<float> & expected) const {
        const auto * tolerances = manifest.find("tolerances");
        const auto * limits = tolerances ? tolerances->find(stage) : nullptr;
        check(limits, "missing tolerance for " + stage);
        compare(name, actual, expected, limits->get_number("min_cosine"),
                limits->get_number("max_relative_rms"));
    }
};

inline int run(int argc, std::filesystem::path::value_type ** argv, void (*test)(const Fixtures &)) {
    using namespace qwen3_tts;
    std::string program = "regression";
    try {
        const auto arg = [&](int i) { return std::filesystem::path(argv[i]).u8string(); };
        if (argc > 0) program = arg(0);
        check(argc == 4, "usage: <test> <model.gguf> <reference-dir> <cpu|vulkan>");
        Fixtures fixtures{arg(1), arg(2), {}};
        const auto bytes = fixtures.read<char>("manifest.json");
        fixtures.manifest = json_lite::parse(std::string(bytes.begin(), bytes.end()));
        check(fixtures.manifest.get_number("version") == 1, "unknown reference version");
        std::string backend = arg(3), device, error;
        check(backend == "cpu" || backend == "vulkan", "expected cpu or vulkan");
        const auto kind = backend == "cpu" ? BackendKind::Cpu : BackendKind::Vulkan;
        if (!configure_backend(kind, device, error)) throw std::runtime_error(error);
        std::printf("backend=%s device=%s\n", backend.c_str(), device.c_str());
        test(fixtures);
        return 0;
    } catch (const std::exception & e) {
        std::fprintf(stderr, "FAIL %s: %s\n", program.c_str(), e.what());
        return 1;
    }
}

} // namespace regression
