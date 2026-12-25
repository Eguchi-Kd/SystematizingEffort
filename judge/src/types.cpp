#include "judge/types.hpp"

namespace judge {

JudgeError::JudgeError(ErrorCode code, const std::string& message)
    : std::runtime_error(message), code_(code) {}

ErrorCode JudgeError::code() const { return code_; }

NotImplemented::NotImplemented(const std::string& function_name)
    : std::logic_error("未実装: " + function_name) {}

std::string error_code_name(ErrorCode code) {
  switch (code) {
    case ErrorCode::InvalidInput: return "invalid_input";
    case ErrorCode::ImageUnreadable: return "image_unreadable";
    case ErrorCode::OllamaUnreachable: return "ollama_unreachable";
    case ErrorCode::OllamaHttpError: return "ollama_http_error";
    case ErrorCode::Timeout: return "timeout";
    case ErrorCode::ModelOutputInvalid: return "model_output_invalid";
    case ErrorCode::Internal: break;
  }
  return "internal";
}

int exit_code_for(ErrorCode code) {
  switch (code) {
    case ErrorCode::InvalidInput: return 2;
    case ErrorCode::ImageUnreadable: return 3;
    case ErrorCode::OllamaUnreachable: return 4;
    case ErrorCode::OllamaHttpError: return 5;
    case ErrorCode::Timeout: return 6;
    case ErrorCode::ModelOutputInvalid: return 7;
    case ErrorCode::Internal: break;
  }
  return 1;
}

std::string verdict_name(Verdict verdict) {
  switch (verdict) {
    case Verdict::Clear: return "clear";
    case Verdict::NotClear: return "not_clear";
    case Verdict::Unsure: return "unsure";
    case Verdict::Invalid: break;
  }
  return "invalid";
}

std::string final_verdict_name(TallyResult verdict) {
  switch (verdict) {
    case TallyResult::Clear: return "clear";
    case TallyResult::NotClear: return "not_clear";
    case TallyResult::Undecided:
    case TallyResult::Continue: break;
  }
  return "undecided";
}

std::size_t utf8_length(const std::string& text) {
  // 続きのバイト(10xxxxxx)以外を数えると、文字数になる
  std::size_t count = 0;
  for (unsigned char c : text) {
    if ((c & 0xC0) != 0x80) ++count;
  }
  return count;
}

namespace {

using nlohmann::json;

[[noreturn]] void invalid(const std::string& message) {
  throw JudgeError(ErrorCode::InvalidInput, message);
}

const json& require_field(const json& object, const std::string& key) {
  if (!object.is_object() || !object.contains(key)) invalid(key + " がありません");
  return object.at(key);
}

std::string require_string(const json& object, const std::string& key, std::size_t min_chars,
                           std::size_t max_chars) {
  const json& value = require_field(object, key);
  if (!value.is_string()) invalid(key + " は文字列にしてください");
  std::string text = value.get<std::string>();
  std::size_t length = utf8_length(text);
  if (length < min_chars || length > max_chars) {
    invalid(key + " は" + std::to_string(min_chars) + "〜" + std::to_string(max_chars) + "文字にしてください");
  }
  return text;
}

int require_int(const json& object, const std::string& key, int min_value, int max_value) {
  const json& value = require_field(object, key);
  if (!value.is_number_integer()) invalid(key + " は整数にしてください");
  long long number = value.get<long long>();
  if (number < min_value || number > max_value) invalid(key + " が範囲外です");
  return static_cast<int>(number);
}

void parse_evidence(const json& root, JudgeInput& in) {
  const json& evidence = require_field(root, "evidence");
  const json& kind = require_field(evidence, "kind");
  if (kind == "photo") {
    in.kind = EvidenceKind::Photo;
    in.image_path = require_string(evidence, "image_path", 1, 1000);
  } else if (kind == "text") {
    in.kind = EvidenceKind::Text;
    in.text = require_string(evidence, "text", 1, 1000);
  } else {
    invalid("evidence.kind は photo か text にしてください");
  }
}

void parse_ollama(const json& root, JudgeInput& in) {
  const json& ollama = require_field(root, "ollama");
  in.ollama.base_url = require_string(ollama, "base_url", 1, 200);
  in.ollama.model = require_string(ollama, "model", 1, 100);
  in.ollama.timeout_seconds = require_int(ollama, "timeout_seconds", 1, 3600);
}

void parse_temperature_and_votes(const json& root, JudgeInput& in) {
  const json& temperature = require_field(root, "temperature");
  if (!temperature.is_number()) invalid("temperature は数にしてください");
  in.temperature = temperature.get<double>();
  if (in.temperature < 0.0 || in.temperature > 1.5) invalid("temperature は 0〜1.5 にしてください");

  in.votes = require_int(root, "votes", 1, 5);
  if (in.votes != 1 && in.votes != 3 && in.votes != 5) invalid("votes は 1、3、5 のどれかにしてください");
  // 温度0では同じ答えが繰り返されるだけなので、1票に固定する(3.1)
  if (in.temperature == 0.0 && in.votes != 1) invalid("temperature が 0 の時、votes は 1 にしてください");
}

}  // namespace

JudgeInput parse_input(const std::string& json_text) {
  json root;
  try {
    root = json::parse(json_text);
  } catch (const json::parse_error&) {
    invalid("入力が JSON ではありません");
  }
  if (require_int(root, "schema_version", 1, 1) != 1) invalid("schema_version は 1 にしてください");

  JudgeInput in;
  parse_evidence(root, in);
  in.criterion = require_string(root, "criterion", 1, 200);
  in.self_image = require_string(root, "self_image", 1, 100);
  parse_temperature_and_votes(root, in);
  parse_ollama(root, in);
  return in;
}

nlohmann::json output_to_json(const JudgeOutput& output) {
  nlohmann::json votes = nlohmann::json::array();
  for (const Vote& vote : output.votes) {
    votes.push_back({
        {"verdict", verdict_name(vote.verdict)},
        {"observation", vote.observation},
        {"reason", vote.reason},
        {"elapsed_ms", vote.elapsed_ms},
    });
  }
  return {
      {"schema_version", 1},
      {"ok", true},
      {"verdict", final_verdict_name(output.verdict)},
      {"reason", output.reason},
      {"reflection", output.reflection},
      {"votes", votes},
      {"elapsed_ms", output.elapsed_ms},
  };
}

nlohmann::json error_to_json(const JudgeError& error) {
  return {
      {"schema_version", 1},
      {"ok", false},
      {"error", {{"code", error_code_name(error.code())}, {"message", error.what()}}},
  };
}

}  // namespace judge
