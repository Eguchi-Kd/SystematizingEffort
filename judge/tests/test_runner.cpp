#include <string>

#include <catch2/catch_test_macros.hpp>
#include <nlohmann/json.hpp>

#include "helpers.hpp"
#include "judge/runner.hpp"

using judge::ErrorCode;
using judge::run_judge;
using judge::TallyResult;
using judge::Verdict;
using judge_test::error_code_of;
using judge_test::FakeHttp;
using judge_test::ollama_body;
using judge_test::reflection_body;
using judge_test::text_input;
using judge_test::vote_body;

namespace {
int seed_of(const std::string& body) { return nlohmann::json::parse(body)["options"]["seed"]; }
}  // namespace

// 7.4 run_judge
TEST_CASE("run_judge: C C なら判定を2回だけ呼ぶ", "[run_judge]") {
  FakeHttp http;
  http.then_ok(vote_body("clear"));
  http.then_ok(vote_body("clear"));
  http.then_ok(reflection_body("一歩近づきました。"));
  auto out = run_judge(text_input(3), http);
  CHECK(out.verdict == TallyResult::Clear);
  CHECK(out.votes.size() == 2);
  CHECK(http.calls == 3);  // 判定2回 + 一言1回
  CHECK(out.reflection == "一歩近づきました。");
  CHECK(seed_of(http.bodies[0]) == 1);
  CHECK(seed_of(http.bodies[1]) == 2);
  CHECK(http.urls[0] == "http://127.0.0.1:11434/api/chat");
}

TEST_CASE("run_judge: C N C なら判定を3回呼ぶ", "[run_judge]") {
  FakeHttp http;
  http.then_ok(vote_body("clear"));
  http.then_ok(vote_body("not_clear"));
  http.then_ok(vote_body("clear"));
  http.then_ok(reflection_body("近づきました。"));
  auto out = run_judge(text_input(3), http);
  CHECK(out.verdict == TallyResult::Clear);
  CHECK(out.votes.size() == 3);
  CHECK(out.votes[1].verdict == Verdict::NotClear);
  CHECK(seed_of(http.bodies[2]) == 3);
}

TEST_CASE("run_judge: 2票目で接続失敗なら全体が失敗", "[run_judge]") {
  FakeHttp http;
  http.then_ok(vote_body("clear"));
  http.then_throw(ErrorCode::OllamaUnreachable);
  CHECK(error_code_of([&] { run_judge(text_input(3), http); }) == ErrorCode::OllamaUnreachable);
  CHECK(http.calls == 2);
}

TEST_CASE("run_judge: HTTP 200 以外なら全体が失敗", "[run_judge]") {
  FakeHttp http;
  http.then_status(404, R"({"error":"model not found"})");
  CHECK(error_code_of([&] { run_judge(text_input(3), http); }) == ErrorCode::OllamaHttpError);
}

TEST_CASE("run_judge: 自分像への一言が失敗しても判定は成功", "[run_judge]") {
  FakeHttp http;
  http.then_ok(vote_body("not_clear"));
  http.then_ok(vote_body("not_clear"));
  http.then_throw(ErrorCode::Timeout);
  auto out = run_judge(text_input(3), http);
  CHECK(out.verdict == TallyResult::NotClear);
  CHECK(out.reflection.empty());
}

TEST_CASE("run_judge: 一言が3回とも空なら、空のまま判定は成功", "[run_judge]") {
  FakeHttp http;
  http.then_ok(vote_body("clear"));
  http.then_ok(reflection_body(""));
  http.then_ok(ollama_body("", "数えている途中", "length"));
  http.then_ok(ollama_body("近づきました"));
  auto out = run_judge(text_input(1), http);
  CHECK(out.verdict == TallyResult::Clear);
  CHECK(out.reflection.empty());
  CHECK(http.calls == 4);  // 判定1回 + 一言3回。4回目は送らない
}

TEST_CASE("run_judge: 一言が空なら送り直し、取れた時点でやめる", "[run_judge]") {
  FakeHttp http;
  http.then_ok(vote_body("clear"));
  http.then_ok(reflection_body(""));
  http.then_ok(reflection_body("一歩近づきました。"));
  auto out = run_judge(text_input(1), http);
  CHECK(out.reflection == "一歩近づきました。");
  CHECK(http.calls == 3);
}

TEST_CASE("run_judge: 一言の通信が失敗したら送り直さない", "[run_judge]") {
  FakeHttp http;
  http.then_ok(vote_body("clear"));
  http.then_status(500, R"({"error":"boom"})");
  auto out = run_judge(text_input(1), http);
  CHECK(out.verdict == TallyResult::Clear);
  CHECK(out.reflection.empty());
  CHECK(http.calls == 2);
}

TEST_CASE("run_judge: 全票 Invalid なら終了コード7", "[run_judge]") {
  FakeHttp http;
  http.then_ok(ollama_body("クリアです"));
  http.then_ok(ollama_body("クリアです"));
  auto code = error_code_of([&] { run_judge(text_input(3), http); });
  CHECK(code == ErrorCode::ModelOutputInvalid);
  CHECK(judge::exit_code_for(code) == 7);
  CHECK(http.calls == 2);
}

TEST_CASE("run_judge: Undecided なら理由は固定で、一言は呼ばない", "[run_judge]") {
  FakeHttp http;
  http.then_ok(vote_body("clear"));
  http.then_ok(vote_body("not_clear"));
  http.then_ok(vote_body("unsure"));
  auto out = run_judge(text_input(3), http);
  CHECK(out.verdict == TallyResult::Undecided);
  CHECK(out.reason == "判定が分かれたか、証拠から確認できませんでした");
  CHECK(out.reflection.empty());
  CHECK(http.calls == 3);
}

TEST_CASE("run_judge: 最終結果と同じ最初の票から理由を採用する", "[run_judge]") {
  FakeHttp http;
  http.then_ok(ollama_body(R"({"observation":"服がある","verdict":"not_clear","reason":"理由N"})"));
  http.then_ok(ollama_body(R"({"observation":"床が見える","verdict":"clear","reason":"理由C1"})"));
  http.then_ok(ollama_body(R"({"observation":"何もない","verdict":"clear","reason":"理由C2"})"));
  http.then_ok(reflection_body("近づきました。"));
  auto out = run_judge(text_input(3), http);
  CHECK(out.reason == "理由C1");
  // 一言のリクエストに、採用した票の observation が入る
  CHECK(http.bodies[3].find("床が見える") != std::string::npos);
}
