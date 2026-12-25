#pragma once

#include <string>

#include "judge/http.hpp"
#include "judge/types.hpp"

namespace judge {

// 5.4 の流れで判定する
JudgeOutput run_judge(const JudgeInput& in, IHttpClient& http);

// 4.4 の一言を取得する。失敗したら空文字を返す
std::string request_reflection(const JudgeInput& in, TallyResult verdict,
                               const std::string& observation, IHttpClient& http);

}  // namespace judge
