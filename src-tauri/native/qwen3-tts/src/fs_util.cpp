#include "fs_util.h"

#include <cstdio>
#include <cstring>
#include <vector>

#ifdef _WIN32
#include <windows.h>
#else
#include <cerrno>
#endif

namespace qwen3_tts {

#ifdef _WIN32
static std::wstring wide_path(const std::string & path) {
    const int n = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, path.data(), int(path.size()), nullptr, 0);
    std::wstring result(n, L'\0');
    if (n) MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, path.data(), int(path.size()), &result[0], n);
    return result;
}
#endif

FILE * open_file(const std::string & path, const char * mode) {
#ifdef _WIN32
    const std::wstring wmode(mode, mode + std::strlen(mode));
    return _wfopen(wide_path(path).c_str(), wmode.c_str());
#else
    return std::fopen(path.c_str(), mode);
#endif
}

void remove_staging_file(const std::string & path) {
#ifdef _WIN32
    _wremove(wide_path(path).c_str());
#else
    std::remove(path.c_str());
#endif
}

bool atomic_replace_file(const std::string & tmp_path, const std::string & final_path, std::string & error_out) {
#ifdef _WIN32
    const auto wtmp = wide_path(tmp_path);
    const auto wfinal = wide_path(final_path);
    if (!MoveFileExW(wtmp.c_str(), wfinal.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
        error_out = "Failed to atomically replace file (WinAPI error " + std::to_string(GetLastError()) + ")";
        return false;
    }
    return true;
#else
    if (std::rename(tmp_path.c_str(), final_path.c_str()) != 0) {
        error_out = "Failed to atomically replace file: " + std::string(strerror(errno));
        return false;
    }
    return true;
#endif
}

bool read_file_to_string(const std::string & path, std::string & out, std::string & error_out) {
    FILE * f = open_file(path, "rb");
    if (!f) {
        error_out = "Cannot open file: " + path;
        return false;
    }

    out.clear();
    std::vector<char> chunk(1 << 16);
    size_t n;
    while ((n = fread(chunk.data(), 1, chunk.size(), f)) > 0) {
        out.append(chunk.data(), n);
    }
    bool ok = !ferror(f);
    fclose(f);

    if (!ok) {
        error_out = "I/O error reading file: " + path;
        return false;
    }
    return true;
}

} // namespace qwen3_tts
