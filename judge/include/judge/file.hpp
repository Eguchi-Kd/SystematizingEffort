#pragma once

#include <cstdint>
#include <filesystem>
#include <string>
#include <vector>

namespace judge {

// 写真の大きさの上限(10MB)
constexpr std::uintmax_t kMaxImageBytes = 10 * 1024 * 1024;

// UTF-8 の文字列を、日本語を壊さずにパスへ変換する
std::filesystem::path path_from_utf8(const std::string& utf8);

// 画像を読み、大きさと形式(JPEG か PNG)を確認する。不正なら JudgeError(ImageUnreadable)
std::vector<std::uint8_t> read_image(const std::filesystem::path& path);

}  // namespace judge
