#include <cstdint>
#include <string>
#include <vector>

#include <catch2/catch_test_macros.hpp>

#include "judge/base64.hpp"

using judge::base64_encode;

namespace {
std::string encode_text(const std::string& text) {
  std::vector<std::uint8_t> bytes(text.begin(), text.end());
  return base64_encode(bytes);
}
}  // namespace

// 7.1
TEST_CASE("base64: 空は空", "[base64]") { CHECK(encode_text("") == ""); }
TEST_CASE("base64: f", "[base64]") { CHECK(encode_text("f") == "Zg=="); }
TEST_CASE("base64: fo", "[base64]") { CHECK(encode_text("fo") == "Zm8="); }
TEST_CASE("base64: foo", "[base64]") { CHECK(encode_text("foo") == "Zm9v"); }
TEST_CASE("base64: foobar", "[base64]") { CHECK(encode_text("foobar") == "Zm9vYmFy"); }
TEST_CASE("base64: バイト 00 FF 10", "[base64]") {
  std::vector<std::uint8_t> bytes = {0x00, 0xFF, 0x10};
  CHECK(base64_encode(bytes) == "AP8Q");
}
