#pragma once

#include <string>

#include "judge/types.hpp"

namespace judge {

// 4.3 の手順で Ollama の応答を読み、1票にする。
// 応答全体が JSON でなければ JudgeError(OllamaHttpError)、読めない票は Verdict::Invalid
Vote parse_vote(const std::string& http_body);

// 4.4 の応答を読む。読めなければ空文字を返す
std::string parse_reflection(const std::string& http_body);

}  // namespace judge
