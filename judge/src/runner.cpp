#include "judge/runner.hpp"

#include <algorithm>
#include <chrono>
#include <iostream>
#include <vector>

#include "judge/base64.hpp"
#include "judge/file.hpp"
#include "judge/request.hpp"
#include "judge/response.hpp"
#include "judge/tally.hpp"

namespace judge {

namespace {

using Clock = std::chrono::steady_clock;

// 一言が空だった時に、最初の1回を含めて何回まで送るか
constexpr int kReflectionAttempts = 3;

const std::string kUndecidedReason = "判定が分かれたか、証拠から確認できませんでした";

long long ms_since(Clock::time_point start) {
  return std::chrono::duration_cast<std::chrono::milliseconds>(Clock::now() - start).count();
}

// 写真なら読み込んで Base64 にする。1回の判定で1回だけ行う
std::string encode_evidence(const JudgeInput& in) {
  if (in.kind != EvidenceKind::Photo) return "";
  std::vector<std::uint8_t> image = read_image(path_from_utf8(in.image_path));
  return base64_encode(image);
}

std::string chat_url(const JudgeInput& in) {
  std::string base = in.ollama.base_url;
  while (!base.empty() && base.back() == '/') base.pop_back();
  return base + "/api/chat";
}

// 送信し、HTTP 200 の本文を返す。それ以外は全体の失敗にする
std::string post_chat(const JudgeInput& in, const nlohmann::json& request, IHttpClient& http) {
  std::string body = request.dump(-1, ' ', false, nlohmann::json::error_handler_t::replace);
  HttpResponse response = http.post_json(chat_url(in), body, in.ollama.timeout_seconds);
  if (response.status != 200) {
    throw JudgeError(ErrorCode::OllamaHttpError,
                     "Ollama が HTTP " + std::to_string(response.status) + " を返しました");
  }
  return response.body;
}

Vote cast_vote(const JudgeInput& in, const std::string& image_b64, int seed, IHttpClient& http) {
  Clock::time_point start = Clock::now();
  Vote vote = parse_vote(post_chat(in, build_judge_request(in, image_b64, seed), http));
  vote.elapsed_ms = ms_since(start);
  // ログには判定と時間だけを書く。証拠や自分像は書かない
  std::cerr << "judge: vote " << seed << ": " << verdict_name(vote.verdict) << " (" << vote.elapsed_ms
            << " ms)\n";
  return vote;
}

Verdict verdict_for(TallyResult result) {
  return result == TallyResult::Clear ? Verdict::Clear : Verdict::NotClear;
}

}  // namespace

JudgeOutput run_judge(const JudgeInput& in, IHttpClient& http) {
  Clock::time_point start = Clock::now();
  const std::string image_b64 = encode_evidence(in);

  JudgeOutput out;
  std::vector<Verdict> verdicts;
  TallyResult result = tally(verdicts, in.votes);
  // 決まるまで1票ずつ順番に呼ぶ。VRAM が足りなくなるので並列にはしない
  for (int seed = 1; result == TallyResult::Continue; ++seed) {
    Vote vote = cast_vote(in, image_b64, seed, http);
    verdicts.push_back(vote.verdict);
    out.votes.push_back(vote);
    result = tally(verdicts, in.votes);
  }
  if (std::all_of(verdicts.begin(), verdicts.end(), [](Verdict v) { return v == Verdict::Invalid; })) {
    throw JudgeError(ErrorCode::ModelOutputInvalid, "有効な票が1つもありません");
  }

  out.verdict = result;
  if (result == TallyResult::Undecided) {
    out.reason = kUndecidedReason;
  } else {
    // 最終結果と同じ判定をした、最初の票を採用する
    auto adopted = std::find_if(out.votes.begin(), out.votes.end(),
                                [&](const Vote& v) { return v.verdict == verdict_for(result); });
    out.reason = adopted->reason;
    out.reflection = request_reflection(in, result, adopted->observation, http);
  }
  out.elapsed_ms = ms_since(start);
  return out;
}

std::string request_reflection(const JudgeInput& in, TallyResult verdict,
                               const std::string& observation, IHttpClient& http) {
  const nlohmann::json request = build_reflection_request(in, verdict, observation);
  try {
    // 答えが空の時だけ送り直す。通信の失敗や時間切れでは送り直さない
    for (int attempt = 1; attempt <= kReflectionAttempts; ++attempt) {
      std::string reflection = parse_reflection(post_chat(in, request, http));
      if (!reflection.empty()) return reflection;
      std::cerr << "judge: reflection empty (attempt " << attempt << ")\n";
    }
  } catch (const std::exception& error) {
    // 一言が取れなくても、判定は成功として扱う
    std::cerr << "judge: reflection failed: " << error.what() << '\n';
  }
  return "";
}

}  // namespace judge
