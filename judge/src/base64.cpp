#include "judge/base64.hpp"

#include <cstddef>

namespace judge {

namespace {
constexpr char kAlphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
}  // namespace

std::string base64_encode(std::span<const std::uint8_t> data) {
  std::string out;
  out.reserve((data.size() + 2) / 3 * 4);

  // 3バイト(24ビット)ずつ取り出し、6ビットずつ4文字にする
  for (std::size_t i = 0; i < data.size(); i += 3) {
    std::size_t remaining = data.size() - i;
    std::uint32_t chunk = static_cast<std::uint32_t>(data[i]) << 16;
    if (remaining > 1) chunk |= static_cast<std::uint32_t>(data[i + 1]) << 8;
    if (remaining > 2) chunk |= static_cast<std::uint32_t>(data[i + 2]);

    out += kAlphabet[(chunk >> 18) & 0x3F];
    out += kAlphabet[(chunk >> 12) & 0x3F];
    out += remaining > 1 ? kAlphabet[(chunk >> 6) & 0x3F] : '=';
    out += remaining > 2 ? kAlphabet[chunk & 0x3F] : '=';
  }
  return out;
}

}  // namespace judge
