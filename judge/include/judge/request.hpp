#pragma once

#include <string>

#include <nlohmann/json.hpp>

#include "judge/types.hpp"

namespace judge {

// 証拠の文から <evidence> と </evidence> を取り除く
std::string strip_evidence_tags(const std::string& text);

// 4.1 の判定リクエストを作る。写真でない時、image_b64 は使わない
nlohmann::json build_judge_request(const JudgeInput& in, const std::string& image_b64, int seed);

// 4.4 の自分像への一言のリクエストを作る
nlohmann::json build_reflection_request(const JudgeInput& in, TallyResult verdict,
                                        const std::string& observation);

}  // namespace judge
