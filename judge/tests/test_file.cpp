#include <cstdint>
#include <filesystem>
#include <fstream>
#include <string>
#include <vector>

#include <catch2/catch_test_macros.hpp>

#include "helpers.hpp"
#include "judge/file.hpp"

using judge::ErrorCode;
using judge::read_image;
using judge_test::error_code_of;

namespace fs = std::filesystem;

namespace {
fs::path test_dir() {
  fs::path dir = fs::temp_directory_path() / "judge_tests";
  fs::create_directories(dir);
  return dir;
}

void write_file(const fs::path& path, const std::vector<std::uint8_t>& bytes) {
  std::ofstream out(path, std::ios::binary);
  out.write(reinterpret_cast<const char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
}

// 先頭が JPEG の印で、全体が size バイトのデータ
std::vector<std::uint8_t> jpeg_bytes(std::size_t size) {
  std::vector<std::uint8_t> bytes(size, 0);
  bytes[0] = 0xFF;
  bytes[1] = 0xD8;
  bytes[2] = 0xFF;
  return bytes;
}
}  // namespace

// 7.4 read_image
TEST_CASE("read_image: 存在しないファイルは失敗", "[read_image]") {
  auto path = test_dir() / "no_such_file.jpg";
  CHECK(error_code_of([&] { read_image(path); }) == ErrorCode::ImageUnreadable);
}

TEST_CASE("read_image: 空のファイルは失敗", "[read_image]") {
  auto path = test_dir() / "empty.jpg";
  write_file(path, {});
  CHECK(error_code_of([&] { read_image(path); }) == ErrorCode::ImageUnreadable);
}

TEST_CASE("read_image: ちょうど10MBは成功", "[read_image]") {
  auto path = test_dir() / "exact_10mb.jpg";
  write_file(path, jpeg_bytes(judge::kMaxImageBytes));
  CHECK(read_image(path).size() == judge::kMaxImageBytes);
}

TEST_CASE("read_image: 10MB+1バイトは失敗", "[read_image]") {
  auto path = test_dir() / "over_10mb.jpg";
  write_file(path, jpeg_bytes(judge::kMaxImageBytes + 1));
  CHECK(error_code_of([&] { read_image(path); }) == ErrorCode::ImageUnreadable);
}

TEST_CASE("read_image: 拡張子は .jpg だが中身がテキストなら失敗", "[read_image]") {
  auto path = test_dir() / "text.jpg";
  std::string text = "これは写真ではありません";
  write_file(path, std::vector<std::uint8_t>(text.begin(), text.end()));
  CHECK(error_code_of([&] { read_image(path); }) == ErrorCode::ImageUnreadable);
}

TEST_CASE("read_image: PNG は成功", "[read_image]") {
  auto path = test_dir() / "small.png";
  write_file(path, {0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00});
  CHECK(read_image(path).size() == 9);
}

TEST_CASE("read_image: 日本語を含むパスは成功", "[read_image]") {
  auto dir = test_dir() / judge::path_from_utf8("日本語フォルダ");
  fs::create_directories(dir);
  auto path = dir / judge::path_from_utf8("写真.jpg");
  write_file(path, jpeg_bytes(16));
  CHECK(read_image(path).size() == 16);
}
