#include "judge/response.hpp"

#include <optional>

#include <nlohmann/json.hpp>

namespace judge {

namespace {

using nlohmann::json;

std::string trim(const std::string& text) {
  const std::string spaces = " \t\r\n";
  std::size_t first = text.find_first_not_of(spaces);
  if (first == std::string::npos) return "";
  std::size_t last = text.find_last_not_of(spaces);
  return text.substr(first, last - first + 1);
}

// 全体を囲む ```json ... ``` の記号を外す
std::string strip_code_fence(const std::string& text) {
  std::string result = trim(text);
  if (result.rfind("```", 0) != 0) return result;
  std::size_t first_newline = result.find('\n');
  result = first_newline == std::string::npos ? "" : result.substr(first_newline + 1);
  result = trim(result);
  if (result.size() >= 3 && result.compare(result.size() - 3, 3, "```") == 0) {
    result.erase(result.size() - 3);
  }
  return trim(result);
}

std::optional<json> parse_object(const std::string& text) {
  json value = json::parse(text, nullptr, false);  // 失敗しても例外を投げない
  if (value.is_discarded() || !value.is_object()) return std::nullopt;
  return value;
}

std::string string_field(const json& object, const std::string& key) {
  if (!object.is_object() || !object.contains(key) || !object.at(key).is_string()) return "";
  return object.at(key).get<std::string>();
}

// content から答えを読む。だめなら最初の { から最後の } までを読む
std::optional<json> answer_from_content(const std::string& content) {
  if (auto whole = parse_object(content)) return whole;
  std::size_t open = content.find('{');
  std::size_t close = content.rfind('}');
  if (open == std::string::npos || close == std::string::npos || close < open) return std::nullopt;
  return parse_object(content.substr(open, close - open + 1));
}

// 4.3 の 2〜4 と 6。答えの JSON を取り出せなければ nullopt
std::optional<json> extract_answer(const json& response) {
  if (string_field(response, "done_reason") == "length") return std::nullopt;
  const json message = response.contains("message") ? response.at("message") : json::object();

  std::string content = strip_code_fence(string_field(message, "content"));
  if (!content.empty()) return answer_from_content(content);
  // content が空の時だけ thinking を見る。考え中の案を拾わないよう、切り出しはしない
  return parse_object(strip_code_fence(string_field(message, "thinking")));
}

json parse_http_body(const std::string& http_body) {
  json response = json::parse(http_body, nullptr, false);
  if (response.is_discarded() || !response.is_object()) {
    throw JudgeError(ErrorCode::OllamaHttpError, "Ollama の応答が JSON ではありません");
  }
  return response;
}

std::optional<Verdict> verdict_from_name(const std::string& name) {
  if (name == "clear") return Verdict::Clear;
  if (name == "not_clear") return Verdict::NotClear;
  if (name == "unsure") return Verdict::Unsure;
  return std::nullopt;
}

}  // namespace

Vote parse_vote(const std::string& http_body) {
  std::optional<json> answer = extract_answer(parse_http_body(http_body));
  Vote invalid_vote;  // verdict は Invalid
  if (!answer) return invalid_vote;

  const json& fields = *answer;
  bool all_strings = fields.contains("observation") && fields["observation"].is_string() &&
                     fields.contains("verdict") && fields["verdict"].is_string() &&
                     fields.contains("reason") && fields["reason"].is_string();
  if (!all_strings) return invalid_vote;

  std::optional<Verdict> verdict = verdict_from_name(fields["verdict"].get<std::string>());
  Vote vote;
  vote.observation = fields["observation"].get<std::string>();
  vote.reason = fields["reason"].get<std::string>();
  if (!verdict || vote.observation.empty() || vote.reason.empty()) return invalid_vote;
  vote.verdict = *verdict;
  return vote;
}

std::string parse_reflection(const std::string& http_body) {
  json response = json::parse(http_body, nullptr, false);
  if (response.is_discarded() || !response.is_object()) return "";
  std::optional<json> answer = extract_answer(response);
  if (!answer) return "";
  return string_field(*answer, "reflection");
}

}  // namespace judge
