#include <string>

#include <catch2/catch_test_macros.hpp>
#include <nlohmann/json.hpp>

#include "helpers.hpp"
#include "judge/response.hpp"

using judge::ErrorCode;
using judge::parse_vote;
using judge::Verdict;
using judge_test::error_code_of;
using judge_test::ollama_body;

namespace {
const std::string kClearJson =
    R"({"observation":"床に物はない","verdict":"clear","reason":"床に物が見当たらないため"})";
}  // namespace

// 7.3
TEST_CASE("parse_vote: content が正しい JSON", "[parse_vote]") {
  auto vote = parse_vote(ollama_body(kClearJson));
  CHECK(vote.verdict == Verdict::Clear);
  CHECK(vote.observation == "床に物はない");
  CHECK(vote.reason == "床に物が見当たらないため");
}

TEST_CASE("parse_vote: content がコードブロックで囲まれた JSON", "[parse_vote]") {
  CHECK(parse_vote(ollama_body("```json\n" + kClearJson + "\n```")).verdict == Verdict::Clear);
  CHECK(parse_vote(ollama_body("  ```\n" + kClearJson + "\n```\n")).verdict == Verdict::Clear);
}

TEST_CASE("parse_vote: JSON の前後に文章がある", "[parse_vote]") {
  CHECK(parse_vote(ollama_body("判定します。\n" + kClearJson + "\n以上です。")).verdict == Verdict::Clear);
}

TEST_CASE("parse_vote: content が空、thinking 全体が正しい JSON", "[parse_vote]") {
  CHECK(parse_vote(ollama_body("", kClearJson)).verdict == Verdict::Clear);
}

TEST_CASE("parse_vote: content が空、thinking が文章の中に JSON を含む", "[parse_vote]") {
  CHECK(parse_vote(ollama_body("", "考え中。案: " + kClearJson + " で良さそう")).verdict == Verdict::Invalid);
}

TEST_CASE("parse_vote: verdict が CLEAR や yes", "[parse_vote]") {
  CHECK(parse_vote(ollama_body(R"({"observation":"a","verdict":"CLEAR","reason":"b"})")).verdict == Verdict::Invalid);
  CHECK(parse_vote(ollama_body(R"({"observation":"a","verdict":"yes","reason":"b"})")).verdict == Verdict::Invalid);
}

TEST_CASE("parse_vote: reason がない、または空", "[parse_vote]") {
  CHECK(parse_vote(ollama_body(R"({"observation":"a","verdict":"clear"})")).verdict == Verdict::Invalid);
  CHECK(parse_vote(ollama_body(R"({"observation":"a","verdict":"clear","reason":""})")).verdict == Verdict::Invalid);
}

TEST_CASE("parse_vote: observation が空", "[parse_vote]") {
  CHECK(parse_vote(ollama_body(R"({"observation":"","verdict":"clear","reason":"b"})")).verdict == Verdict::Invalid);
}

TEST_CASE("parse_vote: done_reason が length", "[parse_vote]") {
  CHECK(parse_vote(ollama_body(kClearJson, "", "length")).verdict == Verdict::Invalid);
}

TEST_CASE("parse_vote: thinking に文章、content に正しい JSON", "[parse_vote]") {
  auto vote = parse_vote(ollama_body(
      R"({"observation":"物が落ちている","verdict":"not_clear","reason":"床に服がある"})",
      "clear かもしれない。{\"verdict\":\"clear\"}"));
  CHECK(vote.verdict == Verdict::NotClear);
}

TEST_CASE("parse_vote: content が「クリアです」だけ", "[parse_vote]") {
  CHECK(parse_vote(ollama_body("クリアです")).verdict == Verdict::Invalid);
}

TEST_CASE("parse_vote: unsure も有効な票", "[parse_vote]") {
  CHECK(parse_vote(ollama_body(R"({"observation":"暗い","verdict":"unsure","reason":"見えない"})")).verdict == Verdict::Unsure);
}

TEST_CASE("parse_vote: 応答全体が JSON でない", "[parse_vote]") {
  CHECK(error_code_of([] { parse_vote("<html>Bad Gateway</html>"); }) == ErrorCode::OllamaHttpError);
}

TEST_CASE("parse_reflection: 4.3 と同じ読み取り", "[parse_vote]") {
  CHECK(judge::parse_reflection(judge_test::reflection_body("一歩近づきました。")) == "一歩近づきました。");
  CHECK(judge::parse_reflection(ollama_body("", R"({"reflection":"考えの中の答え"})")) == "考えの中の答え");
  CHECK(judge::parse_reflection(ollama_body(R"({"reflection":""})")).empty());
  CHECK(judge::parse_reflection(ollama_body("近づきました")).empty());
  CHECK(judge::parse_reflection("not json").empty());
}
