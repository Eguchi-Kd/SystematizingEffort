#pragma once

#include <cstddef>
#include <functional>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

#include "judge/http.hpp"
#include "judge/types.hpp"

namespace judge_test {

// Ollama の /api/chat の応答(stream: false)を真似た文字列を作る
inline std::string ollama_body(const std::string& content, const std::string& thinking = "",
                               const std::string& done_reason = "stop") {
  nlohmann::json body = {
      {"model", "qwen3.5:9b"},
      {"message", {{"role", "assistant"}, {"content", content}, {"thinking", thinking}}},
      {"done", true},
      {"done_reason", done_reason},
  };
  return body.dump();
}

// 1票分の正しい答えを持つ応答
inline std::string vote_body(const std::string& verdict) {
  nlohmann::json answer = {
      {"observation", "床に物は見当たらない"},
      {"verdict", verdict},
      {"reason", "条件を確認した"},
  };
  return ollama_body(answer.dump());
}

inline std::string reflection_body(const std::string& text) {
  return ollama_body(nlohmann::json{{"reflection", text}}.dump());
}

inline judge::JudgeInput text_input(int votes = 3) {
  judge::JudgeInput in;
  in.kind = judge::EvidenceKind::Text;
  in.text = "今朝6時から40分走った";
  in.criterion = "朝に30分以上ランニングする";
  in.self_image = "毎朝走れる体力のある人";
  in.temperature = 0.7;
  in.votes = votes;
  in.ollama = {"http://127.0.0.1:11434", "qwen3.5:9b", 300};
  return in;
}

// 決めた順に応答を返す偽の HTTP。呼ばれた回数と送られた本文を記録する
class FakeHttp : public judge::IHttpClient {
 public:
  using Step = std::function<judge::HttpResponse()>;

  void then_ok(const std::string& body) {
    steps_.push_back([body] { return judge::HttpResponse{200, body}; });
  }
  void then_status(long status, const std::string& body) {
    steps_.push_back([status, body] { return judge::HttpResponse{status, body}; });
  }
  void then_throw(judge::ErrorCode code) {
    steps_.push_back([code]() -> judge::HttpResponse { throw judge::JudgeError(code, "fake"); });
  }

  judge::HttpResponse post_json(const std::string& url, const std::string& body,
                                int /*timeout_seconds*/) override {
    urls.push_back(url);
    bodies.push_back(body);
    if (calls >= steps_.size()) {
      throw judge::JudgeError(judge::ErrorCode::Internal, "予定より多く呼ばれた");
    }
    return steps_[calls++]();
  }

  std::size_t calls = 0;
  std::vector<std::string> urls;
  std::vector<std::string> bodies;

 private:
  std::vector<Step> steps_;
};

}  // namespace judge_test

namespace judge_test {

// 関数を呼び、投げられた JudgeError のコードを返す。投げなければ失敗にする
template <typename F>
judge::ErrorCode error_code_of(F&& f) {
  try {
    f();
  } catch (const judge::JudgeError& e) {
    return e.code();
  }
  throw std::runtime_error("JudgeError が投げられなかった");
}

}  // namespace judge_test
