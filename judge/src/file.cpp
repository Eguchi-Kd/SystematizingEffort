#include "judge/file.hpp"

#include <fstream>
#include <system_error>

#include "judge/types.hpp"

namespace judge {

namespace {

bool starts_with_bytes(const std::vector<std::uint8_t>& data, const std::vector<std::uint8_t>& prefix) {
  if (data.size() < prefix.size()) return false;
  for (std::size_t i = 0; i < prefix.size(); ++i) {
    if (data[i] != prefix[i]) return false;
  }
  return true;
}

// 拡張子ではなく、中身の先頭のバイトで形式を見分ける
bool is_jpeg_or_png(const std::vector<std::uint8_t>& data) {
  const std::vector<std::uint8_t> jpeg = {0xFF, 0xD8, 0xFF};
  const std::vector<std::uint8_t> png = {0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A};
  return starts_with_bytes(data, jpeg) || starts_with_bytes(data, png);
}

}  // namespace

std::filesystem::path path_from_utf8(const std::string& utf8) {
  return std::filesystem::path(std::u8string(utf8.begin(), utf8.end()));
}

std::vector<std::uint8_t> read_image(const std::filesystem::path& path) {
  std::error_code ec;
  if (!std::filesystem::is_regular_file(path, ec)) {
    throw JudgeError(ErrorCode::ImageUnreadable, "画像が見つかりません");
  }
  const std::uintmax_t size = std::filesystem::file_size(path, ec);
  if (ec || size == 0) {
    throw JudgeError(ErrorCode::ImageUnreadable, "画像が空です");
  }
  if (size > kMaxImageBytes) {
    throw JudgeError(ErrorCode::ImageUnreadable, "画像が10MBを超えています");
  }

  std::ifstream in(path, std::ios::binary);
  std::vector<std::uint8_t> data(static_cast<std::size_t>(size));
  in.read(reinterpret_cast<char*>(data.data()), static_cast<std::streamsize>(size));
  if (!in) {
    throw JudgeError(ErrorCode::ImageUnreadable, "画像を読み込めません");
  }
  if (!is_jpeg_or_png(data)) {
    throw JudgeError(ErrorCode::ImageUnreadable, "JPEG か PNG ではありません");
  }
  return data;
}

}  // namespace judge
