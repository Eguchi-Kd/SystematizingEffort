#pragma once

#include <cstdint>
#include <span>
#include <string>

namespace judge {

// バイト列を Base64(RFC 4648、= で埋める)に変換する
std::string base64_encode(std::span<const std::uint8_t> data);

}  // namespace judge
