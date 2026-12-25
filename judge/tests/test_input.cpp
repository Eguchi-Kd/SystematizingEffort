#include <string>

#include <catch2/catch_test_macros.hpp>
#include <nlohmann/json.hpp>

#include "helpers.hpp"
#include "judge/types.hpp"

using judge::ErrorCode;
using judge::parse_input;
using judge_test::error_code_of;
using json = nlohmann::json;

namespace {
json valid_photo_input() {
  return {
      {"schema_version", 1},
      {"evidence", {{"kind", "photo"}, {"image_path", "C:\\app\\data\\tmp\\写真.jpg"}}},
      {"criterion", "床に物が落ちていない"},
      {"self_image", "部屋をすぐ使える状態に保てる人"},
      {"temperature", 0.7},
      {"votes", 3},
      {"ollama", {{"base_url", "http://127.0.0.1:11434"}, {"model", "qwen3.5:9b"}, {"timeout_seconds", 300}}},
  };
}

ErrorCode code_for(const json& input) {
  return error_code_of([&] { parse_input(input.dump()); });
}
}  // namespace

TEST_CASE("parse_input: 3.3 の例を読める", "[input]") {
  auto in = parse_input(valid_photo_input().dump());
  CHECK(in.kind == judge::EvidenceKind::Photo);
  CHECK(in.image_path == "C:\\app\\data\\tmp\\写真.jpg");
  CHECK(in.criterion == "床に物が落ちていない");
  CHECK(in.votes == 3);
  CHECK(in.ollama.timeout_seconds == 300);
}

TEST_CASE("parse_input: 一行説明を読める", "[input]") {
  auto input = valid_photo_input();
  input["evidence"] = {{"kind", "text"}, {"text", "今朝走った"}};
  auto in = parse_input(input.dump());
  CHECK(in.kind == judge::EvidenceKind::Text);
  CHECK(in.text == "今朝走った");
}

TEST_CASE("parse_input: JSON でなければ invalid_input", "[input]") {
  CHECK(error_code_of([] { parse_input("{not json"); }) == ErrorCode::InvalidInput);
}

TEST_CASE("parse_input: 範囲外の値は invalid_input", "[input]") {
  auto input = valid_photo_input();
  SECTION("schema_version が 1 でない") { input["schema_version"] = 2; }
  SECTION("votes が 2") { input["votes"] = 2; }
  SECTION("temperature が 1.5 を超える") { input["temperature"] = 1.6; }
  SECTION("temperature が負") { input["temperature"] = -0.1; }
  SECTION("temperature が 0 で votes が 3") { input["temperature"] = 0; }
  SECTION("criterion が空") { input["criterion"] = ""; }
  SECTION("criterion が 201 文字") { input["criterion"] = std::string(201, 'a'); }
  SECTION("self_image が 101 文字") { input["self_image"] = std::string(101, 'a'); }
  SECTION("votes が文字列") { input["votes"] = "3"; }
  SECTION("kind が不明") { input["evidence"]["kind"] = "video"; }
  SECTION("timeout_seconds が 0") { input["ollama"]["timeout_seconds"] = 0; }
  CHECK(code_for(input) == ErrorCode::InvalidInput);
}

TEST_CASE("parse_input: 文字数は日本語でも1文字ずつ数える", "[input]") {
  auto input = valid_photo_input();
  std::string kanji200;
  for (int i = 0; i < 200; ++i) kanji200 += "床";
  input["criterion"] = kanji200;
  CHECK(parse_input(input.dump()).criterion == kanji200);
  input["criterion"] = kanji200 + "床";
  CHECK(code_for(input) == ErrorCode::InvalidInput);
}

TEST_CASE("parse_input: 一行説明は 1〜1000 文字", "[input]") {
  auto input = valid_photo_input();
  input["evidence"] = {{"kind", "text"}, {"text", ""}};
  CHECK(code_for(input) == ErrorCode::InvalidInput);
  input["evidence"]["text"] = std::string(1001, 'a');
  CHECK(code_for(input) == ErrorCode::InvalidInput);
  input["evidence"]["text"] = std::string(1000, 'a');
  CHECK(parse_input(input.dump()).text.size() == 1000);
}

TEST_CASE("exit_code_for: 3.4 の表", "[input]") {
  CHECK(judge::exit_code_for(ErrorCode::Internal) == 1);
  CHECK(judge::exit_code_for(ErrorCode::InvalidInput) == 2);
  CHECK(judge::exit_code_for(ErrorCode::ImageUnreadable) == 3);
  CHECK(judge::exit_code_for(ErrorCode::OllamaUnreachable) == 4);
  CHECK(judge::exit_code_for(ErrorCode::OllamaHttpError) == 5);
  CHECK(judge::exit_code_for(ErrorCode::Timeout) == 6);
  CHECK(judge::exit_code_for(ErrorCode::ModelOutputInvalid) == 7);
  CHECK(judge::error_code_name(ErrorCode::OllamaUnreachable) == "ollama_unreachable");
}
